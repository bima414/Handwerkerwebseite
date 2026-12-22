import { describe, expect, it } from "vitest";
import { buildDemoData, LIVE_LEADS } from "@/lib/demo/data";
import { DEMO_NAV_ITEMS } from "@/components/dashboard/nav-items";
import { holidayName } from "@/lib/scheduling/holidays";
import { buildMonthlyReport, headlineAllChannels, previousMonth } from "@/lib/report/monthly";
import { formatInTimeZone } from "date-fns-tz";

// Wochentage, Monats- und Jahreswechsel, Feiertagswochen, Sommerzeit
const DATES = ["2026-12-22T14:00:00Z", "2027-01-01T08:00:00Z", "2027-03-01T00:30:00Z", "2027-03-28T10:00:00Z", "2026-12-27T20:00:00Z", "2027-05-14T16:00:00Z"].map((d) => new Date(d));
const DRAMA = /^(030 23125 \d{3}|0171 39200\d{2})$/;

describe.each(DATES)("Beispieldaten am %s", (now) => {
  const d = buildDemoData(now);

  it("nur freigehaltene Telefonnummern, alle Verweise zeigen auf vorhandene Einträge", () => {
    for (const x of [...d.customers, ...d.leads, ...LIVE_LEADS]) expect(x.phone).toMatch(DRAMA);
    const customers = new Set(d.customers.map((c) => c.id));
    const leads = new Set(d.leads.map((l) => l.id));
    for (const l of d.leads) expect(customers.has(l.customer_id)).toBe(true);
    for (const a of d.appointments) expect(leads.has(a.lead_id)).toBe(true);
    for (const n of d.notifications) expect(leads.has(n.link.split("/").pop()!)).toBe(true);
    expect(JSON.stringify(d)).not.toContain("@");
  });

  it("nichts liegt in der Zukunft außer Terminen, alle vier Kanäle kommen vor", () => {
    for (const x of [...d.leads, ...d.messages, ...d.notifications]) expect(new Date(x.created_at) <= now).toBe(true);
    expect(new Set(d.leads.slice(0, 6).map((l) => l.source))).toEqual(new Set(["widget", "phone", "whatsapp", "email"]));
  });

  it("Termine überschneiden sich nicht, liegen nie am Wochenende oder Feiertag, Wünsche in der Zukunft", () => {
    const sorted = [...d.appointments].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    expect(sorted.length).toBeGreaterThanOrEqual(8);
    for (const [i, a] of sorted.entries()) {
      if (i) expect(sorted[i - 1].ends_at <= a.starts_at).toBe(true);
      expect(Number(formatInTimeZone(a.starts_at, "Europe/Berlin", "i"))).toBeLessThan(6);
      expect(holidayName(formatInTimeZone(a.starts_at, "Europe/Berlin", "yyyy-MM-dd"), "NW")).toBeNull();
      if (a.status === "requested") expect(new Date(a.starts_at) > now).toBe(true);
    }
    expect(sorted.filter((a) => a.status === "requested")).toHaveLength(2);
  });

  it("Der Vormonat ergibt einen vollständigen Bericht", () => {
    const month = previousMonth(now);
    const r = buildMonthlyReport({
      month,
      working: { openingHours: { mon: [{ start: "08:00", end: "17:00" }], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }, holidayState: "NW", timezone: "Europe/Berlin", timeOff: [] },
      conversations: [],
      leads: d.leads
        .filter((l) => formatInTimeZone(l.created_at, "Europe/Berlin", "yyyy-MM") === month)
        .map((l) => ({ created_at: l.created_at, source: l.source, has_appointment: false, is_won: l.won_value_cents !== null, revenue_cents: l.won_value_cents ?? 0 })),
    });
    expect(Object.values(r.bySource).reduce((s, b) => s + b.leads, 0)).toBe(r.widget.leads + r.other.leads);
    expect(headlineAllChannels(r)).toMatch(/Daraus wurden 10 Aufträge mit 13\.020\s€ Umsatz\.$/);
  });
});

it("Der Vorführmodus zeigt genau vier Bereiche", () => {
  expect(DEMO_NAV_ITEMS.map((i) => i.label)).toEqual(["Anfragen", "Termine", "Aufs Handy", "Monatsbericht"]);
});
