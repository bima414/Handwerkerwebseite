import type { Metadata } from "next";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { DocumentEditor } from "@/components/documents/document-editor";
import { saveOffer } from "../actions";
import { DraftNotice, PremiumGate } from "../_gate";

export const metadata: Metadata = { title: "Neues Angebot" };

export default async function NeuesAngebotPage({ searchParams }: { searchParams: Promise<{ anfrage?: string }> }) {
  const ctx = await requireBusiness();
  if (!ctx.can("offers")) return <PremiumGate title="Neues Angebot" feature="Angebote" />;
  const { anfrage } = await searchParams;
  const supabase = await createClient();
  const [{ data: customers }, { data: lead }] = await Promise.all([
    supabase.from("customers").select("id, name").eq("business_id", ctx.business.id).order("name").limit(1000),
    anfrage ? supabase.from("leads").select("id, concern, customer_id").eq("id", anfrage).eq("business_id", ctx.business.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return (
    <>
      <PageHeader title="Neues Angebot" />
      <div className="space-y-4">
        <DraftNotice />
        <Card>
          <CardContent className="pt-6">
            <DocumentEditor
              action={saveOffer}
              customers={customers ?? []}
              initial={lead ? { lead_id: lead.id, customer_id: lead.customer_id ?? "", description: lead.concern.slice(0, 2000) } : undefined}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
