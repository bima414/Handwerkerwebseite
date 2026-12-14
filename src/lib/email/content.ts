/**
 * Reine Hilfsfunktionen für E-Mail-Inhalte (ohne Netzwerk, ohne Geheimnisse), damit sie
 * ohne Server-Kontext testbar sind.
 */

export type EmailMessage = {
  to: { email: string; name?: string };
  /** Anzeigename des Absenders, z. B. der Name des Betriebs. Adresse kommt immer aus EMAIL_FROM. */
  fromName?: string;
  replyTo?: string;
  subject: string;
  text: string;
};

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

export function isValidEmail(value: string | null | undefined): value is string {
  return typeof value === "string" && value.length <= 320 && EMAIL_RE.test(value);
}

/** Entfernt Zeilenumbrüche und Steuerzeichen aus Kopfzeilen (Betreff, Absendername). */
export function headerSafe(value: string, max = 200) {
  return value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Einfache HTML-Fassung des Textes: Absätze, Links klickbar, alles andere escaped. */
export function textToHtml(text: string) {
  const linkify = (line: string) =>
    escapeHtml(line).replace(/https?:\/\/[^\s<>"]+/g, (url) => `<a href="${url}">${url}</a>`);
  const body = text
    .split(/\n{2,}/)
    .map((p) => `<p>${p.split("\n").map(linkify).join("<br>")}</p>`)
    .join("\n");
  return `<!DOCTYPE html><html lang="de"><body style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2937">\n${body}\n</body></html>`;
}

/** Inhalt einer Benachrichtigungs-Mail an den Betrieb. */
export function notificationEmailContent(params: { title: string; body: string; link: string | null; appUrl: string }) {
  const url = params.link
    ? params.link.startsWith("/") ? `${params.appUrl}${params.link}` : null
    : `${params.appUrl}/dashboard/nachrichten?tab=notifications`;
  const lines = [params.title, ""];
  if (params.body.trim()) lines.push(params.body.trim(), "");
  if (url) lines.push("Im Dashboard ansehen:", url, "");
  lines.push(
    "--",
    "Diese Nachricht wurde automatisch von HandwerkAI versendet.",
    `E-Mail-Benachrichtigungen abschalten: ${params.appUrl}/dashboard/einstellungen`,
  );
  return { subject: headerSafe(`HandwerkAI: ${params.title}`), text: lines.join("\n") };
}

/**
 * Eingangsbestätigung an den Endkunden nach einer Anfrage im Chatwidget.
 * Enthält bewusst keine Eingaben des Absenders (Name, Anliegen): Sonst ließe sich das Formular nutzen,
 * um beliebige Texte unter dem Namen des Betriebs an fremde Adressen zu schicken.
 */
export function leadConfirmationEmailContent(p: { businessName: string; phone: string | null; website: string | null; privacyUrl: string | null }) {
  const name = headerSafe(p.businessName, 120);
  const lines = [
    "Guten Tag,",
    "",
    `vielen Dank für Ihre Anfrage. ${name} hat sie erhalten und meldet sich bei Ihnen.`,
    "",
  ];
  if (p.phone) lines.push(`In dringenden Fällen erreichen Sie uns telefonisch unter ${p.phone}.`, "");
  lines.push("Mit freundlichen Grüßen", name, "", "--");
  lines.push(
    p.website
      ? `Diese E-Mail wurde automatisch versendet, weil Ihre Adresse im Chat auf ${p.website} angegeben wurde. Wenn Sie keine Anfrage gestellt haben, können Sie diese Nachricht ignorieren.`
      : "Diese E-Mail wurde automatisch versendet, weil Ihre Adresse im Chat angegeben wurde. Wenn Sie keine Anfrage gestellt haben, können Sie diese Nachricht ignorieren.",
  );
  if (p.privacyUrl) lines.push(`Datenschutzhinweise: ${p.privacyUrl}`);
  return { subject: headerSafe(`Ihre Anfrage bei ${name} ist eingegangen`), text: lines.join("\n") };
}

const appointmentFmt = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "Mittwoch, 16.12.2026 um 13:00 Uhr" in deutscher Zeit, unabhängig von der Zeitzone des Servers. */
export function formatAppointmentTime(value: string | Date) {
  const parts = Object.fromEntries(appointmentFmt.formatToParts(typeof value === "string" ? new Date(value) : value).map((p) => [p.type, p.value]));
  return `${parts.weekday}, ${parts.day}.${parts.month}.${parts.year} um ${parts.hour}:${parts.minute} Uhr`;
}

/** Kurzer Hinweis für den Kunden, dass sein Termin auf einen neuen Zeitpunkt gelegt wurde. */
export function appointmentMovedText(p: { businessName: string; previous: string | Date; next: string | Date }) {
  return `Ihr Termin bei ${headerSafe(p.businessName, 120)} wurde verschoben: von ${formatAppointmentTime(p.previous)} auf ${formatAppointmentTime(p.next)}.`;
}

/**
 * E-Mail an den Endkunden nach einer Terminverschiebung. Enthält nur Name und Telefon des Betriebs und
 * die beiden Zeitpunkte, keine Freitexte aus Anfrage oder Termin.
 */
export function appointmentMovedEmailContent(p: { businessName: string; previous: string | Date; next: string | Date; phone: string | null; privacyUrl: string | null }) {
  const name = headerSafe(p.businessName, 120);
  const lines = [
    "Guten Tag,",
    "",
    appointmentMovedText(p),
    "",
    `Neuer Termin: ${formatAppointmentTime(p.next)}`,
    `Bisher: ${formatAppointmentTime(p.previous)}`,
    "",
  ];
  lines.push(
    p.phone
      ? `Passt der neue Termin nicht? Dann antworten Sie auf diese E-Mail oder rufen Sie uns an: ${p.phone}`
      : "Passt der neue Termin nicht? Dann antworten Sie bitte auf diese E-Mail.",
    "",
    "Mit freundlichen Grüßen",
    name,
    "",
    "--",
    "Diese E-Mail wurde automatisch versendet, weil Sie bei uns einen Termin angefragt haben.",
  );
  if (p.privacyUrl) lines.push(`Datenschutzhinweise: ${p.privacyUrl}`);
  return { subject: headerSafe(`Ihr Termin bei ${name} wurde verschoben`), text: lines.join("\n") };
}
