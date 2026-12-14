/**
 * Kontaktdaten vor dem KI-Aufruf entfernen.
 *
 * E-Mail-Adressen, Telefonnummern und IBANs im Mailtext werden durch nummerierte Platzhalter ersetzt
 * ([E-Mail 1], [Telefon 2], [IBAN 1]). Die KI sieht die echten Werte nie. Verwendet sie einen Platzhalter
 * im Entwurf, setzt restoreContacts den echten Wert wieder ein, bevor der Betrieb den Entwurf sieht.
 *
 * Reine Funktionen (unit-getestet).
 */

export type RedactionMap = Record<string, string>;

const PATTERNS: { label: string; re: RegExp }[] = [
  { label: "E-Mail", re: /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi },
  // IBAN: Ländercode, zwei Prüfziffern, 11 bis 30 weitere Zeichen, gern in Vierergruppen.
  { label: "IBAN", re: /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g },
  // Telefon: mindestens 6 Ziffern, optional mit +49, Klammern, Schrägstrich, Bindestrich oder Leerzeichen.
  { label: "Telefon", re: /(?<![\w.,])(?:\+\d{1,3}[ ]?)?(?:\(0\)[ ]?)?(?:\(?\d{2,6}\)?[ /-]?)\d{2,}(?:[ -]?\d{2,}){0,4}(?![\w.,]*\d)/g },
];

function digits(s: string) {
  return s.replace(/\D/g, "").length;
}

export function redactContacts(text: string): { text: string; map: RedactionMap } {
  const map: RedactionMap = {};
  const counters: Record<string, number> = {};
  const seen = new Map<string, string>();
  let out = text;
  for (const { label, re } of PATTERNS) {
    out = out.replace(re, (match) => {
      if (match.startsWith("[")) return match;
      // Datumsangaben, Uhrzeiten, Beträge und kurze Zahlen (PLZ, Hausnummer) sind keine Telefonnummern.
      if (label === "Telefon" && (digits(match) < 6 || /^\d{1,2}[./]\d{1,2}[./]\d{2,4}$/.test(match.trim()))) return match;
      const key = `${label}:${match.replace(/\s+/g, "").toLowerCase()}`;
      const existing = seen.get(key);
      if (existing) return existing;
      counters[label] = (counters[label] ?? 0) + 1;
      const placeholder = `[${label} ${counters[label]}]`;
      seen.set(key, placeholder);
      map[placeholder] = match.trim();
      return placeholder;
    });
  }
  return { text: out, map };
}

/** Setzt die echten Werte für Platzhalter ein, die die KI im Entwurf verwendet hat. */
export function restoreContacts(text: string, map: RedactionMap): string {
  return text.replace(/\[(E-Mail|Telefon|IBAN) \d+\]/g, (p) => map[p] ?? p);
}
