import type { Metadata } from "next";
import Link from "next/link";
import { Inbox, Mail, Phone, Plus, Search } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/dashboard/page-header";
import { LeadStatusBadge } from "@/components/dashboard/status-badge";
import { SourceBadge } from "@/components/dashboard/source-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { formatRelative, LEAD_STATUS, LEAD_STATUSES, SOURCE_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Kundenanfragen" };

const OPEN = ["new", "in_progress", "callback_required", "appointment_requested", "appointment_confirmed"];

/** Entfernt Zeichen, die in PostgREST-Filtern eine Bedeutung haben (Schutz vor Filter-Injection). */
function sanitizeSearch(q: string) {
  return q.replace(/[,()*%\\.:"']/g, " ").trim().slice(0, 100);
}

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requireBusiness();
  const sp = await searchParams;
  const supabase = await createClient();
  const q = sanitizeSearch(sp.q ?? "");
  const status = sp.status ?? "";
  const source = sp.quelle ?? "";

  let query = supabase
    .from("leads")
    .select("id, customer_name, phone, email, concern, status, source, created_at, assigned:users!leads_assigned_to_fkey(full_name)")
    .eq("business_id", ctx.business.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (status === "offen") query = query.in("status", OPEN);
  else if (status && (LEAD_STATUSES as string[]).includes(status)) query = query.eq("status", status);
  if (source && source in SOURCE_LABEL) query = query.eq("source", source);
  if (q) query = query.or(`customer_name.ilike.%${q}%,concern.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`);
  const { data: leads } = await query;

  return (
    <>
      <PageHeader
        title={ctx.demoMode ? "Anfragen" : "Kundenanfragen"}
        description={ctx.demoMode ? "Website-Chat, Telefon, WhatsApp und E-Mail an einer Stelle." : "Alle Anfragen aus Chat, Telefon und manueller Erfassung."}
        actions={
          ctx.demoMode ? undefined : (
          <Button asChild>
            <Link href="/dashboard/anfragen/neu">
              <Plus /> Anfrage erfassen
            </Link>
          </Button>
          )
        }
      />
      {ctx.demoMode ? (
        <nav className="mb-4 flex flex-wrap gap-2" aria-label="Kanal">
          {["", "widget", "phone", "whatsapp", "email"].map((s) => (
            <Link
              key={s}
              href={s ? `/dashboard/anfragen?quelle=${s}` : "/dashboard/anfragen"}
              aria-current={source === s ? "page" : undefined}
              className={cn("rounded-full border px-3 py-1.5 text-sm", source === s ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}
            >
              {s ? SOURCE_LABEL[s] : "Alle"}
            </Link>
          ))}
        </nav>
      ) : (
      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_12rem_10rem_auto]" role="search">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={sp.q ?? ""} placeholder="Name, Anliegen, E-Mail, Telefon …" className="pl-9" aria-label="Suche" />
        </div>
        <NativeSelect name="status" defaultValue={status} aria-label="Status">
          <option value="">Alle Status</option>
          <option value="offen">Alle offenen</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {LEAD_STATUS[s].label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="quelle" defaultValue={source} aria-label="Herkunft">
          <option value="">Alle Quellen</option>
          {["widget", "manual", "phone", "email", "whatsapp"].map((s) => (
            <option key={s} value={s}>
              {SOURCE_LABEL[s]}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit" variant="secondary">
          Filtern
        </Button>
      </form>
      )}

      {leads?.length ? (
        <ul className="grid gap-2" data-testid="lead-list">
          {leads.map((l) => (
            <li key={l.id}>
              <Link href={`/dashboard/anfragen/${l.id}`} className="flex flex-col gap-2 rounded-xl border bg-card p-4 transition-shadow hover:shadow-md sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium">{l.customer_name}</p>
                    <LeadStatusBadge status={l.status} />
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{l.concern}</p>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {ctx.demoMode ? <SourceBadge source={l.source} /> : <span>{SOURCE_LABEL[l.source]}</span>}
                    <span>{formatRelative(l.created_at)}</span>
                    {l.phone && (
                      <span className="flex items-center gap-1">
                        <Phone className="size-3" /> {l.phone}
                      </span>
                    )}
                    {l.email && (
                      <span className="flex items-center gap-1">
                        <Mail className="size-3" /> {l.email}
                      </span>
                    )}
                    {(l.assigned as { full_name: string } | null)?.full_name && <span>Zuständig: {(l.assigned as { full_name: string }).full_name}</span>}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Inbox />} title={q || status || source ? "Keine passenden Anfragen" : "Noch keine Anfragen"}>
          {q || status || source ? "Passen Sie die Filter an." : "Anfragen aus dem Chatwidget erscheinen hier automatisch."}
        </EmptyState>
      )}
    </>
  );
}
