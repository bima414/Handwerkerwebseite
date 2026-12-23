/**
 * Vorführmodus: Musterbetrieb und Beispieldaten. Prüft, dass ein echter Betrieb weder zum Musterbetrieb werden
 * noch Beispieldaten bekommen kann, dass Nutzer die Schalter nicht direkt setzen können und dass die
 * Mandantentrennung in beide Richtungen gilt.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { adminClient, anonClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import { buildDemoData } from "../../src/lib/demo/data";

const db = adminClient();
let real: TestTenant;
let realLead = "";
let demoId = "";
let owner = { id: "", email: `muster-${randomUUID().slice(0, 8)}@example.test`, password: `Test-${randomUUID()}-1` };
const demo = anonClient();

beforeAll(async () => {
  real = await createTenant("echt");
  await db.from("platform_admins").insert({ user_id: real.userId });
  const { data: lead } = await db.from("leads").insert({ business_id: real.businessId, customer_name: "Echter Kunde", concern: "Vertraulich", source: "widget" }).select("id").single();
  realLead = lead!.id;
  const { data: user } = await db.auth.admin.createUser({ email: owner.email, password: owner.password, email_confirm: true });
  owner = { ...owner, id: user.user!.id };
  const { data, error } = await db.rpc("admin_create_demo_business", { p_admin: real.userId, p_owner: owner.id });
  if (error) throw error;
  demoId = data!;
  await demo.auth.signInWithPassword({ email: owner.email, password: owner.password });
});
afterAll(async () => {
  await db.from("businesses").delete().eq("id", demoId);
  await db.auth.admin.deleteUser(owner.id);
  await deleteTenant(real);
});

describe("Musterbetrieb", () => {
  it("startet mit ausgeschaltetem Vorführmodus und ohne E-Mail-Automatik", async () => {
    const { data: b } = await db.from("businesses").select("is_demo, demo_mode, status, email").eq("id", demoId).single();
    expect(b).toEqual({ is_demo: true, demo_mode: false, status: "active", email: null });
    const { data: s } = await db.from("business_settings").select("email_notifications, lead_confirmation_email, auto_feedback_request").eq("business_id", demoId).single();
    expect(s).toEqual({ email_notifications: false, lead_confirmation_email: false, auto_feedback_request: false });
  });

  it("bekommt Beispieldaten; Auffrischen ersetzt sie vollständig und verschickt nichts", async () => {
    const d = buildDemoData();
    for (let i = 0; i < 2; i++) {
      const { error } = await db.rpc("reset_demo_business", { p_business_id: demoId, p_data: buildDemoData() });
      expect(error).toBeNull();
    }
    for (const [table, n] of [["leads", d.leads.length], ["customers", d.customers.length], ["appointments", d.appointments.length], ["messages", d.messages.length], ["notifications", d.notifications.length]] as const) {
      const { count } = await demo.from(table).select("*", { count: "exact", head: true });
      expect(count, table).toBe(n);
    }
    const { count: mails } = await db.from("email_outbox").select("*", { count: "exact", head: true }).eq("business_id", demoId);
    expect(mails).toBe(0);
    const { count: unpushed } = await db.from("notifications").select("*", { count: "exact", head: true }).eq("business_id", demoId).is("pushed_at", null);
    expect(unpushed).toBe(0);
  });

  it("Fehler beim Auffrischen lässt die alten Daten stehen", async () => {
    const broken = buildDemoData();
    broken.leads[0].status = "gibt-es-nicht";
    const { error } = await db.rpc("reset_demo_business", { p_business_id: demoId, p_data: broken });
    expect(error).not.toBeNull();
    const { count } = await demo.from("leads").select("*", { count: "exact", head: true });
    expect(count).toBe(broken.leads.length);
  });
});

describe("Schutz echter Betriebe", () => {
  it("Beispieldaten werden in einem echten Betrieb abgelehnt, seine Daten bleiben", async () => {
    const { error } = await db.rpc("reset_demo_business", { p_business_id: real.businessId, p_data: buildDemoData() });
    expect(error?.code).toBe("42501");
    const { data } = await real.client.from("leads").select("id");
    expect(data).toEqual([{ id: realLead }]);
  });

  it("ein echter Betrieb wird nie zum Musterbetrieb, auch nicht über die Service-Role, und umgekehrt", async () => {
    expect((await db.from("businesses").update({ is_demo: true }).eq("id", real.businessId)).error).not.toBeNull();
    expect((await db.from("businesses").update({ is_demo: false }).eq("id", demoId)).error).not.toBeNull();
    expect((await db.from("businesses").update({ demo_mode: true }).eq("id", real.businessId)).error).not.toBeNull();
  });

  it("Nutzer können Schalter und Funktionen nicht direkt benutzen", async () => {
    for (const c of [real.client, demo]) {
      expect((await c.from("businesses").update({ is_demo: true }).eq("id", real.businessId)).error?.code).toBe("42501");
      expect((await c.from("businesses").update({ demo_mode: true }).eq("id", demoId)).error?.code).toBe("42501");
      expect((await c.rpc("reset_demo_business", { p_business_id: demoId, p_data: {} })).error?.code).toBe("42501");
      expect((await c.rpc("admin_create_demo_business", { p_admin: real.userId, p_owner: owner.id })).error?.code).toBe("42501");
    }
  });

  it("Mandantentrennung: Musterbetrieb und echter Betrieb sehen nichts voneinander", async () => {
    for (const table of ["leads", "customers", "conversations", "messages", "appointments", "notifications"] as const) {
      const { data: fromReal } = await real.client.from(table).select("business_id").eq("business_id", demoId);
      const { data: fromDemo } = await demo.from(table).select("business_id").eq("business_id", real.businessId);
      expect(fromReal, table).toEqual([]);
      expect(fromDemo, table).toEqual([]);
    }
    expect((await real.client.from("businesses").select("id").eq("id", demoId)).data).toEqual([]);
    expect((await demo.from("businesses").select("id").eq("id", real.businessId)).data).toEqual([]);
  });
});
