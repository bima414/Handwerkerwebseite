import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { holidayName } from "@/lib/scheduling/holidays";
import { WEEKDAYS, type OpeningHours } from "@/lib/scheduling/opening-hours";

/**
 * Monatsbericht je Betrieb: Was hat der KI-Mitarbeiter in einem Kalendermonat geleistet,
 * vor allem außerhalb der Arbeitszeit, und was ist daraus geworden?
 * Reine Rechenfunktionen ohne Datenbankzugriff (Laden: src/lib/report/load.ts).
 */

/** Monat im Format "YYYY-MM". */
export type MonthKey = string;

export type ConversationRow = { created_at: string; channel: string; ai_replied: boolean };
export type LeadOutcomeRow = {
  created_at: string;
  source: string;
  has_appointment: boolean;
  is_won: boolean;
  revenue_cents: number;
};
export type TimeOff = { starts_at: string; ends_at: string };

export type WorkingTime = {
  openingHours: OpeningHours;
  holidayState: string;
  timezone: string;
  timeOff: TimeOff[];
};

type Bucket = { leads: number; appointments: number; won: number; revenue_cents: number };

export type MonthlyReport = {
  month: MonthKey;
  /** Gespräche im Chatwidget */
  chats: number;
  /** davon außerhalb der Arbeitszeit begonnen */
  chatsAfterHours: number;
  /** davon außerhalb der Arbeitszeit, in denen die KI geantwortet hat */
  chatsAfterHoursAnswered: number;
  /** Anfragen über das Widget */
  widget: Bucket;
  /** Widget-Anfragen außerhalb der Arbeitszeit */
  afterHours: Bucket;
  /** Anfragen aus allen anderen Quellen (Telefon, E-Mail, manuell) zum Vergleich */
  other: Bucket;
  /** Alle Anfragen je Quelle (widget, phone, whatsapp, email, manual) */
  bySource: Record<string, Bucket>;
  /** Anfragen aller Quellen außerhalb der Arbeitszeit */
  afterHoursAllLeads: number;
};

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonthKey(v: unknown): v is MonthKey {
  return typeof v === "string" && MONTH_RE.test(v);
}

/** Vormonat des angegebenen Zeitpunkts in der Zeitzone des Betriebs. */
export function previousMonth(now: Date, timezone = "Europe/Berlin"): MonthKey {
  const [y, m] = formatInTimeZone(now, timezone, "yyyy-MM").split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function currentMonth(now: Date, timezone = "Europe/Berlin"): MonthKey {
  return formatInTimeZone(now, timezone, "yyyy-MM");
}

export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

/** Beginn und Ende (exklusiv) eines Monats als UTC-Zeitpunkte, bezogen auf die Zeitzone des Betriebs. */
export function monthRange(month: MonthKey, timezone = "Europe/Berlin"): { from: Date; to: Date } {
  if (!isMonthKey(month)) throw new Error("Ungültiger Monat");
  return {
    from: fromZonedTime(`${month}-01T00:00:00`, timezone),
    to: fromZonedTime(`${shiftMonth(month, 1)}-01T00:00:00`, timezone),
  };
}

const MONTH_NAMES = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

export function monthLabel(month: MonthKey): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/**
 * Liegt der Zeitpunkt außerhalb der Arbeitszeit? Außerhalb heißt: kein Arbeitszeitfenster an diesem
 * Wochentag, Feiertag im Bundesland des Betriebs oder eingetragene Abwesenheit (Urlaub).
 */
export function isAfterHours(at: Date, w: WorkingTime): boolean {
  const t = at.getTime();
  if (w.timeOff.some((o) => t >= new Date(o.starts_at).getTime() && t < new Date(o.ends_at).getTime())) return true;
  const day = formatInTimeZone(at, w.timezone, "yyyy-MM-dd");
  if (holidayName(day, w.holidayState)) return true;
  // ISO-Wochentag 1 (Montag) bis 7 (Sonntag)
  const weekday = WEEKDAYS[Number(formatInTimeZone(at, w.timezone, "i")) - 1];
  const hhmm = formatInTimeZone(at, w.timezone, "HH:mm");
  return !(w.openingHours[weekday] ?? []).some((i) => hhmm >= i.start && hhmm < i.end);
}

const empty = (): Bucket => ({ leads: 0, appointments: 0, won: 0, revenue_cents: 0 });

function add(b: Bucket, l: LeadOutcomeRow) {
  b.leads += 1;
  if (l.has_appointment) b.appointments += 1;
  if (l.is_won) {
    b.won += 1;
    b.revenue_cents += Number(l.revenue_cents);
  }
}

export function buildMonthlyReport(input: {
  month: MonthKey;
  working: WorkingTime;
  conversations: ConversationRow[];
  leads: LeadOutcomeRow[];
}): MonthlyReport {
  const r: MonthlyReport = {
    month: input.month,
    chats: 0,
    chatsAfterHours: 0,
    chatsAfterHoursAnswered: 0,
    widget: empty(),
    afterHours: empty(),
    other: empty(),
    bySource: {},
    afterHoursAllLeads: 0,
  };
  for (const c of input.conversations) {
    if (c.channel !== "widget") continue;
    r.chats += 1;
    if (isAfterHours(new Date(c.created_at), input.working)) {
      r.chatsAfterHours += 1;
      if (c.ai_replied) r.chatsAfterHoursAnswered += 1;
    }
  }
  for (const l of input.leads) {
    add((r.bySource[l.source] ??= empty()), l);
    if (isAfterHours(new Date(l.created_at), input.working)) r.afterHoursAllLeads += 1;
    if (l.source !== "widget") {
      add(r.other, l);
      continue;
    }
    add(r.widget, l);
    if (isAfterHours(new Date(l.created_at), input.working)) add(r.afterHours, l);
  }
  return r;
}

const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const anfragen = (n: number) => (n === 1 ? "1 Anfrage" : `${n} Anfragen`);
const auftraege = (n: number) => (n === 1 ? "1 Auftrag" : `${n} Aufträge`);

/** Kernaussage in einem Satz, z. B. für die Überschrift und die E-Mail. */
export function headline(r: MonthlyReport): string {
  const name = monthLabel(r.month);
  if (r.widget.leads === 0 && r.chats === 0) return `Im ${name} kamen keine Anfragen über das Chatwidget.`;
  let s = `Im ${name} hat Ihr KI-Mitarbeiter ${anfragen(r.widget.leads)} aufgenommen, ${r.afterHours.leads} davon außerhalb Ihrer Arbeitszeit.`;
  if (r.widget.won > 0) {
    s += ` Daraus wurden ${auftraege(r.widget.won)}`;
    s += r.widget.revenue_cents > 0 ? ` mit ${euro.format(r.widget.revenue_cents / 100)} Umsatz.` : ".";
  }
  return s;
}

/** Summe über alle Quellen. */
export function allChannels(r: MonthlyReport): Bucket {
  const a = r.widget;
  const b = r.other;
  return { leads: a.leads + b.leads, appointments: a.appointments + b.appointments, won: a.won + b.won, revenue_cents: a.revenue_cents + b.revenue_cents };
}

/** Kernaussage über alle Kanäle (Vorführmodus). */
export function headlineAllChannels(r: MonthlyReport): string {
  const total = allChannels(r);
  const name = monthLabel(r.month);
  if (total.leads === 0) return `Im ${name} kamen keine Anfragen.`;
  let s = `Im ${name} ${total.leads === 1 ? "kam" : "kamen"} ${anfragen(total.leads)}, ${r.afterHoursAllLeads} davon außerhalb Ihrer Arbeitszeit.`;
  if (total.won > 0) s += ` Daraus wurden ${auftraege(total.won)}${total.revenue_cents > 0 ? ` mit ${euro.format(total.revenue_cents / 100)} Umsatz` : ""}.`;
  return s;
}

/**
 * Text der Monats-E-Mail an den Inhaber. Enthält nur Zahlen, keine Kundendaten.
 * Versand: sobald der E-Mail-Versand (Scaleway, PR 5) in main ist, über dessen Postausgang.
 */
export function monthlyReportEmail(r: MonthlyReport, businessName: string, appUrl: string): { subject: string; text: string } {
  const lines = [
    `Guten Tag,`,
    ``,
    headline(r),
    ``,
    `Chatwidget im ${monthLabel(r.month)}:`,
    `Gespräche: ${r.chats} (außerhalb der Arbeitszeit: ${r.chatsAfterHours})`,
    `Anfragen: ${r.widget.leads} (außerhalb der Arbeitszeit: ${r.afterHours.leads})`,
    `Mit Termin: ${r.widget.appointments}`,
    `Aufträge: ${r.widget.won}, Umsatz netto ${euro.format(r.widget.revenue_cents / 100)}`,
    `Davon aus Anfragen außerhalb der Arbeitszeit: ${r.afterHours.won} Aufträge, ${euro.format(r.afterHours.revenue_cents / 100)}`,
    ``,
    `Den ganzen Bericht finden Sie im Dashboard: ${appUrl}/dashboard/bericht?monat=${r.month}`,
    ``,
    `Aufträge zählen nur, wenn Sie sie im Dashboard eintragen (Status "Abgeschlossen" oder Auftragswert an der Anfrage).`,
    ``,
    `Ihr HandwerkAI-Team`,
  ];
  return { subject: `${businessName}: Ihr Monatsbericht ${monthLabel(r.month)}`, text: lines.join("\n") };
}
