import "server-only";
import type Stripe from "stripe";
import { createServiceClient } from "@/lib/supabase/service";
import { planIdForPrice } from "./stripe";

const STATUSES = ["trialing", "active", "past_due", "canceled", "incomplete", "incomplete_expired", "unpaid", "paused"] as const;
type Status = (typeof STATUSES)[number];

const toIso = (unix: number | null | undefined) => (unix ? new Date(unix * 1000).toISOString() : null);

export function mapStripeStatus(status: string): Status {
  return (STATUSES as readonly string[]).includes(status) ? (status as Status) : "incomplete";
}

/**
 * Überträgt den Stand eines Stripe-Abos in die Tabelle subscriptions.
 * Zuordnung zum Betrieb ausschließlich über serverseitig gesetzte Daten:
 * metadata.business_id (beim Checkout gesetzt) oder die gespeicherte stripe_customer_id.
 */
export async function syncSubscription(sub: Stripe.Subscription): Promise<{ businessId: string | null; previousStatus: string | null }> {
  const admin = createServiceClient();
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;

  const { data: byCustomer } = await admin.from("subscriptions").select("business_id, status, stripe_customer_id").eq("stripe_customer_id", customerId).maybeSingle();
  let row = byCustomer;
  if (!row && sub.metadata?.business_id) {
    const { data } = await admin.from("subscriptions").select("business_id, status, stripe_customer_id").eq("business_id", sub.metadata.business_id).maybeSingle();
    // Niemals einen Betrieb übernehmen, der bereits einem anderen Stripe-Kunden gehört.
    if (data && (!data.stripe_customer_id || data.stripe_customer_id === customerId)) row = data;
  }
  if (!row) return { businessId: null, previousStatus: null };

  const item = sub.items.data[0];
  const planId = item?.price?.id ? await planIdForPrice(item.price.id) : null;

  const update = {
    status: mapStripeStatus(sub.status),
    stripe_customer_id: customerId,
    stripe_subscription_id: sub.id,
    cancel_at_period_end: sub.cancel_at_period_end,
    current_period_end: toIso(item?.current_period_end),
    trial_ends_at: toIso(sub.trial_end),
    ...(planId ? { plan_id: planId } : {}),
  };
  const { error } = await admin.from("subscriptions").update(update).eq("business_id", row.business_id);
  if (error) throw new Error(`subscription update failed: ${error.message}`);
  return { businessId: row.business_id, previousStatus: row.status };
}
