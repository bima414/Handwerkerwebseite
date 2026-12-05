"use server";

import { redirect } from "next/navigation";
import { getBusinessContext, requireUser } from "@/lib/auth/dal";
import { getStripe } from "@/lib/billing/stripe";
import { needsCardForTrial } from "@/lib/billing/features";
import { createServiceClient } from "@/lib/supabase/service";
import { serverEnv } from "@/lib/env";
import { logError } from "@/lib/audit";
import type { FormState } from "@/lib/validation/common";

/**
 * Startet bei Stripe die Hinterlegung einer Zahlungskarte (Checkout im Modus "setup": keine Abbuchung).
 * Die Testphase startet erst, wenn der Stripe-Webhook die Karte bestätigt (public.start_trial).
 */
export async function startCardSetup(): Promise<FormState> {
  await requireUser();
  const ctx = await getBusinessContext();
  if (!ctx || ctx.business.status !== "active") redirect("/dashboard");
  if (ctx.role !== "owner") return { error: "Nur der Inhaber kann die Zahlungskarte hinterlegen." };
  if (!needsCardForTrial(ctx.subscription)) redirect("/dashboard");
  const stripe = getStripe();
  if (!stripe) return { error: "Die Zahlungsabwicklung ist noch nicht eingerichtet. Bitte melden Sie sich beim Support." };

  let url: string | null = null;
  try {
    let customer = ctx.subscription?.stripe_customer_id ?? null;
    if (!customer) {
      const created = await stripe.customers.create({
        name: ctx.business.name,
        email: ctx.business.email ?? undefined,
        metadata: { business_id: ctx.business.id },
        preferred_locales: ["de"],
      });
      customer = created.id;
      await createServiceClient().from("subscriptions").update({ stripe_customer_id: customer }).eq("business_id", ctx.business.id);
    }
    const session = await stripe.checkout.sessions.create({
      mode: "setup",
      customer,
      currency: "eur",
      allowed_payment_method_types: ["card"],
      client_reference_id: ctx.business.id,
      metadata: { business_id: ctx.business.id, purpose: "trial_card" },
      locale: "de",
      success_url: `${serverEnv.appUrl}/testphase-starten?erfolg=1`,
      cancel_url: `${serverEnv.appUrl}/testphase-starten`,
    });
    url = session.url;
  } catch (err) {
    await logError("stripe.trial_setup", err, {}, ctx.business.id);
    return { error: "Die Kartenhinterlegung konnte nicht gestartet werden. Bitte später erneut versuchen." };
  }
  if (!url) return { error: "Die Kartenhinterlegung konnte nicht gestartet werden." };
  redirect(url);
}
