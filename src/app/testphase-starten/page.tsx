import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CreditCard } from "lucide-react";
import { getBusinessContext, requireUser } from "@/lib/auth/dal";
import { needsCardForTrial } from "@/lib/billing/features";
import { Logo } from "@/components/brand/logo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { logout } from "@/app/(auth)/actions";
import { CardSetupButton } from "./button";

export const metadata: Metadata = { title: "Testphase starten", robots: { index: false, follow: false } };

export default async function TestphaseStartenPage({ searchParams }: { searchParams: Promise<{ erfolg?: string }> }) {
  await requireUser();
  const ctx = await getBusinessContext();
  if (!ctx || ctx.business.status !== "active" || !needsCardForTrial(ctx.subscription)) redirect("/dashboard");
  const { erfolg } = await searchParams;
  return (
    <main className="flex min-h-screen flex-col items-center bg-muted px-4 py-12">
      <Logo />
      <Card className="mt-8 w-full max-w-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="size-5 text-muted-foreground" /> Testphase starten
          </CardTitle>
          <CardDescription>
            Ihr Betrieb ist freigeschaltet. Für die 14 Tage kostenlose Testphase hinterlegen Sie bitte eine Zahlungskarte bei unserem
            Zahlungsdienstleister Stripe. Es wird nichts abgebucht. Ein kostenpflichtiger Tarif beginnt nur, wenn Sie ihn selbst buchen.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6">
          {erfolg ? (
            <p className="text-sm" data-testid="card-pending">
              Danke. Stripe bestätigt die Karte gerade, das dauert meist nur wenige Sekunden. Laden Sie die Seite gleich neu.
            </p>
          ) : ctx.role === "owner" ? (
            <CardSetupButton />
          ) : (
            <p className="text-sm text-muted-foreground">Die Zahlungskarte kann nur der Inhaber des Betriebs hinterlegen.</p>
          )}
          <p className="text-xs text-muted-foreground">
            Pro Zahlungskarte und Webseite gibt es eine kostenlose Testphase. Wurde sie schon genutzt, können Sie direkt einen Tarif buchen.
          </p>
          <form action={logout}>
            <Button type="submit" variant="ghost">
              Abmelden
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
