/**
 * Erkennt beim manuellen Eintragen, ob für denselben Kunden schon ein offener Termin besteht.
 * Reine Funktion ohne Datenbank, damit sie ohne Server testbar ist.
 */

export type OpenAppointment = {
  id: string;
  title: string;
  starts_at: string;
  status: string;
  lead_id: string | null;
  customer_name: string | null;
};

const norm = (v: string | null | undefined) => (v ?? "").toLocaleLowerCase("de-DE").replace(/\s+/g, " ").trim();

/** Der Teil vor dem Doppelpunkt: Aus einer Anfrage vorbelegte Titel lauten "Kundenname: Anliegen". */
const namePart = (title: string) => norm(title.split(":")[0]);

/**
 * Liefert den frühesten offenen Termin, der zum neuen Eintrag passt: gleiche Anfrage, oder der Titel
 * nennt denselben Kunden bzw. ist derselbe Titel. Nur angefragte und bestätigte Termine zählen.
 */
export function findReplaceCandidate(open: OpenAppointment[], entry: { title: string; leadId: string | null }): OpenAppointment | null {
  const title = norm(entry.title);
  const name = namePart(entry.title);
  const matches = open.filter((a) => {
    if (a.status !== "requested" && a.status !== "confirmed") return false;
    if (entry.leadId && a.lead_id === entry.leadId) return true;
    if (!name) return false;
    const customer = norm(a.customer_name);
    return norm(a.title) === title || namePart(a.title) === name || (customer !== "" && (customer === name || customer === title));
  });
  matches.sort((x, y) => x.starts_at.localeCompare(y.starts_at));
  return matches[0] ?? null;
}
