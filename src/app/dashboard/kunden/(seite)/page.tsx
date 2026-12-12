import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search, Users } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { formatDate, SOURCE_LABEL } from "@/lib/format";

export const metadata: Metadata = { title: "Kunden" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requireBusiness();
  const sp = await searchParams;
  const q = (sp.q ?? "").replace(/[,()*%\\.:"']/g, " ").trim().slice(0, 100);
  const supabase = await createClient();
  let query = supabase
    .from("customers")
    .select("id, name, email, phone, city, source, created_at")
    .eq("business_id", ctx.business.id)
    .order("created_at", { ascending: false })
    .limit(200);
  if (q) query = query.or(`name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%,city.ilike.%${q}%`);
  const { data: customers } = await query;

  return (
    <>
      <PageHeader
        title="Kunden"
        description="Ihre Kundenkartei."
        actions={
          <Button asChild>
            <Link href="/dashboard/kunden/neu">
              <Plus /> Kunde anlegen
            </Link>
          </Button>
        }
      />
      {sp.geloescht && <Alert variant="success" className="mb-4">Der Kunde und seine personenbezogenen Daten wurden gelöscht.</Alert>}
      <form className="mb-4 flex gap-2" role="search">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={sp.q ?? ""} placeholder="Name, E-Mail, Telefon, Ort …" className="pl-9" aria-label="Suche" />
        </div>
        <Button type="submit" variant="secondary">Suchen</Button>
      </form>
      {customers?.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {customers.map((c) => (
            <li key={c.id}>
              <Link href={`/dashboard/kunden/${c.id}`} className="flex flex-col gap-0.5 px-4 py-3 hover:bg-muted/50 sm:flex-row sm:items-center sm:gap-4">
                <span className="flex-1 font-medium">{c.name}</span>
                <span className="text-sm text-muted-foreground sm:w-56 sm:truncate">{c.email ?? c.phone ?? "–"}</span>
                <span className="text-sm text-muted-foreground sm:w-32">{c.city ?? ""}</span>
                <span className="text-xs text-muted-foreground sm:w-40 sm:text-right">
                  {SOURCE_LABEL[c.source]} · {formatDate(c.created_at)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Users />} title={q ? "Keine Treffer" : "Noch keine Kunden"}>
          Kunden entstehen automatisch aus Chat-Anfragen oder werden hier manuell angelegt.
        </EmptyState>
      )}
    </>
  );
}
