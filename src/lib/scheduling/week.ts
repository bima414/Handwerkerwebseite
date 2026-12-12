import { addDays } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { WEEKDAYS, type OpeningHours } from "./opening-hours";

/** Wochenansicht des Terminkalenders: reine Rechenfunktionen, unabhängig von React und Datenbank. */

export type WeekDay = { date: string; start: Date; end: Date };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Montag der Woche, in der `date` (yyyy-MM-dd, deutsche Zeit) liegt. Ungültige Eingaben: aktuelle Woche. */
export function mondayOf(date: string | undefined, tz: string, now = new Date()): string {
  const base = date && DATE.test(date) && !Number.isNaN(Date.parse(`${date}T12:00:00Z`)) ? `${date}T12:00:00Z` : now.toISOString();
  const noon = new Date(base);
  const isoWeekday = Number(formatInTimeZone(noon, tz, "i")); // 1 = Montag
  return formatInTimeZone(addDays(noon, 1 - isoWeekday), tz, "yyyy-MM-dd");
}

export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Die sieben Tage ab Montag, jeweils Beginn und Ende in deutscher Zeit (Sommerzeit-Wechsel inklusive). */
export function weekDays(monday: string, tz: string): WeekDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = shiftDate(monday, i);
    return { date, start: fromZonedTime(`${date}T00:00:00`, tz), end: fromZonedTime(`${shiftDate(date, 1)}T00:00:00`, tz) };
  });
}

const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Sichtbarer Stundenbereich: Arbeitszeiten plus alle Termine der Woche, mindestens 7 bis 18 Uhr. */
export function hourRange(opening: OpeningHours, items: { start: Date; end: Date }[], tz: string): { from: number; to: number } {
  let from = 7 * 60;
  let to = 18 * 60;
  for (const d of WEEKDAYS) {
    for (const i of opening[d] ?? []) {
      from = Math.min(from, minutesOf(i.start));
      to = Math.max(to, minutesOf(i.end));
    }
  }
  for (const it of items) {
    from = Math.min(from, minutesOf(formatInTimeZone(it.start, tz, "HH:mm")));
    const endDay = formatInTimeZone(it.end, tz, "yyyy-MM-dd") !== formatInTimeZone(it.start, tz, "yyyy-MM-dd");
    to = Math.max(to, endDay ? 24 * 60 : minutesOf(formatInTimeZone(it.end, tz, "HH:mm")));
  }
  return { from: Math.floor(from / 60), to: Math.min(24, Math.ceil(to / 60)) };
}

/** Raster der Wochenansicht: eine Zeile je 15 Minuten. */
export const SLOT_MINUTES = 15;
/** Mehr nebeneinanderliegende Einträge passen nicht sinnvoll in eine Tagesspalte. */
export const MAX_COLUMNS = 4;

export type Placed<T> = T & { day: number; rowStart: number; rowEnd: number; column: number; columns: number };

/**
 * Verteilt Einträge auf die Tagesspalten. rowStart/rowEnd sind CSS-Grid-Zeilen (1 = Beginn des sichtbaren
 * Bereichs, eine Zeile je 15 Minuten). Überschneiden sich
 * Einträge (z. B. ein abgesagter und ein neuer Termin oder eine Abwesenheit), stehen sie nebeneinander.
 * Mehrtägige Einträge erscheinen an jedem betroffenen Tag.
 */
export function placeInWeek<T extends { start: Date; end: Date }>(items: T[], days: WeekDay[], range: { from: number; to: number }): Placed<T>[] {
  const slot = SLOT_MINUTES * 60_000;
  const placed: Placed<T>[] = [];
  days.forEach((day, index) => {
    const viewStart = day.start.getTime() + range.from * 3600_000;
    const viewEnd = Math.min(day.end.getTime(), day.start.getTime() + range.to * 3600_000);
    const segments = items
      .filter((it) => it.start.getTime() < viewEnd && it.end.getTime() > viewStart)
      .sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime())
      .map((it) => {
        const s = Math.max(it.start.getTime(), viewStart);
        const e = Math.min(it.end.getTime(), viewEnd);
        return { it, s, e, column: 0 };
      });
    // Gruppen sich überschneidender Einträge, darin Spalten vergeben
    let group: typeof segments = [];
    let groupEnd = -Infinity;
    const flush = () => {
      const columnsEnd: number[] = [];
      for (const seg of group) {
        let c = columnsEnd.findIndex((end) => end <= seg.s);
        if (c === -1) c = columnsEnd.length;
        columnsEnd[c] = seg.e;
        seg.column = c;
      }
      const columns = Math.min(columnsEnd.length, MAX_COLUMNS);
      for (const seg of group) {
        const rowStart = Math.floor((seg.s - viewStart) / slot) + 1;
        placed.push({
          ...seg.it,
          day: index,
          rowStart,
          rowEnd: Math.max(rowStart + 1, Math.ceil((seg.e - viewStart) / slot) + 1),
          column: Math.min(seg.column, columns - 1),
          columns,
        });
      }
      group = [];
    };
    for (const seg of segments) {
      if (seg.s >= groupEnd) {
        flush();
        groupEnd = -Infinity;
      }
      group.push(seg);
      groupEnd = Math.max(groupEnd, seg.e);
    }
    flush();
  });
  return placed;
}

/** Arbeitszeiten eines Tages als Grid-Zeilen (für die helle Hinterlegung). */
export function openBands(opening: OpeningHours, dayIndex: number, range: { from: number; to: number }) {
  const rows = (range.to - range.from) * (60 / SLOT_MINUTES);
  return (opening[WEEKDAYS[dayIndex]] ?? [])
    .map((i) => ({
      rowStart: Math.max(1, Math.floor((minutesOf(i.start) - range.from * 60) / SLOT_MINUTES) + 1),
      rowEnd: Math.min(rows + 1, Math.ceil((minutesOf(i.end) - range.from * 60) / SLOT_MINUTES) + 1),
    }))
    .filter((b) => b.rowEnd > b.rowStart);
}

/** Grid-Zeile der aktuellen Uhrzeit oder null, wenn sie außerhalb des sichtbaren Bereichs liegt. */
export function nowRow(now: Date, tz: string, range: { from: number; to: number }): number | null {
  const minutes = Number(formatInTimeZone(now, tz, "H")) * 60 + Number(formatInTimeZone(now, tz, "m"));
  const row = Math.floor((minutes - range.from * 60) / SLOT_MINUTES) + 1;
  return row >= 1 && row <= (range.to - range.from) * (60 / SLOT_MINUTES) ? row : null;
}
