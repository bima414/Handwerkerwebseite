import { z } from "@/lib/zod";

export const ITEM_KIND = { labor: "Arbeit", material: "Material", other: "Sonstiges" } as const;

export const itemSchema = z.object({
  kind: z.enum(["labor", "material", "other"]).default("labor"),
  description: z.string().trim().min(1, "Beschreibung fehlt").max(2000),
  quantity: z.coerce.number().positive("Menge > 0").max(1_000_000),
  unit: z.string().trim().min(1).max(20).default("Std."),
  // Eingabe in Euro (z. B. "65,50"), gespeichert in Cent
  unit_price: z
    .union([z.string(), z.number()])
    .transform((v) => Number(String(v).replace(/\./g, "").replace(",", ".")))
    .pipe(z.number().min(0, "Preis ≥ 0").max(10_000_000)),
});

export type ItemInput = z.input<typeof itemSchema>;
export type Item = z.output<typeof itemSchema>;

export const documentSchema = z.object({
  title: z.string().trim().min(1, "Titel fehlt").max(200),
  description: z.string().trim().max(10_000).default(""),
  vat_rate: z.coerce.number().min(0).max(100).default(19),
  valid_until: z
    .string()
    .optional()
    .transform((v) => v || null)
    .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()),
  customer_id: z
    .string()
    .optional()
    .transform((v) => v || null)
    .pipe(z.string().uuid().nullable()),
  lead_id: z
    .string()
    .optional()
    .transform((v) => v || null)
    .pipe(z.string().uuid().nullable()),
  items: z.array(itemSchema).min(1, "Mindestens eine Position").max(100),
});

export const toCents = (euro: number) => Math.round(euro * 100);

/** Summen in Cent; Rundung je Position (kaufmännisch). */
export function totals(items: { quantity: number; unit_price_cents: number }[], vatRate: number) {
  const net = items.reduce((s, i) => s + Math.round(Number(i.quantity) * Number(i.unit_price_cents)), 0);
  const vat = Math.round((net * vatRate) / 100);
  return { net, vat, gross: net + vat };
}

export const OFFER_STATUS = {
  draft: { label: "Entwurf", variant: "outline" },
  approved: { label: "Freigegeben", variant: "info" },
  sent: { label: "Versendet", variant: "default" },
  accepted: { label: "Angenommen", variant: "success" },
  rejected: { label: "Abgelehnt", variant: "danger" },
  expired: { label: "Abgelaufen", variant: "outline" },
} as const;

export const INVOICE_STATUS = {
  draft: { label: "Entwurf", variant: "outline" },
  approved: { label: "Freigegeben", variant: "info" },
  sent: { label: "Versendet", variant: "default" },
  paid: { label: "Bezahlt", variant: "success" },
  canceled: { label: "Storniert", variant: "outline" },
} as const;
