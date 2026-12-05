import { describe, expect, it } from "vitest";
import { documentSchema, totals, toCents } from "@/lib/documents/items";

describe("Angebotssummen", () => {
  it("rechnet netto, MwSt. und brutto in Cent", () => {
    expect(totals([{ quantity: 2.5, unit_price_cents: 6500 }, { quantity: 1, unit_price_cents: 12999 }], 19)).toEqual({ net: 29249, vat: 5557, gross: 34806 });
  });
  it("akzeptiert deutsche Dezimalschreibweise", () => {
    const parsed = documentSchema.parse({ title: "Wallbox", items: [{ description: "Montage", quantity: "1", unit: "Pausch.", unit_price: "1.290,50" }] });
    expect(toCents(parsed.items[0].unit_price)).toBe(129050);
  });
  it("lehnt leere Positionen und negative Preise ab", () => {
    expect(documentSchema.safeParse({ title: "X", items: [] }).success).toBe(false);
    expect(documentSchema.safeParse({ title: "X", items: [{ description: "a", quantity: 1, unit_price: "-5" }] }).success).toBe(false);
  });
});
