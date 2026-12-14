/**
 * Servereinstellungen bekannter Mail-Anbieter. Der Betrieb wählt den Anbieter und gibt nur Adresse und
 * Passwort ein. Bei "Anderer Anbieter" trägt er die Server selbst ein (stehen in der Hilfe seines Anbieters).
 *
 * Microsoft 365 und Outlook.com fehlen bewusst: Microsoft lässt IMAP und SMTP mit Passwort nicht mehr zu.
 * Dafür ist eine eigene Anmeldung über Microsoft (OAuth) nötig, siehe POSTFACH.md.
 */

export type MailPreset = {
  id: string;
  label: string;
  imapHost: string;
  imapPort: 993 | 143;
  smtpHost: string;
  smtpPort: 465 | 587;
  hint?: string;
};

export const MAIL_PRESETS: MailPreset[] = [
  { id: "ionos", label: "IONOS (1&1)", imapHost: "imap.ionos.de", imapPort: 993, smtpHost: "smtp.ionos.de", smtpPort: 465 },
  { id: "strato", label: "Strato", imapHost: "imap.strato.de", imapPort: 993, smtpHost: "smtp.strato.de", smtpPort: 465 },
  {
    id: "telekom",
    label: "Telekom (T-Online)",
    imapHost: "secureimap.t-online.de",
    imapPort: 993,
    smtpHost: "securesmtp.t-online.de",
    smtpPort: 465,
    hint: "Die Telekom verlangt ein eigenes E-Mail-Passwort (im Telekom-Kundencenter unter E-Mail-Passwort anlegen), nicht das Passwort für das Kundencenter.",
  },
  { id: "gmx", label: "GMX", imapHost: "imap.gmx.net", imapPort: 993, smtpHost: "mail.gmx.net", smtpPort: 465, hint: "Bei GMX muss in den Einstellungen unter POP3/IMAP-Abruf der Zugriff per IMAP erlaubt sein." },
  { id: "webde", label: "WEB.DE", imapHost: "imap.web.de", imapPort: 993, smtpHost: "smtp.web.de", smtpPort: 465, hint: "Bei WEB.DE muss in den Einstellungen unter POP3/IMAP-Abruf der Zugriff per IMAP erlaubt sein." },
  {
    id: "gmail",
    label: "Gmail / Google Workspace",
    imapHost: "imap.gmail.com",
    imapPort: 993,
    smtpHost: "smtp.gmail.com",
    smtpPort: 465,
    hint: "Google verlangt ein App-Passwort: Im Google-Konto die Bestätigung in zwei Schritten einschalten, dann unter myaccount.google.com/apppasswords ein App-Passwort erzeugen und hier eintragen.",
  },
];

export function presetById(id: string) {
  return MAIL_PRESETS.find((p) => p.id === id) ?? null;
}
