import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/service";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { BUSINESS_STATUS, formatDate } from "@/lib/format";
import { SUBSCRIPTION_STATUS_LABEL } from "@/lib/billing/features";

export const metadata = { title: "Betriebe" };

export default async function AdminBetriebe({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const { q } = await searchParams;
  const term = (q ?? "").replace(/[%_,()]/g, "").trim().slice(0, 100);
  let query = createServiceClient()
    .from("businesses")
    .select("id, name, city, status, created_at, onboarding_completed_at, subscription:subscriptions(status, plan_id)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (term) query = query.ilike("name", `%${term}%`);
  const { data } = await query;
  // Für wartende Betriebe direkt auf mögliche Doppelanmeldungen hinweisen.
  const db = createServiceClient();
  const pendingDupes = new Map<string, number>();
  await Promise.all(
    (data ?? [])
      .filter((b) => b.status === "pending")
      .map(async (b) => {
        const { data: d } = await db.rpc("business_duplicates", { p_business_id: b.id });
        if (d?.length) pendingDupes.set(b.id, d.length);
      }),
  );
  return (
    <>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="text-2xl font-semibold">Betriebe</h1>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Link href="/admin/betriebe/neu" className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            Betrieb für Kunden einrichten
          </Link>
          <Link href="/admin/betriebe/musterbetrieb" className="inline-flex h-9 items-center justify-center rounded-md border px-4 text-sm font-medium hover:bg-muted">
            Musterbetrieb anlegen
          </Link>
          <form className="w-full sm:w-72">
            <Input name="q" defaultValue={term} placeholder="Name suchen …" aria-label="Betrieb suchen" />
          </form>
        </div>
      </div>
      <Card className="overflow-x-auto py-0">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-muted text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2">Betrieb</th>
              <th className="px-4 py-2">Tarif</th>
              <th className="px-4 py-2">Abo-Status</th>
              <th className="px-4 py-2">Konto</th>
              <th className="px-4 py-2">Registriert</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {(data ?? []).map((b) => (
              <tr key={b.id} className="hover:bg-muted/60">
                <td className="px-4 py-2">
                  <Link href={`/admin/betriebe/${b.id}`} className="font-medium underline-offset-2 hover:underline">
                    {b.name}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    {b.city}
                    {!b.onboarding_completed_at && " · Onboarding offen"}
                  </span>
                </td>
                <td className="px-4 py-2 uppercase">{b.subscription?.plan_id ?? "–"}</td>
                <td className="px-4 py-2">{b.subscription ? SUBSCRIPTION_STATUS_LABEL[b.subscription.status] ?? b.subscription.status : "–"}</td>
                <td className="px-4 py-2">
                  <Badge variant={BUSINESS_STATUS[b.status].variant}>{BUSINESS_STATUS[b.status].label}</Badge>
                  {pendingDupes.has(b.id) && (
                    <Badge variant="danger" className="ml-1">
                      Doppelanmeldung?
                    </Badge>
                  )}
                </td>
                <td className="px-4 py-2">{formatDate(b.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
