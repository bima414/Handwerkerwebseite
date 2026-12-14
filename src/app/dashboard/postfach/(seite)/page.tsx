import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Lock, Mail, Paperclip, ShieldCheck, Sparkles } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatRelative } from "@/lib/format";
import { CATEGORIES, IMPORTANT_REASONS, MAIL_STATUS, type ImportantReason, type MailCategory } from "@/lib/mailbox/classify";
import { aiQuota, mailboxConfigured } from "@/lib/mailbox/service";
import { getMailAi } from "@/lib/mailbox/ai";
import { cn } from "@/lib/utils";
import { ConnectForm, SyncButton } from "../components";
import { disconnectMailbox } from "../actions";

export const metadata: Metadata = { title: "Postfach" };

const FILTERS = [
  { key: "wichtig", label: "Wichtig" },
  { key: "offen", label: "Zu beantworten" },
  { key: "alle", label: "Alle" },
  { key: "erledigt", label: "Erledigt" },
] as const;

export default async function PostfachPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const ctx = await requireBusiness();
  if (!ctx.can("mailbox")) {
    return (
      <>
        <PageHeader title="Postfach" />
        <EmptyState icon={<Lock />} title="Das Postfach mit KI-Antworten ist ab Tarif Pro enthalten">
          <Button asChild className="mt-3">
            <Link href="/dashboard/abonnement">Tarif ansehen</Link>
          </Button>
        </EmptyState>
      </>
    );
  }
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return (
      <>
        <PageHeader title="Postfach" />
        <EmptyState icon={<Lock />} title="Nur für Inhaber und Admins">
          Im Postfach stehen Mails von Ämtern, Kassen und Geschäftspartnern. Deshalb sehen es nur Inhaber und Admins.
        </EmptyState>
      </>
    );
  }

  const supabase = await createClient();
  const bid = ctx.business.id;
  const { data: account } = await supabase.from("mail_accounts").select("*").eq("business_id", bid).maybeSingle();

  if (!account) {
    return (
      <>
        <PageHeader title="Postfach" description="Verbinden Sie Ihr E-Mail-Postfach. Die KI liest neue Mails, markiert wichtige und schlägt Antworten vor. Gesendet wird nur, was Sie freigeben." />
        {!mailboxConfigured() && (
          <Alert variant="warning" className="mb-4">
            <AlertTriangle /> Auf diesem Server fehlt noch der Schlüssel für verschlüsselte Zugangsdaten (INTEGRATION_ENCRYPTION_KEY). Verbinden ist erst danach möglich.
          </Alert>
        )}
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <Card>
            <CardHeader>
              <CardTitle>Postfach verbinden</CardTitle>
            </CardHeader>
            <CardContent>
              <ConnectForm />
            </CardContent>
          </Card>
          <div className="grid content-start gap-3 text-sm text-muted-foreground">
            <p className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" /> Ihr Passwort wird verschlüsselt gespeichert und nie angezeigt.</p>
            <p className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" /> HandwerkAI liest nur. In Ihrem Postfach wird nichts gelöscht, verschoben oder als gelesen markiert.</p>
            <p className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" /> Vor der KI werden Telefonnummern, E-Mail-Adressen und IBANs aus dem Text entfernt.</p>
            <p className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" /> Microsoft 365 und Outlook.com werden noch nicht unterstützt (Microsoft erlaubt keinen Zugang per Passwort mehr).</p>
          </div>
        </div>
      </>
    );
  }

  const { filter: rawFilter } = await searchParams;
  const filter = FILTERS.some((f) => f.key === rawFilter) ? rawFilter! : "wichtig";
  let q = supabase
    .from("mail_messages")
    .select("id, from_name, from_address, subject, received_at, category, important, important_reasons, status, ai_summary, body_text, attachment_names")
    .eq("business_id", bid)
    .order("received_at", { ascending: false })
    .limit(100);
  if (filter === "wichtig") q = q.eq("important", true).neq("status", "erledigt");
  if (filter === "offen") q = q.in("status", ["neu", "entwurf"]).neq("category", "werbung");
  if (filter === "erledigt") q = q.in("status", ["beantwortet", "erledigt"]);
  const [{ data: mails }, { count: importantCount }, { count: openCount }] = await Promise.all([
    q,
    supabase.from("mail_messages").select("id", { count: "exact", head: true }).eq("business_id", bid).eq("important", true).neq("status", "erledigt").neq("status", "beantwortet"),
    supabase.from("mail_messages").select("id", { count: "exact", head: true }).eq("business_id", bid).in("status", ["neu", "entwurf"]).neq("category", "werbung"),
  ]);
  const aiOn = getMailAi() !== null;
  const quota = aiOn ? await aiQuota(bid, ctx.subscription?.plan_id ?? null) : null;
  const stale = !account.last_sync_at || new Date().getTime() - new Date(account.last_sync_at).getTime() > 5 * 60_000;

  return (
    <>
      <PageHeader
        title="Postfach"
        description={`${account.email_address} · zuletzt abgerufen ${account.last_sync_at ? formatRelative(account.last_sync_at) : "noch nie"}`}
        actions={<SyncButton auto={stale} />}
      />
      {account.status === "error" && account.last_error && (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangle /> {account.last_error}
        </Alert>
      )}
      {!aiOn ? (
        <Alert variant="info" className="mb-4">
          <Sparkles /> Die KI ist auf dieser Installation ausgeschaltet. Wichtige Mails werden nach festen Regeln markiert, Antworten schreiben Sie selbst.
        </Alert>
      ) : quota && quota.left <= 0 ? (
        <Alert variant="warning" className="mb-4">
          <Sparkles /> Das KI-Kontingent für diesen Monat ({quota.limit} Mails) ist aufgebraucht. Neue Mails werden weiter nach Regeln markiert.
        </Alert>
      ) : null}

      <div className="mb-4 flex gap-1 overflow-x-auto rounded-lg bg-secondary p-1 text-sm">
        {FILTERS.map((f) => {
          const count = f.key === "wichtig" ? importantCount : f.key === "offen" ? openCount : null;
          return (
            <Link
              key={f.key}
              href={`/dashboard/postfach?filter=${f.key}`}
              className={cn("flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 font-medium whitespace-nowrap", filter === f.key ? "bg-background shadow-sm" : "text-muted-foreground")}
            >
              {f.label}
              {!!count && <span className={cn("rounded-full px-1.5 text-xs", f.key === "wichtig" ? "bg-destructive text-white" : "bg-muted-foreground/15")}>{count}</span>}
            </Link>
          );
        })}
      </div>

      {mails?.length ? (
        <ul className="divide-y rounded-xl border bg-card" data-testid="mail-list">
          {mails.map((m) => {
            const status = MAIL_STATUS[m.status];
            return (
              <li key={m.id}>
                <Link
                  href={`/dashboard/postfach/${m.id}`}
                  className={cn("flex items-start gap-3 px-4 py-3 hover:bg-muted/50", m.important && "border-l-4 border-l-destructive")}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("truncate", m.status === "neu" && "font-semibold")}>{m.from_name || m.from_address}</span>
                      <Badge variant="outline">{CATEGORIES[m.category as MailCategory] ?? m.category}</Badge>
                      {m.important_reasons.map((r) => (
                        <Badge key={r} variant="danger">{IMPORTANT_REASONS[r as ImportantReason] ?? r}</Badge>
                      ))}
                      {status && <Badge variant={status.variant}>{status.label}</Badge>}
                    </div>
                    <p className="truncate text-sm font-medium">{m.subject || "(ohne Betreff)"}</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {m.attachment_names.length > 0 && <Paperclip className="mr-1 inline size-3.5" />}
                      {m.ai_summary || m.body_text.slice(0, 160)}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatRelative(m.received_at)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={<Mail />} title={filter === "wichtig" ? "Keine offenen wichtigen Mails" : "Keine Mails in dieser Ansicht"}>
          {filter === "wichtig" ? "Mails von Ämtern, Kassen, Geschäftspartnern sowie Rechnungen und Fristen erscheinen hier." : null}
        </EmptyState>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs text-muted-foreground">
        <p>
          Kopien der Mails werden hier nach 90 Tagen gelöscht. In Ihrem Postfach bleibt alles unverändert.
          {quota ? ` KI-Auswertungen diesen Monat: ${quota.used} von ${quota.limit}.` : ""}
        </p>
        <form action={disconnectMailbox}>
          <Button type="submit" variant="ghost" size="sm">Postfach trennen</Button>
        </form>
      </div>
    </>
  );
}
