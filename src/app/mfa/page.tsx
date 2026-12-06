import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/auth/dal";
import { isPlatformAdmin } from "@/lib/auth/admin-access";
import { safeNext } from "@/lib/safe-next";
import { remainingRecoveryCodes } from "@/lib/auth/recovery-codes";
import { Logo } from "@/components/brand/logo";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MfaPanel } from "./forms";

export const metadata: Metadata = { title: "Zweiter Faktor", robots: { index: false } };

export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string; wiederhergestellt?: string }> }) {
  const params = await searchParams;
  const user = await getUser();
  if (!user) redirect("/login?next=/mfa");
  const next = safeNext(params.next, "/admin");

  const supabase = await createClient();
  // Zweiter Faktor nur für Plattform-Admins (siehe mfa/actions.ts).
  if (!(await isPlatformAdmin(supabase, user.id))) redirect("/dashboard");
  const [{ data: factors }, { data: claims }] = await Promise.all([supabase.auth.mfa.listFactors(), supabase.auth.getClaims()]);
  const verified = factors?.totp.find((f) => f.status === "verified");
  const aal = claims?.claims.aal;

  let title = "Zweiten Faktor einrichten";
  let description = "Für den Admin-Bereich ist ein zweiter Faktor Pflicht.";
  let mode: "enroll" | "challenge" | "active" = "enroll";
  if (verified && aal !== "aal2") {
    mode = "challenge";
    title = "Anmeldung bestätigen";
    description = "Geben Sie den aktuellen Code aus Ihrer Authenticator-App ein.";
  } else if (verified) {
    mode = "active";
    title = "Zweiter Faktor aktiv";
    description = `Noch ${await remainingRecoveryCodes(user.id)} unbenutzte Wiederherstellungscodes.`;
  }

  return (
    <main className="flex min-h-screen flex-col items-center bg-muted px-4 py-12">
      <Logo />
      <Card className="mt-8 w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <ShieldCheck className="size-5" /> {title}
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {params.wiederhergestellt && !verified && (
            <Alert variant="success">Wiederherstellungscode eingelöst. Bitte richten Sie jetzt einen neuen zweiten Faktor ein.</Alert>
          )}
          <MfaPanel mode={mode} factorId={verified?.id} next={next} />
        </CardContent>
      </Card>
    </main>
  );
}
