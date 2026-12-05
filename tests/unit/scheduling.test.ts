import { describe, expect, it } from "vitest";
import { computeAvailableSlots, isSlotAvailable, overlaps } from "@/lib/scheduling/availability";
import { easterSunday, getHolidays, holidayName } from "@/lib/scheduling/holidays";
import type { OpeningHours } from "@/lib/scheduling/opening-hours";

const weekdays: OpeningHours = {
  mon: [{ start: "08:00", end: "17:00" }],
  tue: [{ start: "08:00", end: "17:00" }],
  wed: [{ start: "08:00", end: "17:00" }],
  thu: [{ start: "08:00", end: "17:00" }],
  fri: [{ start: "08:00", end: "12:00" }],
  sat: [],
  sun: [],
};

const base = {
  openingHours: weekdays,
  durationMinutes: 60,
  bufferMinutes: 30,
  minNoticeHours: 0,
  horizonDays: 14,
  holidayState: "BY",
  busy: [],
  maxSlots: 500,
  maxPerDay: 100,
};

const berlin = (iso: string) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));

describe("Feiertage", () => {
  it("berechnet Ostern korrekt", () => {
    expect(easterSunday(2026)).toEqual({ month: 4, day: 5 });
    expect(easterSunday(2027)).toEqual({ month: 3, day: 28 });
    expect(easterSunday(2030)).toEqual({ month: 4, day: 21 });
  });

  it("kennt bundesweite und landesspezifische Feiertage", () => {
    expect(holidayName("2026-10-03", "HH")).toBe("Tag der Deutschen Einheit");
    expect(holidayName("2026-04-03", "BE")).toBe("Karfreitag");
    expect(holidayName("2026-01-06", "BY")).toBe("Heilige Drei Könige");
    expect(holidayName("2026-01-06", "BE")).toBeNull();
    expect(holidayName("2026-06-04", "NW")).toBe("Fronleichnam");
    expect(holidayName("2026-06-04", "HH")).toBeNull();
    expect(holidayName("2026-10-31", "NI")).toBe("Reformationstag");
    expect(holidayName("2026-03-08", "BE")).toBe("Internationaler Frauentag");
    expect(holidayName("2026-11-18", "SN")).toBe("Buß- und Bettag");
    expect(getHolidays(2026, "BY").size).toBe(12);
  });
});

describe("Verfügbarkeit", () => {
  // Montag, 2. März 2026, 07:00 Berlin (06:00 UTC)
  const monday = new Date("2026-03-02T06:00:00Z");

  it("liefert Slots nur innerhalb der Arbeitszeiten in Europe/Berlin", () => {
    const slots = computeAvailableSlots({ ...base, now: monday, horizonDays: 0 });
    expect(slots[0].start.toISOString()).toBe("2026-03-02T07:00:00.000Z"); // 08:00 Berlin (MEZ)
    const last = slots[slots.length - 1];
    expect(last.end.toISOString()).toBe("2026-03-02T16:00:00.000Z"); // 17:00 Berlin
  });

  it("berücksichtigt die Sommerzeit", () => {
    const summer = new Date("2026-06-01T04:00:00Z"); // Montag, 06:00 Berlin (MESZ)
    const slots = computeAvailableSlots({ ...base, now: summer, horizonDays: 0 });
    expect(slots[0].start.toISOString()).toBe("2026-06-01T06:00:00.000Z"); // 08:00 MESZ
  });

  it("überspringt Wochenenden und Feiertage", () => {
    // Karfreitag 3.4.2026 bis Ostermontag 6.4.2026
    const thursday = new Date("2026-04-02T18:00:00Z");
    const slots = computeAvailableSlots({ ...base, now: thursday, horizonDays: 5 });
    const days = new Set(slots.map((s) => berlin(s.start.toISOString()).slice(0, 8)));
    expect([...days]).toEqual(["07.04.26"]);
  });

  it("verhindert Überschneidungen inkl. Pufferzeit", () => {
    const busy = [{ start: new Date("2026-03-02T09:00:00Z"), end: new Date("2026-03-02T10:30:00Z") }]; // 10:00–11:30 Berlin
    const slots = computeAvailableSlots({ ...base, now: monday, horizonDays: 0, busy });
    for (const s of slots) expect(overlaps(s.start, s.end, 30, busy)).toBe(false);
    const starts = slots.map((s) => s.start.toISOString());
    expect(starts).toContain("2026-03-02T07:30:00.000Z"); // 08:30–09:30 + 30 Puffer endet um 10:00
    expect(starts).not.toContain("2026-03-02T08:00:00.000Z"); // 09:00–10:00 + Puffer → Konflikt
    expect(starts).toContain("2026-03-02T10:30:00.000Z"); // direkt nach dem belegten Block
  });

  it("respektiert Mindestvorlauf und Horizont", () => {
    const slots = computeAvailableSlots({ ...base, now: monday, minNoticeHours: 24, horizonDays: 2 });
    expect(slots.every((s) => s.start.getTime() >= monday.getTime() + 24 * 3600_000)).toBe(true);
    expect(slots.every((s) => s.start.toISOString() < "2026-03-04T23:00:00.000Z")).toBe(true); // bis Mi., 24:00 Berlin
    expect(slots.length).toBeGreaterThan(0);
  });

  it("begrenzt Vorschläge pro Tag", () => {
    const slots = computeAvailableSlots({ ...base, now: monday, maxPerDay: 2, maxSlots: 6 });
    expect(slots).toHaveLength(6);
    const perDay = new Map<string, number>();
    for (const s of slots) {
      const d = s.start.toISOString().slice(0, 10);
      perDay.set(d, (perDay.get(d) ?? 0) + 1);
    }
    expect(Math.max(...perDay.values())).toBe(2);
  });

  it("validiert einen konkreten Terminwunsch", () => {
    const busy = [{ start: new Date("2026-03-03T07:00:00Z"), end: new Date("2026-03-03T08:30:00Z") }];
    expect(isSlotAvailable({ ...base, now: monday, busy }, new Date("2026-03-03T07:00:00Z"))).toBe(false);
    expect(isSlotAvailable({ ...base, now: monday, busy }, new Date("2026-03-03T09:00:00Z"))).toBe(true);
    expect(isSlotAvailable({ ...base, now: monday, busy }, new Date("2026-03-07T09:00:00Z"))).toBe(false); // Samstag
  });
});
