import { z } from "@/lib/zod";

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const WEEKDAY_LABEL: Record<Weekday, string> = {
  mon: "Montag",
  tue: "Dienstag",
  wed: "Mittwoch",
  thu: "Donnerstag",
  fri: "Freitag",
  sat: "Samstag",
  sun: "Sonntag",
};

const time = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "Uhrzeit im Format HH:MM");

export const intervalSchema = z
  .object({ start: time, end: time })
  .refine((i) => i.start < i.end, { message: "Ende muss nach Beginn liegen." });

export const openingHoursSchema = z.object(
  Object.fromEntries(WEEKDAYS.map((d) => [d, z.array(intervalSchema).max(3)])) as Record<
    Weekday,
    z.ZodArray<typeof intervalSchema>
  >,
);

export type OpeningHours = z.infer<typeof openingHoursSchema>;

export function parseOpeningHours(value: unknown): OpeningHours {
  const parsed = openingHoursSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  return Object.fromEntries(WEEKDAYS.map((d) => [d, []])) as unknown as OpeningHours;
}

/** Menschlich lesbare Zusammenfassung, z. B. für den KI-Prompt. */
export function formatOpeningHours(hours: OpeningHours): string {
  return WEEKDAYS.map((d) => {
    const intervals = hours[d];
    if (!intervals.length) return `${WEEKDAY_LABEL[d]}: geschlossen`;
    return `${WEEKDAY_LABEL[d]}: ${intervals.map((i) => `${i.start}–${i.end} Uhr`).join(", ")}`;
  }).join("\n");
}
