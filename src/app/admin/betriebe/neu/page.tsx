import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SetupForm } from "../../einrichtung-forms";

export const metadata = { title: "Betrieb einrichten" };

export default async function NeuerBetrieb() {
  await requireAdmin();
  return (
    <>
      <Link href="/admin/betriebe" className="text-sm text-muted-foreground hover:text-foreground">
        ← Alle Betriebe
      </Link>
      <h1 className="mt-2 mb-2 text-2xl font-semibold">Betrieb für einen Kunden einrichten</h1>
      <p className="mb-6 max-w-2xl text-sm text-muted-foreground">
        Drei Schritte, am Telefon oder vor Ort in etwa 15 Minuten: 1. Stammdaten und Inhaber anlegen, 2. KI-Mitarbeiter einrichten (Leistungen,
        Gebiet, Arbeitszeiten, Grenzen), 3. Einladungslink und Widget-Code an den Inhaber schicken. Der Betrieb ist sofort freigeschaltet.
      </p>
      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>Schritt 1: Stammdaten</CardTitle>
          <CardDescription>
            Vorher klären: echter Betrieb und Vertrag zur Auftragsverarbeitung. Das Konto bekommt kein Passwort, der Inhaber setzt es selbst.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SetupForm />
        </CardContent>
      </Card>
    </>
  );
}
