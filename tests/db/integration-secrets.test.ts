/**
 * Google-Zugänge: Kein eingeloggter Nutzer und kein anonymer Aufruf kommt an integration_secrets heran,
 * auch nicht an die Zeile des eigenen Betriebs. Den Verbindungsstatus kann ein Betrieb nicht selbst auf
 * "verbunden" setzen.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

let a: TestTenant;

beforeAll(async () => {
  a = await createTenant("secrets-a");
  const { error } = await adminClient()
    .from("integration_secrets")
    .insert({ business_id: a.businessId, provider: "google_calendar", ciphertext: "v1.iv.tag.nur-server-0000000" });
  if (error) throw error;
});

afterAll(async () => {
  await deleteTenant(a);
});

describe("integration_secrets", () => {
  it("der Inhaber liest den Token seines eigenen Betriebs nicht", async () => {
    const { data, error } = await a.client.from("integration_secrets").select("*").eq("business_id", a.businessId);
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });

  it("der Inhaber kann keinen eigenen Token anlegen, ändern oder löschen", async () => {
    const ins = await a.client.from("integration_secrets").upsert({ business_id: a.businessId, provider: "google_calendar", ciphertext: "v1.manipuliert.000000000000" });
    expect(ins.error?.code).toBe("42501");
    const upd = await a.client.from("integration_secrets").update({ ciphertext: "v1.manipuliert.000000000000" }).eq("business_id", a.businessId);
    expect(upd.error?.code).toBe("42501");
    const del = await a.client.from("integration_secrets").delete().eq("business_id", a.businessId);
    expect(del.error?.code).toBe("42501");
    const { data } = await adminClient().from("integration_secrets").select("ciphertext").eq("business_id", a.businessId).single();
    expect(data?.ciphertext).toBe("v1.iv.tag.nur-server-0000000");
  });

  it("anonyme Aufrufe haben keinen Zugriff", async () => {
    const { error } = await anonClient().from("integration_secrets").select("*");
    expect(error?.code).toBe("42501");
  });

  it("ein Betrieb kann seinen Google-Status nicht selbst auf verbunden setzen", async () => {
    const ins = await a.client
      .from("integrations")
      .insert({ business_id: a.businessId, provider: "google_calendar", status: "connected", connected_at: new Date().toISOString() });
    expect(ins.error?.code).toBe("42501");
    const { data } = await adminClient().from("integrations").select("id").eq("business_id", a.businessId).eq("provider", "google_calendar");
    expect(data).toEqual([]);
  });

  it("wird der Betrieb gelöscht, verschwindet auch der Token", async () => {
    const t = await createTenant("secrets-del");
    await adminClient().from("integration_secrets").insert({ business_id: t.businessId, provider: "google_calendar", ciphertext: "v1.iv.tag.weg-damit-000000" });
    await deleteTenant(t);
    const { data } = await adminClient().from("integration_secrets").select("business_id").eq("business_id", t.businessId);
    expect(data).toEqual([]);
  });
});
