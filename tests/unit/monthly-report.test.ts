import { describe, expect, it } from "vitest";
import {
  buildMonthlyReport,
  headline,
  isAfterHours,
  monthRange,
  monthlyReportEmail,
  previousMonth,
  shiftMonth,
  type WorkingTime,
} from "@/lib/report/monthly";

const hours = {
  mon: [{ start: "08:00", end: "17:00" }],
  tue: [{ start: "08:00", end: "17:00" }],
  wed: [{ start: "08:00", end: "17:00" }],
  thu: [{ start: "08:00", end: "17:00" }],
  fri: [{ start: "08:00", end: "15:00" }],
  sat: [],
  sun: [],
};
const working: WorkingTime = { openingHours: hours, holidayState: "BY", timezone: "Europe/Berlin", timeOff: [] };

describe("Monatsgrenzen", () => {
  it("rechnet Monatsanfang und -ende in deutscher Zeit (Winter und Sommer)", () => {
    expect(monthRange("2026-11").from.toISOString()).toBe("2026-10-31T23:00:00.000Z");
    expect(monthRange("2026-11").to.toISOString()).toBe("2026-11-30T23:00:00.000Z");
    expect(monthRange("2026-07").from.toISOString()).toBe("2026-06-30T22:00:00.000Z");
    expect(monthRange("2026-12").to.toISOString()).toBe("2026-12-31T23:00:00.000Z");
  });
  it("findet Vormonat und blättert über den Jahreswechsel", () => {
    expect(previousMonth(new Date("2027-01-01T10:00:00Z"))).toBe("2026-12");
    // 31.12. 23:30 UTC ist in Berlin schon der 1. Januar
    expect(previousMonth(new Date("2026-12-31T23:30:00Z"))).toBe("2026-12");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });
  it("lehnt ungültige Monate ab", () => {
    expect(() => monthRange("2026-13")).toThrow();
  });
});

describe("außerhalb der Arbeitszeit", () => {
  it("Werktag tagsüber ist Arbeitszeit, abends nicht", () => {
    // Mittwoch, 11.11.2026, 10:00 Berlin = 09:00 UTC
    expect(isAfterHours(new Date("2026-11-11T09:00:00Z"), working)).toBe(false);
    // 17:00 Berlin ist schon Feierabend (Ende exklusiv)
    expect(isAfterHours(new Date("2026-11-11T16:00:00Z"), working)).toBe(true);
    // Freitag 16:00 Berlin, Freitag endet um 15 Uhr
    expect(isAfterHours(new Date("2026-11-13T15:00:00Z"), working)).toBe(true);
  });
  it("Wochenende, Feiertag und Urlaub zählen als außerhalb", () => {
    expect(isAfterHours(new Date("2026-11-14T10:00:00Z"), working)).toBe(true); // Samstag
    // Allerheiligen in Bayern fällt 2026 auf Sonntag, daher Heilige Drei Könige (Dienstag, 06.01.2026)
    expect(isAfterHours(new Date("2026-01-06T10:00:00Z"), working)).toBe(true);
    expect(isAfterHours(new Date("2026-01-06T10:00:00Z"), { ...working, holidayState: "BE" })).toBe(false);
    const urlaub = { ...working, timeOff: [{ starts_at: "2026-11-09T00:00:00Z", ends_at: "2026-11-12T00:00:00Z" }] };
    expect(isAfterHours(new Date("2026-11-11T09:00:00Z"), urlaub)).toBe(true);
  });
});

describe("Monatsbericht", () => {
  const report = buildMonthlyReport({
    month: "2026-11",
    working,
    conversations: [
      { created_at: "2026-11-11T09:00:00Z", channel: "widget", ai_replied: true }, // Arbeitszeit
      { created_at: "2026-11-11T20:00:00Z", channel: "widget", ai_replied: true }, // abends
      { created_at: "2026-11-14T10:00:00Z", channel: "widget", ai_replied: false }, // Samstag, KI aus
      { created_at: "2026-11-14T11:00:00Z", channel: "internal", ai_replied: false }, // zählt nicht
    ],
    leads: [
      { created_at: "2026-11-11T09:30:00Z", source: "widget", has_appointment: true, is_won: true, revenue_cents: 100_000 },
      { created_at: "2026-11-11T20:10:00Z", source: "widget", has_appointment: true, is_won: true, revenue_cents: 250_000 },
      { created_at: "2026-11-14T10:05:00Z", source: "widget", has_appointment: false, is_won: false, revenue_cents: 0 },
      { created_at: "2026-11-12T08:00:00Z", source: "phone", has_appointment: false, is_won: true, revenue_cents: 50_000 },
    ],
  });

  it("zählt Chats und Anfragen gesamt und außerhalb der Arbeitszeit", () => {
    expect(report.chats).toBe(3);
    expect(report.chatsAfterHours).toBe(2);
    expect(report.chatsAfterHoursAnswered).toBe(1);
    expect(report.widget).toEqual({ leads: 3, appointments: 2, won: 2, revenue_cents: 350_000 });
    expect(report.afterHours).toEqual({ leads: 2, appointments: 1, won: 1, revenue_cents: 250_000 });
    expect(report.other).toEqual({ leads: 1, appointments: 0, won: 1, revenue_cents: 50_000 });
  });

  it("formuliert die Kernaussage", () => {
    expect(headline(report).replace(/\u00a0/g, " ")).toBe(
      "Im November 2026 hat Ihr KI-Mitarbeiter 3 Anfragen aufgenommen, 2 davon außerhalb Ihrer Arbeitszeit. Daraus wurden 2 Aufträge mit 3.500 € Umsatz.",
    );
    const leer = buildMonthlyReport({ month: "2026-11", working, conversations: [], leads: [] });
    expect(headline(leer)).toBe("Im November 2026 kamen keine Anfragen über das Chatwidget.");
  });

  it("E-Mail enthält nur Zahlen und den Link, keine Kundendaten", () => {
    const mail = monthlyReportEmail(report, "Elektro Muster", "https://app.example");
    expect(mail.subject).toBe("Elektro Muster: Ihr Monatsbericht November 2026");
    expect(mail.text).toContain("https://app.example/dashboard/bericht?monat=2026-11");
    expect(mail.text).toContain("Anfragen: 3 (außerhalb der Arbeitszeit: 2)");
    expect(mail.text).not.toMatch(/—|–/);
  });
});
