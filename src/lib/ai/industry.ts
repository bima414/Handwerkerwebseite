/**
 * Branchenabhängige Teile der KI-Regeln. Schlüssel entsprechen businesses.industry
 * (siehe INDUSTRIES in src/lib/validation/common.ts).
 */
export type Industry = "elektro" | "sanitaer_heizung" | "maler" | "tischler" | "dachdecker" | "sonstiges";

type IndustryRules = {
  /** Regel 8 im Systemprompt: wozu die KI keine Anleitung geben darf. */
  safetyRule: string;
  /** Sofortmaßnahme im Notfalltext, wenn weder Gas noch Elektrik erkannt wurde. */
  emergencyStep: string;
};

const DEFAULT_STEP = "Halten Sie Abstand zur Gefahrenstelle und berühren Sie keine beschädigten Teile.";

export const INDUSTRY_RULES: Record<Industry, IndustryRules> = {
  elektro: {
    safetyRule: "Gib keine Anleitungen zu Arbeiten an elektrischen Anlagen. Diese dürfen nur Elektrofachkräfte ausführen.",
    emergencyStep: DEFAULT_STEP,
  },
  sanitaer_heizung: {
    safetyRule:
      "Gib keine Anleitungen zu Arbeiten an Gas-, Heizungs- oder Trinkwasseranlagen. Arbeiten an Gasanlagen dürfen nur zugelassene Fachbetriebe ausführen.",
    emergencyStep: "Wenn möglich und gefahrlos erreichbar: Schließen Sie den Hauptwasserhahn.",
  },
  maler: {
    safetyRule:
      "Gib keine Anleitungen zum Entfernen alter Anstriche, Beschichtungen oder Baustoffe, die Asbest oder Blei enthalten können. Das gehört in Fachhand.",
    emergencyStep: DEFAULT_STEP,
  },
  tischler: {
    safetyRule: "Gib keine Anleitungen zu Arbeiten an tragenden Bauteilen, Treppen, Geländern oder Brandschutztüren.",
    emergencyStep: DEFAULT_STEP,
  },
  dachdecker: {
    safetyRule: "Gib keine Anleitungen zu Arbeiten auf dem Dach oder in der Höhe. Wegen Absturzgefahr gehört das nur in Fachhand.",
    emergencyStep: "Halten Sie Abstand zu Bereichen, in denen Dachteile herabfallen können.",
  },
  sonstiges: {
    safetyRule: "Gib keine Anleitungen zu Arbeiten, die Fachkenntnis erfordern oder bei denen sich jemand verletzen kann. Verweise dafür auf das Team.",
    emergencyStep: DEFAULT_STEP,
  },
};

export function industryRules(industry: string | null | undefined): IndustryRules {
  return INDUSTRY_RULES[(industry ?? "sonstiges") as Industry] ?? INDUSTRY_RULES.sonstiges;
}
