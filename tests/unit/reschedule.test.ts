import { describe, expect, it } from "vitest";
import { findReplaceCandidate, type OpenAppointment } from "@/lib/scheduling/replace";
import { appointmentMovedEmailContent, appointmentMovedText, formatAppointmentTime } from "@/lib/email/content";

const LEAD = "11111111-1111-4111-8111-111111111111";

const appt = (over: Partial<OpenAppointment>): OpenAppointment => ({
  id: "a1",
  title: "Steckdose prüfen",
  starts_at: "2026-12-15T09:30:00Z",
  status: "confirmed",
  lead_id: null,
  customer_name: null,
  ...over,
});

describe("Offenen Termin desselben Kunden erkennen", () => {
  it("findet den Termin aus dem Chat, wenn der Titel den Kundennamen nennt (Fall aus KW 51)", () => {
    const open = [appt({ id: "chat", title: "tung tung: Licht flackert", lead_id: LEAD, customer_name: "tung tung" })];
    expect(findReplaceCandidate(open, { title: "tung tung", leadId: null })?.id).toBe("chat");
    expect(findReplaceCandidate(open, { title: "  Tung  Tung ", leadId: null })?.id).toBe("chat");
  });

  it("findet den Termin über dieselbe Anfrage, auch bei anderem Titel", () => {
    const open = [appt({ id: "x", lead_id: LEAD, customer_name: "Frau Meier" })];
    expect(findReplaceCandidate(open, { title: "Ganz anderer Titel", leadId: LEAD })?.id).toBe("x");
  });

  it("findet manuell eingetragene Termine mit gleichem Titel", () => {
    expect(findReplaceCandidate([appt({ id: "m", title: "Meier Bad" })], { title: "meier bad", leadId: null })?.id).toBe("m");
  });

  it("ignoriert andere Kunden sowie abgesagte und erledigte Termine", () => {
    const open = [
      appt({ id: "other", customer_name: "Herr Schulz", title: "Herr Schulz: Zähler" }),
      appt({ id: "canceled", status: "canceled", customer_name: "tung tung" }),
      appt({ id: "done", status: "completed", customer_name: "tung tung" }),
    ];
    expect(findReplaceCandidate(open, { title: "tung tung", leadId: null })).toBeNull();
  });

  it("nimmt bei mehreren Treffern den frühesten", () => {
    const open = [appt({ id: "spaet", starts_at: "2026-12-20T09:00:00Z", customer_name: "tung tung" }), appt({ id: "frueh", starts_at: "2026-12-15T09:00:00Z", customer_name: "tung tung" })];
    expect(findReplaceCandidate(open, { title: "tung tung", leadId: null })?.id).toBe("frueh");
  });
});

describe("Hinweis an den Kunden", () => {
  it("nennt alte und neue Zeit in deutscher Zeit", () => {
    // 09:30 UTC = 10:30 Uhr in Berlin (Winterzeit), 12:00 UTC = 13:00 Uhr.
    expect(formatAppointmentTime("2026-12-15T09:30:00Z")).toBe("Dienstag, 15.12.2026 um 10:30 Uhr");
    expect(appointmentMovedText({ businessName: "Elektro Test GmbH", previous: "2026-12-15T09:30:00Z", next: "2026-12-16T12:00:00Z" })).toBe(
      "Ihr Termin bei Elektro Test GmbH wurde verschoben: von Dienstag, 15.12.2026 um 10:30 Uhr auf Mittwoch, 16.12.2026 um 13:00 Uhr.",
    );
  });

  it("rechnet die Sommerzeit richtig", () => {
    expect(formatAppointmentTime("2027-06-01T08:00:00Z")).toBe("Dienstag, 01.06.2027 um 10:00 Uhr");
  });

  it("E-Mail enthält Betreff ohne Zeilenumbrüche, beide Zeiten und Telefon des Betriebs", () => {
    const mail = appointmentMovedEmailContent({
      businessName: "Elektro\nTest",
      previous: "2026-12-15T09:30:00Z",
      next: "2026-12-16T12:00:00Z",
      phone: "0521 123456",
      privacyUrl: "https://example.de/datenschutz",
    });
    expect(mail.subject).toBe("Ihr Termin bei Elektro Test wurde verschoben");
    expect(mail.text).toContain("Neuer Termin: Mittwoch, 16.12.2026 um 13:00 Uhr");
    expect(mail.text).toContain("Bisher: Dienstag, 15.12.2026 um 10:30 Uhr");
    expect(mail.text).toContain("0521 123456");
    expect(mail.text).toContain("Datenschutzhinweise: https://example.de/datenschutz");
  });
});
