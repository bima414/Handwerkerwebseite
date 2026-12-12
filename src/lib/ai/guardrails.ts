import { industryRules } from "./industry";
import type { BusinessKnowledge } from "./schema";

/**
 * Deterministische Schutzregeln – laufen VOR und NACH dem Sprachmodell und sind unabhängig von dessen Verhalten.
 */

/*
 * Hinweis zu den Mustern: \b in JavaScript kennt keine Umlaute und kein ß. Wortgrenzen
 * werden deshalb mit NB und NA geschrieben (kein Buchstabe davor bzw. danach).
 * Wörter, die einen Notfall nur enthalten, aber ein normales Verkaufsthema sind
 * (Rauchmelder, Brandschutz, Feuerlöscher), dürfen nicht auslösen.
 */
const NB = "(?<![a-zäöüß])"; // kein Buchstabe davor
const NA = "(?![a-zäöüß])"; // kein Buchstabe danach
const ELECTRIC =
  "(steckdose|stecker|schalter|sicherung|verteiler|zählerschrank|kabel|(?<!wasser|abwasser|heizungs|gas|zu|ab)leitung|lampe|leuchte|elektrik)";

const EMERGENCY_PATTERNS = [
  /strom\s*schlag|stromunfall|elektrisiert/i,
  // "Brand", "Feuer", "Flammen" nur als eigenes Wort, nicht in "Brandschutz", "Feuerlöscher", "Feuer-Rauchwarnmelder".
  new RegExp(`${NB}(brand|brennt|brennen|feuer|flammen)${NA}(?!-)`, "i"),
  // Rauch/Qualm als Ereignis, aber nicht Rauchmelder, Rauchwarnmelder, Rauchabzug, Rauchverbot, Raucher.
  new RegExp(`${NB}(rauch|qualm)(?!(warn)?melder|abzug|verbot|frei|er)`, "i"),
  /schmor|verschmort|brandgeruch|riecht verbrannt|verbrannt riecht|geruch nach verbrannt/i,
  /\bfunken\b|funkenflug|sprüht funken/i,
  /bewusstlos|atmet nicht|(?<![a-zäöüß])(ist|wurde|sich) verletzt|verletzte/i,
  // Wasser an oder in der Elektrik, in beiden Reihenfolgen. "Wasserkocher" zählt nicht (Wortgrenze).
  new RegExp(`${NB}wasser${NA}.{0,60}(in|an|aus|hinter|im|am|unter|neben|über|bei|auf|bis|zum|zur|vom|ins)${NA}.{0,15}${ELECTRIC}`, "i"),
  new RegExp(`${ELECTRIC}.{0,40}(${NB}nass|${NB}feucht|unter wasser|wasser (drin|drauf|reingelaufen|eingedrungen|gelaufen))`, "i"),
  // Heiße, glühende oder geschmolzene Teile an der Elektrik.
  new RegExp(`${ELECTRIC}.{0,30}((ist|wird|sind|werden|wurde)${NA}.{0,15}(heiß|heiss|glühend)|glüht|schmilzt|geschmolzen|knistert|brutzelt)`, "i"),
  /gasgeruch|riecht.{0,20}nach gas|nach gas riecht|gas(leck| tritt aus| strömt aus)/i,
  /rohrbruch|überschwemm|wasser läuft unkontrolliert/i,
];

const GAS_RE = /gasgeruch|riecht.{0,20}nach gas|nach gas riecht|gas(leck| tritt aus| strömt aus)/i;
const ELECTRIC_HAZARD_RE = new RegExp(`strom\\s*schlag|stromunfall|elektrisiert|funken|${ELECTRIC}`, "i");

const COMPLAINT_PATTERNS = [
  /beschwerde|beschweren|beschwert/i,
  /reklamation|reklamier/i,
  /unzufrieden|enttäuscht|verärgert|frechheit|unverschämt/i,
  /\b(anwalt|rechtsanwalt|verbraucherzentrale|klage)\b/i,
  /schadensersatz|schaden(s)?meldung/i,
  // "Mangel"/"Mängel" nur als eigenes Wort, nicht in "Fachkräftemangel".
  new RegExp(`${NB}(mangel|mängel|mangelhaft)${NA}`, "i"),
  /(rechnung|abrechnung).{0,40}(falsch|zu hoch|fehler)/i,
  // "Erstattung" nur als eigenes Wort, nicht "Kostenerstattung" (z. B. KfW-Förderung).
  new RegExp(`geld zurück|${NB}erstattung${NA}|zurückerstatt`, "i"),
];

export function detectEmergency(text: string): boolean {
  return EMERGENCY_PATTERNS.some((p) => p.test(text));
}

export function detectComplaint(text: string): boolean {
  return COMPLAINT_PATTERNS.some((p) => p.test(text));
}

export function emergencyReply(
  k: Pick<BusinessKnowledge, "emergencyInfo" | "phone" | "businessName" | "industry">,
  customerText = "",
  channel: "widget" | "phone" | "whatsapp" = "widget",
): string {
  const parts = ["Bitte bringen Sie sich und andere zuerst in Sicherheit. Bei Gefahr für Leib und Leben, Brand oder Rauch rufen Sie sofort den Notruf 112."];
  if (GAS_RE.test(customerText)) {
    parts.push(
      "Bei Gasgeruch: keine Lichtschalter, Klingeln oder Telefone im Haus benutzen, kein offenes Feuer, Fenster öffnen, das Haus verlassen und von draußen den Notruf oder den Notdienst Ihres Gasversorgers anrufen.",
    );
  } else if (k.industry === "elektro" || ELECTRIC_HAZARD_RE.test(customerText)) {
    parts.push("Wenn möglich und gefahrlos erreichbar: Schalten Sie die betroffene Sicherung bzw. den Hauptschalter aus und berühren Sie keine beschädigten Teile.");
  } else {
    parts.push(industryRules(k.industry).emergencyStep);
  }
  if (k.emergencyInfo.trim()) parts.push(k.emergencyInfo.trim());
  // Am Telefon hat der Anrufer genau diese Nummer gerade gewählt und wurde umgeleitet: nicht erneut nennen.
  else if (k.phone && channel !== "phone") parts.push(`Sie erreichen ${k.businessName} telefonisch unter ${k.phone}.`);
  parts.push("Ich habe Ihr Anliegen als dringend an unser Team weitergegeben.");
  return parts.join(" ");
}

export function complaintReply(k: Pick<BusinessKnowledge, "phone">, channel: "widget" | "phone" | "whatsapp" = "widget"): string {
  if (channel === "phone") {
    return "Das tut mir leid. Ihr Anliegen soll ein Mitarbeiter persönlich bearbeiten. Ich habe es an das Team weitergegeben, es ruft Sie zurück. Wie ist Ihr Name?";
  }
  if (channel === "whatsapp") {
    return (
      "Das tut mir leid. Ihr Anliegen soll ein Mitarbeiter persönlich bearbeiten. Ich habe es an das Team weitergegeben, " +
      "es meldet sich bei Ihnen. Wie ist Ihr Name?" +
      (k.phone ? ` Sie können uns auch direkt unter ${k.phone} anrufen.` : "")
    );
  }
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
