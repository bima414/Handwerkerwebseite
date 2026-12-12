import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { getUser } from "@/lib/auth/dal";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Anmelden" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  if (await getUser()) redirect("/dashboard");
  return (
    <Card className="w-full max-w-md animate-fade-up">
      <CardHeader>
        <CardTitle className="text-2xl">Willkommen zurück</CardTitle>
        <CardDescription>Melden Sie sich bei Ihrem HandwerkAI-Konto an.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {params.abgemeldet && <Alert variant="success">Sie wurden sicher abgemeldet.</Alert>}
        {params.fehler === "link" && <Alert variant="destructive">Der Link konnte nicht verwendet werden. Falls Sie Ihre E-Mail-Adresse gerade bestätigt haben, melden Sie sich bitte einfach hier an. Sonst ist der Link abgelaufen oder wurde bereits benutzt.</Alert>}
        <LoginForm next={params.next} />
        <p className="-mt-2 text-right text-sm">
          <Link href="/passwort-vergessen" className="text-muted-foreground hover:text-foreground hover:underline">
            Passwort vergessen?
          </Link>
        </p>
        <p className="text-center text-sm text-muted-foreground">
          Noch kein Konto?{" "}
          <Link href="/registrieren" className="font-medium text-primary hover:underline">
            Jetzt kostenlos testen
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
