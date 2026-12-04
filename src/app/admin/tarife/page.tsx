import { requireAdmin } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/service";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PlanForm } from "../forms";

export const metadata = { title: "Tarife" };

export default async function AdminTarife() {
  await requireAdmin();
  const { data: plans } = await createServiceClient().from("plans").select("*").order("sort_order");
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold">Tarife</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Funktionsumfang wirkt sofort (Server + Datenbank-RLS). Preisänderungen wirken nur auf die Anzeige; bestehende Stripe-Abos behalten ihren Preis.
      </p>
      <div className="space-y-6">
        {(plans ?? []).map((p) => (
          <Card key={p.id}>
            <CardHeader>
              <CardTitle>{p.name}</CardTitle>
            </CardHeader>
            <CardContent>
              <PlanForm plan={p} />
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardHeader>
            <CardTitle>Neuer Tarif</CardTitle>
          </CardHeader>
          <CardContent>
            <PlanForm />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
