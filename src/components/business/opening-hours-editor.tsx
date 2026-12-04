"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WEEKDAYS, WEEKDAY_LABEL, type OpeningHours } from "@/lib/scheduling/opening-hours";

export function OpeningHoursEditor({ value, onChange }: { value: OpeningHours; onChange: (v: OpeningHours) => void }) {
  function update(day: (typeof WEEKDAYS)[number], intervals: OpeningHours[typeof day]) {
    onChange({ ...value, [day]: intervals });
  }
  return (
    <div className="divide-y rounded-lg border">
      {WEEKDAYS.map((day) => {
        const intervals = value[day];
        const open = intervals.length > 0;
        return (
          <div key={day} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
            <label className="flex w-36 items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                className="size-4 accent-[var(--primary)]"
                checked={open}
                onChange={(e) => update(day, e.target.checked ? [{ start: "08:00", end: "17:00" }] : [])}
              />
              {WEEKDAY_LABEL[day]}
            </label>
            {!open && <span className="text-sm text-muted-foreground">geschlossen</span>}
            <div className="flex flex-1 flex-col gap-2">
              {intervals.map((interval, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    type="time"
                    aria-label={`${WEEKDAY_LABEL[day]} Beginn`}
                    className="w-32"
                    value={interval.start}
                    onChange={(e) => update(day, intervals.map((i, j) => (j === idx ? { ...i, start: e.target.value } : i)))}
                  />
                  <span className="text-muted-foreground">–</span>
                  <Input
                    type="time"
                    aria-label={`${WEEKDAY_LABEL[day]} Ende`}
                    className="w-32"
                    value={interval.end}
                    onChange={(e) => update(day, intervals.map((i, j) => (j === idx ? { ...i, end: e.target.value } : i)))}
                  />
                  {intervals.length > 1 && (
                    <Button type="button" variant="ghost" size="icon" aria-label="Zeitraum entfernen" onClick={() => update(day, intervals.filter((_, j) => j !== idx))}>
                      <X />
                    </Button>
                  )}
                </div>
              ))}
            </div>
            {open && intervals.length < 3 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => update(day, [...intervals, { start: "13:00", end: "17:00" }])}
              >
                <Plus /> Zeitraum
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
