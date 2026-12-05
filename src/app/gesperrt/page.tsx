import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getBusinessContext, requireUser } from "@/lib/auth/dal";
import { Logo } from "@/components/brand/logo";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SupportForm } from "@/components/support/support-form";
import { logout } from "@/app/(auth)/actions";

export const metadata: Metadata = { title: "Konto gesperrt" };

export default async function GesperrtPage() {
  await requireUser();
  const ctx = await getBusinessContext();
  if (!ctx || ctx.business.status !== "suspended") redirect("/dashboard");
  return (
    <main className="flex min-h-screen flex-col items-center bg-muted px-4 py-12">
      <Logo />
      <Card className="mt-8 w-full max-w-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="size-5 text-destructive" /> Ihr Konto ist vorübergehend gesperrt
          </CardTitle>
          <CardDescription>
            Ihr KI-Mitarbeiter und das Chatwidget sind deaktiviert. Ihre Daten bleiben unverändert gespeichert.
            {ctx.business.suspended_reason && (
              <span className="mt-2 block">
                Grund: <strong>{ctx.business.suspended_reason}</strong>
              </span>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div>
            <p className="mb-3 text-sm font-medium">Kontakt zum Support</p>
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
