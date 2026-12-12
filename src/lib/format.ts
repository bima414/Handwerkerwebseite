export const TIMEZONE = "Europe/Berlin";

const dateFmt = new Intl.DateTimeFormat("de-DE", { timeZone: TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat("de-DE", {
  timeZone: TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const timeFmt = new Intl.DateTimeFormat("de-DE", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" });
const weekdayFmt = new Intl.DateTimeFormat("de-DE", { timeZone: TIMEZONE, weekday: "long", day: "2-digit", month: "long" });
const euroFmt = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

const toDate = (v: string | Date) => (typeof v === "string" ? new Date(v) : v);

export const formatDate = (v: string | Date) => dateFmt.format(toDate(v));
export const formatDateTime = (v: string | Date) => `${dateTimeFmt.format(toDate(v))} Uhr`;
export const formatTime = (v: string | Date) => timeFmt.format(toDate(v));
export const formatWeekday = (v: string | Date) => weekdayFmt.format(toDate(v));
export const formatEuro = (cents: number) => euroFmt.format(cents / 100);

export function formatRelative(v: string | Date, now = new Date()) {
  const diff = (now.getTime() - toDate(v).getTime()) / 1000;
  if (diff < 60) return "gerade eben";
  if (diff < 3600) return `vor ${Math.floor(diff / 60)} Min.`;
  if (diff < 86400) return `vor ${Math.floor(diff / 3600)} Std.`;
  if (diff < 7 * 86400) {
    const d = Math.floor(diff / 86400);
    return d === 1 ? "gestern" : `vor ${d} Tagen`;
  }
  return formatDate(v);
}

export const LEAD_STATUS = {
  new: { label: "Neu", variant: "info" },
  in_progress: { label: "In Bearbeitung", variant: "default" },
  callback_required: { label: "Rückruf erforderlich", variant: "warning" },
  appointment_requested: { label: "Termin angefragt", variant: "warning" },
  appointment_confirmed: { label: "Termin bestätigt", variant: "success" },
  completed: { label: "Abgeschlossen", variant: "success" },
  rejected: { label: "Abgelehnt", variant: "outline" },
} as const;
export type LeadStatus = keyof typeof LEAD_STATUS;
export const LEAD_STATUSES = Object.keys(LEAD_STATUS) as LeadStatus[];

export const SOURCE_LABEL: Record<string, string> = {
  manual: "Manuell",
  widget: "Website-Chat",
  phone: "Telefon",
  whatsapp: "WhatsApp",
  email: "E-Mail",
  import: "Import",
};

export const APPOINTMENT_STATUS = {
  requested: { label: "Angefragt", variant: "warning" },
  confirmed: { label: "Bestätigt", variant: "success" },
  canceled: { label: "Abgesagt", variant: "outline" },
  completed: { label: "Erledigt", variant: "default" },
} as const;

export const CONVERSATION_STATUS = {
  ai_active: { label: "KI aktiv", variant: "info" },
  human_takeover: { label: "Von Team übernommen", variant: "warning" },
  closed: { label: "Geschlossen", variant: "outline" },
} as const;

/** ISO-Zeitpunkt vor n Tagen (für Zeitraumfilter in Abfragen). */
export function daysAgoIso(days: number, now = new Date()) {
  return new Date(now.getTime() - days * 86_400_000).toISOString();
}

export const BUSINESS_STATUS: Record<string, { label: string; variant: "success" | "danger" | "warning" }> = {
  pending: { label: "Wartet auf Freischaltung", variant: "warning" },
  active: { label: "Aktiv", variant: "success" },
  suspended: { label: "Gesperrt", variant: "danger" },
};
