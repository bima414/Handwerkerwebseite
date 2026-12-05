import { addDays } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { holidayName } from "./holidays";
import { WEEKDAYS, type OpeningHours } from "./opening-hours";

export type BusyInterval = { start: Date; end: Date };
export type Slot = { start: Date; end: Date };

export type AvailabilityInput = {
  openingHours: OpeningHours;
  durationMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  /** Anzahl der Kalendertage nach heute, die buchbar sind (0 = nur heute). */
  horizonDays: number;
  holidayState: string;
  timezone?: string;
  /** Belegte Zeiträume: bestehende Termine (inkl. deren Puffer) und Abwesenheiten. */
  busy: BusyInterval[];
  now?: Date;
  /** Raster für Startzeiten in Minuten. */
  stepMinutes?: number;
  maxSlots?: number;
  /** Höchstens so viele Vorschläge pro Tag, damit Kunden eine Auswahl über mehrere Tage erhalten. */
  maxPerDay?: number;
};

const MIN = 60_000;

/** Prüft, ob ein neuer Termin [start, end + Puffer) mit einem belegten Zeitraum kollidiert (wie der DB-Constraint). */
export function overlaps(start: Date, end: Date, bufferMinutes: number, busy: BusyInterval[]) {
  const blockEnd = end.getTime() + bufferMinutes * MIN;
  return busy.some((b) => start.getTime() < b.end.getTime() && blockEnd > b.start.getTime());
}

/** Berechnet freie Zeitfenster gemäß Arbeitszeiten, Feiertagen, Vorlauf, Horizont und Belegung. */
export function computeAvailableSlots(input: AvailabilityInput): Slot[] {
  const tz = input.timezone ?? "Europe/Berlin";
  const now = input.now ?? new Date();
  const step = input.stepMinutes ?? 30;
  const maxSlots = input.maxSlots ?? 12;
  const maxPerDay = input.maxPerDay ?? 3;
  const earliest = now.getTime() + input.minNoticeHours * 3600_000;
  const slots: Slot[] = [];

  for (let offset = 0; offset <= input.horizonDays && slots.length < maxSlots; offset++) {
    const day = addDays(now, offset);
    const dateIso = formatInTimeZone(day, tz, "yyyy-MM-dd");
    if (holidayName(dateIso, input.holidayState)) continue;
    // ISO-Wochentag 1 = Montag … 7 = Sonntag
    const weekday = WEEKDAYS[Number(formatInTimeZone(day, tz, "i")) - 1];
    let perDay = 0;

    for (const interval of input.openingHours[weekday] ?? []) {
      const open = fromZonedTime(`${dateIso}T${interval.start}:00`, tz).getTime();
      const close = fromZonedTime(`${dateIso}T${interval.end}:00`, tz).getTime();
      for (let t = open; t + input.durationMinutes * MIN <= close; t += step * MIN) {
        if (slots.length >= maxSlots || perDay >= maxPerDay) break;
        if (t < earliest) continue;
        const start = new Date(t);
        const end = new Date(t + input.durationMinutes * MIN);
        if (overlaps(start, end, input.bufferMinutes, input.busy)) continue;
        slots.push({ start, end });
        perDay++;
      }
    }
  }
  return slots;
}

/** Prüft einen konkreten Terminwunsch gegen dieselben Regeln (serverseitig vor dem Speichern). */
export function isSlotAvailable(input: AvailabilityInput, start: Date): boolean {
  const all = computeAvailableSlots({ ...input, maxSlots: 10_000, maxPerDay: 10_000, stepMinutes: 15 });
  return all.some((s) => s.start.getTime() === start.getTime());
}
