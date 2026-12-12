import { describe, expect, it } from "vitest";
import { hourRange, mondayOf, nowRow, openBands, placeInWeek, shiftDate, weekDays } from "@/lib/scheduling/week";
import type { OpeningHours } from "@/lib/scheduling/opening-hours";

const TZ = "Europe/Berlin";
const day = [{ start: "08:00", end: "17:00" }];
const opening: OpeningHours = { mon: day, tue: day, wed: day, thu: day, fri: [{ start: "08:00", end: "12:00" }], sat: [], sun: [] };

describe("Wochenansicht", () => {
  it("findet den Montag, auch am Sonntag und bei ungültiger Eingabe", () => {
    expect(mondayOf("2026-12-13", TZ)).toBe("2026-12-07"); // Sonntag
    expect(mondayOf("2026-12-07", TZ)).toBe("2026-12-07");
    expect(mondayOf("2026-12-09", TZ)).toBe("2026-12-07");
    expect(mondayOf("kaputt", TZ, new Date("2026-12-12T10:00:00Z"))).toBe("2026-12-07");
    expect(mondayOf("2026-13-45", TZ, new Date("2026-12-12T10:00:00Z"))).toBe("2026-12-07");
    expect(shiftDate("2026-12-28", 7)).toBe("2027-01-04");
  });

  it("rechnet Tage in deutscher Zeit, auch in der Woche der Zeitumstellung", () => {
    const days = weekDays("2027-03-22", TZ); // Umstellung So 28.03.2027
    expect(days).toHaveLength(7);
    expect(days[0].start.toISOString()).toBe("2027-03-21T23:00:00.000Z");
    expect(days[6].end.toISOString()).toBe("2027-03-28T22:00:00.000Z");
    expect(days[6].end.getTime() - days[6].start.getTime()).toBe(23 * 3600_000);
  });

  it("zeigt mindestens 7 bis 18 Uhr und erweitert für frühe oder späte Termine", () => {
    expect(hourRange(opening, [], TZ)).toEqual({ from: 7, to: 18 });
    const early = { start: new Date("2026-12-08T05:30:00Z"), end: new Date("2026-12-08T06:30:00Z") }; // 6:30 Berlin
    const late = { start: new Date("2026-12-08T18:00:00Z"), end: new Date("2026-12-08T19:15:00Z") }; // bis 20:15
    expect(hourRange(opening, [early, late], TZ)).toEqual({ from: 6, to: 21 });
  });

  it("platziert Termine am richtigen Tag und setzt Überschneidungen nebeneinander", () => {
    const days = weekDays("2026-12-07", TZ);
    const range = { from: 8, to: 18 };
    const a = { id: "a", start: new Date("2026-12-08T08:00:00Z"), end: new Date("2026-12-08T09:00:00Z") }; // Di 9-10
    const b = { id: "b", start: new Date("2026-12-08T08:30:00Z"), end: new Date("2026-12-08T09:30:00Z") }; // Di 9:30-10:30
    const c = { id: "c", start: new Date("2026-12-08T12:00:00Z"), end: new Date("2026-12-08T13:00:00Z") }; // Di 13-14
    const placed = placeInWeek([a, b, c], days, range);
    const byId = Object.fromEntries(placed.map((p) => [p.id, p]));
    expect(byId.a.day).toBe(1);
    expect(byId.a).toMatchObject({ rowStart: 5, rowEnd: 9 }); // 9:00 bis 10:00 bei Beginn 8 Uhr
    expect(byId.b).toMatchObject({ rowStart: 7, rowEnd: 11 });
    expect([byId.a.column, byId.b.column]).toEqual([0, 1]);
    expect(byId.a.columns).toBe(2);
    expect(byId.c).toMatchObject({ column: 0, columns: 1 });
  });

  it("zeigt eine mehrtägige Abwesenheit an jedem Tag", () => {
    const days = weekDays("2026-12-07", TZ);
    const off = { id: "u", start: new Date("2026-12-08T23:00:00Z"), end: new Date("2026-12-10T23:00:00Z") }; // Mi und Do
    const placed = placeInWeek([off], days, { from: 7, to: 18 });
    expect(placed.map((p) => p.day)).toEqual([2, 3]);
    expect(placed.every((p) => p.rowStart === 1 && p.rowEnd === 45)).toBe(true); // 7 bis 18 Uhr = 44 Zeilen
  });

  it("begrenzt nebeneinanderliegende Einträge auf vier Spalten", () => {
    const days = weekDays("2026-12-07", TZ);
    const same = Array.from({ length: 6 }, (_, i) => ({ id: String(i), start: new Date("2026-12-08T09:00:00Z"), end: new Date("2026-12-08T10:00:00Z") }));
    const placed = placeInWeek(same, days, { from: 7, to: 18 });
    expect(placed.every((p) => p.columns === 4 && p.column < 4)).toBe(true);
  });

  it("markiert die aktuelle Uhrzeit nur innerhalb des sichtbaren Bereichs", () => {
    expect(nowRow(new Date("2026-12-08T09:20:00Z"), TZ, { from: 7, to: 18 })).toBe(14); // 10:20 Berlin
    expect(nowRow(new Date("2026-12-08T22:00:00Z"), TZ, { from: 7, to: 18 })).toBeNull();
  });

  it("lässt Einträge außerhalb der Woche weg", () => {
    const days = weekDays("2026-12-07", TZ);
    const next = { start: new Date("2026-12-14T09:00:00Z"), end: new Date("2026-12-14T10:00:00Z") };
    expect(placeInWeek([next], days, { from: 7, to: 18 })).toEqual([]);
  });

  it("hinterlegt die Arbeitszeiten je Tag", () => {
    expect(openBands(opening, 0, { from: 7, to: 18 })).toEqual([{ rowStart: 5, rowEnd: 41 }]); // 8 bis 17 Uhr
    expect(openBands(opening, 6, { from: 7, to: 18 })).toEqual([]);
  });
});
