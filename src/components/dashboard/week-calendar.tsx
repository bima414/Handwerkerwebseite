import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { Button } from "@/components/ui/button";
import { holidayName } from "@/lib/scheduling/holidays";
import type { OpeningHours } from "@/lib/scheduling/opening-hours";
import { hourRange, nowRow, openBands, placeInWeek, shiftDate, SLOT_MINUTES, weekDays } from "@/lib/scheduling/week";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import grid from "./week-calendar.module.css";

/** Grid-Zeilen über feste Klassen: Die CSP erlaubt keine style-Attribute und keine nachgeladenen <style>-Blöcke. */
const rows = (start: number, end: number) => cn(grid[`rs${start}`], grid[`re${end}`]);

export type CalendarAppointment = {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: string;
  customer: string | null;
};
export type CalendarTimeOff = { id: string; starts_at: string; ends_at: string; reason: string };

const STATUS_STYLE: Record<string, string> = {
  confirmed: "border-primary bg-info-soft text-foreground",
  requested: "border-dashed border-highlight bg-warning-soft text-warning",
  completed: "border-success bg-success-soft text-success",
};

/**
 * Wochenkalender (Montag bis Sonntag) als Server-Komponente ohne Client-JavaScript.
 * Jede Tagesspalte ist ein CSS-Grid mit einer Zeile je 15 Minuten.
 */
export function WeekCalendar({
  monday,
  timezone,
  opening,
  holidayState,
  appointments,
  timeOff,
  now = new Date(),
}: {
  monday: string;
  timezone: string;
  opening: OpeningHours;
  holidayState: string;
  appointments: CalendarAppointment[];
  timeOff: CalendarTimeOff[];
  now?: Date;
}) {
  const days = weekDays(monday, timezone);
  const items = [
    ...appointments.map((a) => ({ kind: "appointment" as const, key: `a${a.id}`, start: new Date(a.starts_at), end: new Date(a.ends_at), a })),
    ...timeOff.map((t) => ({ kind: "off" as const, key: `o${t.id}`, start: new Date(t.starts_at), end: new Date(t.ends_at), t })),
  ];
  const range = hourRange(opening, items.filter((i) => i.kind === "appointment"), timezone);
  const placed = placeInWeek(items, days, range);
  const hours = Array.from({ length: range.to - range.from }, (_, i) => range.from + i);
  const today = formatInTimeZone(now, timezone, "yyyy-MM-dd");
  const thisMonday = shiftDate(today, 1 - Number(formatInTimeZone(now, timezone, "i")));
  const current = nowRow(now, timezone, range);
  const rowCount = hours.length * (60 / SLOT_MINUTES);
  const rowsClass = grid[`rows${rowCount}`];
  const hourRows = (h: number) => rows((h - range.from) * 4 + 1, (h - range.from) * 4 + 5);

  const label = `${formatInTimeZone(days[0].start, timezone, "dd.MM.")} bis ${formatInTimeZone(days[6].start, timezone, "dd.MM.yyyy")}`;
  const week = Number(formatInTimeZone(days[0].start, timezone, "I"));

  return (
    <section aria-label={`Kalenderwoche ${week}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          KW {week} <span className="font-normal text-muted-foreground">· {label}</span>
        </h2>
        <div className="flex items-center gap-1">
          <Button asChild size="sm" variant="outline" aria-label="Vorherige Woche">
            <Link href={`/dashboard/termine?woche=${shiftDate(monday, -7)}`}>
              <ChevronLeft className="size-4" />
            </Link>
          </Button>
          <Button asChild size="sm" variant={monday === thisMonday ? "ghost" : "outline"}>
            <Link href="/dashboard/termine">Heute</Link>
          </Button>
          <Button asChild size="sm" variant="outline" aria-label="Nächste Woche">
            <Link href={`/dashboard/termine?woche=${shiftDate(monday, 7)}`}>
              <ChevronRight className="size-4" />
            </Link>
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <div className="grid min-w-[720px] grid-cols-[3rem_repeat(7,minmax(0,1fr))]">
          <div className="border-b bg-muted" />
          {days.map((d) => {
            const holiday = holidayName(d.date, holidayState);
            return (
              <div key={d.date} className={cn("border-b border-l bg-muted px-2 py-1.5 text-center text-xs", d.date === today && "bg-secondary font-semibold text-primary")}>
                <div>{new Intl.DateTimeFormat("de-DE", { timeZone: timezone, weekday: "short", day: "2-digit", month: "2-digit" }).format(d.start)}</div>
                {holiday && <div className="truncate text-[11px] font-normal text-muted-foreground" title={holiday}>{holiday}</div>}
              </div>
            );
          })}

          <div className={cn(grid.grid, rowsClass)}>
            {hours.map((h) => (
              <div key={h} className={cn(hourRows(h), "col-start-1 pr-1 text-right text-[11px] leading-none text-muted-foreground")}>
                <span className="relative -top-1.5">{h === range.from ? "" : `${h}:00`}</span>
              </div>
            ))}
          </div>

          {days.map((d, dayIndex) => {
            const holiday = holidayName(d.date, holidayState);
            return (
              <div key={d.date} className={cn(grid.grid, rowsClass, "border-l bg-muted/60")}>
                {!holiday &&
                  openBands(opening, dayIndex, range).map((b, j) => (
                    <div key={`o${j}`} className={cn(rows(b.rowStart, b.rowEnd), "col-start-1 bg-background")} aria-hidden />
                  ))}
                {hours.map((h) => (
                  <div key={h} className={cn(hourRows(h), "pointer-events-none col-start-1 border-t border-border/70")} aria-hidden />
                ))}
                {d.date === today && current !== null && (
                  <div className={cn(rows(current, current + 1), "z-20 col-start-1 self-start border-t-2 border-destructive")} aria-label="Jetzt" />
                )}
                {placed.map((p) => {
                  if (p.day !== dayIndex) return null;
                  if (p.kind === "off") {
                    return (
                      <div key={`${p.key}-${dayIndex}`} className={cn(rows(p.rowStart, p.rowEnd), grid[`c${p.column}of${p.columns}`], "col-start-1 p-0.5")}>
                        <div className="h-full rounded-md bg-[repeating-linear-gradient(135deg,var(--muted),var(--muted)_6px,var(--border)_6px,var(--border)_12px)] px-1.5 py-1 text-[11px] text-muted-foreground">
                          Abwesend{p.t.reason ? `: ${p.t.reason}` : ""}
                        </div>
                      </div>
                    );
                  }
                  const a = p.a;
                  return (
                    <div key={`${p.key}-${dayIndex}`} className={cn(rows(p.rowStart, p.rowEnd), grid[`c${p.column}of${p.columns}`], "z-10 col-start-1 p-0.5")}>
                      <Link
                        href={`/dashboard/termine?ansicht=liste#termin-${a.id}`}
                        className={cn(
                          "block h-full overflow-hidden rounded-md border-l-4 px-1.5 py-1 text-[11px] leading-tight shadow-sm hover:brightness-95",
                          STATUS_STYLE[a.status] ?? STATUS_STYLE.confirmed,
                        )}
                        title={`${formatTime(a.starts_at)}–${formatTime(a.ends_at)} ${a.title}${a.status === "requested" ? " (wartet auf Bestätigung)" : ""}`}
                      >
                        <span className="font-semibold tabular-nums">{formatTime(a.starts_at)}</span>{" "}
                        {a.status === "requested" && <span className="font-semibold">Anfrage · </span>}
                        <span>{a.customer ?? a.title}</span>
                      </Link>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="inline-block size-3 rounded-sm border-l-4 border-primary bg-info-soft" aria-hidden />Bestätigt</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block size-3 rounded-sm border border-dashed border-highlight bg-warning-soft" aria-hidden />Wartet auf Bestätigung</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block size-3 rounded-sm bg-background ring-1 ring-border" aria-hidden />Arbeitszeit</span>
        <span>Klick auf einen Termin öffnet ihn mit allen Aktionen.</span>
      </p>
    </section>
  );
}
