import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Receipt } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/dashboard/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/documents/document-view";
import { INVOICE_STATUS } from "@/lib/documents/items";
import { formatDate, formatEuro } from "@/lib/format";
import { PremiumGate } from "../../angebote/_gate";

export const metadata: Metadata = { title: "Rechnungen" };

export default async function RechnungenPage() {
  const ctx = await requireBusiness();
  if (!ctx.can("invoices")) return <PremiumGate title="Rechnungen" feature="Rechnungen" />;
  const supabase = await createClient();
  const { data: invoices } = await supabase
    .from("invoices")
    .select("id, number, title, status, net_total_cents, due_date, created_at, customer:customers(name)")
    .eq("business_id", ctx.business.id)
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <>
      <PageHeader
        title="Rechnungen"
        description="Rechnungsentwürfe vorbereiten und nach Ihrer Prüfung freigeben."
        actions={
          <Button asChild>
            <Link href="/dashboard/rechnungen/neu">
              <Plus /> Neue Rechnung
            </Link>
          </Button>
        }
      />
      <p className="mb-4 rounded-lg bg-info-soft px-4 py-3 text-sm text-navy-900">
        Vorbereitete Funktion: HandwerkAI ist (noch) kein Buchhaltungs- oder GoBD-zertifiziertes Rechnungsprogramm und erzeugt keine E-Rechnung (XRechnung/ZUGFeRD).
        Nutzen Sie die Entwürfe als Arbeitshilfe und übertragen Sie Rechnungen in Ihre Buchhaltungssoftware.
      </p>
      {!invoices?.length ? (
        <EmptyState icon={<Receipt />} title="Noch keine Rechnungen">
          Erstellen Sie einen Entwurf oder übernehmen Sie ein angenommenes Angebot.
        </EmptyState>
      ) : (
        <Card className="overflow-hidden py-0">
          <ul className="divide-y">
            {invoices.map((i) => (
              <li key={i.id}>
                <Link href={`/dashboard/rechnungen/${i.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-muted sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{i.title || "Ohne Betreff"}</p>
                    <p className="text-xs text-muted-foreground">
                      {i.number ?? "ohne Nummer"} · {i.customer?.name ?? "kein Kunde"} · {i.due_date ? `fällig ${formatDate(i.due_date)}` : formatDate(i.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums text-sm">{formatEuro(i.net_total_cents)} netto</span>
                    <StatusBadge map={INVOICE_STATUS} status={i.status} />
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
