import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DemoBusinessForm } from "../../einrichtung-forms";

export const metadata = { title: "Musterbetrieb anlegen" };

export default async function Musterbetrieb() {
  await requireAdmin();
  return (
    <>
      <Link href="/admin/betriebe" className="text-sm text-muted-foreground hover:text-foreground">
        ← Alle Betriebe
      </Link>
      <h1 className="mt-2 mb-2 text-2xl font-semibold">Musterbetrieb für Vorführungen anlegen</h1>
      <p className="mb-6 max-w-2xl text-sm text-muted-foreground">
        Der Musterbetrieb ist ein eigenes Konto mit erfundenen Kunden, Anfragen und Terminen. Echte Betriebe sehen davon nichts, und Beispieldaten
        lassen sich in echte Betriebe nicht einspielen.
      </p>
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Login für die Vorführung</CardTitle>
          <CardDescription>
            Nehmen Sie eine E-Mail-Adresse, mit der noch kein Konto besteht. Auf der nächsten Seite erstellen Sie den Einladungslink und legen damit das
            Passwort fest. Im Dashboard schalten Sie den Vorführmodus unten im Menü ein.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DemoBusinessForm />
        </CardContent>
      </Card>
    </>
  );
}
