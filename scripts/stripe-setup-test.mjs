#!/usr/bin/env node
// Legt die HandwerkAI-Tarife als Produkte und Monatspreise in Stripe an (nur Testmodus)
// und registriert optional den Webhook-Endpunkt der Staging-Umgebung.
//
// Aufruf:
//   STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup-test.mjs [https://staging-url]
//
// Das Skript ist wiederholbar: Preise werden über ihren lookup_key gefunden und nicht doppelt
// angelegt. Ein bestehender Webhook mit derselben URL wird nicht erneut erstellt.
// Mit einem Live-Schlüssel (sk_live_/rk_live_) bricht es ab.

import Stripe from "stripe";

const key = process.env.STRIPE_SECRET_KEY ?? "";
if (!/^(sk|rk)_test_/.test(key)) {
  console.error("Abbruch: STRIPE_SECRET_KEY muss ein Testschlüssel sein (sk_test_... oder rk_test_...).");
  process.exit(1);
}

// Muss zu supabase/migrations/20261204000100_foundation.sql (Tabelle plans) passen.
const PLANS = [
  { id: "basic", name: "HandwerkAI Basic", cents: 4900 },
  { id: "pro", name: "HandwerkAI Pro", cents: 9900 },
  { id: "premium", name: "HandwerkAI Premium", cents: 14900 },
];

const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
];

const stripe = new Stripe(key, { appInfo: { name: "HandwerkAI staging setup" } });
const baseUrl = process.argv[2]?.replace(/\/+$/, "");

const out = {};
for (const plan of PLANS) {
  const lookupKey = `handwerkai_${plan.id}_monthly_eur`;
  const existing = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
  let price = existing.data[0];
  if (price && price.unit_amount !== plan.cents) {
    console.warn(`Hinweis: ${lookupKey} kostet in Stripe ${price.unit_amount} Cent, erwartet ${plan.cents}. Neuer Preis wird angelegt.`);
    price = undefined;
  }
  if (!price) {
    price = await stripe.prices.create({
      currency: "eur",
      unit_amount: plan.cents,
      recurring: { interval: "month" },
      lookup_key: lookupKey,
      transfer_lookup_key: true,
      product_data: { name: plan.name, metadata: { plan_id: plan.id } },
      metadata: { plan_id: plan.id },
    });
    console.log(`Angelegt: ${plan.name} → ${price.id}`);
  } else {
    console.log(`Vorhanden: ${plan.name} → ${price.id}`);
  }
  out[plan.id] = price.id;
}

let webhookSecret = null;
if (baseUrl) {
  const url = `${baseUrl}/api/stripe/webhook`;
  const hooks = await stripe.webhookEndpoints.list({ limit: 100 });
  const found = hooks.data.find((h) => h.url === url);
  if (found) {
    console.log(`Webhook vorhanden: ${url} (${found.id}). Das Secret steht im Stripe-Dashboard.`);
  } else {
    const hook = await stripe.webhookEndpoints.create({ url, enabled_events: WEBHOOK_EVENTS, description: "HandwerkAI Staging" });
    webhookSecret = hook.secret;
    console.log(`Webhook angelegt: ${url} (${hook.id})`);
  }
}

console.log("\nFür Vercel (Umgebung Preview/Staging):");
console.log(`STRIPE_PRICE_BASIC=${out.basic}`);
console.log(`STRIPE_PRICE_PRO=${out.pro}`);
console.log(`STRIPE_PRICE_PREMIUM=${out.premium}`);
if (webhookSecret) console.log(`STRIPE_WEBHOOK_SECRET=${webhookSecret}`);
console.log("\nOder per SQL in Supabase:");
for (const [id, priceId] of Object.entries(out)) {
  console.log(`update public.plans set stripe_price_id = '${priceId}' where id = '${id}';`);
}
