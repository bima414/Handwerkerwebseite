import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Hourglass } from "lucide-react";
import { getBusinessContext, requireUser } from "@/lib/auth/dal";
import { Logo } from "@/components/brand/logo";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SupportForm } from "@/components/support/support-form";
import { logout } from "@/app/(auth)/actions";

export const metadata: Metadata = { title: "Freischaltung ausstehend" };

export default async function FreischaltungPage() {
  await requireUser();
  const ctx = await getBusinessContext();
  if (!ctx || ctx.business.status !== "pending") redirect("/dashboard");
  return (
    <main className="flex min-h-screen flex-col items-center bg-muted px-4 py-12">
      <Logo />
      <Card className="mt-8 w-full max-w-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Hourglass className="size-5 text-muted-foreground" /> Ihr Konto wird geprüft
          </CardTitle>
          <CardDescription>
            Vielen Dank für Ihre Registrierung, {ctx.business.name}. Wir schalten Ihren Zugang frei, sobald wir Ihren Betrieb geprüft und
            den Vertrag zur Auftragsverarbeitung mit Ihnen abgeschlossen haben. Wir melden uns bei Ihnen. Ihre 14-tägige Testphase beginnt
            erst mit der Freischaltung.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div>
            <p className="mb-3 text-sm font-medium">Fragen? Schreiben Sie uns</p>
            <SupportForm />
          </div>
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
