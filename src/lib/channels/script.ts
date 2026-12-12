import { cleanName } from "@/lib/ai/guardrails";

/**
 * Feste Texte und der Ablauf ohne Sprachmodell (KI ausgeschaltet oder Zeitüberschreitung).
 * Dann arbeitet der Kanal wie ein Anrufbeantworter mit Rückfragen: Anliegen, Name, ggf. Rückrufnummer.
 */

export type ChannelKind = "phone" | "whatsapp";

export function greeting(p: { channel: ChannelKind; businessName: string; assistantName: string; aiActive: boolean; privacyUrl: string | null }): string {
  const who = p.aiActive
    ? `Hier ist ${p.assistantName}, der digitale Assistent von ${p.businessName}. Ich bin eine künstliche Intelligenz und nehme Ihr Anliegen für das Team auf.`
    : `Hier ist der automatische Assistent von ${p.businessName}. Ich nehme Ihr Anliegen für das Team auf.`;
  if (p.channel === "phone") {
    return `Guten Tag. Das Team von ${p.businessName} ist gerade nicht erreichbar. ${who} Ihre Angaben werden gespeichert, damit wir Sie zurückrufen können. Worum geht es?`;
  }
  const privacy = p.privacyUrl ? ` Hinweise zum Datenschutz: ${p.privacyUrl}` : "";
  return `Guten Tag! ${who} Ihre Nachrichten werden gespeichert, damit sich das Team bei Ihnen melden kann.${privacy}`;
}

/** Holt den Namen aus Antworten wie "Ich heiße Max Müller" oder "Müller, Max". */
export function extractName(text: string): string | null {
  const t = text
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/^(ja,?\s*)?(hallo,?\s*)?/i, "")
    .replace(/^(mein name ist|ich heiße|ich heisse|ich bin|hier ist|hier spricht|name:?)\s+/i, "")
    .replace(/^(der|die)\s+/i, "")
    .trim();
  if (t.split(/\s+/).length > 5) return null;
  return cleanName(t);
}

/** Nimmt eine gesprochene oder geschriebene Rückrufnummer an, wenn sie genug Ziffern hat. */
export function extractPhone(text: string): string | null {
  const digits = text.replace(/[^\d+]/g, "");
  const count = digits.replace(/\D/g, "").length;
  return count >= 6 && count <= 20 ? digits : null;
}

export type ScriptStep = { reply: string; end: boolean };

/**
 * Nächster Schritt ohne KI. customerTurns = Anzahl der Kundennachrichten einschließlich der aktuellen.
 * Telefon: 1. Anliegen → nach dem Namen fragen. 2. Name → Rückrufnummer erfragen, wenn unterdrückt, sonst verabschieden.
 */
export function scriptedStep(channel: ChannelKind, customerTurns: number, callerNumberKnown: boolean): ScriptStep {
  if (channel === "phone") {
    if (customerTurns <= 1) return { reply: "Vielen Dank. Wie ist Ihr Name?", end: false };
    if (customerTurns === 2 && !callerNumberKnown) return { reply: "Danke. Unter welcher Telefonnummer können wir Sie zurückrufen?", end: false };
    return {
      reply: callerNumberKnown
        ? "Vielen Dank. Wir rufen Sie unter der Nummer zurück, von der Sie anrufen. Auf Wiederhören."
        : "Vielen Dank. Das Team ruft Sie zurück. Auf Wiederhören.",
      end: true,
    };
  }
  if (customerTurns <= 1) return { reply: "Vielen Dank für Ihre Nachricht. Wie ist Ihr Name, und in welchem Ort soll die Arbeit gemacht werden?", end: false };
  if (customerTurns === 2) return { reply: "Danke! Ihr Anliegen liegt jetzt beim Team. Wir melden uns hier oder telefonisch bei Ihnen.", end: true };
  return { reply: "Danke, wir haben Ihre Nachricht an das Team weitergegeben.", end: true };
}

export const PHONE_HOLD = "Einen Moment bitte.";
export const PHONE_SILENCE_REPLY = "Ich habe Sie leider nicht verstanden. Bitte sagen Sie mir kurz, worum es geht.";
export const PHONE_GOODBYE = "Vielen Dank für Ihren Anruf. Auf Wiederhören.";
export const PHONE_UNAVAILABLE = "Diese Rufnummer ist derzeit nicht erreichbar. Bitte versuchen Sie es später noch einmal.";
export const PHONE_BUSY = "Leider sind gerade sehr viele Anrufe eingegangen. Bitte versuchen Sie es später noch einmal. Auf Wiederhören.";
export const WHATSAPP_NON_TEXT_REPLY = "Danke! Bitte schreiben Sie uns Ihr Anliegen kurz als Text. Bilder und Sprachnachrichten kann ich hier noch nicht lesen.";
export const PHONE_HUMAN_REPLY = "Ihr Anliegen liegt bereits beim Team. Wir melden uns bei Ihnen. Auf Wiederhören.";
/** Höchstzahl an Gesprächsrunden pro Anruf (Kostenschutz). */
export const PHONE_MAX_TURNS = 8;
