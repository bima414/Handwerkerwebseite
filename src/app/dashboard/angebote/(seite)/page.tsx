import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Plus } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/dashboard/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/documents/document-view";
import { OFFER_STATUS } from "@/lib/documents/items";
import { formatDate, formatEuro } from "@/lib/format";
import { PremiumGate } from "../_gate";

export const metadata: Metadata = { title: "Angebote" };

export default async function AngebotePage() {
  const ctx = await requireBusiness();
  if (!ctx.can("offers")) return <PremiumGate title="Angebote" feature="Angebote" />;
  const supabase = await createClient();
  const { data: offers } = await supabase
    .from("offers")
    .select("id, number, title, status, net_total_cents, vat_rate, created_at, customer:customers(name)")
    .eq("business_id", ctx.business.id)
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <>
      <PageHeader
        title="Angebote"
        description="Entwürfe erstellen, prüfen und freigeben. Ohne Ihre Freigabe verlässt kein Angebot den Entwurfsstatus."
        actions={
          <Button asChild>
            <Link href="/dashboard/angebote/neu">
              <Plus /> Neues Angebot
            </Link>
          </Button>
        }
      />
      {!offers?.length ? (
        <EmptyState icon={<FileText />} title="Noch keine Angebote">
          Legen Sie Ihr erstes Angebot an – gern direkt aus einer Kundenanfrage.
        </EmptyState>
      ) : (
        <Card className="overflow-hidden py-0">
          <ul className="divide-y">
            {offers.map((o) => (
              <li key={o.id}>
                <Link href={`/dashboard/angebote/${o.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-muted sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{o.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {o.number ?? "ohne Nummer"} · {o.customer?.name ?? "kein Kunde"} · {formatDate(o.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums text-sm">{formatEuro(o.net_total_cents)} netto</span>
                    <StatusBadge map={OFFER_STATUS} status={o.status} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
