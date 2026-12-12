import { describe, expect, it } from "vitest";
import { detectEmergency, emergencyReply } from "@/lib/ai/guardrails";
import { INDUSTRY_RULES, industryRules } from "@/lib/ai/industry";
import { buildSystemPrompt } from "@/lib/ai/prompt";
import type { BusinessKnowledge } from "@/lib/ai/schema";
import { INDUSTRIES } from "@/lib/validation/common";

const base: BusinessKnowledge = {
  businessName: "Muster GmbH",
  industry: "elektro",
  assistantName: "Assistent",
  phone: "030 123456",
  serviceArea: "Berlin",
  openingHours: "Montag: 08:00–17:00 Uhr",
  services: [],
  excludedServices: "",
  escalationRules: "",
  emergencyInfo: "",
  documents: [],
  appointmentsEnabled: false,
};

describe("Branchenregeln", () => {
  it("hat Regeln für jede Branche aus dem Registrierungsformular", () => {
    expect(Object.keys(INDUSTRY_RULES).sort()).toEqual(Object.keys(INDUSTRIES).sort());
  });

  it("fällt bei unbekannter Branche auf allgemeine Regeln zurück", () => {
    expect(industryRules("gibt_es_nicht")).toBe(INDUSTRY_RULES.sonstiges);
    expect(industryRules(null)).toBe(INDUSTRY_RULES.sonstiges);
  });

  it("setzt Regel 8 je Branche in den Prompt", () => {
    expect(buildSystemPrompt(base)).toContain("Elektrofachkräfte");
    const shk = buildSystemPrompt({ ...base, industry: "sanitaer_heizung" });
    expect(shk).toContain("Gasanlagen");
    expect(shk).not.toContain("Elektrofachkräfte");
    expect(buildSystemPrompt({ ...base, industry: "dachdecker" })).toContain("Absturzgefahr");
  });
});

describe("Notfalltext je Lage", () => {
  it("Elektrobetrieb: Sicherung ausschalten", () => {
    expect(emergencyReply(base, "Die Steckdose qualmt")).toContain("Sicherung");
  });
  it("Gasgeruch: Haus verlassen, keine Schalter, in jeder Branche", () => {
    const r = emergencyReply({ ...base, industry: "maler" }, "Im Treppenhaus riecht es nach Gas");
    expect(r).toContain("Haus verlassen");
    expect(r).not.toContain("Sicherung");
  });
  it("SHK-Betrieb bei Rohrbruch: Hauptwasserhahn", () => {
    const text = "Wir haben einen Rohrbruch im Keller";
    expect(detectEmergency(text)).toBe(true);
    expect(emergencyReply({ ...base, industry: "sanitaer_heizung" }, text)).toContain("Hauptwasserhahn");
  });
  it("SHK-Betrieb, Wasser an Elektrik: Sicherung statt nur Wasserhahn", () => {
    const text = "Es läuft Wasser in die Steckdose im Bad";
    expect(detectEmergency(text)).toBe(true);
    expect(emergencyReply({ ...base, industry: "sanitaer_heizung" }, text)).toContain("Sicherung");
  });
});
