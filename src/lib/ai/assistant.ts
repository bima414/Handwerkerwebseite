import { buildSystemPrompt, knowledgeText, type AssistantChannel } from "./prompt";
import {
  cleanEmail, cleanName, cleanPhone, complaintReply, containsBindingCommitment, containsUnknownPrices, detectComplaint,
  detectEmergency, emergencyReply, PRICE_FALLBACK_REPLY, SAFE_FALLBACK_REPLY,
} from "./guardrails";
import type { BusinessKnowledge, ChatTurn } from "./schema";
import type { LLMProvider } from "./provider";

export type AssistantResult = {
  reply: string;
  intent: "question" | "appointment" | "callback" | "quote_request" | "complaint" | "emergency" | "other";
  needsHuman: boolean;
  wantsAppointment: boolean;
  contact: { name: string | null; phone: string | null; email: string | null };
  concernSummary: string | null;
  outcome: "ok" | "guardrail" | "error" | "disabled";
  usage: { inputTokens: number; outputTokens: number };
  provider: string;
  model: string;
};

const NO_CONTACT = { name: null, phone: null, email: null };
const ZERO = { inputTokens: 0, outputTokens: 0 };

export const DISABLED_REPLY =
  "Vielen Dank für Ihre Nachricht! Unser digitaler Assistent ist gerade nicht verfügbar. " +
  "Hinterlassen Sie uns gerne Ihren Namen, Ihre Telefonnummer oder E-Mail-Adresse und Ihr Anliegen – unser Team meldet sich bei Ihnen.";

/**
 * Erzeugt die Antwort des KI-Mitarbeiters. Reihenfolge:
 *   1. Deterministische Erkennung von Notfällen und Beschwerden (ohne Sprachmodell).
 *   2. Sprachmodell mit Wissensbasis des Betriebs (strukturierte Ausgabe).
 *   3. Nachprüfung: erfundene Preise / verbindliche Zusagen → sichere Standardantwort.
 */
export async function generateAssistantReply(params: {
  knowledge: BusinessKnowledge;
  history: ChatTurn[];
  provider: LLMProvider | null;
  /** Kanal der Unterhaltung (Standard: Website-Chat). */
  channel?: AssistantChannel;
  /** Nur Telefon: Ist die Rufnummer des Anrufers bekannt? */
  callerNumberKnown?: boolean;
}): Promise<AssistantResult> {
  const { knowledge, history, provider, channel = "widget", callerNumberKnown = true } = params;
  const lastCustomer = [...history].reverse().find((t) => t.role === "customer")?.content ?? "";
  const meta = { provider: provider?.name ?? "none", model: provider?.model ?? "none" };

  if (detectEmergency(lastCustomer)) {
    return { reply: emergencyReply(knowledge, lastCustomer, channel), intent: "emergency", needsHuman: true, wantsAppointment: false, contact: NO_CONTACT, concernSummary: lastCustomer.slice(0, 300), outcome: "guardrail", usage: ZERO, ...meta };
  }
  if (detectComplaint(lastCustomer)) {
    return { reply: complaintReply(knowledge, channel), intent: "complaint", needsHuman: true, wantsAppointment: false, contact: NO_CONTACT, concernSummary: lastCustomer.slice(0, 300), outcome: "guardrail", usage: ZERO, ...meta };
  }

  if (!provider) {
    return { reply: DISABLED_REPLY, intent: "other", needsHuman: true, wantsAppointment: false, contact: NO_CONTACT, concernSummary: null, outcome: "disabled", usage: ZERO, ...meta };
  }

  const result = await provider.generate(buildSystemPrompt(knowledge, channel, callerNumberKnown), history);
  if (!result.output) {
    return { reply: SAFE_FALLBACK_REPLY, intent: "other", needsHuman: true, wantsAppointment: false, contact: NO_CONTACT, concernSummary: null, outcome: "error", usage: result.usage, ...meta };
  }

  const o = result.output;
  let reply = o.reply.trim().slice(0, 1500);
  let outcome: AssistantResult["outcome"] = "ok";
  let needsHuman = o.needs_human || o.intent === "complaint" || o.intent === "emergency";

  if (containsUnknownPrices(reply, knowledgeText(knowledge))) {
    reply = PRICE_FALLBACK_REPLY;
    outcome = "guardrail";
  } else if (containsBindingCommitment(reply) || !reply) {
    reply = SAFE_FALLBACK_REPLY;
    outcome = "guardrail";
    needsHuman = true;
  }

  return {
    reply,
    intent: o.intent,
    needsHuman,
    wantsAppointment: knowledge.appointmentsEnabled && o.wants_appointment,
    contact: { name: cleanName(o.customer_name), phone: cleanPhone(o.customer_phone), email: cleanEmail(o.customer_email) },
    concernSummary: o.concern_summary.trim().slice(0, 1000) || null,
    outcome,
    usage: result.usage,
    ...meta,
  };
}
