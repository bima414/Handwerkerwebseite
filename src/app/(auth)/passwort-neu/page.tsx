import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth/dal";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NewPasswordForm } from "./form";

export const metadata: Metadata = { title: "Neues Passwort" };

export default async function PasswortNeuPage() {
  // Nur mit gültiger Sitzung aus dem Zurücksetzen-Link erreichbar.
  if (!(await getUser())) redirect("/login?fehler=link");
  return (
    <Card className="w-full max-w-md animate-fade-up">
      <CardHeader>
        <CardTitle className="text-2xl">Neues Passwort festlegen</CardTitle>
        <CardDescription>Mindestens 10 Zeichen, mit Buchstaben und Ziffern.</CardDescription>
      </CardHeader>
      <CardContent>
        <NewPasswordForm />
      </CardContent>
    </Card>
  );
}
