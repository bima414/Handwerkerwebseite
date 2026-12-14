import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Check, Paperclip, RotateCcw, ShieldAlert } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import { CATEGORIES, IMPORTANT_REASONS, MAIL_STATUS, type ImportantReason, type MailCategory } from "@/lib/mailbox/classify";
import { getMailAi } from "@/lib/mailbox/ai";
import { ReplyPanel } from "../components";
import { setMailStatus } from "../actions";

export const metadata: Metadata = { title: "Mail" };

export default async function MailPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireBusiness();
  if (!ctx.can("mailbox") || (ctx.role !== "owner" && ctx.role !== "admin")) redirect("/dashboard/postfach");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: m }, { data: drafts }] = await Promise.all([
    supabase.from("mail_messages").select("*").eq("business_id", ctx.business.id).eq("id", id).maybeSingle(),
    supabase.from("mail_drafts").select("id, source, body, status, sent_at, created_at").eq("business_id", ctx.business.id).eq("message_id", id).order("created_at", { ascending: false }),
  ]);
  if (!m) notFound();
  const open = drafts?.find((d) => d.status === "offen") ?? null;
  const sent = drafts?.find((d) => d.status === "gesendet") ?? null;
  const rejectedKi = drafts?.filter((d) => d.source === "ki" && d.status === "abgelehnt").length ?? 0;
  const status = MAIL_STATUS[m.status];
  const to = m.reply_to ?? m.from_address;
  const canReply = !m.is_bulk && m.status !== "beantwortet";

  return (
    <>
      <Link href="/dashboard/postfach" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Zum Postfach
      </Link>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className={m.important ? "border-destructive/40" : undefined}>
          <CardContent className="grid gap-4 pt-6">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{CATEGORIES[m.category as MailCategory] ?? m.category}</Badge>
              {m.important_reasons.map((r) => (
                <Badge key={r} variant="danger">
                  {IMPORTANT_REASONS[r as ImportantReason] ?? r}
                  {m.rule_reasons.includes(r) ? "" : " (KI)"}
                </Badge>
              ))}
              {status && <Badge variant={status.variant}>{status.label}</Badge>}
            </div>
            <div>
              <h1 className="text-xl font-semibold">{m.subject || "(ohne Betreff)"}</h1>
              <p className="text-sm text-muted-foreground">
                {m.from_name ? `${m.from_name} <${m.from_address}>` : m.from_address} · {formatDateTime(m.received_at)}
              </p>
            </div>
            {m.ai_summary && (
              <p className="rounded-lg bg-muted px-3 py-2 text-sm">
                <span className="font-medium">Kurz gesagt: </span>
                {m.ai_summary}
              </p>
            )}
            {m.attachment_names.length > 0 && (
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <Paperclip className="size-4" />
                {m.attachment_names.join(", ")}
                <span className="text-xs">(Anhänge bitte im eigenen Mailprogramm öffnen)</span>
              </p>
            )}
            <div className="max-h-[60vh] overflow-y-auto rounded-lg border bg-background p-4 text-sm whitespace-pre-wrap break-words">{m.body_text || "(kein Text)"}</div>
            <div className="flex flex-wrap gap-2">
              {m.status !== "erledigt" && m.status !== "beantwortet" ? (
                <form action={setMailStatus}>
                  <input type="hidden" name="id" value={m.id} />
                  <input type="hidden" name="status" value="erledigt" />
                  <Button type="submit" variant="outline" size="sm"><Check /> Erledigt, keine Antwort nötig</Button>
                </form>
              ) : m.status === "erledigt" ? (
                <form action={setMailStatus}>
                  <input type="hidden" name="id" value={m.id} />
                  <input type="hidden" name="status" value="neu" />
                  <Button type="submit" variant="ghost" size="sm"><RotateCcw /> Wieder öffnen</Button>
                </form>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="grid gap-4 pt-6">
            <h2 className="font-semibold">Antwort</h2>
            {sent ? (
              <div className="grid gap-2">
                <p className="text-sm text-success">
                  Gesendet {sent.sent_at ? formatDateTime(sent.sent_at) : ""} ({sent.source === "ki" ? "KI-Entwurf freigegeben" : "selbst geschrieben"})
                </p>
                <div className="rounded-lg border bg-background p-4 text-sm whitespace-pre-wrap">{sent.body}</div>
              </div>
            ) : canReply ? (
              <ReplyPanel key={open?.id ?? "leer"} id={m.id} draft={open?.body ?? null} draftSource={open?.source === "ki" ? "ki" : null} to={to} canDraft={getMailAi() !== null} />
            ) : (
              <p className="text-sm text-muted-foreground">Newsletter und automatische Mails werden nicht beantwortet.</p>
            )}
            {rejectedKi > 0 && !sent && <p className="text-xs text-muted-foreground">{rejectedKi === 1 ? "Ein KI-Entwurf wurde abgelehnt." : `${rejectedKi} KI-Entwürfe wurden abgelehnt.`}</p>}
            <p className="flex gap-2 text-xs text-muted-foreground">
              <ShieldAlert className="size-4 shrink-0" />
              Die KI sendet nie selbst. Prüfen Sie Zusagen, Preise und Termine vor dem Senden. Bei Mails von Ämtern und zu Verträgen schreibt die KI nur eine Eingangsbestätigung oder Rückfrage.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
