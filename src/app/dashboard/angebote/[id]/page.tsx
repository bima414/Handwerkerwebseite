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
import { OFFER_STATUS } from "@/lib/documents/items";
import { formatDateTime } from "@/lib/format";
import { approveOffer, createInvoiceFromOffer, deleteOffer, saveOffer, setOfferStatus } from "../actions";
import { DraftNotice, PremiumGate } from "../_gate";

export const metadata: Metadata = { title: "Angebot" };

function StatusAction({ id, status, label }: { id: string; status: string; label: string }) {
  return (
    <form action={setOfferStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <Button type="submit" variant="outline" size="sm">
        {label}
      </Button>
    </form>
  );
}

export default async function AngebotPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireBusiness();
  if (!ctx.can("offers")) return <PremiumGate title="Angebot" feature="Angebote" />;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: offer } = await supabase
    .from("offers")
    .select("*, items:offer_items(*), customer:customers(name, street, postal_code, city)")
    .eq("id", id)
    .eq("business_id", ctx.business.id)
    .maybeSingle();
  if (!offer) notFound();
  const canApprove = ctx.role === "owner" || ctx.role === "admin";
  const isDraft = offer.status === "draft";

  let approver: string | null = null;
  if (offer.approved_by) {
    const { data } = await supabase.from("users").select("full_name").eq("id", offer.approved_by).maybeSingle();
    approver = data?.full_name ?? null;
  }
  const { data: customers } = isDraft ? await supabase.from("customers").select("id, name").eq("business_id", ctx.business.id).order("name").limit(1000) : { data: [] };

  return (
    <>
      <Link href="/dashboard/angebote" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeft className="size-4" /> Alle Angebote
      </Link>
      <div className="print:hidden">
        <PageHeader
          title={offer.number ? `Angebot ${offer.number}` : "Angebotsentwurf"}
          description={offer.approved_at ? `Freigegeben am ${formatDateTime(offer.approved_at)}${approver ? ` von ${approver}` : ""}` : undefined}
          actions={<StatusBadge map={OFFER_STATUS} status={offer.status} />}
        />
      </div>
      {isDraft ? (
        <div className="space-y-4">
          <DraftNotice />
          <Card>
            <CardContent className="pt-6">
              <DocumentEditor
                action={saveOffer}
                id={offer.id}
                customers={customers ?? []}
                initial={{
                  title: offer.title,
                  description: offer.description,
                  vat_rate: Number(offer.vat_rate),
                  valid_until: offer.valid_until ?? "",
                  customer_id: offer.customer_id ?? "",
                  lead_id: offer.lead_id ?? "",
                  items: [...offer.items]
                    .sort((a, b) => a.position - b.position)
                    .map((i) => ({ kind: i.kind, description: i.description, quantity: String(Number(i.quantity)).replace(".", ","), unit: i.unit, unit_price: (i.unit_price_cents / 100).toFixed(2).replace(".", ",") })),
                }}
              />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 pt-6">
              {canApprove ? (
                <form action={approveOffer}>
                  <input type="hidden" name="id" value={offer.id} />
                  <ConfirmButton message="Angebot verbindlich freigeben? Danach sind Positionen und Preise nicht mehr änderbar." disabled={!offer.items.length}>
                    Prüfen &amp; freigeben
                  </ConfirmButton>
                </form>
              ) : (
                <p className="text-sm text-muted-foreground">Die Freigabe erfolgt durch Inhaber oder Administrator.</p>
              )}
              {canApprove && (
                <form action={deleteOffer}>
                  <input type="hidden" name="id" value={offer.id} />
                  <ConfirmButton variant="ghost" message="Entwurf endgültig löschen?">
                    Entwurf löschen
                  </ConfirmButton>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 print:hidden">
            <PrintButton />
            {offer.status === "approved" && <StatusAction id={offer.id} status="sent" label="Als versendet markieren" />}
            {["approved", "sent"].includes(offer.status) && <StatusAction id={offer.id} status="accepted" label="Angenommen" />}
            {["approved", "sent"].includes(offer.status) && <StatusAction id={offer.id} status="rejected" label="Abgelehnt" />}
            {offer.status === "sent" && <StatusAction id={offer.id} status="expired" label="Abgelaufen" />}
            {offer.status === "accepted" && ctx.can("invoices") && (
              <form action={createInvoiceFromOffer}>
                <input type="hidden" name="id" value={offer.id} />
                <Button type="submit" size="sm">
                  Rechnungsentwurf erstellen
                </Button>
              </form>
            )}
          </div>
          <p className="text-xs text-muted-foreground print:hidden">
            Der Versand erfolgt derzeit durch Sie selbst (z. B. Drucken → PDF speichern). Ein automatischer E-Mail-Versand ist noch nicht eingerichtet.
          </p>
          <DocumentView
            kind="Angebot"
            business={ctx.business}
            customer={offer.customer}
            number={offer.number}
            title={offer.title}
            description={offer.description}
            date={offer.approved_at}
            validUntil={offer.valid_until}
            vatRate={Number(offer.vat_rate)}
            items={offer.items}
          />
        </div>
      )}
    </>
  );
}
