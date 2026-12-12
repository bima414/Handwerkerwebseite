import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { hasFeature, isSubscriptionUsable, type Feature } from "@/lib/billing/features";
import { generateAssistantReply } from "@/lib/ai/assistant";
import { getProvider } from "@/lib/ai/provider";
import type { ChatTurn } from "@/lib/ai/schema";
import { loadKnowledge, type WidgetBusiness } from "@/lib/widget/service";
import { logError, logSystemActivity } from "@/lib/audit";
import { scheduleEmailOutbox } from "@/lib/email/outbox";
import type { Database, Tables } from "@/types/database";
import { channelTokenHash } from "./config";
import { extractName, extractPhone, greeting, PHONE_MAX_TURNS, PHONE_GOODBYE, scriptedStep, type ChannelKind } from "./script";

/**
 * Serverlogik für Telefon und WhatsApp. Wie beim Widget greift dieses Modul nie direkt auf Tabellen zu, sondern
 * nur über die geprüften Datenbankfunktionen widget_* und channel_* (Test: tests/unit/service-role-allowlist.test.ts).
 */

type Functions = Database["public"]["Functions"];
type ChannelFn = Extract<keyof Functions, `widget_${string}` | `channel_${string}`>;

/** Diese Funktionen legen Benachrichtigungen an; ein Trigger stellt dafür E-Mails an den Betrieb in die Warteschlange. */
const NOTIFYING = new Set<ChannelFn>(["channel_save_contact", "widget_notify_handoff"]);

async function call<F extends ChannelFn>(fn: F, args: Functions[F]["Args"]): Promise<Functions[F]["Returns"]> {
  const { data, error } = await createServiceClient().rpc(fn, args as never);
  if (error) throw Object.assign(new Error(`${fn}: ${error.message}`), { code: error.code });
  if (NOTIFYING.has(fn)) scheduleEmailOutbox();
  return data as Functions[F]["Returns"];
}

const FEATURE: Record<ChannelKind, Feature> = { phone: "phone_assistant", whatsapp: "whatsapp" };

export type ChannelBusiness = WidgetBusiness & { channel: ChannelKind };
export type ChannelConversation = { id: string; status: string; tokenHash: string; created: boolean };

/**
 * Betrieb zu einer Anbieter-Nummer. null, wenn die Nummer unbekannt ist, der Betrieb gesperrt ist,
 * das Abo nicht nutzbar ist oder der Tarif die Funktion nicht enthält.
 */
export async function resolveChannelBusiness(provider: "twilio" | "meta", externalId: string, channel: ChannelKind): Promise<ChannelBusiness | null> {
  const found = (await call("channel_resolve", { p_provider: provider, p_external_id: externalId })) as { public_id: string; channel: string } | null;
  if (!found || found.channel !== channel) return null;
  const data = (await call("widget_resolve", { p_public_id: found.public_id })) as {
    business: Tables<"businesses">;
    settings: Tables<"business_settings">;
    subscription: (Tables<"subscriptions"> & { plan: { features: string[] } | null }) | null;
  } | null;
  if (!data?.settings || !isSubscriptionUsable(data.subscription) || !hasFeature(data.subscription, FEATURE[channel])) return null;
  // Termine werden über Telefon und WhatsApp nicht gebucht (keine Zeitfenster-Auswahl möglich): Rückruf durch das Team.
  return { publicId: found.public_id, business: data.business, settings: data.settings, appointmentsEnabled: false, channel };
}

const session = (cb: ChannelBusiness, conv: ChannelConversation) => ({
  p_public_id: cb.publicId,
  p_conversation_id: conv.id,
  p_token_hash: conv.tokenHash,
});

/** Laufende Unterhaltung holen oder neu anlegen. refParts identifizieren Anruf bzw. Absender. */
export async function openConversation(cb: ChannelBusiness, refParts: string[]): Promise<ChannelConversation & { greeting: string }> {
  const tokenHash = channelTokenHash([cb.channel, ...refParts]);
  const text = greeting({
    channel: cb.channel,
    businessName: cb.business.name,
    assistantName: cb.settings.assistant_name,
    aiActive: getProvider() !== null,
    privacyUrl: cb.settings.privacy_policy_url,
  });
  const res = (await call("channel_open_conversation", {
    p_public_id: cb.publicId,
    p_channel: cb.channel,
    p_token_hash: tokenHash,
    p_greeting: text,
    // WhatsApp: Nach 3 Tagen Ruhe beginnt eine neue Anfrage. Telefon: Jeder Anruf hat eine eigene Anruf-ID.
    p_idle_hours: cb.channel === "whatsapp" ? 72 : 2,
  })) as { id: string; status: string; created: boolean };
  return { ...res, tokenHash, greeting: text };
}

export type TurnResult = { reply: string | null; end: boolean; needsHuman: boolean };

/**
 * Eine Kundennachricht verarbeiten: speichern, Antwort erzeugen (KI oder fester Ablauf), Anfrage anlegen bzw.
 * aktualisieren, bei Notfall oder Beschwerde das Team benachrichtigen.
 * callerPhone: Telefonnummer aus dem Anruf bzw. WhatsApp-Absender (nie an die KI übergeben).
 */
export async function handleTurn(
  cb: ChannelBusiness,
  conv: ChannelConversation,
  input: { text: string; callerPhone: string | null; profileName?: string | null; timeoutMs: number },
): Promise<TurnResult> {
  const saved = await saveCustomerMessage(cb, conv, input.text);
  if (saved.status === "human_takeover") {
    // Ein Mitarbeiter hat übernommen: keine KI-Antwort, aber das Team erfährt von der neuen Nachricht.
    if (cb.channel === "whatsapp") {
      await call("widget_notify_handoff", { ...session(cb, conv), p_title: "Neue WhatsApp-Nachricht in einem übernommenen Gespräch", p_body: input.text.slice(0, 300) });
    }
    return { reply: null, end: true, needsHuman: true };
  }
  return respond(cb, conv, saved.history, input);
}

/** Schritt 1: Kundennachricht speichern. Liefert Status und Verlauf (letzte 20 Nachrichten). */
export async function saveCustomerMessage(cb: ChannelBusiness, conv: ChannelConversation, text: string) {
  return (await call("widget_add_customer_message", { ...session(cb, conv), p_content: text })) as { status: string; history: ChatTurn[] };
}

/**
 * Telefon mit KI: Die Nachricht wurde in einer vorigen Anfrage gespeichert (Zwischenansage "Einen Moment bitte").
 * Antwortet nur, wenn die letzte Nachricht vom Kunden stammt; ein wiederholter Aufruf erzeugt so keine zweite Antwort.
 */
export async function respondToPending(
  cb: ChannelBusiness,
  conv: ChannelConversation,
  input: { callerPhone: string | null; timeoutMs: number },
): Promise<TurnResult | null> {
  if (conv.status === "human_takeover") return { reply: null, end: true, needsHuman: true };
  const all = (await call("widget_list_messages", session(cb, conv))) as { role: string; content: string }[];
  const history = all.filter((m): m is ChatTurn => m.role === "customer" || m.role === "assistant" || m.role === "staff").slice(-20);
  const last = history[history.length - 1];
  if (!last || last.role !== "customer") return null;
  return respond(cb, conv, history, { text: last.content, ...input });
}

/** Schritt 2: Antwort erzeugen (KI oder fester Ablauf), speichern, Anfrage anlegen bzw. aktualisieren. */
async function respond(
  cb: ChannelBusiness,
  conv: ChannelConversation,
  history: ChatTurn[],
  input: { text: string; callerPhone: string | null; profileName?: string | null; timeoutMs: number },
): Promise<TurnResult> {
  const started = Date.now();
  const knowledge = await loadKnowledge(cb);
  const provider = getProvider({ timeoutMs: input.timeoutMs, maxRetries: cb.channel === "phone" ? 0 : 1 });
  const callerNumberKnown = Boolean(input.callerPhone);
  const result = await generateAssistantReply({ knowledge, history, provider, channel: cb.channel, callerNumberKnown });
  const customerTurns = history.filter((t) => t.role === "customer");

  let reply = result.reply;
  let end = false;
  let needsHuman = result.needsHuman;
  let name = result.contact.name;
  let phone = input.callerPhone ?? result.contact.phone;

  if (result.outcome === "disabled" || result.outcome === "error") {
    // Ohne KI (oder bei Zeitüberschreitung) führt ein fester Ablauf durch die Aufnahme.
    const step = scriptedStep(cb.channel, customerTurns.length, callerNumberKnown);
    reply = step.reply;
    end = step.end;
    needsHuman = false;
    if (customerTurns.length === 2) name = extractName(input.text);
    if (cb.channel === "phone" && !callerNumberKnown && customerTurns.length === 3) phone = extractPhone(input.text);
  } else if (cb.channel === "phone" && customerTurns.length >= PHONE_MAX_TURNS) {
    reply = `${reply} ${PHONE_GOODBYE}`;
    end = true;
  }
  if (!name && cb.channel === "whatsapp" && input.profileName) name = extractName(input.profileName);

  await call("widget_record_reply", {
    ...session(cb, conv),
    p_content: reply,
    // duration_ms: Wartezeit des Kunden auf die Antwort (Wissen laden plus KI), zum Messen im Pilotbetrieb.
    p_metadata: { intent: result.intent, outcome: result.outcome, needs_human: needsHuman, channel: cb.channel, duration_ms: Date.now() - started },
    p_provider: result.provider,
    p_model: result.model,
    p_input_tokens: result.usage.inputTokens,
    p_output_tokens: result.usage.outputTokens,
    p_outcome: result.outcome,
  });
  if (result.outcome === "error") await logError(`ai.generate.${cb.channel}`, new Error("KI-Antwort fehlgeschlagen"), { conversationId: conv.id }, cb.business.id);

  // Anfrage sofort anlegen: Legt der Anrufer nach dem ersten Satz auf, hat der Betrieb trotzdem Anliegen und Nummer.
  const concern = (result.outcome === "ok" && result.concernSummary) || customerTurns[0]?.content || input.text;
  const saved = (await call("channel_save_contact", {
    ...session(cb, conv),
    p_name: name ?? "Unbekannt",
    p_phone: phone ?? "",
    p_concern: concern.slice(0, 5000),
    p_status: cb.channel === "phone" || needsHuman ? "callback_required" : "new",
  })) as { lead_id: string; created: boolean };
  if (saved.created) {
    await logSystemActivity({
      businessId: cb.business.id,
      actorType: "customer",
      action: "lead.created",
      entityType: "lead",
      entityId: saved.lead_id,
      metadata: { source: cb.channel },
    });
  }

  if (needsHuman) {
    await call("widget_notify_handoff", {
      ...session(cb, conv),
      p_title:
        result.intent === "emergency"
          ? `Dringend: möglicher Notfall ${cb.channel === "phone" ? "am Telefon" : "per WhatsApp"}`
          : `Ein Kunde ${cb.channel === "phone" ? "am Telefon" : "per WhatsApp"} benötigt einen Mitarbeiter`,
      p_body: input.text.slice(0, 300),
    });
  }

  return { reply, end, needsHuman };
}

/** Duplikatschutz: true, wenn diese Nachricht des Anbieters zum ersten Mal ankommt. */
export async function claimEvent(provider: "twilio" | "meta", eventHash: string): Promise<boolean> {
  return (await call("channel_claim_event", { p_provider: provider, p_event_hash: eventHash })) === true;
}
