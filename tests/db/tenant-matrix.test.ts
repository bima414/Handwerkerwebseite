/**
 * Mandantentrennung für jede Tabelle mit business_id: Betrieb A versucht, Zeilen von Betrieb B zu lesen,
 * zu ändern, zu löschen und neue Zeilen in Betrieb B anzulegen. Alles läuft wie in Produktion über PostgREST
 * mit dem echten JWT von A (Rolle "authenticated").
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import { SERVICE_ONLY_TABLES, TENANT_TABLES, type TenantTable } from "./tenant-tables";

// Untypisierter Client: Die Tests iterieren generisch über Tabellennamen.
type AnyClient = SupabaseClient;

let a: TestTenant;
let b: TestTenant;
const seeded = new Map<TenantTable, Record<string, unknown>>();

/** Eine gültige Zeile pro Tabelle für Betrieb B (ohne business_id). */
function rowFor(table: TenantTable, ids: Record<string, string>): Record<string, unknown> {
  const later = (h: number) => new Date(Date.UTC(2031, 0, 6, h)).toISOString();
  switch (table) {
    case "customers": return { name: "Kunde von B", email: "kunde-b@example.test" };
    case "conversations": return { channel: "internal" };
    case "leads": return { customer_name: "Kunde von B", concern: "Wallbox" };
    case "messages": return { conversation_id: ids.conversation, role: "staff", content: "Interne Notiz von B" };
    case "services": return { name: "Wallbox-Montage" };
    case "knowledge_documents": return { title: "Preisliste", content: "Nur für B" };
    case "time_off": return { starts_at: later(8), ends_at: later(9) };
    case "appointments": return { title: "Termin B", starts_at: later(10), ends_at: later(11) };
    case "feedback": return { token_hash: `hash-${randomUUID()}` };
    case "email_outbox": return { kind: "feedback_request", feedback_id: ids.feedback };
    case "notifications": return { type: "system", title: "Nur für B" };
    case "offers": return { title: "Angebot B" };
    case "push_subscriptions": return { user_id: ids.user, endpoint: `https://fcm.googleapis.com/fcm/send/b-${randomUUID()}`, p256dh: "key", auth: "auth" };
    case "offer_items": return { offer_id: ids.offer, description: "Position B" };
    case "invoices": return { title: "Rechnung B" };
    case "invoice_items": return { invoice_id: ids.invoice, description: "Position B" };
    case "integrations": return { provider: "whatsapp" };
    case "integration_secrets": return { provider: "google_calendar", ciphertext: "v1.nur-fuer-b.geheim.0000000000" };
    case "activity_logs": return { action: "test.b" };
    case "ai_usage": return { provider: "test", model: "test" };
    case "error_logs": return { source: "test", message: "Fehler bei B" };
    case "support_tickets": return { subject: "Hilfe von B", body: "Text" };
    case "business_settings": return {};
    case "subscriptions": return { plan_id: "basic" };
    case "business_members": return { role: "staff" };
    case "mail_accounts": return { email_address: "info@b.example.test", imap_host: "imap.example.test", imap_port: 993, smtp_host: "smtp.example.test", smtp_port: 465, username: "info@b.example.test" };
    case "mail_messages": return { account_id: ids.mail_account, uid_validity: 1, uid: 1, from_address: "amt@example.test", subject: "Bescheid für B", received_at: later(7), body_text: "Nur für B" };
    case "mail_drafts": return { message_id: ids.mail_message, source: "ki", body: "Entwurf für B" };
    case "channel_numbers": return { channel: "phone", provider: "twilio", external_id: `+4930${Math.floor(Math.random() * 1e8)}` };
  }
}

/** Filter, der genau die angelegte Zeile von B trifft. */
function matchFor(table: TenantTable): Record<string, unknown> {
  const row = seeded.get(table)!;
  if (table === "business_settings" || table === "subscriptions") return { business_id: b.businessId };
  if (table === "business_members") return { business_id: b.businessId, user_id: b.userId };
  if (table === "integration_secrets") return { business_id: b.businessId, provider: "google_calendar" };
  return { id: row.id };
}

beforeAll(async () => {
  a = await createTenant("matrix-a");
  b = await createTenant("matrix-b");
  const admin = adminClient() as AnyClient;
  // Premium für B, damit alle Tabellen befüllbar sind (Seed läuft ohnehin als Service-Role).
  await admin.from("subscriptions").update({ plan_id: "premium", status: "active" }).eq("business_id", b.businessId);

  const ids: Record<string, string> = { user: b.userId };
  const order: TenantTable[] = ["conversations", "offers", "invoices", "feedback", "mail_accounts", "mail_messages"];
  for (const t of order) {
    const { data, error } = await admin.from(t).insert({ business_id: b.businessId, ...rowFor(t, ids) }).select("*").single();
    if (error) throw new Error(`${t}: ${error.message}`);
    seeded.set(t, data);
    ids[t.replace(/s$/, "")] = data.id;
  }
  for (const t of TENANT_TABLES) {
    if (seeded.has(t)) continue;
    if (t === "business_settings" || t === "subscriptions" || t === "business_members") {
      const { data } = await admin.from(t).select("*").eq("business_id", b.businessId).limit(1).single();
      seeded.set(t, data);
      continue;
    }
    const { data, error } = await admin.from(t).insert({ business_id: b.businessId, ...rowFor(t, ids) }).select("*").single();
    if (error) throw new Error(`${t}: ${error.message}`);
    seeded.set(t, data);
  }
});

afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
});

describe.each(TENANT_TABLES)("Mandantentrennung in %s", (table) => {
  it("A liest keine Zeile von B", async () => {
    const client = a.client as AnyClient;
    const byId = await client.from(table).select("*").match(matchFor(table));
    if (SERVICE_ONLY_TABLES.includes(table)) {
      // Kein Recht auf die Tabelle: PostgREST antwortet mit "permission denied", nicht mit leerer Liste.
      expect(byId.error?.code).toBe("42501");
    } else {
      expect(byId.error).toBeNull();
    }
    expect(byId.data ?? []).toEqual([]);
    const byBusiness = await client.from(table).select("*").eq("business_id", b.businessId);
    expect(byBusiness.data ?? []).toEqual([]);
  });

  it("A ändert keine Zeile von B", async () => {
    const client = a.client as AnyClient;
    const { data } = await client.from(table).update({ business_id: b.businessId }).match(matchFor(table)).select("*");
    expect(data ?? []).toEqual([]);
  });

  it("A löscht keine Zeile von B", async () => {
    const client = a.client as AnyClient;
    const { data } = await client.from(table).delete().match(matchFor(table)).select("*");
    expect(data ?? []).toEqual([]);
    const still = await (adminClient() as AnyClient).from(table).select("*").match(matchFor(table));
    expect(still.data).toHaveLength(1);
  });

  it("A legt keine Zeile in Betrieb B an (RLS lehnt ab, bevor Constraints greifen)", async () => {
    const client = a.client as AnyClient;
    const ids = {
      conversation: seeded.get("conversations")!.id as string,
      offer: seeded.get("offers")!.id as string,
      invoice: seeded.get("invoices")!.id as string,
      feedback: seeded.get("feedback")!.id as string,
      mail_account: seeded.get("mail_accounts")!.id as string,
      mail_message: seeded.get("mail_messages")!.id as string,
      user: b.userId,
    };
    const extra = table === "business_members" ? { user_id: a.userId } : {};
    const { error } = await client.from(table).insert({ business_id: b.businessId, ...rowFor(table, ids), ...extra });
    expect(error?.code).toBe("42501");
  });
});

describe("Mitgliedschaften und Profile", () => {
  it("ein Inhaber kann keinen fremden Nutzer in seinen Betrieb eintragen", async () => {
    const { error } = await a.client.from("business_members").insert({ business_id: a.businessId, user_id: b.userId, role: "staff" });
    expect(error?.code).toBe("42501");
    const { data } = await adminClient().from("business_members").select("business_id").eq("user_id", b.userId);
    expect(data).toEqual([{ business_id: b.businessId }]);
  });

  it("A liest und ändert das Nutzerprofil von B nicht", async () => {
    await adminClient().from("users").update({ phone: "0170-nur-fuer-b" }).eq("id", b.userId);
    const { data } = await a.client.from("users").select("*").eq("id", b.userId);
    expect(data).toEqual([]);
    const { data: upd } = await a.client.from("users").update({ full_name: "Gekapert" }).eq("id", b.userId).select("id");
    expect(upd ?? []).toEqual([]);
    const { data: check } = await adminClient().from("users").select("full_name, phone").eq("id", b.userId).single();
    expect(check).toEqual({ full_name: "Test matrix-b", phone: "0170-nur-fuer-b" });
  });
});
