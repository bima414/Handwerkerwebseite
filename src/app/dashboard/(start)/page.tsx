import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Bot, CalendarCheck, CalendarClock, Inbox, ListTodo, MessageCircle, UserPlus } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/dashboard/page-header";
import { formatDateTime, formatRelative, LEAD_STATUS, SOURCE_LABEL, type LeadStatus } from "@/lib/format";
import { FUNNEL_PERIODS, parsePeriod, summarizeFunnel } from "@/lib/funnel";
import { FunnelCard } from "@/components/dashboard/funnel-card";

export const metadata: Metadata = { title: "Übersicht" };

const OPEN_STATUSES = ["new", "in_progress", "callback_required", "appointment_requested", "appointment_confirmed"];

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ willkommen?: string; zeitraum?: string }> }) {
  const ctx = await requireBusiness();
  if (ctx.demoMode) redirect("/dashboard/anfragen");
  const { willkommen, zeitraum } = await searchParams;
  const period = parsePeriod(zeitraum);
  const supabase = await createClient();
  const bid = ctx.business.id;
  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * 86400_000).toISOString();
  const since7 = new Date(now.getTime() - 7 * 86400_000).toISOString();
  const head = { count: "exact" as const, head: true };
  const funnelFrom = new Date(now.getTime() - FUNNEL_PERIODS[period] * 86400_000).toISOString();

  const [newLeads, openLeads, upcoming, completedAppts, newCustomers, callbacks, apptRequests, aiReplies, conversations, handoffs, recentLeads, nextAppts, funnel] =
    await Promise.all([
      supabase.from("leads").select("id", head).eq("business_id", bid).eq("status", "new"),
      supabase.from("leads").select("id", head).eq("business_id", bid).in("status", OPEN_STATUSES),
      supabase.from("appointments").select("id", head).eq("business_id", bid).in("status", ["requested", "confirmed"]).gte("starts_at", now.toISOString()),
      supabase.from("appointments").select("id", head).eq("business_id", bid).eq("status", "completed").gte("starts_at", since30),
      supabase.from("customers").select("id", head).eq("business_id", bid).gte("created_at", since30),
      supabase.from("leads").select("id", head).eq("business_id", bid).eq("status", "callback_required"),
      supabase.from("appointments").select("id", head).eq("business_id", bid).eq("status", "requested").gte("starts_at", now.toISOString()),
      supabase.from("messages").select("id", head).eq("business_id", bid).eq("role", "assistant").gte("created_at", since7),
      supabase.from("conversations").select("id", head).eq("business_id", bid).gte("created_at", since7),
      supabase.from("conversations").select("id", head).eq("business_id", bid).eq("status", "human_takeover"),
      supabase.from("leads").select("id, customer_name, concern, status, source, created_at").eq("business_id", bid).order("created_at", { ascending: false }).limit(5),
      supabase.from("appointments").select("id, title, starts_at, status").eq("business_id", bid).in("status", ["requested", "confirmed"]).gte("starts_at", now.toISOString()).order("starts_at").limit(5),
      supabase.rpc("lead_funnel", { p_business_id: bid, p_from: funnelFrom, p_to: now.toISOString() }),
    ]);
  const { widget: funnelWidget, other: funnelOther } = summarizeFunnel(funnel.data ?? []);

  const openTasks = (callbacks.count ?? 0) + (apptRequests.count ?? 0) + (handoffs.count ?? 0);
  const stats = [
    { label: "Neue Anfragen", value: newLeads.count ?? 0, icon: Inbox, href: "/dashboard/anfragen?status=new" },
    { label: "Offene Anfragen", value: openLeads.count ?? 0, icon: ListTodo, href: "/dashboard/anfragen?status=offen" },
    { label: "Anstehende Termine", value: upcoming.count ?? 0, icon: CalendarClock, href: "/dashboard/termine" },
    { label: "Erledigte Termine (30 T.)", value: completedAppts.count ?? 0, icon: CalendarCheck, href: "/dashboard/termine?ansicht=erledigt" },
    { label: "Neue Kunden (30 T.)", value: newCustomers.count ?? 0, icon: UserPlus, href: "/dashboard/kunden" },
    { label: "Offene Aufgaben", value: openTasks, icon: ListTodo, href: "/dashboard/anfragen?status=callback_required" },
  ];

  return (
    <div className="grid grid-cols-1 gap-6">
      {willkommen && (
        <Alert variant="success" className="animate-fade-up">
          <Bot />
          <div>
            <p className="font-medium">Ihr KI-Mitarbeiter ist eingerichtet.</p>
            <p>
              Binden Sie jetzt das Chatwidget auf Ihrer Webseite ein:{" "}
              <Link href="/dashboard/ki-mitarbeiter#widget" className="font-medium underline">
                Einbettungscode anzeigen
              </Link>
            </p>
          </div>
        </Alert>
      )}
      <div>
        <h1 className="text-2xl font-semibold">Guten Tag{ctx.fullName ? `, ${ctx.fullName.split(" ")[0]}` : ""}</h1>
        <p className="text-sm text-muted-foreground">Das Wichtigste aus Ihrem Betrieb auf einen Blick.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="group rounded-xl border bg-card p-4 transition-shadow hover:shadow-md sm:p-5">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium sm:text-sm">{s.label}</span>
              <s.icon className="size-4" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums sm:text-3xl" data-testid={`stat-${s.label}`}>
              {s.value}
            </p>
          </Link>
        ))}
      </div>

      <FunnelCard period={period} widget={funnelWidget} other={funnelOther} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Neueste Anfragen</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/anfragen">
                Alle <ArrowRight />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {recentLeads.data?.length ? (
              <ul className="divide-y">
                {recentLeads.data.map((l) => (
                  <li key={l.id}>
                    <Link href={`/dashboard/anfragen/${l.id}`} className="flex items-start gap-3 py-3 hover:bg-muted/50">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{l.customer_name}</p>
                        <p className="truncate text-sm text-muted-foreground">{l.concern}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {SOURCE_LABEL[l.source]} · {formatRelative(l.created_at)}
                        </p>
                      </div>
                      <Badge variant={LEAD_STATUS[l.status as LeadStatus].variant}>{LEAD_STATUS[l.status as LeadStatus].label}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={<Inbox />} title="Noch keine Anfragen">
                Sobald Kunden über Ihr Chatwidget schreiben oder Sie Anfragen erfassen, erscheinen sie hier.
              </EmptyState>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bot className="size-4" /> KI-Assistent (7 Tage)
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Unterhaltungen</span>
                <span className="font-semibold tabular-nums">{conversations.count ?? 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">KI-Antworten</span>
                <span className="font-semibold tabular-nums">{aiReplies.count ?? 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">An Team übergeben</span>
                <span className="font-semibold tabular-nums">{handoffs.count ?? 0}</span>
              </div>
              <Button asChild variant="outline" size="sm" className="mt-1">
                <Link href="/dashboard/nachrichten">
                  <MessageCircle /> Unterhaltungen ansehen
                </Link>
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Nächste Termine</CardTitle>
            </CardHeader>
            <CardContent>
              {nextAppts.data?.length ? (
                <ul className="grid grid-cols-1 gap-3 text-sm">
                  {nextAppts.data.map((a) => (
                    <li key={a.id} className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{a.title}</p>
                        <p className="text-muted-foreground">{formatDateTime(a.starts_at)}</p>
                      </div>
                      {a.status === "requested" && <Badge variant="warning" className="shrink-0">Freigabe</Badge>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Keine anstehenden Termine.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
