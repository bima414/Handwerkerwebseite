import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { getBusinessContext, getUser } from "@/lib/auth/dal";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Registrierung" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  if ((await getUser()) && (await getBusinessContext())) redirect("/dashboard");
  return (
    <Card className="w-full max-w-xl animate-fade-up">
      <CardHeader>
        <CardTitle className="text-2xl">HandwerkAI kostenlos testen</CardTitle>
        <CardDescription>In wenigen Minuten richten Sie Ihren digitalen Mitarbeiter ein.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {params.fehler === "betrieb" && (
          <Alert variant="warning">
            Zu Ihrem Konto wurde noch kein Betrieb gefunden. Bitte wenden Sie sich an den Support oder registrieren Sie sich erneut.
          </Alert>
        )}
        <RegisterForm />
        <p className="text-center text-sm text-muted-foreground">
          Bereits registriert?{" "}
          <Link href="/login" className="font-medium text-primary hover:underline">
            Anmelden
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
