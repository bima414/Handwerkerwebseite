import { describe, expect, it } from "vitest";
import { formatPercent, parsePeriod, summarizeFunnel } from "@/lib/funnel";

describe("Auswertung Anfrage → Auftrag", () => {
  it("trennt Chatwidget von anderen Quellen und rechnet die Abschlussquote", () => {
    const s = summarizeFunnel([
      { source: "widget", leads: 10, with_appointment: 6, won: 4, revenue_cents: 520000, paid_cents: 300000 },
      { source: "phone", leads: 5, with_appointment: 2, won: 1, revenue_cents: 90000, paid_cents: 0 },
      { source: "manual", leads: 3, with_appointment: 0, won: 2, revenue_cents: 10000, paid_cents: 10000 },
    ]);
    expect(s.widget).toEqual({ leads: 10, with_appointment: 6, won: 4, revenue_cents: 520000, paid_cents: 300000, conversion: 0.4 });
    expect(s.other.leads).toBe(8);
    expect(s.other.won).toBe(3);
    expect(s.other.revenue_cents).toBe(100000);
  });
  it("ohne Anfragen gibt es keine Quote statt 0 %", () => {
    expect(summarizeFunnel([]).widget.conversion).toBeNull();
    expect(formatPercent(null)).toBe("–");
    expect(formatPercent(0.333)).toBe("33 %");
  });
  it("Zeitraum nur aus der festen Liste", () => {
    expect(parsePeriod("30")).toBe("30");
    expect(parsePeriod("9999")).toBe("90");
    expect(parsePeriod(undefined)).toBe("90");
  });
});
