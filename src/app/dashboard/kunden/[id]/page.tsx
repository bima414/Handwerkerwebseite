import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { AppointmentStatusBadge, LeadStatusBadge } from "@/components/dashboard/status-badge";
import { formatDate, formatDateTime, SOURCE_LABEL } from "@/lib/format";
import { CustomerForm } from "../customer-form";
import { deleteCustomer } from "../actions";

export const metadata = { title: "Kunde" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireBusiness();
  const supabase = await createClient();
  const bid = ctx.business.id;
  const { data: customer } = await supabase.from("customers").select("*").eq("id", id).eq("business_id", bid).maybeSingle();
  if (!customer) notFound();
  const [{ data: leads }, { data: appts }] = await Promise.all([
    supabase.from("leads").select("id, concern, status, created_at").eq("business_id", bid).eq("customer_id", id).order("created_at", { ascending: false }),
    supabase.from("appointments").select("id, title, starts_at, status").eq("business_id", bid).eq("customer_id", id).order("starts_at", { ascending: false }),
  ]);

  return (
    <div className="grid gap-6">
      <div>
        <Link href="/dashboard/kunden" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Alle Kunden
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">{customer.name}</h1>
        <p className="text-sm text-muted-foreground">
          {SOURCE_LABEL[customer.source]} · Kunde seit {formatDate(customer.created_at)}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <CardHeader>
            <CardTitle>Stammdaten</CardTitle>
          </CardHeader>
          <CardContent>
            <CustomerForm customer={customer} />
          </CardContent>
        </Card>
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Anfragen</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              {leads?.length ? (
                leads.map((l) => (
                  <Link key={l.id} href={`/dashboard/anfragen/${l.id}`} className="grid gap-1 rounded-lg border p-3 text-sm hover:bg-muted/50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">{formatDate(l.created_at)}</span>
                      <LeadStatusBadge status={l.status} />
                    </div>
                    <span className="line-clamp-2">{l.concern}</span>
                  </Link>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">Keine Anfragen.</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Termine</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2">
              {appts?.length ? (
                appts.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>{formatDateTime(a.starts_at)}</span>
                    <AppointmentStatusBadge status={a.status} />
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">Keine Termine.</p>
              )}
            </CardContent>
          </Card>
          {ctx.role !== "staff" && (
            <Card>
              <CardHeader>
                <CardTitle>Datenschutz</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 text-sm text-muted-foreground">
                <p>Löscht den Kunden, seine Chatverläufe und anonymisiert zugehörige Anfragen (Recht auf Löschung).</p>
                <form action={deleteCustomer}>
                  <input type="hidden" name="id" value={customer.id} />
                  <ConfirmButton variant="destructive" size="sm" message="Kunde und Chatverläufe endgültig löschen? Dies kann nicht rückgängig gemacht werden.">
                    <Trash2 /> Kunde endgültig löschen
                  </ConfirmButton>
                </form>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
