"use server";

import { redirect } from "next/navigation";
import { z } from "@/lib/zod";
import { requireBusiness, requireRole } from "@/lib/auth/dal";
import { getStripe, priceIdForPlan } from "@/lib/billing/stripe";
import { createServiceClient } from "@/lib/supabase/service";
import { serverEnv } from "@/lib/env";
import { logError } from "@/lib/audit";
import type { FormState } from "@/lib/validation/common";

const MIN_TRIAL_MS = 2 * 86_400_000;

async function ensureCustomer(ctxBusiness: { id: string; name: string; email: string | null }, existing: string | null) {
  const stripe = getStripe()!;
  if (existing) return existing;
  const customer = await stripe.customers.create({
    name: ctxBusiness.name,
    email: ctxBusiness.email ?? undefined,
    metadata: { business_id: ctxBusiness.id },
    preferred_locales: ["de"],
  });
  // subscriptions ist für Kunden schreibgeschützt (RLS) – Update nur serverseitig.
  await createServiceClient().from("subscriptions").update({ stripe_customer_id: customer.id }).eq("business_id", ctxBusiness.id);
  return customer.id;
}

export async function startCheckout(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner"]);
  const stripe = getStripe();
  if (!stripe) return { error: "Die Zahlungsabwicklung ist noch nicht eingerichtet." };
  const planId = z.enum(["basic", "pro", "premium"]).safeParse(formData.get("plan"));
  if (!planId.success) return { error: "Ungültiger Tarif." };
  const sub = ctx.subscription;
  if (sub?.stripe_subscription_id && ["active", "trialing", "past_due"].includes(sub.status)) {
    return { error: "Sie haben bereits ein Abonnement. Tarifwechsel und Kündigung erfolgen über das Kundenportal." };
  }
  const price = await priceIdForPlan(planId.data);
  if (!price) return { error: "Für diesen Tarif ist noch kein Stripe-Preis hinterlegt." };

  let url: string | null = null;
  try {
    const customer = await ensureCustomer(ctx.business, sub?.stripe_customer_id ?? null);
    // Verbleibende Testphase wird übernommen (Stripe verlangt mind. 48 Stunden Restlaufzeit).
    const trialEnd = sub?.status === "trialing" && sub.trial_ends_at ? new Date(sub.trial_ends_at).getTime() : 0;
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: ctx.business.id,
      line_items: [{ price, quantity: 1 }],
      locale: "de",
      billing_address_collection: "required",
      tax_id_collection: { enabled: true },
      customer_update: { name: "auto", address: "auto" },
      subscription_data: {
        metadata: { business_id: ctx.business.id },
        ...(trialEnd - Date.now() > MIN_TRIAL_MS ? { trial_end: Math.floor(trialEnd / 1000) } : {}),
      },
      success_url: `${serverEnv.appUrl}/dashboard/abonnement?erfolg=1`,
      cancel_url: `${serverEnv.appUrl}/dashboard/abonnement`,
    });
    url = session.url;
  } catch (err) {
    await logError("stripe.checkout", err, {}, ctx.business.id);
    return { error: "Der Bezahlvorgang konnte nicht gestartet werden. Bitte später erneut versuchen." };
  }
  if (!url) return { error: "Der Bezahlvorgang konnte nicht gestartet werden." };
  redirect(url);
}

export async function openPortal(): Promise<FormState> {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner"]);
  const stripe = getStripe();
  if (!stripe) return { error: "Die Zahlungsabwicklung ist noch nicht eingerichtet." };
  const customer = ctx.subscription?.stripe_customer_id;
  if (!customer) return { error: "Es ist noch kein Zahlungskonto vorhanden." };
  let url: string;
  try {
    const session = await stripe.billingPortal.sessions.create({ customer, return_url: `${serverEnv.appUrl}/dashboard/abonnement`, locale: "de" });
    url = session.url;
  } catch (err) {
    await logError("stripe.portal", err, {}, ctx.business.id);
    return { error: "Das Kundenportal konnte nicht geöffnet werden." };
  }
  redirect(url);
}
