/**
 * Nutzer-Verweise (assigned_to, created_by, approved_by, author_id, taken_over_by, notifications.user_id)
 * dürfen nur auf Mitglieder desselben Betriebs zeigen. Sonst ließe sich über die Fehlermeldung des
 * Fremdschlüssels herausfinden, ob eine beliebige Nutzer-UUID auf der Plattform existiert.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

type AnyClient = SupabaseClient;

/** Tabelle und Spalte, die auf public.users zeigen (ohne business_members, dort ist Insert gesperrt). */
const MEMBER_REFS: [string, string][] = [
  ["appointments", "created_by"],
  ["conversations", "taken_over_by"],
  ["feedback", "created_by"],
  ["invoices", "created_by"],
  ["invoices", "approved_by"],
  ["knowledge_documents", "created_by"],
  ["leads", "assigned_to"],
  ["messages", "author_id"],
  ["notifications", "user_id"],
  ["offers", "created_by"],
  ["offers", "approved_by"],
  ["support_tickets", "created_by"],
];

let a: TestTenant;
let b: TestTenant;
const rows = new Map<string, string>();

function rowFor(table: string, conversationId: string): Record<string, unknown> {
  const later = (h: number) => new Date(Date.UTC(2032, 0, 6, h)).toISOString();
  switch (table) {
    case "appointments": return { title: "Termin", starts_at: later(10), ends_at: later(11) };
    case "conversations": return { channel: "internal" };
    case "feedback": return { token_hash: `hash-${randomUUID()}` };
    case "invoices": return { title: "Rechnung" };
    case "knowledge_documents": return { title: "Preisliste", content: "Text" };
    case "leads": return { customer_name: "Kunde", concern: "Wallbox" };
    case "messages": return { conversation_id: conversationId, role: "staff", content: "Notiz" };
    case "notifications": return { type: "system", title: "Hinweis" };
    case "offers": return { title: "Angebot" };
    case "support_tickets": return { subject: "Hilfe", body: "Text", created_by: a.userId };
    default: throw new Error(table);
  }
}

beforeAll(async () => {
  a = await createTenant("refs-a");
  b = await createTenant("refs-b");
  const admin = adminClient() as AnyClient;
  const { data: conv } = await admin.from("conversations").insert({ business_id: a.businessId, channel: "internal" }).select("id").single();
  for (const table of new Set(MEMBER_REFS.map(([t]) => t))) {
    const { data, error } = await admin.from(table).insert({ business_id: a.businessId, ...rowFor(table, conv!.id) }).select("id").single();
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.set(table, data.id);
  }
});

afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
});

describe.each(MEMBER_REFS)("%s.%s", (table, column) => {
  // Service-Role umgeht RLS, Trigger laufen trotzdem: so wird der Trigger selbst geprüft.
  const set = (value: string) =>
    (adminClient() as AnyClient).from(table).update({ [column]: value }).eq("id", rows.get(table)!).select("id");

  it("lehnt einen Nutzer aus einem anderen Betrieb ab", async () => {
    const { error } = await set(b.userId);
    expect(error?.code).toBe("42501");
  });

  it("lehnt eine nicht existierende UUID mit derselben Antwort ab (kein Existenz-Orakel)", async () => {
    const other = await set(b.userId);
    const missing = await set(randomUUID());
    expect(missing.error?.code).toBe("42501");
    expect(missing.error?.message).toBe(other.error?.message);
  });

  it("erlaubt ein Mitglied des eigenen Betriebs", async () => {
    const { error, data } = await set(a.userId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });
});

describe("über die API mit dem JWT des Inhabers", () => {
  it("Zuweisung einer Anfrage: fremder und unbekannter Nutzer sind nicht unterscheidbar", async () => {
    const { data: lead } = await a.client.from("leads").insert({ business_id: a.businessId, customer_name: "K", concern: "C" }).select("id").single();
    const foreign = await a.client.from("leads").update({ assigned_to: b.userId }).eq("id", lead!.id).select("id");
    const unknown = await a.client.from("leads").update({ assigned_to: randomUUID() }).eq("id", lead!.id).select("id");
    expect(foreign.error?.code).toBe("42501");
    expect(unknown.error?.code).toBe("42501");
    expect(unknown.error?.message).toBe(foreign.error?.message);
    const own = await a.client.from("leads").update({ assigned_to: a.userId }).eq("id", lead!.id).select("id");
    expect(own.error).toBeNull();
    expect(own.data).toHaveLength(1);
  });

  it("neue Anfrage mit fremdem Nutzer als Zuständigem wird abgelehnt", async () => {
    const { error } = await a.client.from("leads").insert({ business_id: a.businessId, customer_name: "K", concern: "C", assigned_to: b.userId });
    expect(error?.code).toBe("42501");
  });
});
