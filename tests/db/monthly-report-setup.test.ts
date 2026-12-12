/**
 * Monatsbericht (lead_outcomes, conversation_activity) und Einrichtung durch den Plattformbetreiber
 * (admin_create_business, Einladungslinks). Prüft Zählregeln, Mandantentrennung und dass nur die
 * Service-Role Betriebe anlegen und Einladungen erzeugen oder einlösen kann.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { adminClient, anonClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

let a: TestTenant;
let b: TestTenant;
const FROM = new Date(Date.now() - 86400_000).toISOString();
const TO = new Date(Date.now() + 86400_000).toISOString();
const hash = (t: string) => createHash("sha256").update(t).digest("hex");

beforeAll(async () => {
  a = await createTenant("bericht-a");
  b = await createTenant("bericht-b");
});
afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
});

describe("Monatsbericht: Auswertungsfunktionen", () => {
  it("liefert je Anfrage Termin, Auftrag und Umsatz, nur für den eigenen Betrieb", async () => {
    const db = adminClient();
    const { data: won } = await db
      .from("leads")
      .insert({ business_id: a.businessId, customer_name: "Kunde", concern: "Wallbox", source: "widget", won_value_cents: 120_000 })
      .select("id")
      .single();
    const { data: open } = await db
      .from("leads")
      .insert({ business_id: a.businessId, customer_name: "Kunde", concern: "Steckdose", source: "widget" })
      .select("id")
      .single();
    const { data: done } = await db
      .from("leads")
      .insert({ business_id: a.businessId, customer_name: "Kunde", concern: "Licht", source: "phone", status: "completed" })
      .select("id")
      .single();

    const { data, error } = await a.client.rpc("lead_outcomes", { p_business_id: a.businessId, p_from: FROM, p_to: TO });
    expect(error).toBeNull();
    const byId = new Map((data ?? []).map((r) => [r.lead_id, r]));
    expect(byId.size).toBe(3);
    expect(byId.get(won!.id)).toMatchObject({ source: "widget", is_won: true, revenue_cents: 120_000 });
    expect(byId.get(open!.id)).toMatchObject({ is_won: false, revenue_cents: 0, has_appointment: false });
    expect(byId.get(done!.id)).toMatchObject({ source: "phone", is_won: true, revenue_cents: 0 });
    // Keine Inhalte in der Antwort
    expect(Object.keys(data![0]).sort()).toEqual(["created_at", "has_appointment", "is_won", "lead_id", "paid_cents", "revenue_cents", "source"]);

    // lead_funnel nutzt dieselben Regeln
    const { data: funnel } = await a.client.rpc("lead_funnel", { p_business_id: a.businessId, p_from: FROM, p_to: TO });
    const widget = funnel!.find((r) => r.source === "widget")!;
    expect(widget).toMatchObject({ leads: 2, won: 1, revenue_cents: 120_000 });

    // Betrieb B sieht über die Funktion nichts von A
    const { data: foreign } = await b.client.rpc("lead_outcomes", { p_business_id: a.businessId, p_from: FROM, p_to: TO });
    expect(foreign ?? []).toHaveLength(0);
    const { error: anonError } = await anonClient().rpc("lead_outcomes", { p_business_id: a.businessId, p_from: FROM, p_to: TO });
    expect(anonError).not.toBeNull();
  });

  it("meldet Gespräche mit Kanal und ob die KI geantwortet hat, ohne Inhalte", async () => {
    const db = adminClient();
    const { data: c1 } = await db.from("conversations").insert({ business_id: a.businessId, channel: "widget" }).select("id").single();
    const { data: c2 } = await db.from("conversations").insert({ business_id: a.businessId, channel: "widget" }).select("id").single();
    await db.from("messages").insert([
      { business_id: a.businessId, conversation_id: c1!.id, role: "customer", content: "Hallo" },
      { business_id: a.businessId, conversation_id: c1!.id, role: "assistant", content: "Guten Tag" },
      { business_id: a.businessId, conversation_id: c2!.id, role: "customer", content: "Hallo" },
    ]);
    const { data, error } = await a.client.rpc("conversation_activity", { p_business_id: a.businessId, p_from: FROM, p_to: TO });
    expect(error).toBeNull();
    const byId = new Map((data ?? []).map((r) => [r.conversation_id, r]));
    expect(byId.get(c1!.id)?.ai_replied).toBe(true);
    expect(byId.get(c2!.id)?.ai_replied).toBe(false);
    expect(Object.keys(data![0]).sort()).toEqual(["ai_replied", "channel", "conversation_id", "created_at"]);

    const { data: foreign } = await b.client.rpc("conversation_activity", { p_business_id: a.businessId, p_from: FROM, p_to: TO });
    expect(foreign ?? []).toHaveLength(0);
    const { error: anonError } = await anonClient().rpc("conversation_activity", { p_business_id: a.businessId, p_from: FROM, p_to: TO });
    expect(anonError).not.toBeNull();
  });
});

describe("Einrichtung durch den Plattformbetreiber", () => {
  let adminId: string;
  let ownerId: string;
  let businessId: string;

  beforeAll(async () => {
    const db = adminClient();
    const { data: adm } = await db.auth.admin.createUser({ email: `test-plattform-${randomUUID().slice(0, 8)}@example.test`, email_confirm: true });
    adminId = adm.user!.id;
    await db.from("platform_admins").insert({ user_id: adminId });
    const { data: owner } = await db.auth.admin.createUser({ email: `test-inhaber-${randomUUID().slice(0, 8)}@example.test`, email_confirm: true });
    ownerId = owner.user!.id;
  });
  afterAll(async () => {
    const db = adminClient();
    if (businessId) await db.from("businesses").delete().eq("id", businessId);
    await db.from("platform_admins").delete().eq("user_id", adminId);
    await db.auth.admin.deleteUser(ownerId);
    await db.auth.admin.deleteUser(adminId);
  });

  const args = (owner: string, admin: string, withoutCard = false) => ({
    p_admin: admin,
    p_owner: owner,
    p_name: "Elektro Eingerichtet",
    p_contact_name: "Inhaber Test",
    p_industry: "elektro",
    p_phone: "0301111111",
    p_email: "inhaber@example.test",
    p_street: "Weg 1",
    p_postal_code: "10115",
    p_city: "Berlin",
    p_website: `https://eingerichtet-${randomUUID().slice(0, 8)}.example.test`,
    p_trial_without_card: withoutCard,
  });

  it("Betriebe und Fremde können keinen Betrieb für andere anlegen", async () => {
    const { error } = await a.client.rpc("admin_create_business", args(ownerId, a.userId));
    expect(error).not.toBeNull();
    const { error: anonError } = await anonClient().rpc("admin_create_business", args(ownerId, adminId));
    expect(anonError).not.toBeNull();
  });

  it("verlangt einen Plattform-Admin als Auslöser", async () => {
    const { error } = await adminClient().rpc("admin_create_business", args(ownerId, a.userId));
    expect(error?.message).toContain("Kein Plattform-Admin");
  });

  it("legt einen freigeschalteten Betrieb mit Inhaber an; Testphase braucht weiter eine Karte", async () => {
    const db = adminClient();
    const { data, error } = await db.rpc("admin_create_business", args(ownerId, adminId));
    expect(error).toBeNull();
    businessId = data!;
    const { data: biz } = await db.from("businesses").select("status, approved_by, approved_at").eq("id", businessId).single();
    expect(biz).toMatchObject({ status: "active", approved_by: adminId });
    const { data: member } = await db.from("business_members").select("role").eq("business_id", businessId).eq("user_id", ownerId).single();
    expect(member?.role).toBe("owner");
    const { data: sub } = await db.from("subscriptions").select("status, card_verified_at").eq("business_id", businessId).single();
    expect(sub).toMatchObject({ status: "trialing", card_verified_at: null });
    const { data: settings } = await db.from("business_settings").select("business_id").eq("business_id", businessId).single();
    expect(settings).not.toBeNull();
  });

  it("ein Konto bekommt keinen zweiten Betrieb", async () => {
    const { error } = await adminClient().rpc("admin_create_business", args(ownerId, adminId));
    expect(error?.message).toContain("bereits zu einem Betrieb");
    const { error: tenantOwner } = await adminClient().rpc("admin_create_business", args(a.userId, adminId));
    expect(tenantOwner).not.toBeNull();
  });

  it("Testphase ohne Karte nur, wenn der Betreiber es ausdrücklich wählt", async () => {
    const db = adminClient();
    const { data: u } = await db.auth.admin.createUser({ email: `test-ohnekarte-${randomUUID().slice(0, 8)}@example.test`, email_confirm: true });
    const { data: id } = await db.rpc("admin_create_business", args(u.user!.id, adminId, true));
    const { data: sub } = await db.from("subscriptions").select("card_verified_at").eq("business_id", id!).single();
    expect(sub?.card_verified_at).not.toBeNull();
    await db.from("businesses").delete().eq("id", id!);
    await db.auth.admin.deleteUser(u.user!.id);
  });

  it("Einladungslink: nur Service-Role, einmalig, ein neuer Link ersetzt den alten", async () => {
    const db = adminClient();
    const t1 = randomBytes(32).toString("base64url");
    const t2 = randomBytes(32).toString("base64url");

    for (const client of [a.client, anonClient()]) {
      expect((await client.rpc("create_owner_invite", { p_business_id: businessId, p_token_hash: hash(t1), p_admin: adminId })).error).not.toBeNull();
      expect((await client.rpc("redeem_owner_invite", { p_token_hash: hash(t1) })).error).not.toBeNull();
      expect((await client.rpc("owner_invite_status", { p_business_id: businessId })).error).not.toBeNull();
    }

    const { data: expires, error } = await db.rpc("create_owner_invite", { p_business_id: businessId, p_token_hash: hash(t1), p_admin: adminId });
    expect(error).toBeNull();
    const days = (new Date(expires!).getTime() - Date.now()) / 86400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);

    // Zweiter Link macht den ersten ungültig
    await db.rpc("create_owner_invite", { p_business_id: businessId, p_token_hash: hash(t2), p_admin: adminId });
    expect((await db.rpc("redeem_owner_invite", { p_token_hash: hash(t1) })).data).toHaveLength(0);

    const { data: first } = await db.rpc("redeem_owner_invite", { p_token_hash: hash(t2) });
    expect(first).toEqual([{ user_id: ownerId, business_id: businessId }]);
    const { data: again } = await db.rpc("redeem_owner_invite", { p_token_hash: hash(t2) });
    expect(again).toHaveLength(0);

    const { data: status } = await db.rpc("owner_invite_status", { p_business_id: businessId });
    expect(status?.[0].used_at).not.toBeNull();
    expect(Object.keys(status![0]).sort()).toEqual(["created_at", "expires_at", "revoked_at", "used_at"]);
  });

  it("Betriebe können Einladungslinks nicht lesen", async () => {
    // Tabelle liegt im Schema private, das die API nicht ausliefert.
    const { error } = await a.client.schema("private" as "public").from("owner_invites" as "leads").select("*");
    expect(error).not.toBeNull();
  });
});
