/**
 * Betriebsseite: Rechte (nur Inhaber/Admin schreiben, anon gar nicht) und was page_resolve öffentlich preisgibt.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { adminClient, anonClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

let a: TestTenant;
let b: TestTenant;
const slugA = `seite-a-${randomUUID().slice(0, 8)}`;
const slugB = `seite-b-${randomUUID().slice(0, 8)}`;

beforeAll(async () => {
  a = await createTenant("page-a");
  b = await createTenant("page-b");
  const admin = adminClient();
  // Kundendaten von A, die nie auf der Seite auftauchen dürfen.
  await admin.from("customers").insert({ business_id: a.businessId, name: "Geheimer Kunde", email: "geheim@example.test", phone: "0170 999" });
  const { error } = await admin.from("services").insert([
    { business_id: a.businessId, name: "Wallbox-Montage", description: "Inkl. Anmeldung beim Netzbetreiber", is_active: true },
    { business_id: a.businessId, name: "Alte Leistung", description: "", is_active: false },
  ]);
  if (error) throw error;
});

afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
});

const resolve = async (slug: string) => {
  const { data, error } = await adminClient().rpc("page_resolve", { p_slug: slug });
  expect(error).toBeNull();
  return data as Record<string, unknown> | null;
};

describe("Betriebsseite", () => {
  it("Inhaber legt die eigene Seite an und bearbeitet sie", async () => {
    const { error } = await a.client.from("business_pages").insert({ business_id: a.businessId, slug: slugA, legal_name: "Elektro A GmbH" });
    expect(error).toBeNull();
    const { data } = await a.client.from("business_pages").update({ headline: "Ihr Elektriker" }).eq("business_id", a.businessId).select("headline");
    expect(data).toEqual([{ headline: "Ihr Elektriker" }]);
  });

  it("ohne Firmierung lässt sich die Seite nicht veröffentlichen (Datenbank-Check)", async () => {
    const { error } = await b.client.from("business_pages").insert({ business_id: b.businessId, slug: slugB, published: true });
    expect(error?.code).toBe("23514");
  });

  it("eine vergebene Adresse kann kein anderer Betrieb nehmen", async () => {
    const { error } = await b.client.from("business_pages").insert({ business_id: b.businessId, slug: slugA });
    expect(error?.code).toBe("23505");
  });

  it("Mitarbeiter (staff) dürfen die Seite lesen, aber nicht ändern", async () => {
    const admin = adminClient();
    await admin.from("business_members").update({ role: "staff" }).eq("business_id", a.businessId).eq("user_id", a.userId);
    try {
      const { data: read } = await a.client.from("business_pages").select("slug").eq("business_id", a.businessId);
      expect(read).toEqual([{ slug: slugA }]);
      const { data: upd } = await a.client.from("business_pages").update({ headline: "Gekapert" }).eq("business_id", a.businessId).select("headline");
      expect(upd ?? []).toEqual([]);
    } finally {
      await admin.from("business_members").update({ role: "owner" }).eq("business_id", a.businessId).eq("user_id", a.userId);
    }
  });

  it("anon kann die Tabelle weder lesen noch page_resolve aufrufen", async () => {
    const anon = anonClient();
    const { data } = await anon.from("business_pages").select("*");
    expect(data ?? []).toEqual([]);
    const { error } = await anon.rpc("page_resolve", { p_slug: slugA });
    expect(error).not.toBeNull();
  });

  it("eingeloggte Nutzer können page_resolve nicht aufrufen", async () => {
    const { error } = await b.client.rpc("page_resolve", { p_slug: slugA });
    expect(error).not.toBeNull();
  });

  it("page_resolve liefert unveröffentlichte Seiten nicht aus", async () => {
    expect(await resolve(slugA)).toBeNull();
  });

  it("page_resolve liefert veröffentlichte Seiten mit Leistungen, aber ohne Kundendaten", async () => {
    await a.client.from("business_pages").update({ published: true }).eq("business_id", a.businessId);
    const data = await resolve(slugA.toUpperCase());
    expect(data).not.toBeNull();
    const text = JSON.stringify(data);
    expect(text).not.toContain("Geheimer Kunde");
    expect(text).not.toContain("geheim@example.test");
    expect(text).not.toContain(a.businessId);
    expect((data as { subscription: object }).subscription).toEqual({
      status: "trialing",
      trial_ends_at: expect.any(String),
      card_verified_at: expect.any(String),
      stripe_subscription_id: null,
      plan: { features: expect.any(Array) },
    });
    expect((data as { services: { name: string }[] }).services.map((s) => s.name)).toEqual(["Wallbox-Montage"]);
    expect(Object.keys(data as object).sort()).toEqual(["business", "page", "services", "settings", "subscription"]);
  });

  it("page_resolve gibt keine Stripe-ID heraus", async () => {
    await adminClient().from("subscriptions").update({ stripe_subscription_id: "sub_geheim123", stripe_customer_id: "cus_geheim123" }).eq("business_id", a.businessId);
    const text = JSON.stringify(await resolve(slugA));
    expect(text).not.toContain("geheim123");
    expect(text).toContain('"stripe_subscription_id":"vorhanden"');
  });

  it("gesperrte Betriebe haben keine öffentliche Seite", async () => {
    const admin = adminClient();
    await admin.from("businesses").update({ status: "suspended" }).eq("id", a.businessId);
    try {
      expect(await resolve(slugA)).toBeNull();
    } finally {
      await admin.from("businesses").update({ status: "active" }).eq("id", a.businessId);
    }
  });

  it("business_id einer Seite lässt sich nicht umhängen", async () => {
    const { error } = await adminClient().from("business_pages").update({ business_id: b.businessId }).eq("business_id", a.businessId);
    expect(error).not.toBeNull();
  });
});
