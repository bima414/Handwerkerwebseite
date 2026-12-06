import "server-only";
import Stripe from "stripe";
import { integrations } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/service";

let cached: Stripe | null = null;

/** Liefert den Stripe-Client oder null, wenn Stripe nicht eingerichtet ist. */
export function getStripe(): Stripe | null {
  if (!integrations.stripeConfigured()) return null;
  cached ??= new Stripe(process.env.STRIPE_SECRET_KEY!, { appInfo: { name: "HandwerkAI" } });
  return cached;
}

const ENV_PRICE: Record<string, string | undefined> = {
  basic: process.env.STRIPE_PRICE_BASIC,
  pro: process.env.STRIPE_PRICE_PRO,
  premium: process.env.STRIPE_PRICE_PREMIUM,
};

/** Preis-ID eines Tarifs: zuerst aus der Tabelle plans, sonst aus der Umgebung. */
export async function priceIdForPlan(planId: string): Promise<string | null> {
  const { data } = await createServiceClient().from("plans").select("stripe_price_id, is_active, price_cents").eq("id", planId).maybeSingle();
  if (!data || !data.is_active || data.price_cents === null) return null;
  return data.stripe_price_id || ENV_PRICE[planId] || null;
}

/** Umkehrung: welcher Tarif gehört zu einer Stripe-Preis-ID? */
export async function planIdForPrice(priceId: string): Promise<string | null> {
  const { data } = await createServiceClient().from("plans").select("id").eq("stripe_price_id", priceId).maybeSingle();
  if (data) return data.id;
  const match = Object.entries(ENV_PRICE).find(([, v]) => v && v === priceId);
  return match?.[0] ?? null;
}
