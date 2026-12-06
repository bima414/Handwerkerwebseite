/**
 * Freischaltung: Ein neu registrierter Betrieb hat bis zur Freigabe durch den Plattformbetreiber
 * keinen Zugriff auf Fachdaten und kann sich nicht selbst freischalten.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

let p: TestTenant;

beforeAll(async () => {
  p = await createTenant("pending", { approve: false });
});
afterAll(async () => {
  await deleteTenant(p);
});

describe("Freischaltung neuer Betriebe", () => {
  it("neuer Betrieb startet wartend und sieht nur den eigenen Betriebsdatensatz", async () => {
    const { data } = await p.client.from("businesses").select("status, approved_at").eq("id", p.businessId).single();
    expect(data).toMatchObject({ status: "pending", approved_at: null });
  });

  it("wartender Betrieb kann keine Kunden, Anfragen oder Leistungen anlegen", async () => {
    const c = await p.client.from("customers").insert({ business_id: p.businessId, name: "Test" });
    expect(c.error).not.toBeNull();
    const l = await p.client.from("leads").insert({ business_id: p.businessId, customer_name: "X", concern: "Y" });
    expect(l.error).not.toBeNull();
    const s = await p.client.from("services").insert({ business_id: p.businessId, name: "Wallbox" });
    expect(s.error).not.toBeNull();
    const settings = await p.client.from("business_settings").select("business_id").eq("business_id", p.businessId);
    expect(settings.data).toEqual([]);
  });

  it("Betrieb kann sich nicht selbst freischalten", async () => {
    await p.client.from("businesses").update({ status: "active" } as never).eq("id", p.businessId);
    const viaRpc = await p.client.rpc("approve_business", { p_business_id: p.businessId, p_admin: p.userId });
    expect(viaRpc.error).not.toBeNull();
    const { data } = await adminClient().from("businesses").select("status").eq("id", p.businessId).single();
    expect(data!.status).toBe("pending");
  });

  it("nach der Freischaltung hat der Betrieb Zugriff und die Testphase beginnt neu", async () => {
    await adminClient().from("subscriptions").update({ trial_ends_at: new Date(Date.now() - 86400_000).toISOString() }).eq("business_id", p.businessId);
    const { data: ok, error } = await adminClient().rpc("approve_business", { p_business_id: p.businessId, p_admin: p.userId });
    expect(error).toBeNull();
    expect(ok).toBe(true);
    const { error: insertError } = await p.client.from("customers").insert({ business_id: p.businessId, name: "Jetzt geht es" });
    expect(insertError).toBeNull();
    const { data: sub } = await adminClient().from("subscriptions").select("trial_ends_at").eq("business_id", p.businessId).single();
    const days = (new Date(sub!.trial_ends_at!).getTime() - Date.now()) / 86400_000;
    expect(days).toBeGreaterThan(13.9);
  });

  it("zweite Freischaltung und Freischaltung gesperrter Betriebe ändern nichts", async () => {
    const { data: again } = await adminClient().rpc("approve_business", { p_business_id: p.businessId, p_admin: p.userId });
    expect(again).toBe(false);
    await adminClient().from("businesses").update({ status: "suspended" }).eq("id", p.businessId);
    const { data: suspended } = await adminClient().rpc("approve_business", { p_business_id: p.businessId, p_admin: p.userId });
    expect(suspended).toBe(false);
    const { data } = await adminClient().from("businesses").select("status").eq("id", p.businessId).single();
    expect(data!.status).toBe("suspended");
  });
});
