import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ResetRequestForm } from "./form";

export const metadata: Metadata = { title: "Passwort vergessen" };

export default function PasswortVergessenPage() {
  return (
    <Card className="w-full max-w-md animate-fade-up">
      <CardHeader>
        <CardTitle className="text-2xl">Passwort vergessen</CardTitle>
        <CardDescription>Wir senden Ihnen einen Link, mit dem Sie ein neues Passwort festlegen.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <ResetRequestForm />
        <p className="text-center text-sm">
          <Link href="/login" className="text-primary hover:underline">
            Zurück zur Anmeldung
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
