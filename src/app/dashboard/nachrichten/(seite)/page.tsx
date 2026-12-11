import type { Metadata } from "next";
import Link from "next/link";
import { Bell, CheckCheck, MessagesSquare } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/dashboard/page-header";
import { ConversationStatusBadge } from "@/components/dashboard/status-badge";
import { Button } from "@/components/ui/button";
import { formatRelative, SOURCE_LABEL } from "@/lib/format";
import { markNotificationsRead } from "../actions";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Nachrichten" };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ tab?: string; status?: string }> }) {
  const ctx = await requireBusiness();
  const sp = await searchParams;
  const tab = sp.tab === "benachrichtigungen" ? "notifications" : "conversations";
  const supabase = await createClient();
  const bid = ctx.business.id;

  const tabs = (
    <div className="mb-4 flex gap-1 rounded-lg bg-secondary p-1 text-sm">
      {[
        { key: "conversations", href: "/dashboard/nachrichten", label: "Unterhaltungen", icon: MessagesSquare },
        { key: "notifications", href: "/dashboard/nachrichten?tab=benachrichtigungen", label: "Benachrichtigungen", icon: Bell },
      ].map((t) => (
        <Link key={t.key} href={t.href} className={cn("flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 font-medium", tab === t.key ? "bg-background shadow-sm" : "text-muted-foreground")}>
          <t.icon className="size-4" /> {t.label}
        </Link>
      ))}
    </div>
  );

  if (tab === "notifications") {
    const { data: notes } = await supabase.from("notifications").select("*").eq("business_id", bid).order("created_at", { ascending: false }).limit(100);
    return (
      <>
        <PageHeader
          title="Nachrichten"
          actions={
            <form action={markNotificationsRead}>
              <Button variant="outline" size="sm" type="submit">
                <CheckCheck /> Alle als gelesen markieren
              </Button>
            </form>
          }
        />
        {tabs}
        {notes?.length ? (
          <ul className="divide-y rounded-xl border bg-card">
            {notes.map((n) => (
              <li key={n.id}>
                <Link href={n.link ?? "/dashboard"} className="flex gap-3 px-4 py-3 hover:bg-muted/50">
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : n.type === "negative_feedback" || n.type === "human_handoff" ? "bg-destructive" : "bg-highlight")} />
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-sm", !n.read_at && "font-semibold")}>{n.title}</p>
                    {n.body && <p className="truncate text-sm text-muted-foreground">{n.body}</p>}
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatRelative(n.created_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Bell />} title="Keine Benachrichtigungen" />
        )}
      </>
    );
  }

  let q = supabase
    .from("conversations")
    .select("id, channel, status, last_message_at, customer:customers(name), messages(content, role, created_at)")
    .eq("business_id", bid)
    .order("last_message_at", { ascending: false })
    .order("created_at", { referencedTable: "messages", ascending: false })
    .limit(1, { referencedTable: "messages" })
    .limit(100);
  if (sp.status && ["ai_active", "human_takeover", "closed"].includes(sp.status)) q = q.eq("status", sp.status);
  const { data: conversations } = await q;

  return (
    <>
      <PageHeader title="Nachrichten" description="Alle Unterhaltungen Ihres KI-Mitarbeiters. Sie können jederzeit übernehmen." />
      {tabs}
      {conversations?.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {conversations.map((c) => {
            const last = (c.messages as { content: string; role: string }[])[0];
            const name = (c.customer as { name: string } | null)?.name ?? "Website-Besucher";
            return (
              <li key={c.id}>
                <Link href={`/dashboard/nachrichten/${c.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-muted/50">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{name}</span>
                      <ConversationStatusBadge status={c.status} />
                    </div>
                    <p className="truncate text-sm text-muted-foreground">{last ? `${last.role === "customer" ? "" : "↪ "}${last.content}` : "–"}</p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {SOURCE_LABEL[c.channel] ?? c.channel} · {formatRelative(c.last_message_at)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={<MessagesSquare />} title="Noch keine Unterhaltungen">
          Sobald Besucher Ihrer Webseite das Chatwidget nutzen, erscheinen die Gespräche hier.
        </EmptyState>
      )}
    </>
  );
}
