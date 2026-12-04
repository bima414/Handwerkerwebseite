/**
 * Angebote & Rechnungen: Tarif-Gating, menschliche Freigabe, Unveränderlichkeit, Mandantentrennung.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

let a: TestTenant;
let b: TestTenant;

async function setPlan(t: TestTenant, plan: string) {
  await adminClient().from("subscriptions").update({ plan_id: plan, status: "active" }).eq("business_id", t.businessId);
}

async function draftOffer(t: TestTenant) {
  const { data, error } = await t.client.from("offers").insert({ business_id: t.businessId, title: "Wallbox", net_total_cents: 10000 }).select("id").single();
  if (error) throw error;
  await t.client.from("offer_items").insert({ business_id: t.businessId, offer_id: data.id, description: "Montage", quantity: 1, unit_price_cents: 10000 });
  return data.id;
}

beforeAll(async () => {
  a = await createTenant("docs-a");
  b = await createTenant("docs-b");
});
afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
});

describe("Angebote/Rechnungen", () => {
  it("im Pro-Tarif (Testphase) können keine Angebote angelegt werden", async () => {
    const { error } = await a.client.from("offers").insert({ business_id: a.businessId, title: "X" });
    expect(error).not.toBeNull();
  });

  it("Premium darf Entwürfe anlegen, aber nicht direkt freigegeben anlegen", async () => {
    await setPlan(a, "premium");
    await draftOffer(a);
    const { error } = await a.client
      .from("offers")
      .insert({ business_id: a.businessId, title: "Y", status: "approved", approved_by: a.userId, approved_at: new Date().toISOString() });
    expect(error?.code).toBe("42501");
  });

  it("Freigabe erfordert approved_by = angemeldeter Nutzer", async () => {
    const id = await draftOffer(a);
    const other = b.userId;
    const { error } = await a.client.from("offers").update({ status: "approved", approved_by: other, approved_at: new Date().toISOString() }).eq("id", id);
    expect(error).not.toBeNull();
    const { error: ok } = await a.client.from("offers").update({ status: "approved", approved_by: a.userId, approved_at: new Date().toISOString(), number: "A-T-1" }).eq("id", id);
    expect(ok).toBeNull();
  });

  it("freigegebene Angebote sind unveränderlich (Betrag, Positionen, Löschen)", async () => {
    const id = await draftOffer(a);
    await a.client.from("offers").update({ status: "approved", approved_by: a.userId, approved_at: new Date().toISOString(), number: "A-T-2" }).eq("id", id);
    const { error: amount } = await a.client.from("offers").update({ net_total_cents: 1 }).eq("id", id);
    expect(amount?.code).toBe("42501");
    const { error: back } = await a.client.from("offers").update({ status: "draft" }).eq("id", id);
    expect(back?.code).toBe("42501");
    const { error: item } = await a.client.from("offer_items").insert({ business_id: a.businessId, offer_id: id, description: "Nachtrag", unit_price_cents: 5 });
    expect(item?.code).toBe("42501");
    const { error: itemDel } = await a.client.from("offer_items").delete().eq("offer_id", id).select();
    expect(itemDel?.code).toBe("42501");
    await a.client.from("offers").delete().eq("id", id);
    const { data } = await adminClient().from("offers").select("id").eq("id", id);
    expect(data).toHaveLength(1);
    // Statusfortschritt bleibt möglich
    const { error: sent } = await a.client.from("offers").update({ status: "sent" }).eq("id", id);
    expect(sent).toBeNull();
  });

  it("Rechnungen: Entwurf, Freigabe, Storno statt Löschung", async () => {
    const { data: inv, error } = await a.client.from("invoices").insert({ business_id: a.businessId, title: "Rechnung", net_total_cents: 5000 }).select("id").single();
    expect(error).toBeNull();
    await a.client.from("invoices").update({ status: "approved", approved_by: a.userId, approved_at: new Date().toISOString(), number: "R-T-1" }).eq("id", inv!.id);
    await a.client.from("invoices").delete().eq("id", inv!.id);
    const { data: still } = await adminClient().from("invoices").select("status").eq("id", inv!.id).single();
    expect(still?.status).toBe("approved");
    const { error: cancel } = await a.client.from("invoices").update({ status: "canceled" }).eq("id", inv!.id);
    expect(cancel).toBeNull();
  });

  it("Betrieb B sieht und ändert keine Angebote von A", async () => {
    const id = await draftOffer(a);
    const { data } = await b.client.from("offers").select("id").eq("id", id);
    expect(data).toHaveLength(0);
    await b.client.from("offers").update({ title: "gehackt" }).eq("id", id);
    const { data: row } = await adminClient().from("offers").select("title").eq("id", id).single();
    expect(row?.title).toBe("Wallbox");
    await setPlan(b, "premium");
    const { error } = await b.client.from("offer_items").insert({ business_id: b.businessId, offer_id: id, description: "x" });
    expect(error).not.toBeNull();
  });
});
