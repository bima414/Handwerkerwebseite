import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarPlus, FilePlus, Mail, MessageSquare, Phone, ReceiptText, User } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AppointmentStatusBadge, LeadStatusBadge } from "@/components/dashboard/status-badge";
import { formatDateTime, formatEuro, SOURCE_LABEL } from "@/lib/format";
import { INVOICE_STATUS, OFFER_STATUS } from "@/lib/documents/items";
import { Badge } from "@/components/ui/badge";
import { LeadStatusForm } from "./status-form";
import { FeedbackRequestButton } from "@/app/dashboard/feedback/request-button";
import { emailConfigured } from "@/lib/email/send";
import { canEmailFeedbackRequest } from "@/lib/reviews";

export const metadata: Metadata = { title: "Anfrage" };

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireBusiness();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const bid = ctx.business.id;

  const { data: lead } = await supabase.from("leads").select("*").eq("id", id).eq("business_id", bid).maybeSingle();
  if (!lead) notFound();

  const [{ data: members }, { data: messages }, { data: appointments }, { data: feedback }, { data: offers }] = await Promise.all([
    supabase.from("business_members").select("user_id, users(full_name)").eq("business_id", bid),
    lead.conversation_id
      ? supabase.from("messages").select("id, role, content, created_at").eq("business_id", bid).eq("conversation_id", lead.conversation_id).order("created_at").limit(200)
      : Promise.resolve({ data: [] as { id: string; role: string; content: string; created_at: string }[] }),
    supabase.from("appointments").select("id, title, starts_at, status").eq("business_id", bid).eq("lead_id", id).order("starts_at"),
    supabase.from("feedback").select("id, rating, submitted_at").eq("business_id", bid).eq("lead_id", id).limit(1).maybeSingle(),
    supabase.from("offers").select("id, number, title, status, net_total_cents").eq("business_id", bid).eq("lead_id", id).order("created_at"),
  ]);
  // Rechnungen direkt an der Anfrage oder über ein Angebot der Anfrage (gleiche Regel wie in der Auswertung)
  const offerIds = (offers ?? []).map((o) => o.id);
  const { data: invoiceRows } = await supabase
    .from("invoices")
    .select("id, number, title, status, net_total_cents, lead_id, offer_id")
    .eq("business_id", bid)
    .or(offerIds.length ? `lead_id.eq.${id},offer_id.in.(${offerIds.join(",")})` : `lead_id.eq.${id}`)
    .order("created_at");
  const invoices = (invoiceRows ?? []).filter((i) => i.lead_id === id || (!i.lead_id && i.offer_id && offerIds.includes(i.offer_id)));
  const invoicedCents = invoices.filter((i) => ["approved", "sent", "paid"].includes(i.status)).reduce((s, i) => s + i.net_total_cents, 0);

  // Direktversand der Bewertungsbitte nur mit Einwilligung des Kunden und eingerichtetem Versanddienst.
  let feedbackEmailTo: string | null = null;
  if (!feedback && lead.status === "completed" && lead.customer_id && emailConfigured()) {
    const { data: customer } = await supabase.from("customers").select("email, feedback_consent_at").eq("id", lead.customer_id).eq("business_id", bid).maybeSingle();
    if (canEmailFeedbackRequest(customer)) feedbackEmailTo = customer!.email;
  }

  const memberList = (members ?? []).map((m) => ({ id: m.user_id, name: (m.users as { full_name: string } | null)?.full_name || "Mitarbeiter" }));

  return (
    <div className="grid gap-6">
      <div>
        <Link href="/dashboard/anfragen" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Alle Anfragen
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{lead.customer_name}</h1>
          <LeadStatusBadge status={lead.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          {SOURCE_LABEL[lead.source]} · eingegangen am {formatDateTime(lead.created_at)}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Anliegen</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <p className="whitespace-pre-wrap">{lead.concern}</p>
              {lead.preferred_time && (
                <p className="text-sm text-muted-foreground">
                  Wunschtermin:{" "}
                  {/^\d{4}-\d{2}-\d{2}T/.test(lead.preferred_time) ? formatDateTime(lead.preferred_time) : lead.preferred_time}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {lead.phone && (
                  <Button asChild variant="outline" size="sm">
                    <a href={`tel:${lead.phone.replace(/[^+0-9]/g, "")}`}>
                      <Phone /> {lead.phone}
                    </a>
                  </Button>
                )}
                {lead.email && (
                  <Button asChild variant="outline" size="sm">
                    <a href={`mailto:${lead.email}`}>
                      <Mail /> {lead.email}
                    </a>
                  </Button>
                )}
                {lead.customer_id && !ctx.demoMode && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/dashboard/kunden/${lead.customer_id}`}>
                      <User /> Kundenakte
                    </Link>
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Gesprächsverlauf</CardTitle>
              {lead.conversation_id && !ctx.demoMode && (
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/dashboard/nachrichten/${lead.conversation_id}`}>
                    <MessageSquare /> Unterhaltung öffnen
                  </Link>
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {messages?.length ? (
                <ol className="grid gap-3">
                  {messages.map((m) => (
                    <li key={m.id} className={m.role === "customer" ? "ml-auto max-w-[85%] rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground" : "max-w-[85%] rounded-xl border bg-muted px-3 py-2 text-sm"}>
                      <span className="mb-0.5 block text-xs opacity-70">
                        {m.role === "customer" ? "Kunde" : m.role === "staff" ? "Mitarbeiter" : m.role === "system" ? "System" : "KI-Assistent"} · {formatDateTime(m.created_at)}
                      </span>
                      <span className="whitespace-pre-wrap">{m.content}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">Kein digitaler Gesprächsverlauf vorhanden.</p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Bearbeitung</CardTitle>
            </CardHeader>
            <CardContent>
              <LeadStatusForm id={lead.id} status={lead.status} assignedTo={lead.assigned_to} wonValueCents={lead.won_value_cents} members={memberList} simple={ctx.demoMode} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Auftrag und Umsatz</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <div className="flex justify-between" data-testid="lead-revenue">
                <span className="text-muted-foreground">{invoicedCents > 0 ? "Umsatz aus Rechnungen (netto)" : "Auftragswert (netto)"}</span>
                <span className="font-semibold tabular-nums">
                  {invoicedCents > 0 ? formatEuro(invoicedCents) : lead.won_value_cents !== null ? formatEuro(lead.won_value_cents) : "–"}
                </span>
              </div>
              {offers?.map((o) => (
                <Link key={o.id} href={`/dashboard/angebote/${o.id}`} className="flex items-center justify-between gap-2 hover:underline">
                  <span className="truncate">Angebot {o.number ?? "(Entwurf)"} · {formatEuro(o.net_total_cents)}</span>
                  <Badge variant={OFFER_STATUS[o.status as keyof typeof OFFER_STATUS].variant}>{OFFER_STATUS[o.status as keyof typeof OFFER_STATUS].label}</Badge>
                </Link>
              ))}
              {invoices.map((i) => (
                <Link key={i.id} href={`/dashboard/rechnungen/${i.id}`} className="flex items-center justify-between gap-2 hover:underline">
                  <span className="truncate">Rechnung {i.number ?? "(Entwurf)"} · {formatEuro(i.net_total_cents)}</span>
                  <Badge variant={INVOICE_STATUS[i.status as keyof typeof INVOICE_STATUS].variant}>{INVOICE_STATUS[i.status as keyof typeof INVOICE_STATUS].label}</Badge>
                </Link>
              ))}
              {!ctx.demoMode && (ctx.can("offers") || ctx.can("invoices")) && (
                <div className="flex flex-wrap gap-2">
                  {ctx.can("offers") && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/dashboard/angebote/neu?anfrage=${lead.id}`}>
                        <FilePlus /> Angebot
                      </Link>
                    </Button>
                  )}
                  {ctx.can("invoices") && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/dashboard/rechnungen/neu?anfrage=${lead.id}`}>
                        <ReceiptText /> Rechnung
                      </Link>
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Termine</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              {appointments?.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-2 text-sm">
                  <span>{formatDateTime(a.starts_at)}</span>
                  <AppointmentStatusBadge status={a.status} />
                </div>
              ))}
              {ctx.can("appointments") ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`/dashboard/termine?anfrage=${lead.id}`}>
                    <CalendarPlus /> Termin anlegen
                  </Link>
                </Button>
              ) : (
                <p className="text-xs text-muted-foreground">Terminassistent ist im Tarif Pro enthalten.</p>
              )}
            </CardContent>
          </Card>
          {!ctx.demoMode && ctx.can("feedback") && (
            <Card>
              <CardHeader>
                <CardTitle>Feedback</CardTitle>
              </CardHeader>
              <CardContent>
                {feedback || lead.status === "completed" ? (
                  // Bleibt nach dem Anlegen gemountet, damit der neue Link nach revalidatePath sichtbar bleibt.
                  <FeedbackRequestButton
                    leadId={lead.id}
                    emailTo={feedbackEmailTo}
                    status={feedback ? (feedback.submitted_at ? `Bewertung erhalten: ${feedback.rating} von 5` : "Feedbackanfrage erstellt, noch keine Antwort.") : null}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">Nach Abschluss des Auftrags können Sie eine Feedbackanfrage erstellen.</p>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
