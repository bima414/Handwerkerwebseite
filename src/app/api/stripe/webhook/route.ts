import { NextResponse, type NextRequest } from "next/server";
import { scheduleEmailOutbox } from "@/lib/email/outbox";
import type Stripe from "stripe";
import { getStripe } from "@/lib/billing/stripe";
import { syncSubscription } from "@/lib/billing/sync";
import { createServiceClient } from "@/lib/supabase/service";
import { logError, logSystemActivity } from "@/lib/audit";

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
        scheduleEmailOutbox();
      }
      return;
    }
    default:
      return;
  }
}
