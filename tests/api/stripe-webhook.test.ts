/**
 * Stripe-Webhook: Signaturprüfung, Idempotenz, Zuordnung zum Betrieb, Statusübernahme, Feature-Gating.
 * Es werden keine Stripe-Server kontaktiert: Ereignisse werden lokal mit dem Test-Secret signiert.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.hoisted(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_dummy_not_a_real_key";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
  process.env.STRIPE_PRICE_BASIC = "price_test_basic";
  process.env.STRIPE_PRICE_PRO = "price_test_pro";
});

import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import { POST } from "@/app/api/stripe/webhook/route";
import { getStripe } from "@/lib/billing/stripe";

const stripe = new Stripe("sk_test_dummy_not_a_real_key");
let a: TestTenant;
let b: TestTenant;

function subscription(opts: { customer: string; businessId?: string; status?: string; price?: string; cancelAtEnd?: boolean }) {
  return {
    id: `sub_${randomUUID().slice(0, 8)}`,
    object: "subscription",
    customer: opts.customer,
    status: opts.status ?? "active",
    cancel_at_period_end: opts.cancelAtEnd ?? false,
    trial_end: null,
    metadata: opts.businessId ? { business_id: opts.businessId } : {},
    items: { object: "list", data: [{ id: "si_1", price: { id: opts.price ?? "price_test_basic" }, current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400 }] },
  };
}

function event(type: string, object: unknown, id = `evt_${randomUUID()}`) {
  return JSON.stringify({ id, object: "event", type, data: { object }, api_version: "2026-11-18", created: Math.floor(Date.now() / 1000) });
}

function signed(payload: string, secret = "whsec_test_secret") {
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
  return new NextRequest("http://localhost:3000/api/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": header, "content-type": "application/json" } });
}

async function subOf(t: TestTenant) {
  const { data } = await adminClient().from("subscriptions").select("*").eq("business_id", t.businessId).single();
  return data!;
}

beforeAll(async () => {
  a = await createTenant("stripe-a");
  b = await createTenant("stripe-b");
});
afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
});

describe("Stripe-Webhook", () => {
  it("lehnt Anfragen ohne Signatur ab", async () => {
    const res = await POST(new NextRequest("http://localhost:3000/api/stripe/webhook", { method: "POST", body: "{}" }));
    expect(res.status).toBe(400);
  });

  it("lehnt falsch signierte Ereignisse ab und ändert nichts", async () => {
    const payload = event("customer.subscription.updated", subscription({ customer: "cus_evil", businessId: a.businessId, price: "price_test_pro" }));
    const res = await POST(signed(payload, "whsec_wrong"));
    expect(res.status).toBe(400);
    expect((await subOf(a)).stripe_customer_id).toBeNull();
  });

  it("übernimmt ein neues Abo inkl. Tarif und Status", async () => {
    const sub = subscription({ customer: "cus_a_1", businessId: a.businessId, price: "price_test_basic" });
    const res = await POST(signed(event("customer.subscription.created", sub)));
    expect(res.status).toBe(200);
    const row = await subOf(a);
    expect(row.status).toBe("active");
    expect(row.plan_id).toBe("basic");
    expect(row.stripe_customer_id).toBe("cus_a_1");
    expect(row.stripe_subscription_id).toBe(sub.id);
    expect(row.current_period_end).not.toBeNull();
  });

  it("verarbeitet doppelt zugestellte Ereignisse nur einmal", async () => {
    const id = `evt_${randomUUID()}`;
    const payload = event("customer.subscription.updated", subscription({ customer: "cus_a_1", price: "price_test_pro" }), id);
    expect((await (await POST(signed(payload))).json()).duplicate).toBeUndefined();
    // Zwischenzeitlich manuell zurücksetzen: ein Duplikat darf das nicht erneut überschreiben.
    await adminClient().from("subscriptions").update({ plan_id: "basic" }).eq("business_id", a.businessId);
    const second = await (await POST(signed(payload))).json();
    expect(second.duplicate).toBe(true);
    expect((await subOf(a)).plan_id).toBe("basic");
  });

  it("Tarifwechsel auf Pro schaltet Pro-Funktionen frei (DB-Feature-Gating)", async () => {
    await POST(signed(event("customer.subscription.updated", subscription({ customer: "cus_a_1", price: "price_test_pro" }))));
    expect((await subOf(a)).plan_id).toBe("pro");
    const start = new Date(Date.now() + 2 * 86400_000);
    const { error } = await a.client.from("appointments").insert({
      business_id: a.businessId,
      title: "Pro-Termin",
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 3600_000).toISOString(),
    });
    expect(error).toBeNull();
  });

  it("Zahlungsausfall setzt past_due und benachrichtigt den Betrieb", async () => {
    await POST(signed(event("customer.subscription.updated", subscription({ customer: "cus_a_1", status: "past_due", price: "price_test_pro" }))));
    expect((await subOf(a)).status).toBe("past_due");
    const { data: notes } = await adminClient().from("notifications").select("title").eq("business_id", a.businessId).eq("type", "system");
    expect(notes?.some((n) => n.title.includes("Zahlung"))).toBe(true);
  });

  it("Kündigung beendet den Zugriff auf Funktionen", async () => {
    await POST(signed(event("customer.subscription.deleted", subscription({ customer: "cus_a_1", status: "canceled", price: "price_test_pro" }))));
    expect((await subOf(a)).status).toBe("canceled");
    // Termin anlegen erfordert has_feature('appointments') – muss nach Kündigung scheitern.
    const start = new Date(Date.now() + 5 * 86400_000);
    const { error } = await a.client.from("appointments").insert({
      business_id: a.businessId,
      title: "Test",
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 3600_000).toISOString(),
    });
    expect(error).not.toBeNull();
  });

  it("ein fremder Stripe-Kunde kann keinen bereits verknüpften Betrieb übernehmen", async () => {
    await POST(signed(event("customer.subscription.created", subscription({ customer: "cus_b_1", businessId: b.businessId }))));
    expect((await subOf(b)).stripe_customer_id).toBe("cus_b_1");
    // Angreifer-Abo behauptet per Metadaten, zu Betrieb B zu gehören
    const res = await POST(signed(event("customer.subscription.created", subscription({ customer: "cus_attacker", businessId: b.businessId, price: "price_test_pro" }))));
    expect(res.status).toBe(200);
    const row = await subOf(b);
    expect(row.stripe_customer_id).toBe("cus_b_1");
    expect(row.plan_id).not.toBe("pro");
  });

  it("unbekannte Preise ändern den Tarif nicht", async () => {
    const before = (await subOf(b)).plan_id;
    await POST(signed(event("customer.subscription.updated", subscription({ customer: "cus_b_1", price: "price_unknown" }))));
    expect((await subOf(b)).plan_id).toBe(before);
  });

  it("Kunden können ihr Abonnement nicht selbst ändern (RLS)", async () => {
    await b.client.from("subscriptions").update({ status: "active", plan_id: "premium" }).eq("business_id", b.businessId);
    expect((await subOf(b)).plan_id).not.toBe("premium");
  });

  it("Karte für die Testphase: startet die Testphase, dieselbe Karte bei anderem Betrieb nicht", async () => {
    const fresh = await createTenant("stripe-trial", { trial: false });
    const other = await createTenant("stripe-trial-2", { trial: false });
    try {
      await adminClient().from("subscriptions").update({ stripe_customer_id: "cus_trial_1" }).eq("business_id", fresh.businessId);
      await adminClient().from("subscriptions").update({ stripe_customer_id: "cus_trial_2" }).eq("business_id", other.businessId);
      const fingerprint = `fp_${randomUUID()}`;
      const retrieve = vi.spyOn(getStripe()!.setupIntents, "retrieve").mockResolvedValue({
        id: "seti_1", object: "setup_intent", status: "succeeded",
        payment_method: { id: "pm_1", object: "payment_method", card: { fingerprint } },
      } as never);
      const session = (businessId: string, customer: string) => ({
        id: `cs_${randomUUID().slice(0, 8)}`, object: "checkout.session", mode: "setup", customer, setup_intent: "seti_1",
        client_reference_id: businessId, metadata: { business_id: businessId, purpose: "trial_card" },
      });

      // Fremder Stripe-Kunde: wird ignoriert
      expect((await POST(signed(event("checkout.session.completed", session(fresh.businessId, "cus_evil"))))).status).toBe(200);
      expect((await subOf(fresh)).card_verified_at).toBeNull();

      expect((await POST(signed(event("checkout.session.completed", session(fresh.businessId, "cus_trial_1"))))).status).toBe(200);
      const s1 = await subOf(fresh);
      expect(s1.card_verified_at).not.toBeNull();
      expect(s1.trial_denied_reason).toBeNull();

      expect((await POST(signed(event("checkout.session.completed", session(other.businessId, "cus_trial_2"))))).status).toBe(200);
      const s2 = await subOf(other);
      expect(s2.trial_denied_reason).toBe("card");
      // Rohen Fingerprint speichert die Plattform nicht
      const { data: logs } = await adminClient().from("activity_logs").select("metadata").eq("business_id", other.businessId);
      expect(JSON.stringify(logs)).not.toContain(fingerprint);
      retrieve.mockRestore();
    } finally {
      await deleteTenant(fresh);
      await deleteTenant(other);
    }
  });
});
