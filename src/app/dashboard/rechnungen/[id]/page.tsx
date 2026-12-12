import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { DocumentEditor } from "@/components/documents/document-editor";
import { DocumentView, StatusBadge } from "@/components/documents/document-view";
import { PrintButton } from "@/components/documents/print-button";
import { INVOICE_STATUS } from "@/lib/documents/items";
import { formatDate, formatDateTime } from "@/lib/format";
import { approveInvoice, deleteInvoice, saveInvoice, setInvoiceStatus } from "../actions";
import { DraftNotice, PremiumGate } from "../../angebote/_gate";

export const metadata: Metadata = { title: "Rechnung" };

function StatusAction({ id, status, label, confirm }: { id: string; status: string; label: string; confirm?: string }) {
  return (
    <form action={setInvoiceStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      {confirm ? (
        <ConfirmButton variant="outline" size="sm" message={confirm}>
          {label}
        </ConfirmButton>
      ) : (
        <Button type="submit" variant="outline" size="sm">
          {label}
        </Button>
      )}
    </form>
  );
}

export default async function RechnungPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireBusiness();
  if (!ctx.can("invoices")) return <PremiumGate title="Rechnung" feature="Rechnungen" />;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: invoice } = await supabase
    .from("invoices")
    .select("*, items:invoice_items(*), customer:customers(name, street, postal_code, city)")
    .eq("id", id)
    .eq("business_id", ctx.business.id)
    .maybeSingle();
  if (!invoice) notFound();
  const canApprove = ctx.role === "owner" || ctx.role === "admin";
  const isDraft = invoice.status === "draft";
  const { data: customers } = isDraft ? await supabase.from("customers").select("id, name").eq("business_id", ctx.business.id).order("name").limit(1000) : { data: [] };

  return (
    <>
      <Link href="/dashboard/rechnungen" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeft className="size-4" /> Alle Rechnungen
      </Link>
      <div className="print:hidden">
        <PageHeader
          title={invoice.number ? `Rechnung ${invoice.number}` : "Rechnungsentwurf"}
          description={invoice.approved_at ? `Freigegeben am ${formatDateTime(invoice.approved_at)}` : undefined}
          actions={<StatusBadge map={INVOICE_STATUS} status={invoice.status} />}
        />
      </div>
      {isDraft ? (
        <div className="space-y-4">
          <DraftNotice />
          <Card>
            <CardContent className="pt-6">
              <DocumentEditor
                action={saveInvoice}
                id={invoice.id}
                customers={customers ?? []}
                titleLabel="Betreff"
                validUntilLabel="Fällig am"
                initial={{
                  title: invoice.title,
                  description: invoice.notes,
                  vat_rate: Number(invoice.vat_rate),
                  valid_until: invoice.due_date ?? "",
                  customer_id: invoice.customer_id ?? "",
                  lead_id: invoice.lead_id ?? "",
                  items: [...invoice.items]
                    .sort((a, b) => a.position - b.position)
                    .map((i) => ({ kind: i.kind, description: i.description, quantity: String(Number(i.quantity)).replace(".", ","), unit: i.unit, unit_price: (i.unit_price_cents / 100).toFixed(2).replace(".", ",") })),
                }}
              />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 pt-6">
              {canApprove ? (
                <>
                  <form action={approveInvoice}>
                    <input type="hidden" name="id" value={invoice.id} />
                    <ConfirmButton message="Rechnung freigeben? Danach sind Positionen und Beträge unveränderlich; Korrekturen nur per Storno." disabled={!invoice.items.length}>
                      Prüfen &amp; freigeben
                    </ConfirmButton>
                  </form>
                  <form action={deleteInvoice}>
                    <input type="hidden" name="id" value={invoice.id} />
                    <ConfirmButton variant="ghost" message="Entwurf endgültig löschen?">
                      Entwurf löschen
                    </ConfirmButton>
                  </form>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Die Freigabe erfolgt durch Inhaber oder Administrator.</p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 print:hidden">
            <PrintButton />
            {invoice.status === "approved" && <StatusAction id={invoice.id} status="sent" label="Als versendet markieren" />}
            {["approved", "sent"].includes(invoice.status) && <StatusAction id={invoice.id} status="paid" label="Als bezahlt markieren" />}
            {canApprove && ["approved", "sent"].includes(invoice.status) && (
              <StatusAction id={invoice.id} status="canceled" label="Stornieren" confirm="Rechnung stornieren? Der Datensatz bleibt erhalten." />
            )}
          </div>
          <DocumentView
            kind="Rechnung"
            business={ctx.business}
            customer={invoice.customer}
            number={invoice.number}
            title={invoice.title}
            description={[invoice.notes, invoice.service_date && `Leistungsdatum: ${formatDate(invoice.service_date)}`, invoice.due_date && `Zahlbar bis ${formatDate(invoice.due_date)}.`].filter(Boolean).join("\n")}
            date={invoice.approved_at}
            vatRate={Number(invoice.vat_rate)}
            items={invoice.items}
          />
        </div>
      )}
    </>
  );
}
