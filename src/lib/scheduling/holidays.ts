/**
 * Gesetzliche Feiertage in Deutschland (bundesweit + landesspezifisch).
 * Hinweis: Regional begrenzte Feiertage (z. B. Mariä Himmelfahrt in Teilen Bayerns, Fronleichnam in
 * Teilen Sachsens/Thüringens, Augsburger Friedensfest) sind nicht enthalten und können als
 * Abwesenheit im Kalender eingetragen werden.
 */
export const STATES = {
  BW: "Baden-Württemberg",
  BY: "Bayern",
  BE: "Berlin",
  BB: "Brandenburg",
  HB: "Bremen",
  HH: "Hamburg",
  HE: "Hessen",
  MV: "Mecklenburg-Vorpommern",
  NI: "Niedersachsen",
  NW: "Nordrhein-Westfalen",
  RP: "Rheinland-Pfalz",
  SL: "Saarland",
  SN: "Sachsen",
  ST: "Sachsen-Anhalt",
  SH: "Schleswig-Holstein",
  TH: "Thüringen",
} as const;
export type State = keyof typeof STATES;

/** Ostersonntag nach dem Gaußschen Algorithmus (anonyme gregorianische Variante). */
export function easterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toISOString().slice(0, 10);
};

const shift = (y: number, m: number, d: number, days: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
};

/** Liefert alle Feiertage eines Jahres als Map "YYYY-MM-DD" → Name. */
export function getHolidays(year: number, state: string): Map<string, string> {
  const s = state as State;
  const { month: em, day: ed } = easterSunday(year);
  const e = (days: number) => shift(year, em, ed, days);
  const h = new Map<string, string>();

  h.set(iso(year, 1, 1), "Neujahr");
  h.set(e(-2), "Karfreitag");
  h.set(e(1), "Ostermontag");
  h.set(iso(year, 5, 1), "Tag der Arbeit");
  h.set(e(39), "Christi Himmelfahrt");
  h.set(e(50), "Pfingstmontag");
  h.set(iso(year, 10, 3), "Tag der Deutschen Einheit");
  h.set(iso(year, 12, 25), "1. Weihnachtsfeiertag");
  h.set(iso(year, 12, 26), "2. Weihnachtsfeiertag");

  if (["BW", "BY", "ST"].includes(s)) h.set(iso(year, 1, 6), "Heilige Drei Könige");
  if (s === "BE" && year >= 2019) h.set(iso(year, 3, 8), "Internationaler Frauentag");
  if (s === "MV" && year >= 2023) h.set(iso(year, 3, 8), "Internationaler Frauentag");
  if (s === "BB") {
    h.set(e(0), "Ostersonntag");
    h.set(e(49), "Pfingstsonntag");
  }
  if (["BW", "BY", "HE", "NW", "RP", "SL"].includes(s)) h.set(e(60), "Fronleichnam");
  if (s === "SL") h.set(iso(year, 8, 15), "Mariä Himmelfahrt");
  if (s === "TH" && year >= 2019) h.set(iso(year, 9, 20), "Weltkindertag");
  if (["BB", "HB", "HH", "MV", "NI", "SN", "ST", "SH", "TH"].includes(s) || year === 2017) {
    h.set(iso(year, 10, 31), "Reformationstag");
  }
  if (["BW", "BY", "NW", "RP", "SL"].includes(s)) h.set(iso(year, 11, 1), "Allerheiligen");
  if (s === "SN") {
    // Buß- und Bettag: Mittwoch vor dem 23. November
    const nov23 = new Date(Date.UTC(year, 10, 23));
    const diff = ((nov23.getUTCDay() - 3 + 7) % 7) || 7;
    h.set(new Date(Date.UTC(year, 10, 23 - diff)).toISOString().slice(0, 10), "Buß- und Bettag");
  }
  return h;
}

export function holidayName(dateIso: string, state: string): string | null {
  const year = Number(dateIso.slice(0, 4));
  return getHolidays(year, state).get(dateIso) ?? null;
}
