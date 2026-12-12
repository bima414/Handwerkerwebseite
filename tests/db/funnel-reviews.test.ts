/**
 * Erfolgsmessung (Anfrage → Auftrag → Umsatz) und Google-Bewertungslink.
 * Prüft die Zählregeln der Auswertung und dass kein Betrieb Zahlen oder Daten eines anderen sieht.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

let a: TestTenant;
let b: TestTenant;
const FROM = new Date(Date.now() - 86400_000).toISOString();
const TO = new Date(Date.now() + 86400_000).toISOString();

async function lead(t: TestTenant, source: "widget" | "manual", extra: Record<string, unknown> = {}) {
  // Widget-Anfragen legt im Betrieb der Server an; im Test simuliert das der Service-Client.
  const db = source === "widget" ? adminClient() : t.client;
  const { data, error } = await db
    .from("leads")
    .insert({ business_id: t.businessId, customer_name: "Kunde", concern: "Wallbox", source, ...extra })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function invoice(t: TestTenant, cents: number, link: { lead_id?: string; offer_id?: string }, status: "draft" | "approved" | "paid" | "canceled") {
  const { data, error } = await t.client
    .from("invoices")
    .insert({ business_id: t.businessId, net_total_cents: cents, ...link })
    .select("id")
    .single();
  if (error) throw error;
  if (status !== "draft") {
    const { error: e1 } = await t.client
      .from("invoices")
      .update({ status: "approved", approved_by: t.userId, approved_at: new Date().toISOString(), number: `R-T-${data.id.slice(0, 6)}` })
      .eq("id", data.id);
    if (e1) throw e1;
    if (status !== "approved") {
      const { error: e2 } = await t.client.from("invoices").update({ status }).eq("id", data.id);
      if (e2) throw e2;
    }
  }
  return data.id;
}

beforeAll(async () => {
  a = await createTenant("funnel-a");
  b = await createTenant("funnel-b");
  for (const t of [a, b]) {
    await adminClient().from("subscriptions").update({ plan_id: "premium", status: "active" }).eq("business_id", t.businessId);
  }
});
afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
});

describe("Auswertung Anfrage → Auftrag → Umsatz", () => {
  it("zählt Anfragen, Termine, Aufträge und Umsatz je Quelle", async () => {
    // Widget 1: Termin + bezahlte Rechnung 1.000 € direkt an der Anfrage
    const w1 = await lead(a, "widget");
    const start = new Date(Date.now() + 7 * 86400_000);
    const { error: apptErr } = await a.client.from("appointments").insert({
      business_id: a.businessId, lead_id: w1, title: "Vor-Ort-Termin",
      starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 3600_000).toISOString(),
    });
    expect(apptErr).toBeNull();
    await invoice(a, 100_000, { lead_id: w1 }, "paid");
    // Entwurf und Storno zählen nicht
    await invoice(a, 999_999, { lead_id: w1 }, "draft");
    await invoice(a, 555_555, { lead_id: w1 }, "canceled");

    // Widget 2: angenommenes Angebot, Rechnung (freigegeben, unbezahlt) nur über das Angebot verknüpft
    const w2 = await lead(a, "widget");
    const { data: offer } = await a.client.from("offers").insert({ business_id: a.businessId, title: "Zählerschrank", lead_id: w2, net_total_cents: 50_000 }).select("id").single();
    await a.client.from("offers").update({ status: "approved", approved_by: a.userId, approved_at: new Date().toISOString(), number: "A-T-F1" }).eq("id", offer!.id);
    await a.client.from("offers").update({ status: "accepted" }).eq("id", offer!.id);
    await invoice(a, 50_000, { offer_id: offer!.id }, "approved");

    // Widget 3: nur manuell erfasster Auftragswert (Rechnung in Fremdsoftware)
    await lead(a, "widget", { won_value_cents: 20_000 });
    // Widget 4: nichts daraus geworden
    await lead(a, "widget", { status: "rejected" });
    // Manuell erfasste Anfrage: abgeschlossen ohne Betrag
    await lead(a, "manual", { status: "completed" });

    const { data, error } = await a.client.rpc("lead_funnel", { p_business_id: a.businessId, p_from: FROM, p_to: TO });
    expect(error).toBeNull();
    const widget = data!.find((r) => r.source === "widget")!;
    expect(widget).toMatchObject({ leads: 4, with_appointment: 1, won: 3, revenue_cents: 170_000, paid_cents: 100_000 });
    const manual = data!.find((r) => r.source === "manual")!;
    expect(manual).toMatchObject({ leads: 1, won: 1, revenue_cents: 0 });
  });

  it("Rechnungsbetrag geht dem manuellen Auftragswert vor", async () => {
    const t = b;
    const id = await lead(t, "widget", { won_value_cents: 1_000 });
    await invoice(t, 7_000, { lead_id: id }, "approved");
    const { data } = await t.client.rpc("lead_funnel", { p_business_id: t.businessId, p_from: FROM, p_to: TO });
    expect(data!.find((r) => r.source === "widget")).toMatchObject({ won: 1, revenue_cents: 7_000 });
  });

  it("Betrieb A bekommt für Betrieb B keine Zahlen", async () => {
    const { data, error } = await a.client.rpc("lead_funnel", { p_business_id: b.businessId, p_from: FROM, p_to: TO });
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("ohne Anmeldung ist die Auswertung gesperrt", async () => {
    const { data, error } = await anonClient().rpc("lead_funnel", { p_business_id: a.businessId, p_from: FROM, p_to: TO });
    expect(error).not.toBeNull();
    expect(data).toBeNull();
  });

  it("eine Rechnung kann nicht auf eine Anfrage eines anderen Betriebs zeigen", async () => {
    const leadOfB = await lead(b, "manual");
    const { error } = await a.client.from("invoices").insert({ business_id: a.businessId, lead_id: leadOfB });
    expect(error).not.toBeNull();
  });
});

describe("Google-Bewertungslink und Einwilligung", () => {
  it("akzeptiert nur https-Links auf Google", async () => {
    const set = (url: string) => a.client.from("business_settings").update({ google_review_url: url }).eq("business_id", a.businessId);
    for (const bad of ["http://g.page/r/abc/review", "https://evil.example/r", "https://g.page.evil.example/x", "https://google.ev.il/x", "javascript:alert(1)"]) {
      expect((await set(bad)).error, bad).not.toBeNull();
    }
    for (const ok of ["https://g.page/r/CabcDEF/review", "https://search.google.com/local/writereview?placeid=ChIJ123", "https://maps.app.goo.gl/abc123"]) {
      expect((await set(ok)).error, ok).toBeNull();
    }
  });

  it("Betriebe können den Weiterleitungszeitpunkt im Feedback nicht selbst setzen", async () => {
    const { data: fb, error } = await a.client
      .from("feedback")
      .insert({ business_id: a.businessId, token_hash: `hash-${Date.now()}` })
      .select("id")
      .single();
    expect(error).toBeNull();
    await a.client.from("feedback").update({ google_redirect_at: new Date().toISOString() }).eq("id", fb!.id);
    const { data } = await adminClient().from("feedback").select("google_redirect_at").eq("id", fb!.id).single();
    expect(data!.google_redirect_at).toBeNull();
  });

  it("Einwilligung braucht Zeitpunkt und Art zusammen", async () => {
    const { error: half } = await a.client
      .from("customers")
      .insert({ business_id: a.businessId, name: "Halbe Einwilligung", feedback_consent_at: new Date().toISOString() });
    expect(half).not.toBeNull();
    const { error: ok } = await a.client
      .from("customers")
      .insert({ business_id: a.businessId, name: "Mit Einwilligung", feedback_consent_at: new Date().toISOString(), feedback_consent_source: "written" });
    expect(ok).toBeNull();
  });

  it("B sieht keine Einwilligungsdaten von A", async () => {
    const { data } = await b.client.from("customers").select("id, feedback_consent_at").eq("business_id", a.businessId);
    expect(data).toEqual([]);
  });
});
