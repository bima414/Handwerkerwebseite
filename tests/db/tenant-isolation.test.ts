/**
 * Mandantentrennung: Betrieb A darf unter keinen Umständen auf Daten von Betrieb B zugreifen.
 * Läuft gegen die lokale Supabase-Instanz mit echten JWTs (Rolle "authenticated") und RLS.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

let a: TestTenant;
let b: TestTenant;
let customerB: string;
let leadB: string;
let conversationB: string;

beforeAll(async () => {
  a = await createTenant("a");
  b = await createTenant("b");

  const { data: c, error } = await b.client
    .from("customers")
    .insert({ business_id: b.businessId, name: "Kunde von B", email: "kunde-b@example.test" })
    .select("id")
    .single();
  if (error) throw error;
  customerB = c.id;

  const { data: conv, error: convErr } = await b.client
    .from("conversations")
    .insert({ business_id: b.businessId, channel: "internal" })
    .select("id")
    .single();
  if (convErr) throw convErr;
  conversationB = conv.id;

  const { data: l, error: leadErr } = await b.client
    .from("leads")
    .insert({ business_id: b.businessId, customer_name: "Kunde von B", concern: "Wallbox", customer_id: customerB })
    .select("id")
    .single();
  if (leadErr) throw leadErr;
  leadB = l.id;
});

afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
});

describe("Mandantentrennung (RLS)", () => {
  it("B sieht die eigenen Daten", async () => {
    const { data } = await b.client.from("customers").select("id").eq("id", customerB);
    expect(data).toHaveLength(1);
  });

  it.each(["customers", "leads", "conversations", "messages", "appointments", "services",
           "knowledge_documents", "feedback", "notifications", "offers", "invoices",
           "business_settings", "subscriptions", "time_off"] as const)(
    "A sieht keine Zeilen von B in %s",
    async (table) => {
      const { data, error } = await a.client.from(table).select("*").eq("business_id", b.businessId);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    },
  );

  it("A sieht den Betrieb B nicht und kann ihn nicht ändern", async () => {
    const { data } = await a.client.from("businesses").select("id").eq("id", b.businessId);
    expect(data).toEqual([]);
    const { data: updated } = await a.client
      .from("businesses")
      .update({ name: "Gekapert" })
      .eq("id", b.businessId)
      .select("id");
    expect(updated ?? []).toEqual([]);
    const { data: check } = await adminClient().from("businesses").select("name").eq("id", b.businessId).single();
    expect(check?.name).toBe("Elektro b");
  });

  it("A kann keine Daten in den Betrieb B schreiben", async () => {
    const { error } = await a.client
      .from("customers")
      .insert({ business_id: b.businessId, name: "Eingeschleust" });
    expect(error).not.toBeNull();
  });

  it("A kann Kunden von B weder ändern noch löschen", async () => {
    const { data: upd } = await a.client.from("customers").update({ name: "X" }).eq("id", customerB).select("id");
    expect(upd ?? []).toEqual([]);
    const { data: del } = await a.client.from("customers").delete().eq("id", customerB).select("id");
    expect(del ?? []).toEqual([]);
    const { data } = await adminClient().from("customers").select("name").eq("id", customerB).single();
    expect(data?.name).toBe("Kunde von B");
  });

  it("A kann keine eigene Anfrage mit einem Kunden von B verknüpfen (zusammengesetzter Fremdschlüssel)", async () => {
    const { error } = await a.client.from("leads").insert({
      business_id: a.businessId,
      customer_name: "Test",
      concern: "Test",
      customer_id: customerB,
    });
    expect(error).not.toBeNull();
  });

  it("A kann keine Nachricht in eine Unterhaltung von B schreiben", async () => {
    const { error } = await a.client.from("messages").insert({
      business_id: a.businessId,
      conversation_id: conversationB,
      role: "staff",
      content: "Hallo",
    });
    expect(error).not.toBeNull();
  });

  it("Datensätze können nicht in einen anderen Betrieb verschoben werden", async () => {
    const { error } = await b.client.from("leads").update({ business_id: a.businessId }).eq("id", leadB);
    expect(error).not.toBeNull();
  });

  it("A kann sich nicht selbst zum Mitglied von B machen", async () => {
    const { error } = await a.client
      .from("business_members")
      .insert({ business_id: b.businessId, user_id: a.userId, role: "admin" });
    expect(error).not.toBeNull();
  });

  it("A kann das eigene Abonnement nicht selbst ändern", async () => {
    const { data } = await a.client
      .from("subscriptions")
      .update({ plan_id: "premium", status: "active" })
      .eq("business_id", a.businessId)
      .select("id");
    expect(data ?? []).toEqual([]);
  });

  it("A kann sich nicht zum Plattform-Admin machen", async () => {
    const { error } = await a.client.from("platform_admins").insert({ user_id: a.userId });
    expect(error).not.toBeNull();
  });

  it("A kann den Sperrstatus des eigenen Betriebs nicht ändern", async () => {
    const { error } = await a.client.from("businesses").update({ status: "active" }).eq("id", a.businessId);
    expect(error).not.toBeNull();
  });

  it("Ein zweiter Betrieb pro Konto wird abgelehnt", async () => {
    const { error } = await a.client.rpc("create_business", {
      p_name: "Zweitbetrieb", p_contact_name: "A", p_industry: "elektro", p_phone: "1",
      p_email: "x@example.test", p_street: "x", p_postal_code: "1", p_city: "x",
    });
    expect(error).not.toBeNull();
  });

  it("Gleichzeitige Aufrufe legen nur einen Betrieb an", async () => {
    const admin = adminClient();
    const email = `test-race-${randomUUID().slice(0, 8)}@example.test`;
    const password = `Test-${randomUUID()}-1`;
    const { data: created } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    const userId = created.user!.id;
    try {
      const client = anonClient();
      await client.auth.signInWithPassword({ email, password });
      const args = {
        p_name: "Rennen GmbH", p_contact_name: "R", p_industry: "elektro", p_phone: "1",
        p_email: email, p_street: "x", p_postal_code: "1", p_city: "x",
      };
      const results = await Promise.all(Array.from({ length: 5 }, () => client.rpc("create_business", args)));
      expect(results.filter((r) => !r.error)).toHaveLength(1);
      const { data: owned } = await admin.from("business_members").select("business_id").eq("user_id", userId);
      expect(owned).toHaveLength(1);
      const { count } = await admin.from("businesses").select("id", { count: "exact", head: true }).eq("email", email);
      expect(count).toBe(1);
      await admin.from("businesses").delete().eq("id", owned![0].business_id);
    } finally {
      await admin.auth.admin.deleteUser(userId);
    }
  });

  it("Rate-Limit-Funktion ist für angemeldete Nutzer nicht aufrufbar", async () => {
    const { error } = await a.client.rpc("rate_limit_hit", { p_key: "x", p_limit: 1, p_window_seconds: 1 });
    expect(error).not.toBeNull();
  });

  it("Anonyme Besucher sehen keine Mandantendaten, aber die Tarife", async () => {
    const anon = anonClient();
    const { data: customers } = await anon.from("customers").select("*");
    expect(customers ?? []).toEqual([]);
    const { data: businesses } = await anon.from("businesses").select("*");
    expect(businesses ?? []).toEqual([]);
    const { data: plans } = await anon.from("plans").select("id");
    expect(plans?.map((p) => p.id).sort()).toEqual(["basic", "premium", "pro"]);
  });

  it("Gesperrte Betriebe verlieren den Datenzugriff", async () => {
    await adminClient().from("businesses").update({ status: "suspended" }).eq("id", b.businessId);
    const { data } = await b.client.from("customers").select("id");
    expect(data).toEqual([]);
    // Den eigenen Betrieb (inkl. Sperrstatus) sieht B weiterhin, um einen Hinweis anzeigen zu können.
    const { data: biz } = await b.client.from("businesses").select("status").eq("id", b.businessId).single();
    expect(biz?.status).toBe("suspended");
    await adminClient().from("businesses").update({ status: "active" }).eq("id", b.businessId);
  });
});

describe("Doppelbuchungsschutz (Datenbank)", () => {
  it("verhindert überlappende Termine inkl. Pufferzeit", async () => {
    const start = new Date("2030-03-04T08:00:00Z");
    const end = new Date("2030-03-04T09:00:00Z");
    const { error: e1 } = await a.client.from("appointments").insert({
      business_id: a.businessId, title: "Termin 1", starts_at: start.toISOString(), ends_at: end.toISOString(),
      buffer_minutes: 30,
    });
    expect(e1).toBeNull();

    // Beginnt im Puffer des ersten Termins → Konflikt
    const { error: e2 } = await a.client.from("appointments").insert({
      business_id: a.businessId, title: "Termin 2", starts_at: "2030-03-04T09:15:00Z", ends_at: "2030-03-04T10:00:00Z",
      buffer_minutes: 0,
    });
    expect(e2?.code).toBe("23P01");

    // Nach dem Puffer → erlaubt
    const { error: e3 } = await a.client.from("appointments").insert({
      business_id: a.businessId, title: "Termin 3", starts_at: "2030-03-04T09:30:00Z", ends_at: "2030-03-04T10:00:00Z",
      buffer_minutes: 0,
    });
    expect(e3).toBeNull();

    // Termine anderer Betriebe blockieren nicht
    const { error: e4 } = await b.client.from("appointments").insert({
      business_id: b.businessId, title: "B", starts_at: start.toISOString(), ends_at: end.toISOString(),
      buffer_minutes: 0,
    });
    expect(e4).toBeNull();
  });
});

describe("Feedback-Integrität", () => {
  it("negative Bewertungen erzeugen eine Benachrichtigung und können vom Betrieb nicht verändert werden", async () => {
    const admin = adminClient();
    const { data: fb } = await admin
      .from("feedback")
      .insert({ business_id: a.businessId, token_hash: `hash-${Date.now()}` })
      .select("id")
      .single();
    await admin.from("feedback").update({ rating: 1, comment: "Unzufrieden", submitted_at: new Date().toISOString() }).eq("id", fb!.id);

    const { data: notes } = await a.client.from("notifications").select("type").eq("type", "negative_feedback");
    expect(notes?.length).toBeGreaterThan(0);

    const { data: upd } = await a.client.from("feedback").update({ rating: 5 }).eq("id", fb!.id).select("id");
    expect(upd ?? []).toEqual([]);
    const { data: del } = await a.client.from("feedback").delete().eq("id", fb!.id).select("id");
    expect(del ?? []).toEqual([]);
    const { data: still } = await admin.from("feedback").select("rating").eq("id", fb!.id).single();
    expect(still?.rating).toBe(1);
  });
});
