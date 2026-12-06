import type { Metadata } from "next";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { DocumentEditor } from "@/components/documents/document-editor";
import { saveInvoice } from "../actions";
import { DraftNotice, PremiumGate } from "../../angebote/_gate";

export const metadata: Metadata = { title: "Neue Rechnung" };

export default async function NeueRechnungPage({ searchParams }: { searchParams: Promise<{ anfrage?: string }> }) {
  const ctx = await requireBusiness();
  if (!ctx.can("invoices")) return <PremiumGate title="Neue Rechnung" feature="Rechnungen" />;
  const { anfrage } = await searchParams;
  const supabase = await createClient();
  const [{ data: customers }, { data: lead }] = await Promise.all([
    supabase.from("customers").select("id, name").eq("business_id", ctx.business.id).order("name").limit(1000),
    anfrage && /^[0-9a-f-]{36}$/.test(anfrage)
      ? supabase.from("leads").select("id, customer_id").eq("id", anfrage).eq("business_id", ctx.business.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  return (
    <>
      <PageHeader title="Neue Rechnung" />
      <div className="space-y-4">
        <DraftNotice />
        <Card>
          <CardContent className="pt-6">
            <DocumentEditor
              action={saveInvoice}
              customers={customers ?? []}
              titleLabel="Betreff"
              validUntilLabel="Fällig am"
              initial={lead ? { lead_id: lead.id, customer_id: lead.customer_id ?? "" } : undefined}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
