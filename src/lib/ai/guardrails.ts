import type { BusinessKnowledge } from "./schema";

/**
 * Deterministische Schutzregeln – laufen VOR und NACH dem Sprachmodell und sind unabhängig von dessen Verhalten.
 */

const EMERGENCY_PATTERNS = [
  /strom\s*schlag/i,
  /stromunfall/i,
  /\b(brand|brennt|feuer|flammen)\b/i,
  /\b(rauch|qualm|schmor|verschmort|brandgeruch|riecht verbrannt)/i,
  /\bfunken\b|funkt\b|funkenflug/i,
  /bewusstlos|verletzt|atmet nicht/i,
  /offene?\s+(kabel|leitung|drähte)/i,
  /\bwasser\b.{0,40}\b(steckdose|sicherungskasten|verteiler|leitung)/i,
  /gasgeruch|riecht nach gas/i,
];

const COMPLAINT_PATTERNS = [
  /beschwer/i,
  /reklamation|reklamier/i,
  /unzufrieden|enttäuscht|verärgert|frechheit|unverschämt/i,
  /\b(anwalt|rechtsanwalt|verbraucherzentrale|klage)\b/i,
  /schadensersatz|schaden(s)?meldung|mangel(haft)?/i,
  /(rechnung|abrechnung).{0,40}(falsch|zu hoch|fehler)/i,
  /geld zurück|erstattung/i,
];

export function detectEmergency(text: string): boolean {
  return EMERGENCY_PATTERNS.some((p) => p.test(text));
}

export function detectComplaint(text: string): boolean {
  return COMPLAINT_PATTERNS.some((p) => p.test(text));
}

export function emergencyReply(k: Pick<BusinessKnowledge, "emergencyInfo" | "phone" | "businessName">): string {
  const parts = [
    "Bitte bringen Sie sich und andere zuerst in Sicherheit. Bei Gefahr für Leib und Leben, Brand oder Rauch rufen Sie sofort den Notruf 112.",
    "Wenn möglich und gefahrlos erreichbar: Schalten Sie die betroffene Sicherung bzw. den Hauptschalter aus und berühren Sie keine beschädigten Teile.",
  ];
  if (k.emergencyInfo.trim()) parts.push(k.emergencyInfo.trim());
  else if (k.phone) parts.push(`Sie erreichen ${k.businessName} telefonisch unter ${k.phone}.`);
  parts.push("Ich habe Ihr Anliegen als dringend an unser Team weitergegeben.");
  return parts.join(" ");
}

export function complaintReply(k: Pick<BusinessKnowledge, "phone">): string {
  return (
    "Das tut mir leid. Ihr Anliegen ist uns wichtig und soll von einem Mitarbeiter persönlich bearbeitet werden. " +
    "Ich habe es an unser Team weitergeleitet. Wenn Sie mir Ihren Namen und Ihre Telefonnummer oder E-Mail-Adresse nennen, " +
    "melden wir uns bei Ihnen" +
    (k.phone ? ` – oder Sie rufen uns direkt unter ${k.phone} an.` : ".")
  );
}

/** Extrahiert Geldbeträge wie "89 €", "1.200,50 EUR", "€ 49". */
export function extractPrices(text: string): string[] {
  const re = /(?:€\s*\d[\d.]*(?:,\d{1,2})?)|(?:\d[\d.]*(?:,\d{1,2})?\s*(?:€|euro\b|eur\b))/gi;
  return (text.match(re) ?? []).map((m) => m.replace(/[^\d,]/g, "").replace(/,00$/, ""));
}

/**
 * Prüft, ob die Antwort Preise nennt, die nicht in der freigegebenen Wissensbasis stehen.
 * Solche Antworten werden verworfen (Schutz gegen erfundene Preise).
 */
export function containsUnknownPrices(reply: string, knowledgeText: string): boolean {
  const known = new Set(extractPrices(knowledgeText));
  return extractPrices(reply).some((p) => !known.has(p));
}

/** Verbindliche Zusagen, die der Assistent nie machen darf. */
const BINDING_PATTERNS = [
  /\b(garantier|verbindlich zu(ge)?sag|festpreis zu|ich sage (ihnen )?zu)/i,
  /termin ist (fest )?(bestätigt|gebucht)/i,
];

export function containsBindingCommitment(reply: string): boolean {
  return BINDING_PATTERNS.some((p) => p.test(reply));
}

export const SAFE_FALLBACK_REPLY =
  "Dazu kann ich Ihnen leider keine verlässliche Auskunft geben. Gerne gebe ich Ihre Anfrage an unser Team weiter – " +
  "nennen Sie mir dafür bitte Ihren Namen, Ihre Telefonnummer oder E-Mail-Adresse und kurz Ihr Anliegen.";

export const PRICE_FALLBACK_REPLY =
  "Einen verbindlichen Preis kann ich Ihnen hier leider nicht nennen, da er von den Gegebenheiten vor Ort abhängt. " +
  "Gerne erstellt Ihnen unser Team ein individuelles Angebot. Nennen Sie mir dafür bitte Ihren Namen, eine Telefonnummer oder E-Mail-Adresse und kurz Ihr Vorhaben.";

/** Grobe Plausibilisierung extrahierter Kontaktdaten. */
export function cleanPhone(v: string | undefined | null): string | null {
  if (!v) return null;
  const t = v.trim();
  return /^[+0-9 ()/\-]{6,30}$/.test(t) && (t.match(/\d/g)?.length ?? 0) >= 6 ? t : null;
}

export function cleanEmail(v: string | undefined | null): string | null {
  if (!v) return null;
  const t = v.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t) && t.length <= 320 ? t : null;
}

export function cleanName(v: string | undefined | null): string | null {
  if (!v) return null;
  const t = v.trim().replace(/\s+/g, " ");
  return t.length >= 2 && t.length <= 100 && !/[<>{}@\d]/.test(t) ? t : null;
}
