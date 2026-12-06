/**
 * Datenbankfunktionen des Chatwidgets (widget_*): Die Mandantentrennung liegt in der Datenbank.
 * Geprüft wird direkt gegen PostgREST, also ohne den TypeScript-Code, der sie sonst aufruft:
 *   * anon und eingeloggte Nutzer können die Funktionen nicht aufrufen (sonst ginge es am Rate Limit vorbei),
 *   * mit der Widget-ID von A kommt man nicht an Unterhaltungen von B, auch nicht mit dem richtigen Token,
 *   * ohne passendes Token keine Daten und keine Schreibzugriffe.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomUUID } from "node:crypto";
import { adminClient, anonClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

type AnyClient = SupabaseClient;
const hash = (v: string) => createHash("sha256").update(v).digest("hex");

let a: TestTenant;
let b: TestTenant;
const tokenB = `token-${randomUUID()}`;
let convB: string;

const svc = () => adminClient() as AnyClient;

async function activate(t: TestTenant) {
  await adminClient().from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
}

beforeAll(async () => {
  a = await createTenant("wf-a");
  b = await createTenant("wf-b");
  await activate(a);
  await activate(b);
  const { data, error } = await svc().rpc("widget_start_conversation", { p_public_id: b.publicId, p_token_hash: hash(tokenB) });
  if (error) throw error;
  convB = data as string;
});

afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
});

describe("Aufrufrechte", () => {
  const calls: [string, Record<string, unknown>][] = [
    ["widget_resolve", { p_public_id: "x" }],
    ["widget_knowledge", { p_public_id: "x" }],
    ["widget_start_conversation", { p_public_id: "x", p_token_hash: "x" }],
    ["widget_authorize", { p_public_id: "x", p_conversation_id: randomUUID(), p_token_hash: "x" }],
    ["widget_list_messages", { p_public_id: "x", p_conversation_id: randomUUID(), p_token_hash: "x" }],
    ["widget_save_contact", { p_public_id: "x", p_conversation_id: randomUUID(), p_token_hash: "x", p_name: "n", p_phone: "", p_email: "", p_concern: "c", p_city: "" }],
  ];

  it.each(calls)("anon darf %s nicht aufrufen", async (fn, args) => {
    const { error } = await (anonClient() as AnyClient).rpc(fn, args);
    expect(error?.code).toBe("42501");
  });

  it.each(calls)("ein eingeloggter Betrieb darf %s nicht aufrufen", async (fn, args) => {
    const { error } = await (a.client as AnyClient).rpc(fn, args);
    expect(error?.code).toBe("42501");
  });
});

describe("Mandantentrennung in den Funktionen", () => {
  it("mit Widget-ID und Token von B klappt der Zugriff", async () => {
    const { data, error } = await svc().rpc("widget_authorize", { p_public_id: b.publicId, p_conversation_id: convB, p_token_hash: hash(tokenB) });
    expect(error).toBeNull();
    expect(data).toMatchObject({ id: convB, status: "ai_active" });
  });

  it("mit der Widget-ID von A kommt man nicht an die Unterhaltung von B, auch mit richtigem Token", async () => {
    const args = { p_public_id: a.publicId, p_conversation_id: convB, p_token_hash: hash(tokenB) };
    for (const fn of ["widget_authorize", "widget_list_messages", "widget_lead"]) {
      const { error } = await svc().rpc(fn, args);
      expect(error?.message, fn).toBe("widget_unauthorized");
    }
    const save = await svc().rpc("widget_save_contact", { ...args, p_name: "Eindringling", p_phone: "0301234567", p_email: "", p_concern: "Test", p_city: "" });
    expect(save.error?.message).toBe("widget_unauthorized");
    const msg = await svc().rpc("widget_add_customer_message", { ...args, p_content: "Hallo" });
    expect(msg.error?.message).toBe("widget_unauthorized");
  });

  it("mit falschem Token gibt es keine Daten und keine Schreibzugriffe", async () => {
    const args = { p_public_id: b.publicId, p_conversation_id: convB, p_token_hash: hash("falsch") };
    const list = await svc().rpc("widget_list_messages", args);
    expect(list.error?.message).toBe("widget_unauthorized");
    const msg = await svc().rpc("widget_add_customer_message", { ...args, p_content: "Hallo" });
    expect(msg.error?.message).toBe("widget_unauthorized");
    const notify = await svc().rpc("widget_notify_handoff", { ...args, p_title: "t", p_body: "b" });
    expect(notify.error?.message).toBe("widget_unauthorized");

    const { data: messages } = await svc().from("messages").select("role").eq("conversation_id", convB);
    expect(messages).toEqual([{ role: "assistant" }]);
    const { data: notes } = await svc().from("notifications").select("id").eq("business_id", b.businessId).eq("type", "human_handoff");
    expect(notes).toEqual([]);
  });

  it("Kontaktdaten landen beim Betrieb der Unterhaltung", async () => {
    const args = { p_public_id: b.publicId, p_conversation_id: convB, p_token_hash: hash(tokenB) };
    const { data, error } = await svc().rpc("widget_save_contact", { ...args, p_name: "Kundin B", p_phone: "", p_email: "Kundin.B@Example.test", p_concern: "Wallbox", p_city: "" });
    expect(error).toBeNull();
    const leadId = (data as { lead_id: string }).lead_id;
    const { data: lead } = await svc().from("leads").select("business_id, customer_id").eq("id", leadId).single();
    expect(lead!.business_id).toBe(b.businessId);
    // Gleiche E-Mail in anderer Schreibweise: derselbe Kunde, keine Dublette.
    await svc().rpc("widget_save_contact", { ...args, p_name: "Kundin B", p_phone: "", p_email: "kundin.b@example.test", p_concern: "Wallbox", p_city: "" });
    const { data: customers } = await svc().from("customers").select("id").eq("business_id", b.businessId);
    expect(customers).toEqual([{ id: lead!.customer_id }]);
    const { data: inA } = await svc().from("customers").select("id").eq("business_id", a.businessId);
    expect(inA).toEqual([]);
  });

  it("Termin- und Leistungsdaten sind nur über die eigene Widget-ID erreichbar", async () => {
    const { data: service } = await svc().from("services").insert({ business_id: b.businessId, name: "Nur B", duration_minutes: 90 }).select("id").single();
    const fromA = await svc().rpc("widget_service_duration", { p_public_id: a.publicId, p_service_id: service!.id });
    expect(fromA.data).toBeNull();
    const fromB = await svc().rpc("widget_service_duration", { p_public_id: b.publicId, p_service_id: service!.id });
    expect(fromB.data).toBe(90);
  });

  it("gesperrte oder nicht eingerichtete Betriebe sind nicht erreichbar", async () => {
    await adminClient().from("businesses").update({ status: "suspended" }).eq("id", a.businessId);
    const { error } = await svc().rpc("widget_resolve", { p_public_id: a.publicId });
    expect(error?.message).toBe("widget_not_found");
    await adminClient().from("businesses").update({ status: "active" }).eq("id", a.businessId);
  });

  it("beendete Unterhaltungen nehmen keine Nachrichten mehr an", async () => {
    const token = `token-${randomUUID()}`;
    const { data: conv } = await svc().rpc("widget_start_conversation", { p_public_id: b.publicId, p_token_hash: hash(token) });
    await svc().from("conversations").update({ status: "closed" }).eq("id", conv as string);
    const args = { p_public_id: b.publicId, p_conversation_id: conv as string, p_token_hash: hash(token) };
    const auth = await svc().rpc("widget_authorize", args);
    expect(auth.data).toMatchObject({ status: "closed" });
    const msg = await svc().rpc("widget_add_customer_message", { ...args, p_content: "Hallo" });
    expect(msg.error?.message).toBe("widget_closed");
  });

  it("schließt das Team während der KI-Antwort, gehen Antwort und Übergabe-Hinweis nicht verloren", async () => {
    const token = `token-${randomUUID()}`;
    const { data: conv } = await svc().rpc("widget_start_conversation", { p_public_id: b.publicId, p_token_hash: hash(token) });
    const args = { p_public_id: b.publicId, p_conversation_id: conv as string, p_token_hash: hash(token) };
    expect((await svc().rpc("widget_add_customer_message", { ...args, p_content: "Bitte Rückruf" })).error).toBeNull();
    await svc().from("conversations").update({ status: "closed" }).eq("id", conv as string);
    const reply = await svc().rpc("widget_record_reply", {
      ...args, p_content: "Wir rufen zurück.", p_metadata: {}, p_provider: "test", p_model: "test", p_input_tokens: 1, p_output_tokens: 1, p_outcome: "ok",
    });
    expect(reply.error).toBeNull();
    expect((await svc().rpc("widget_notify_handoff", { ...args, p_title: "Rückruf", p_body: "Bitte Rückruf" })).error).toBeNull();
    const { data: usage } = await svc().from("ai_usage").select("id").eq("conversation_id", conv as string);
    expect(usage).toHaveLength(1);
  });
});
