import "server-only";
import { scheduleNotificationDelivery } from "@/lib/notify";
import { createServiceClient } from "@/lib/supabase/service";
import { hasFeature, isSubscriptionUsable } from "@/lib/billing/features";
import { formatOpeningHours, parseOpeningHours } from "@/lib/scheduling/opening-hours";
import { computeAvailableSlots, isSlotAvailable, type AvailabilityInput } from "@/lib/scheduling/availability";
import { generateAssistantReply } from "@/lib/ai/assistant";
import { getProvider } from "@/lib/ai/provider";
import type { BusinessKnowledge, ChatTurn } from "@/lib/ai/schema";
import { randomToken, sha256 } from "@/lib/security";
import { logError, logSystemActivity } from "@/lib/audit";
import { googleBusy } from "@/lib/integrations/google-calendar";
import type { Database, Tables } from "@/types/database";

/**
 * Serverlogik des öffentlichen Chatwidgets.
 *
 * SICHERHEIT: Dieses Modul greift nie direkt auf Tabellen zu, sondern nur über die Datenbankfunktionen
 * widget_* (Migration 20261206000200_widget_functions.sql). Jede dieser Funktionen löst den Betrieb selbst
 * aus der öffentlichen Widget-ID auf und prüft bei Unterhaltungen selbst ID und Token-Hash. Die Funktionen
 * sind nur für service_role ausführbar, damit sie nicht am Rate Limit vorbei über die Supabase-API erreichbar sind.
 * tests/unit/service-role-allowlist.test.ts stellt sicher, dass hier kein .from(...) auftaucht.
 */

export class WidgetError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export type WidgetBusiness = {
  publicId: string;
  business: Tables<"businesses">;
  settings: Tables<"business_settings">;
  appointmentsEnabled: boolean;
};

/** Eine per Token geprüfte Unterhaltung. Der Token-Hash geht bei jedem weiteren Aufruf mit. */
export type WidgetConversation = {
  id: string;
  status: string;
  customer_id: string | null;
  tokenHash: string;
};

type Functions = Database["public"]["Functions"];
type WidgetFn = Extract<keyof Functions, `widget_${string}`>;

/** Ruft eine widget_*-Funktion auf und übersetzt ihre festen Fehlermeldungen in HTTP-Fehler. */
async function call<F extends WidgetFn>(fn: F, args: Functions[F]["Args"]): Promise<Functions[F]["Returns"]> {
  const { data, error } = await createServiceClient().rpc(fn, args as never);
  if (error) {
    if (error.message === "widget_not_found") throw new WidgetError(404, "not_found", "Dieser Chat ist nicht verfügbar.");
    if (error.message === "widget_unauthorized") throw new WidgetError(401, "unauthorized", "Sitzung ungültig.");
    if (error.message === "widget_closed") throw new WidgetError(410, "closed", "Diese Unterhaltung wurde beendet.");
    if (error.message === "widget_contact_required") {
      throw new WidgetError(400, "contact_required", "Bitte hinterlassen Sie zuerst Ihre Kontaktdaten.");
    }
    throw Object.assign(new Error(`${fn}: ${error.message}`), { code: error.code });
  }
  // Diese Funktionen legen Benachrichtigungen an; der Trigger stellt die E-Mail in die Warteschlange.
  if (NOTIFYING.has(fn)) scheduleNotificationDelivery();
  return data as Functions[F]["Returns"];
}

const NOTIFYING = new Set<WidgetFn>(["widget_save_contact", "widget_notify_handoff", "widget_request_appointment"]);

const session = (wb: WidgetBusiness, conv: WidgetConversation) => ({
  p_public_id: wb.publicId,
  p_conversation_id: conv.id,
  p_token_hash: conv.tokenHash,
});

/** Löst die öffentliche Widget-ID auf und prüft Status, Widget-Freigabe und Abonnement. */
export async function resolveBusiness(publicId: string): Promise<WidgetBusiness> {
  const data = (await call("widget_resolve", { p_public_id: publicId })) as {
    business: Tables<"businesses">;
    settings: Tables<"business_settings">;
    subscription: (Tables<"subscriptions"> & { plan: { features: string[] } | null }) | null;
  } | null;
  if (!data) throw new WidgetError(404, "not_found", "Dieser Chat ist nicht verfügbar.");
  const { business, settings, subscription } = data;
  if (!settings?.widget_enabled || !isSubscriptionUsable(subscription) || !hasFeature(subscription, "widget")) {
    throw new WidgetError(404, "not_available", "Dieser Chat ist derzeit nicht verfügbar.");
  }
  return { publicId, business, settings, appointmentsEnabled: hasFeature(subscription, "appointments") };
}

/** Host einer Origin wie "https://www.elektro-muster.de:443" → "www.elektro-muster.de". */
function originHost(origin: string): string | null {
  try {
    return new URL(origin).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Das Widget antwortet nur auf der Webseite des Betriebs (Domain aus der Registrierung, inkl. Subdomains wie www).
 * Zusätzlich kann der Betrieb die erlaubten Origins weiter einschränken.
 * Betriebe ohne hinterlegte Domain (vor Einführung der Pflichtangabe) behalten das bisherige Verhalten.
 */
export function isOriginAllowed(settings: Pick<Tables<"business_settings">, "widget_allowed_origins">, origin: string | null, domain: string | null = null): boolean {
  if (domain) {
    const host = origin ? originHost(origin) : null;
    if (!host || (host !== domain && !host.endsWith(`.${domain}`))) return false;
  }
  const allowed = settings.widget_allowed_origins ?? [];
  if (!allowed.length) return true;
  if (!origin) return false;
  return allowed.some((a) => a.replace(/\/$/, "").toLowerCase() === origin.toLowerCase());
}

export function publicConfig(wb: WidgetBusiness) {
  return {
    name: wb.business.name,
    color: wb.business.brand_color,
    logoUrl: wb.business.logo_url,
    assistantName: wb.settings.assistant_name,
    greeting: wb.settings.greeting,
    phone: wb.settings.display_phone,
    privacyUrl: wb.settings.privacy_policy_url,
    appointmentsEnabled: wb.appointmentsEnabled,
    aiEnabled: getProvider() !== null,
  };
}

export async function loadKnowledge(wb: WidgetBusiness): Promise<BusinessKnowledge> {
  const { services, documents } = (await call("widget_knowledge", { p_public_id: wb.publicId })) as Pick<
    BusinessKnowledge,
    "services" | "documents"
  >;
  return {
    businessName: wb.business.name,
    industry: wb.business.industry,
    assistantName: wb.settings.assistant_name,
    phone: wb.settings.display_phone ?? wb.business.phone,
    serviceArea: wb.settings.service_area,
    openingHours: formatOpeningHours(parseOpeningHours(wb.settings.opening_hours)),
    services: services ?? [],
    excludedServices: wb.settings.excluded_services,
    escalationRules: wb.settings.escalation_rules,
    emergencyInfo: wb.settings.emergency_info,
    documents: documents ?? [],
    appointmentsEnabled: wb.appointmentsEnabled,
  };
}

export async function startConversation(wb: WidgetBusiness) {
  const token = randomToken();
  const conversationId = await call("widget_start_conversation", { p_public_id: wb.publicId, p_token_hash: sha256(token) });
  return { conversationId, token };
}

/** Prüft das Token in der Datenbank (Betrieb, Unterhaltung und Token-Hash müssen zusammenpassen). */
export async function authorizeConversation(wb: WidgetBusiness, conversationId: string, token: string | null): Promise<WidgetConversation> {
  if (!token || token.length > 200) throw new WidgetError(401, "unauthorized", "Sitzung ungültig.");
  const tokenHash = sha256(token);
  const conv = (await call("widget_authorize", {
    p_public_id: wb.publicId,
    p_conversation_id: conversationId,
    p_token_hash: tokenHash,
  })) as { id: string; status: string; customer_id: string | null } | null;
  if (!conv) throw new WidgetError(401, "unauthorized", "Sitzung ungültig.");
  if (conv.status === "closed") throw new WidgetError(410, "closed", "Diese Unterhaltung wurde beendet.");
  return { ...conv, tokenHash };
}

export async function listMessages(wb: WidgetBusiness, conv: WidgetConversation, after?: string) {
  const messages = await call("widget_list_messages", { ...session(wb, conv), p_after: after });
  return messages as { id: string; role: string; content: string; created_at: string }[];
}

async function findLead(wb: WidgetBusiness, conv: WidgetConversation) {
  return (await call("widget_lead", session(wb, conv))) as { id: string; status: string; customer_id: string | null } | null;
}

export async function handleCustomerMessage(wb: WidgetBusiness, conv: WidgetConversation, content: string) {
  const { status, history } = (await call("widget_add_customer_message", { ...session(wb, conv), p_content: content })) as {
    status: string;
    history: ChatTurn[];
  };

  if (status === "human_takeover") {
    // Das Team hat übernommen: keine KI-Antwort.
    return { reply: null, needsHuman: true, wantsAppointment: false, askContact: false };
  }

  const knowledge = await loadKnowledge(wb);
  const provider = getProvider();
  const result = await generateAssistantReply({ knowledge, history, provider });

  await call("widget_record_reply", {
    ...session(wb, conv),
    p_content: result.reply,
    p_metadata: { intent: result.intent, outcome: result.outcome, needs_human: result.needsHuman },
    p_provider: result.provider,
    p_model: result.model,
    p_input_tokens: result.usage.inputTokens,
    p_output_tokens: result.usage.outputTokens,
    p_outcome: result.outcome,
  });
  if (result.outcome === "error") await logError("ai.generate", new Error("KI-Antwort fehlgeschlagen"), { conversationId: conv.id }, wb.business.id);

  // Anfrage anlegen/aktualisieren, sobald Kontaktdaten vorliegen.
  const lead = await findLead(wb, conv);
  const { name, phone, email } = result.contact;
  if (!lead && name && (phone || email)) {
    await createLeadFromConversation(wb, conv, {
      name,
      phone: phone ?? "",
      email: email ?? "",
      concern: result.concernSummary ?? content,
      city: "",
      status: result.needsHuman ? "callback_required" : "new",
    });
  } else if (lead && result.needsHuman && lead.status === "new") {
    await call("widget_flag_callback", session(wb, conv));
  }

  if (result.needsHuman) {
    await call("widget_notify_handoff", {
      ...session(wb, conv),
      p_title: result.intent === "emergency" ? "Dringend: möglicher Notfall im Chat" : "Ein Kunde benötigt einen Mitarbeiter",
      p_body: content.slice(0, 300),
    });
  }

  return {
    reply: result.reply,
    needsHuman: result.needsHuman,
    wantsAppointment: result.wantsAppointment,
    askContact: !lead && (result.needsHuman || result.wantsAppointment || ["callback", "quote_request", "appointment"].includes(result.intent)),
  };
}

export async function createLeadFromConversation(
  wb: WidgetBusiness,
  conv: WidgetConversation,
  c: { name: string; phone: string; email: string; concern: string; city: string; status?: "new" | "callback_required"; feedback_consent?: boolean },
) {
  const { lead_id: leadId, created } = (await call("widget_save_contact", {
    ...session(wb, conv),
    p_name: c.name,
    p_phone: c.phone,
    p_email: c.email,
    p_concern: c.concern,
    p_city: c.city,
    p_status: c.status ?? "new",
    p_feedback_consent: c.feedback_consent ?? false,
  })) as { lead_id: string; created: boolean };
  if (created) {
    await logSystemActivity({
      businessId: wb.business.id,
      actorType: "customer",
      action: "lead.created",
      entityType: "lead",
      entityId: leadId,
      metadata: { source: "widget" },
    });
  }
  return leadId;
}

/** Belegte Zeiten aus einem verbundenen Google Kalender. Ist er nicht lesbar, werden keine Zeiten angeboten. */
async function calendarBusy(wb: WidgetBusiness, from: Date, until: Date) {
  try {
    return await googleBusy(wb.business.id, from, until);
  } catch (error) {
    await logError("google_calendar.busy", error, {}, wb.business.id);
    throw new WidgetError(
      503,
      "calendar_unavailable",
      "Freie Termine können gerade nicht angezeigt werden. Bitte hinterlassen Sie Ihre Kontaktdaten, das Team meldet sich bei Ihnen.",
    );
  }
}

async function availabilityInput(wb: WidgetBusiness, durationMinutes: number): Promise<AvailabilityInput> {
  const s = wb.settings;
  const now = new Date();
  const until = new Date(now.getTime() + (s.booking_horizon_days + 2) * 86400_000).toISOString();
  const [busy, external] = await Promise.all([
    call("widget_busy", { p_public_id: wb.publicId, p_until: until }) as Promise<{ start: string; end: string }[]>,
    calendarBusy(wb, now, new Date(until)),
  ]);
  return {
    openingHours: parseOpeningHours(s.opening_hours),
    durationMinutes,
    bufferMinutes: s.buffer_minutes,
    minNoticeHours: s.min_notice_hours,
    horizonDays: s.booking_horizon_days,
    holidayState: s.holiday_state,
    timezone: s.timezone,
    busy: [...busy.map((b) => ({ start: new Date(b.start), end: new Date(b.end) })), ...external],
    now,
  };
}

async function durationFor(wb: WidgetBusiness, serviceId?: string) {
  if (serviceId) {
    const minutes = await call("widget_service_duration", { p_public_id: wb.publicId, p_service_id: serviceId });
    if (minutes) return minutes;
  }
  return wb.settings.default_appointment_minutes;
}

export async function getSlots(wb: WidgetBusiness, serviceId?: string) {
  if (!wb.appointmentsEnabled) throw new WidgetError(403, "not_available", "Online-Terminanfragen sind nicht verfügbar.");
  const input = await availabilityInput(wb, await durationFor(wb, serviceId));
  return computeAvailableSlots({ ...input, maxSlots: 9, maxPerDay: 3 }).map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString() }));
}

export async function requestAppointment(wb: WidgetBusiness, conv: WidgetConversation, startIso: string, serviceId?: string) {
  if (!wb.appointmentsEnabled) throw new WidgetError(403, "not_available", "Online-Terminanfragen sind nicht verfügbar.");
  const lead = await findLead(wb, conv);
  if (!lead) throw new WidgetError(400, "contact_required", "Bitte hinterlassen Sie zuerst Ihre Kontaktdaten.");

  const duration = await durationFor(wb, serviceId);
  const input = await availabilityInput(wb, duration);
  const start = new Date(startIso);
  if (!isSlotAvailable(input, start)) {
    throw new WidgetError(409, "slot_taken", "Dieses Zeitfenster ist leider nicht mehr verfügbar. Bitte wählen Sie ein anderes.");
  }
  const end = new Date(start.getTime() + duration * 60_000);
  try {
    const result = (await call("widget_request_appointment", {
      ...session(wb, conv),
      p_start: start.toISOString(),
      p_end: end.toISOString(),
      p_service_id: serviceId,
    })) as { id: string; status: "confirmed" | "requested" };
    return { appointmentId: result.id, status: result.status };
  } catch (error) {
    // 23P01 = Exclusion-Constraint (gleichzeitige Buchung) → Doppelbuchung verhindert
    if ((error as { code?: string }).code === "23P01") {
      throw new WidgetError(409, "slot_taken", "Dieses Zeitfenster wurde gerade vergeben. Bitte wählen Sie ein anderes.");
    }
    if (error instanceof WidgetError) throw error;
    throw new WidgetError(500, "error", "Der Terminwunsch konnte nicht gespeichert werden.");
  }
}
