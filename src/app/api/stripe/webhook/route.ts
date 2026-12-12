import { NextResponse, type NextRequest } from "next/server";
import { scheduleNotificationDelivery } from "@/lib/notify";
import type Stripe from "stripe";
import { getStripe } from "@/lib/billing/stripe";
import { syncSubscription } from "@/lib/billing/sync";
import { createServiceClient } from "@/lib/supabase/service";
import { logError, logSystemActivity } from "@/lib/audit";
import { sha256 } from "@/lib/security";

export async function POST(request: NextRequest) {
  const stripe = getStripe();
  if (!stripe) return NextResponse.json({ error: "Stripe ist nicht eingerichtet." }, { status: 503 });

  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Signatur fehlt." }, { status: 400 });
  const payload = await request.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return NextResponse.json({ error: "Ungültige Signatur." }, { status: 400 });
  }

  const admin = createServiceClient();
  // Idempotenz: jedes Ereignis wird genau einmal verarbeitet.
  const { error: dupError } = await admin.from("stripe_events").insert({ id: event.id, type: event.type });
  if (dupError) {
    if (dupError.code === "23505") return NextResponse.json({ received: true, duplicate: true });
    return NextResponse.json({ error: "Speicherfehler." }, { status: 500 });
  }

  try {
    await handleEvent(stripe, event);
  } catch (err) {
    // Eintrag entfernen, damit Stripe die Zustellung wiederholen kann.
    await admin.from("stripe_events").delete().eq("id", event.id);
    await logError("stripe.webhook", err, { event_id: event.id, type: event.type });
    return NextResponse.json({ error: "Verarbeitung fehlgeschlagen." }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}

async function handleEvent(stripe: Stripe, event: Stripe.Event) {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      if (session.mode === "setup") return handleTrialCard(stripe, session);
      if (session.mode !== "subscription" || !session.subscription) return;
      const subId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
      const sub = await stripe.subscriptions.retrieve(subId);
      const { businessId } = await syncSubscription(sub);
      if (businessId) await logSystemActivity({ businessId, actorType: "system", action: "subscription.checkout_completed", entityType: "subscription" });
      return;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed": {
      const { businessId, previousStatus } = await syncSubscription(event.data.object);
      if (!businessId) return;
      const status = event.data.object.status;
      await logSystemActivity({ businessId, actorType: "system", action: `subscription.${event.type.split(".").pop()}`, entityType: "subscription", metadata: { status } });
      if (status !== previousStatus && (status === "past_due" || status === "unpaid" || status === "canceled")) {
        await createServiceClient().from("notifications").insert({
          business_id: businessId,
          type: "system",
          title: status === "canceled" ? "Ihr Abonnement wurde beendet" : "Zahlung fehlgeschlagen",
          body: status === "canceled" ? "Einige Funktionen stehen nicht mehr zur Verfügung." : "Bitte prüfen Sie Ihre Zahlungsmethode im Kundenportal.",
          link: "/dashboard/abonnement",
        });
        scheduleNotificationDelivery();
      }
      return;
    }
    default:
      return;
  }
}

/**
 * Karte für die Testphase hinterlegt: Fingerprint der Karte (nur als Hash) gegen die Sperrliste prüfen
 * und die Testphase starten oder verweigern. Zuordnung nur, wenn der Stripe-Kunde zum Betrieb gehört.
 */
async function handleTrialCard(stripe: Stripe, session: Stripe.Checkout.Session) {
  const businessId = session.metadata?.business_id;
  if (session.metadata?.purpose !== "trial_card" || !businessId || !session.setup_intent || !session.customer) return;
  const customerId = typeof session.customer === "string" ? session.customer : session.customer.id;
  const db = createServiceClient();
  const { data: sub } = await db.from("subscriptions").select("stripe_customer_id").eq("business_id", businessId).maybeSingle();
  if (!sub || sub.stripe_customer_id !== customerId) {
    await logError("stripe.trial_card", new Error("Stripe-Kunde passt nicht zum Betrieb"), { session: session.id }, businessId);
    return;
  }
  const setupIntentId = typeof session.setup_intent === "string" ? session.setup_intent : session.setup_intent.id;
  const intent = await stripe.setupIntents.retrieve(setupIntentId, { expand: ["payment_method"] });
  const pm = intent.payment_method;
  const fingerprint = pm && typeof pm !== "string" ? pm.card?.fingerprint : null;
  if (intent.status !== "succeeded" || !fingerprint) throw new Error("Karte nicht bestätigt");
  const { data: result, error } = await db.rpc("start_trial", { p_business_id: businessId, p_card_hash: sha256(`card:${fingerprint}`) });
  if (error) throw error;
  scheduleNotificationDelivery();
  await logSystemActivity({ businessId, actorType: "system", action: "trial.card_checked", entityType: "subscription", metadata: { result } });
}
