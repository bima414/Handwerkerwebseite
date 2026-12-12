import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { integrations } from "@/lib/env";
import { FEATURES, HIDDEN_FEATURES, SUBSCRIPTION_STATUS_LABEL, isSubscriptionUsable, trialDaysLeft, type Feature } from "@/lib/billing/features";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatDate, formatEuro } from "@/lib/format";
import { CheckoutButton, PortalButton } from "../buttons";

export const metadata: Metadata = { title: "Abonnement" };

export default async function AbonnementPage({ searchParams }: { searchParams: Promise<{ erfolg?: string }> }) {
  const ctx = await requireBusiness();
  const { erfolg } = await searchParams;
  const supabase = await createClient();
  const { data: plans } = await supabase.from("plans").select("*").eq("is_active", true).order("sort_order");
  const sub = ctx.subscription;
  const stripeReady = integrations.stripeConfigured();
  const isOwner = ctx.role === "owner";
  const usable = isSubscriptionUsable(sub);
  const days = trialDaysLeft(sub);
  const hasStripeSub = Boolean(sub?.stripe_subscription_id) && ["active", "trialing", "past_due", "paused", "unpaid"].includes(sub?.status ?? "");

  return (
    <>
      <PageHeader title="Abonnement" description="Tarif, Zahlungsstatus und Rechnungen." />

      {erfolg && (
        <Alert variant="success" className="mb-6 block">
          <AlertTitle>Vielen Dank!</AlertTitle>
          <AlertDescription>Ihre Zahlung wird verarbeitet. Der neue Status erscheint, sobald Stripe ihn bestätigt hat (meist nach wenigen Sekunden).</AlertDescription>
        </Alert>
      )}
      {!stripeReady && (
        <Alert variant="warning" className="mb-6 block">
          <AlertTitle>Zahlungsabwicklung nicht eingerichtet</AlertTitle>
          <AlertDescription>
            Stripe ist in dieser Umgebung nicht konfiguriert. Buchen, Tarifwechsel und Kündigung sind daher derzeit nicht möglich. Ihre Testphase läuft unverändert weiter.
          </AlertDescription>
        </Alert>
      )}

      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            Aktueller Tarif: {sub?.plan?.name ?? "–"}
            {sub && <Badge variant={usable ? "success" : "danger"}>{SUBSCRIPTION_STATUS_LABEL[sub.status] ?? sub.status}</Badge>}
          </CardTitle>
          <CardDescription>
            {days !== null && `Testphase: noch ${days} ${days === 1 ? "Tag" : "Tage"} (bis ${formatDate(sub!.trial_ends_at!)}). `}
            {sub?.current_period_end && sub.status !== "trialing" && `Aktueller Zeitraum bis ${formatDate(sub.current_period_end)}. `}
            {sub?.cancel_at_period_end && "Gekündigt zum Ende des Zeitraums. "}
            {!usable && "Ihr Zugang ist eingeschränkt: Der KI-Mitarbeiter beantwortet keine neuen Anfragen, Ihre Daten bleiben erhalten."}
          </CardDescription>
        </CardHeader>
        {hasStripeSub && isOwner && stripeReady && (
          <CardContent className="space-y-2">
            <PortalButton />
            <p className="text-xs text-muted-foreground">Im Stripe-Kundenportal wechseln Sie den Tarif, ändern die Zahlungsmethode, laden Rechnungen herunter oder kündigen.</p>
          </CardContent>
        )}
        {!isOwner && (
          <CardContent>
            <p className="text-sm text-muted-foreground">Nur der Inhaber kann das Abonnement verwalten.</p>
          </CardContent>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        {(plans ?? []).map((plan) => {
          const current = sub?.plan_id === plan.id;
          return (
            <Card key={plan.id} className={current ? "border-primary ring-1 ring-primary" : ""}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  {plan.name}
                  {current && <Badge>Ihr Tarif</Badge>}
                </CardTitle>
                <CardDescription>{plan.description}</CardDescription>
                <p className="pt-2 text-3xl font-semibold">
                  {plan.price_cents === null ? "Individuell" : formatEuro(plan.price_cents)}
                  {plan.price_cents !== null && <span className="text-sm font-normal text-muted-foreground"> / Monat zzgl. MwSt.</span>}
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-1.5 text-sm">
                  {plan.features.filter((f) => !HIDDEN_FEATURES.includes(f as Feature)).map((f) => (
                    <li key={f} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-success" />
                      {FEATURES[f as Feature] ?? f}
                    </li>
                  ))}
                </ul>
                {plan.price_cents === null ? (
                  <Button asChild variant="outline" className="w-full">
                    <Link href="/kontakt?betreff=premium">Angebot anfragen</Link>
                  </Button>
                ) : hasStripeSub ? null : (
                  isOwner && <CheckoutButton plan={plan.id} label={`${plan.name} buchen`} disabled={!stripeReady} />
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      <p className="mt-6 text-xs text-muted-foreground">
        Zahlungen werden über Stripe abgewickelt. HandwerkAI speichert keine Kartendaten. Monatlich kündbar zum Ende des Abrechnungszeitraums.
      </p>
    </>
  );
}
