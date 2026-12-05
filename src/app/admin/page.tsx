import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/service";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatEuro, formatDateTime, daysAgoIso } from "@/lib/format";
import { SUBSCRIPTION_STATUS_LABEL } from "@/lib/billing/features";

export const metadata = { title: "Übersicht" };

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <Card className="py-4">
      <CardContent>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

export default async function AdminHome() {
  await requireAdmin();
  const db = createServiceClient();
  const since30 = daysAgoIso(30);
  const since24 = daysAgoIso(1);
  const [businesses, subs, ai, errors, tickets, leads30, recentErrors] = await Promise.all([
    db.from("businesses").select("status"),
    db.from("subscriptions").select("status, plan:plans(price_cents)"),
    db.from("ai_usage").select("input_tokens, output_tokens, outcome").gte("created_at", since30).limit(100_000),
    db.from("error_logs").select("id", { count: "exact", head: true }).gte("created_at", since24),
    db.from("support_tickets").select("id", { count: "exact", head: true }).in("status", ["open", "in_progress"]),
    db.from("leads").select("id", { count: "exact", head: true }).gte("created_at", since30),
    db.from("error_logs").select("id, source, message, created_at").order("created_at", { ascending: false }).limit(5),
  ]);
  const biz = businesses.data ?? [];
  const subRows = subs.data ?? [];
  const byStatus = subRows.reduce<Record<string, number>>((acc, s) => ((acc[s.status] = (acc[s.status] ?? 0) + 1), acc), {});
  const mrr = subRows.filter((s) => s.status === "active" || s.status === "past_due").reduce((sum, s) => sum + (s.plan?.price_cents ?? 0), 0);
  const aiRows = ai.data ?? [];
  const tokens = aiRows.reduce((s, r) => s + r.input_tokens + r.output_tokens, 0);
  const aiErrors = aiRows.filter((r) => r.outcome === "error").length;

  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Plattform-Übersicht</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Betriebe" value={biz.length} hint={`${biz.filter((b) => b.status === "pending").length} warten auf Freischaltung · ${biz.filter((b) => b.status === "suspended").length} gesperrt`} />
        <Stat label="Monatl. wiederk. Umsatz (netto)" value={formatEuro(mrr)} hint="aktive + überfällige Abos; Premium individuell nicht enthalten" />
        <Stat label="Anfragen (30 Tage)" value={leads30.count ?? 0} />
        <Stat label="KI-Anfragen (30 Tage)" value={aiRows.length} hint={`${tokens.toLocaleString("de-DE")} Tokens · ${aiErrors} Fehler`} />
        <Stat label="Fehler (24 Std.)" value={errors.count ?? 0} />
        <Stat label="Offene Supporttickets" value={tickets.count ?? 0} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Abonnements nach Status</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {Object.entries(byStatus).map(([status, n]) => (
                <li key={status} className="flex justify-between py-2">
                  <span>{SUBSCRIPTION_STATUS_LABEL[status] ?? status}</span>
                  <span className="tabular-nums">{n}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              Letzte Fehler
              <Link href="/admin/fehler" className="text-sm font-normal underline">
                alle
              </Link>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {(recentErrors.data ?? []).length === 0 && <li className="py-2 text-muted-foreground">Keine Fehler protokolliert.</li>}
              {(recentErrors.data ?? []).map((e) => (
                <li key={e.id} className="py-2">
                  <span className="font-mono text-xs">{e.source}</span> · <span className="text-muted-foreground">{formatDateTime(e.created_at)}</span>
                  <p className="truncate">{e.message}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
