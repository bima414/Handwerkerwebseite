import "server-only";
import { scheduleEmailOutbox } from "@/lib/email/outbox";
import { createServiceClient } from "@/lib/supabase/service";
import { hasFeature, isSubscriptionUsable } from "@/lib/billing/features";
import { formatOpeningHours, parseOpeningHours } from "@/lib/scheduling/opening-hours";
import { computeAvailableSlots, isSlotAvailable, type AvailabilityInput } from "@/lib/scheduling/availability";
import { generateAssistantReply } from "@/lib/ai/assistant";
import { getProvider } from "@/lib/ai/provider";
import type { BusinessKnowledge, ChatTurn } from "@/lib/ai/schema";
import { randomToken, safeEqual, sha256 } from "@/lib/security";
import { logError, logSystemActivity } from "@/lib/audit";
import type { Tables } from "@/types/database";

/**
 * Serverlogik des öffentlichen Chatwidgets.
 *
 * SICHERHEIT: Dieses Modul nutzt die Service-Role (umgeht RLS). Jede Abfrage MUSS deshalb auf die
 * business_id gefiltert sein, die serverseitig aus der öffentlichen ID aufgelöst wurde. Zugriff auf eine
 * Unterhaltung erfordert zusätzlich das geheime Token, dessen Hash in der Datenbank liegt.
 */

export class WidgetError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export type WidgetBusiness = {
  business: Tables<"businesses">;
  settings: Tables<"business_settings">;
  appointmentsEnabled: boolean;
};

const db = () => createServiceClient();

/** Löst die öffentliche Widget-ID auf und prüft Status, Widget-Freigabe und Abonnement. */
export async function resolveBusiness(publicId: string): Promise<WidgetBusiness> {
  const { data: business } = await db().from("businesses").select("*").eq("public_id", publicId).maybeSingle();
  if (!business || business.status !== "active" || !business.onboarding_completed_at) {
    throw new WidgetError(404, "not_found", "Dieser Chat ist nicht verfügbar.");
  }
  const [{ data: settings }, { data: sub }] = await Promise.all([
    db().from("business_settings").select("*").eq("business_id", business.id).single(),
    db().from("subscriptions").select("status, trial_ends_at, card_verified_at, stripe_subscription_id, plan:plans(features)").eq("business_id", business.id).maybeSingle(),
  ]);
  const subscription = sub ? { ...sub, plan: sub.plan as { features: string[] } | null } : null;
  if (!settings?.widget_enabled || !isSubscriptionUsable(subscription) || !hasFeature(subscription, "widget")) {
    throw new WidgetError(404, "not_available", "Dieser Chat ist derzeit nicht verfügbar.");
  }
  return { business, settings, appointmentsEnabled: hasFeature(subscription, "appointments") };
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
  const bid = wb.business.id;
  const [{ data: services }, { data: documents }] = await Promise.all([
    db().from("services").select("name, description, price_info, duration_minutes").eq("business_id", bid).eq("is_active", true).order("name"),
    db().from("knowledge_documents").select("kind, title, content").eq("business_id", bid).eq("is_published", true).order("created_at").limit(100),
  ]);
  return {
    businessName: wb.business.name,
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
  const { data, error } = await db()
    .from("conversations")
    .insert({
      business_id: wb.business.id,
      channel: "widget",
      access_token_hash: sha256(token),
      consent_given_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) throw new WidgetError(500, "error", "Unterhaltung konnte nicht gestartet werden.");
  await db().from("messages").insert({ business_id: wb.business.id, conversation_id: data.id, role: "assistant", content: wb.settings.greeting });
  return { conversationId: data.id, token };
}

/** Lädt die Unterhaltung nur, wenn sie zum Betrieb gehört UND das Token stimmt. */
export async function authorizeConversation(wb: WidgetBusiness, conversationId: string, token: string | null) {
  if (!token || token.length > 200) throw new WidgetError(401, "unauthorized", "Sitzung ungültig.");
  const { data: conv } = await db()
    .from("conversations")
    .select("id, status, access_token_hash, customer_id")
    .eq("id", conversationId)
    .eq("business_id", wb.business.id)
    .maybeSingle();
  if (!conv?.access_token_hash || !safeEqual(conv.access_token_hash, sha256(token))) {
    throw new WidgetError(401, "unauthorized", "Sitzung ungültig.");
  }
  if (conv.status === "closed") throw new WidgetError(410, "closed", "Diese Unterhaltung wurde beendet.");
  return conv;
}

export async function listMessages(wb: WidgetBusiness, conversationId: string, after?: string) {
  let q = db()
    .from("messages")
    .select("id, role, content, created_at")
    .eq("business_id", wb.business.id)
    .eq("conversation_id", conversationId)
    .in("role", ["customer", "assistant", "staff"])
    .order("created_at", { ascending: true })
    .limit(100);
  if (after) q = q.gt("created_at", after);
  const { data } = await q;
  return data ?? [];
}

async function findLead(businessId: string, conversationId: string) {
  const { data } = await db()
    .from("leads")
    .select("id, status, customer_id")
    .eq("business_id", businessId)
    .eq("conversation_id", conversationId)
    .maybeSingle();
  return data;
}

async function notify(businessId: string, type: Tables<"notifications">["type"], title: string, body: string, link: string) {
  await db().from("notifications").insert({ business_id: businessId, type, title, body: body.slice(0, 2000), link });
  scheduleEmailOutbox();
}

export async function handleCustomerMessage(wb: WidgetBusiness, conversationId: string, status: string, content: string) {
  const bid = wb.business.id;
  await db().from("messages").insert({ business_id: bid, conversation_id: conversationId, role: "customer", content });
  await db().from("conversations").update({ last_message_at: new Date().toISOString() }).eq("id", conversationId).eq("business_id", bid);

  if (status === "human_takeover") {
    // Das Team hat übernommen: keine KI-Antwort.
    return { reply: null, needsHuman: true, wantsAppointment: false, askContact: false };
  }

  const { data: history } = await db()
    .from("messages")
    .select("role, content")
    .eq("business_id", bid)
    .eq("conversation_id", conversationId)
    .in("role", ["customer", "assistant", "staff"])
    .order("created_at", { ascending: false })
    .limit(20);
  const turns = (history ?? []).reverse() as ChatTurn[];

  const knowledge = await loadKnowledge(wb);
  const provider = getProvider();
  const result = await generateAssistantReply({ knowledge, history: turns, provider });

  await db().from("messages").insert({
    business_id: bid,
    conversation_id: conversationId,
    role: "assistant",
    content: result.reply,
    metadata: { intent: result.intent, outcome: result.outcome, needs_human: result.needsHuman },
  });
  await db().from("ai_usage").insert({
    business_id: bid,
    conversation_id: conversationId,
    provider: result.provider,
    model: result.model,
    input_tokens: result.usage.inputTokens,
    output_tokens: result.usage.outputTokens,
    outcome: result.outcome,
  });
  if (result.outcome === "error") await logError("ai.generate", new Error("KI-Antwort fehlgeschlagen"), { conversationId }, bid);

  // Anfrage anlegen/aktualisieren, sobald Kontaktdaten vorliegen.
  const lead = await findLead(bid, conversationId);
  const { name, phone, email } = result.contact;
  if (!lead && name && (phone || email)) {
    await createLeadFromConversation(wb, conversationId, {
      name,
      phone: phone ?? "",
      email: email ?? "",
      concern: result.concernSummary ?? content,
      city: "",
      status: result.needsHuman ? "callback_required" : "new",
    });
  } else if (lead && result.needsHuman && lead.status === "new") {
    await db().from("leads").update({ status: "callback_required" }).eq("id", lead.id).eq("business_id", bid);
  }

  if (result.needsHuman) {
    await notify(
      bid,
      "human_handoff",
      result.intent === "emergency" ? "Dringend: möglicher Notfall im Chat" : "Ein Kunde benötigt einen Mitarbeiter",
      content.slice(0, 300),
      `/dashboard/nachrichten/${conversationId}`,
    );
  }

  return {
    reply: result.reply,
    needsHuman: result.needsHuman,
    wantsAppointment: result.wantsAppointment,
    askContact: !lead && (result.needsHuman || result.wantsAppointment || ["callback", "quote_request", "appointment"].includes(result.intent)),
  };
}

async function upsertCustomer(businessId: string, c: { name: string; phone: string; email: string; city: string }) {
  if (c.email) {
    const { data } = await db().from("customers").select("id").eq("business_id", businessId).ilike("email", c.email).limit(1).maybeSingle();
    if (data) return data.id;
  }
  if (c.phone) {
    const { data } = await db().from("customers").select("id").eq("business_id", businessId).eq("phone", c.phone).limit(1).maybeSingle();
    if (data) return data.id;
  }
  const { data, error } = await db()
    .from("customers")
    .insert({ business_id: businessId, name: c.name, phone: c.phone || null, email: c.email || null, city: c.city || null, source: "widget" })
    .select("id")
    .single();
  if (error || !data) throw new WidgetError(500, "error", "Kontaktdaten konnten nicht gespeichert werden.");
  return data.id;
}

export async function createLeadFromConversation(
  wb: WidgetBusiness,
  conversationId: string,
  c: { name: string; phone: string; email: string; concern: string; city: string; status?: Tables<"leads">["status"] },
) {
  const bid = wb.business.id;
  const existing = await findLead(bid, conversationId);
  const customerId = await upsertCustomer(bid, c);
  await db().from("conversations").update({ customer_id: customerId }).eq("id", conversationId).eq("business_id", bid);

  if (existing) {
    await db()
      .from("leads")
      .update({ customer_name: c.name, phone: c.phone || null, email: c.email || null, concern: c.concern, customer_id: customerId })
      .eq("id", existing.id)
      .eq("business_id", bid);
    return existing.id;
  }

  const { data: lead, error } = await db()
    .from("leads")
    .insert({
      business_id: bid,
      customer_id: customerId,
      conversation_id: conversationId,
      customer_name: c.name,
      phone: c.phone || null,
      email: c.email || null,
      concern: c.concern,
      source: "widget",
      status: c.status ?? "new",
    })
    .select("id")
    .single();
  if (error || !lead) throw new WidgetError(500, "error", "Anfrage konnte nicht gespeichert werden.");

  await notify(bid, "new_lead", `Neue Anfrage von ${c.name}`, c.concern.slice(0, 300), `/dashboard/anfragen/${lead.id}`);
  await logSystemActivity({ businessId: bid, actorType: "customer", action: "lead.created", entityType: "lead", entityId: lead.id, metadata: { source: "widget" } });
  return lead.id;
}

async function availabilityInput(wb: WidgetBusiness, durationMinutes: number): Promise<AvailabilityInput> {
  const bid = wb.business.id;
  const s = wb.settings;
  const now = new Date();
  const until = new Date(now.getTime() + (s.booking_horizon_days + 2) * 86400_000).toISOString();
  const [{ data: appts }, { data: off }] = await Promise.all([
    db().from("appointments").select("block_start, block_end").eq("business_id", bid).in("status", ["requested", "confirmed"]).lt("block_start", until).gt("block_end", now.toISOString()),
    db().from("time_off").select("starts_at, ends_at").eq("business_id", bid).lt("starts_at", until).gt("ends_at", now.toISOString()),
  ]);
  return {
    openingHours: parseOpeningHours(s.opening_hours),
    durationMinutes,
    bufferMinutes: s.buffer_minutes,
    minNoticeHours: s.min_notice_hours,
    horizonDays: s.booking_horizon_days,
    holidayState: s.holiday_state,
    timezone: s.timezone,
    busy: [
      ...(appts ?? []).map((a) => ({ start: new Date(a.block_start), end: new Date(a.block_end) })),
      ...(off ?? []).map((o) => ({ start: new Date(o.starts_at), end: new Date(o.ends_at) })),
    ],
    now,
  };
}

async function durationFor(wb: WidgetBusiness, serviceId?: string) {
  if (serviceId) {
    const { data } = await db().from("services").select("duration_minutes").eq("business_id", wb.business.id).eq("id", serviceId).maybeSingle();
    if (data?.duration_minutes) return data.duration_minutes;
  }
  return wb.settings.default_appointment_minutes;
}

export async function getSlots(wb: WidgetBusiness, serviceId?: string) {
  if (!wb.appointmentsEnabled) throw new WidgetError(403, "not_available", "Online-Terminanfragen sind nicht verfügbar.");
  const input = await availabilityInput(wb, await durationFor(wb, serviceId));
  return computeAvailableSlots({ ...input, maxSlots: 9, maxPerDay: 3 }).map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString() }));
}

export async function requestAppointment(wb: WidgetBusiness, conversationId: string, startIso: string, serviceId?: string) {
  if (!wb.appointmentsEnabled) throw new WidgetError(403, "not_available", "Online-Terminanfragen sind nicht verfügbar.");
  const bid = wb.business.id;
  const lead = await findLead(bid, conversationId);
  if (!lead) throw new WidgetError(400, "contact_required", "Bitte hinterlassen Sie zuerst Ihre Kontaktdaten.");

  const duration = await durationFor(wb, serviceId);
  const input = await availabilityInput(wb, duration);
  const start = new Date(startIso);
  if (!isSlotAvailable(input, start)) {
    throw new WidgetError(409, "slot_taken", "Dieses Zeitfenster ist leider nicht mehr verfügbar. Bitte wählen Sie ein anderes.");
  }
  const end = new Date(start.getTime() + duration * 60_000);
  const confirmed = wb.settings.appointment_auto_confirm;

  const { data: leadRow } = await db().from("leads").select("customer_name, concern").eq("id", lead.id).eq("business_id", bid).single();
  const { data: appt, error } = await db()
    .from("appointments")
    .insert({
      business_id: bid,
      lead_id: lead.id,
      customer_id: lead.customer_id,
      service_id: serviceId ?? null,
      title: `${leadRow?.customer_name ?? "Kunde"}: ${(leadRow?.concern ?? "Termin").slice(0, 120)}`,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      buffer_minutes: wb.settings.buffer_minutes,
      status: confirmed ? "confirmed" : "requested",
      source: "widget",
    })
    .select("id")
    .single();
  if (error) {
    // 23P01 = Exclusion-Constraint (gleichzeitige Buchung) → Doppelbuchung verhindert
    if (error.code === "23P01") throw new WidgetError(409, "slot_taken", "Dieses Zeitfenster wurde gerade vergeben. Bitte wählen Sie ein anderes.");
    throw new WidgetError(500, "error", "Der Terminwunsch konnte nicht gespeichert werden.");
  }

  await db()
    .from("leads")
    .update({ status: confirmed ? "appointment_confirmed" : "appointment_requested", preferred_time: start.toISOString() })
    .eq("id", lead.id)
    .eq("business_id", bid);
  await notify(
    bid,
    "appointment_request",
    confirmed ? "Neuer Termin gebucht" : "Neue Terminanfrage – Freigabe erforderlich",
    leadRow?.customer_name ?? "",
    "/dashboard/termine",
  );
  return { appointmentId: appt!.id, status: confirmed ? "confirmed" : "requested" };
}
