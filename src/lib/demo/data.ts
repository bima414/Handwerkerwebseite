import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { randomUUID } from "node:crypto";
import { previousMonth } from "@/lib/report/monthly";
import { holidayName } from "@/lib/scheduling/holidays";
import { mondayOf, shiftDate } from "@/lib/scheduling/week";

/**
 * Beispieldaten für den Musterbetrieb (Vorführmodus). Alles ist erfunden und richtet sich nach dem
 * übergebenen Zeitpunkt: neue Anfragen von heute, Termine in dieser und der nächsten Woche, ein voller Vormonat.
 *
 * Telefonnummern stammen aus den Rufnummern, die die Bundesnetzagentur für Medienproduktionen freihält
 * ("Drama Numbers": 030 23125 000 bis 999, 0171 39200 00 bis 99), gehören also niemandem.
 * E-Mail-Adressen gibt es keine, damit nie eine Nachricht an Dritte geht.
 */

const TZ = "Europe/Berlin";
const HOLIDAY_STATE = "NW";

export type DemoSource = "widget" | "phone" | "whatsapp" | "email";
type Role = "customer" | "assistant";

export type DemoData = {
  customers: { id: string; name: string; phone: string; city: string; source: DemoSource; created_at: string }[];
  conversations: { id: string; channel: DemoSource; status: string; customer_id: string; last_message_at: string; created_at: string }[];
  messages: { conversation_id: string; role: Role; content: string; created_at: string }[];
  leads: {
    id: string; customer_id: string; conversation_id: string | null; customer_name: string; phone: string; concern: string;
    preferred_time: string | null; source: DemoSource; status: string; won_value_cents: number | null; created_at: string;
  }[];
  appointments: {
    lead_id: string; customer_id: string; title: string; location: string; starts_at: string; ends_at: string;
    status: "requested" | "confirmed" | "completed"; source: "widget" | "phone" | "whatsapp" | "manual";
  }[];
  notifications: { type: string; title: string; body: string; link: string; read_at: string | null; created_at: string }[];
};

type Recent = {
  minutesAgo: number; name: string; phone: string; source: DemoSource; status: string; concern: string;
  /** Terminwunsch: n-ter freier Nachmittag ab morgen */
  wish?: { slot: number; title: string };
  notify: { type: string; title: string };
  chat: [Role, string][];
};

const RECENT: Recent[] = [
  {
    minutesAgo: 12, name: "Sabine Beispiel", phone: "0171 3920011", source: "widget", status: "appointment_requested",
    concern: "Wallbox (11 kW) in der Garage, Zuleitung vom Zählerschrank etwa 12 Meter.",
    wish: { slot: 0, title: "Wallbox: Vor-Ort-Termin" },
    notify: { type: "appointment_request", title: "Terminwunsch: Sabine Beispiel" },
    chat: [
      ["customer", "Guten Tag, ich hätte gern eine Wallbox in der Garage. Machen Sie das?"],
      ["assistant", "Guten Tag! Ja, Wallboxen installieren wir. Wie weit ist die Garage ungefähr vom Zählerschrank entfernt?"],
      ["customer", "Etwa 12 Meter, das Haus ist von 1998."],
      ["assistant", "Danke. Für ein Angebot schauen wir uns den Zählerschrank vor Ort an. Ich kann Ihnen dafür einen Termin am Nachmittag vorschlagen. Passt Ihnen das?"],
      ["customer", "Ja, der passt."],
      ["assistant", "Ich habe Ihren Terminwunsch weitergegeben. Der Betrieb bestätigt ihn noch."],
    ],
  },
  {
    minutesAgo: 95, name: "Jürgen Probe", phone: "030 23125 214", source: "phone", status: "callback_required",
    concern: "FI-Schalter fliegt seit heute Morgen immer wieder raus, Küche ohne Strom. Bittet um Rückruf.",
    notify: { type: "callback", title: "Rückruf gewünscht: Jürgen Probe" },
    chat: [
      ["assistant", "Guten Tag, hier ist der digitale Assistent vom Musterbetrieb Elektro. Was kann ich für Sie tun?"],
      ["customer", "Bei mir fliegt seit heute früh ständig der FI raus. Die ganze Küche ist ohne Strom."],
      ["assistant", "Das gebe ich sofort weiter. Bitte lassen Sie den Schalter aus. Unter welcher Nummer erreichen wir Sie?"],
      ["customer", "Unter der, von der ich anrufe."],
      ["assistant", "Danke, der Betrieb ruft Sie so bald wie möglich zurück."],
    ],
  },
  {
    minutesAgo: 170, name: "Murat Vorlage", phone: "0171 3920025", source: "whatsapp", status: "new",
    concern: "Drei zusätzliche Steckdosen im Arbeitszimmer, Altbau, Wände verputzt.",
    notify: { type: "new_lead", title: "Neue WhatsApp-Anfrage: Murat Vorlage" },
    chat: [
      ["customer", "Hallo, ich brauche 3 neue Steckdosen im Arbeitszimmer. Altbau. Was kostet das ungefähr?"],
      ["assistant", "Hallo! Einen Preis nennt Ihnen der Betrieb, sobald klar ist, wie die Leitungen liegen. Sind die Wände verputzt oder mit Gipskarton verkleidet?"],
      ["customer", "Verputzt."],
      ["assistant", "Danke, ich habe alles notiert. Der Betrieb meldet sich bei Ihnen."],
    ],
  },
  {
    minutesAgo: 260, name: "Hausverwaltung Musterhof", phone: "030 23125 340", source: "email", status: "new",
    concern: "E-Check für 14 Wohnungen, Angebot bis Monatsende erbeten.",
    notify: { type: "new_lead", title: "Neue E-Mail-Anfrage: Hausverwaltung Musterhof" },
    chat: [
      ["customer", "Sehr geehrte Damen und Herren,\n\nwir benötigen für unser Objekt mit 14 Wohnungen einen E-Check. Bitte senden Sie uns ein Angebot bis Monatsende.\n\nMit freundlichen Grüßen\nHausverwaltung Musterhof"],
    ],
  },
  {
    minutesAgo: 1130, name: "Petra Exempel", phone: "0171 3920038", source: "whatsapp", status: "appointment_requested",
    concern: "Deckenlampen in Flur und Bad tauschen, vier Stück, Lampen sind vorhanden.",
    wish: { slot: 1, title: "Vier Deckenlampen tauschen" },
    notify: { type: "appointment_request", title: "Terminwunsch: Petra Exempel" },
    chat: [
      ["customer", "Guten Abend, können Sie mir vier Deckenlampen anschließen? Lampen habe ich schon."],
      ["assistant", "Guten Abend! Ja, das machen wir. Haben Sie einen Wunschtermin?"],
      ["customer", "Nachmittags wäre gut."],
      ["assistant", "Ich habe einen Nachmittagstermin als Wunsch eingetragen. Der Betrieb bestätigt ihn noch."],
    ],
  },
  {
    minutesAgo: 1290, name: "Dieter Muster", phone: "030 23125 407", source: "phone", status: "in_progress",
    concern: "Neuer Zählerschrank für ein Zweifamilienhaus, Baujahr 1974.",
    notify: { type: "new_lead", title: "Neuer Anruf: Dieter Muster" },
    chat: [
      ["assistant", "Guten Tag, hier ist der digitale Assistent vom Musterbetrieb Elektro. Was kann ich für Sie tun?"],
      ["customer", "Ich brauche einen neuen Zählerschrank. Zweifamilienhaus, Baujahr 74."],
      ["assistant", "Danke, das habe ich notiert. Der Betrieb ruft Sie für die Einzelheiten zurück."],
    ],
  },
];

/** Vormonat: [Tag, Uhrzeit, Name, Kanal, Status, Anliegen, Auftragswert in Euro] */
const LAST_MONTH: [number, string, string, DemoSource, string, string, number?][] = [
  [2, "08:20", "Karin Mustermann", "phone", "completed", "Herd anschließen", 145],
  [2, "19:45", "Olaf Beispiel", "widget", "completed", "Wallbox mit Lastmanagement", 2380],
  [3, "10:05", "Bäckerei Musterkorn", "phone", "completed", "Beleuchtung im Verkaufsraum auf LED", 3150],
  [4, "21:10", "Nadine Probe", "whatsapp", "completed", "Steckdosen auf dem Balkon", 390],
  [5, "12:30", "Praxis Dr. Muster", "email", "completed", "Prüfung ortsveränderlicher Geräte, 62 Stück", 860],
  [7, "15:15", "Helga Vorlage", "widget", "completed", "Rollladenmotoren, drei Fenster", 1240],
  [9, "18:50", "Tim Exempel", "whatsapp", "completed", "Netzwerkdosen in zwei Zimmern", 720],
  [10, "09:40", "Autohaus Musterstadt", "email", "completed", "Zuleitung für neue Hebebühne", 1980],
  [12, "20:30", "Ayse Beispiel", "widget", "completed", "Unterverteilung im Dachgeschoss", 1675],
  [13, "11:25", "Rolf Probe", "phone", "completed", "Klingelanlage erneuern", 480],
  [14, "07:15", "Gisela Muster", "phone", "appointment_confirmed", "Rauchwarnmelder in sechs Räumen"],
  [16, "17:40", "Stefan Vorlage", "widget", "appointment_confirmed", "Küche: neue Stromkreise"],
  [17, "13:05", "Kita Musterzwerge", "email", "appointment_confirmed", "Außenbeleuchtung mit Bewegungsmelder"],
  [18, "22:05", "Lena Exempel", "whatsapp", "appointment_confirmed", "Badlüfter austauschen"],
  [19, "09:10", "Werner Beispiel", "phone", "appointment_confirmed", "Sicherungskasten prüfen"],
  [21, "16:20", "Claudia Probe", "widget", "appointment_confirmed", "Einbaustrahler im Wohnzimmer"],
  [22, "18:15", "Igor Muster", "whatsapp", "appointment_confirmed", "Gartenleitung verlegen"],
  [23, "10:50", "Café Musterblick", "phone", "appointment_confirmed", "Starkstromanschluss für Kaffeemaschine"],
  [24, "14:35", "Monika Vorlage", "email", "in_progress", "Komplettsanierung Elektrik, 90 m²"],
  [25, "20:55", "Paul Exempel", "widget", "in_progress", "Photovoltaik: Anschluss an den Zählerschrank"],
  [26, "11:45", "Renate Beispiel", "phone", "callback_required", "Licht im Treppenhaus flackert"],
  [27, "08:55", "Sven Probe", "whatsapp", "rejected", "Reparatur einer Waschmaschine"],
  [27, "19:20", "Anja Muster", "widget", "rejected", "Auftrag 80 km entfernt"],
  [28, "12:10", "Lars Vorlage", "email", "rejected", "Nur Preisvergleich, kein Auftrag"],
];

const berlin = (date: string, time: string) => fromZonedTime(`${date}T${time}:00`, TZ);

/** Arbeitstage (Montag bis Freitag ohne Feiertage) ab `from`, höchstens `count`. */
function workdays(from: string, count: number): string[] {
  const days: string[] = [];
  for (let d = from; days.length < count; d = shiftDate(d, 1)) {
    const weekday = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !holidayName(d, HOLIDAY_STATE)) days.push(d);
  }
  return days;
}

/** Anfragen zu Bürozeiten fallen auf einen Werktag, sonst schriebe die Praxis am Sonntagmittag. Abends bleibt der Tag. */
function requestDate(month: string, day: number, time: string): string {
  const date = `${month}-${String(day).padStart(2, "0")}`;
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (time < "08:00" || time >= "17:00" || (weekday !== 0 && weekday !== 6)) return date;
  const forward = weekday === 6 ? 2 : 1;
  return shiftDate(date, day + forward <= 28 ? forward : forward - 3);
}

export function buildDemoData(now = new Date()): DemoData {
  const out: DemoData = { customers: [], conversations: [], messages: [], leads: [], appointments: [], notifications: [] };
  const today = formatInTimeZone(now, TZ, "yyyy-MM-dd");
  const wishDays = workdays(shiftDate(today, 1), 2);

  for (const [i, r] of RECENT.entries()) {
    const at = now.getTime() - r.minutesAgo * 60_000;
    const created = new Date(at).toISOString();
    const customer = randomUUID();
    const conversation = randomUUID();
    const lead = randomUUID();
    const starts = r.wish ? berlin(wishDays[r.wish.slot], "13:30") : null;
    // Nachrichten im Abstand von 40 Sekunden, bleiben damit immer in der Vergangenheit.
    const times = r.chat.map((_, n) => new Date(at + n * 40_000).toISOString());
    out.customers.push({ id: customer, name: r.name, phone: r.phone, city: "Musterstadt", source: r.source, created_at: created });
    out.conversations.push({ id: conversation, channel: r.source, status: r.source === "email" ? "human_takeover" : "ai_active", customer_id: customer, last_message_at: times[times.length - 1], created_at: created });
    out.messages.push(...r.chat.map(([role, content], n) => ({ conversation_id: conversation, role, content, created_at: times[n] })));
    out.leads.push({
      id: lead, customer_id: customer, conversation_id: conversation, customer_name: r.name, phone: r.phone, concern: r.concern,
      preferred_time: starts?.toISOString() ?? null, source: r.source, status: r.status, won_value_cents: null, created_at: created,
    });
    if (r.wish && starts) {
      out.appointments.push({
        lead_id: lead, customer_id: customer, title: r.wish.title, location: `Beispielweg ${i + 3}, Musterstadt`,
        starts_at: starts.toISOString(), ends_at: new Date(starts.getTime() + 60 * 60_000).toISOString(),
        status: "requested", source: r.source === "email" ? "manual" : r.source,
      });
    }
    out.notifications.push({
      type: r.notify.type, title: r.notify.title, body: r.concern, link: `/dashboard/anfragen/${lead}`,
      read_at: r.minutesAgo > 600 ? new Date(at + 5 * 60_000).toISOString() : null, created_at: created,
    });
  }

  // Bestätigte Termine: vormittags, verteilt auf diese und die nächste Woche.
  const monday = mondayOf(undefined, TZ, now);
  const nextSaturday = shiftDate(monday, 12);
  const calendar = workdays(monday, 10).filter((d) => d < nextSaturday);
  const slots: [string, string][] = [["08:00", "10:00"], ["10:30", "12:30"]];
  const month = previousMonth(now, TZ);
  let booked = 0;

  for (const [i, [day, time, name, source, status, concern, euro]] of LAST_MONTH.entries()) {
    const created = berlin(requestDate(month, day, time), time).toISOString();
    const customer = randomUUID();
    const lead = randomUUID();
    const phone = i % 2 ? `0171 39200${40 + i}` : `030 23125 ${500 + i}`;
    out.customers.push({ id: customer, name, phone, city: "Musterstadt", source, created_at: created });
    out.leads.push({
      id: lead, customer_id: customer, conversation_id: null, customer_name: name, phone, concern, preferred_time: null,
      source, status, won_value_cents: euro ? euro * 100 : null, created_at: created,
    });
    if (status !== "appointment_confirmed" || !calendar.length) continue;
    const slot = slots[Math.floor(booked / calendar.length)];
    if (!slot) continue;
    const date = calendar[booked % calendar.length];
    const starts = berlin(date, slot[0]);
    const ends = berlin(date, slot[1]);
    out.appointments.push({
      lead_id: lead, customer_id: customer, title: concern, location: `Beispielweg ${20 + i}, Musterstadt`,
      starts_at: starts.toISOString(), ends_at: ends.toISOString(), status: ends < now ? "completed" : "confirmed",
      source: source === "email" ? "manual" : source,
    });
    booked += 1;
  }
  return out;
}

/** Anfrage, die auf Knopfdruck während der Vorführung eingeht (Reihenfolge wechselt, damit nicht zweimal dieselbe kommt). */
export const LIVE_LEADS: { name: string; phone: string; source: DemoSource; concern: string; reply: string }[] = [
  { name: "Thomas Neumuster", phone: "0171 3920071", source: "whatsapp", concern: "Durchlauferhitzer im Bad ist ausgefallen, kein warmes Wasser.", reply: "Danke, ich habe alles notiert. Der Betrieb meldet sich so bald wie möglich." },
  { name: "Birgit Neuprobe", phone: "030 23125 771", source: "phone", concern: "Außensteckdose an der Terrasse, möglichst noch diesen Monat.", reply: "Danke, der Betrieb ruft Sie zurück." },
  { name: "Emre Neuvorlage", phone: "0171 3920083", source: "widget", concern: "Angebot für Smart-Home-Lichtsteuerung in vier Räumen.", reply: "Danke für Ihre Anfrage. Der Betrieb meldet sich bei Ihnen." },
];
