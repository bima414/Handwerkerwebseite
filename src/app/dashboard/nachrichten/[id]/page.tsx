import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Bot, Hand, Inbox, Lock } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConversationStatusBadge } from "@/components/dashboard/status-badge";
import { formatDateTime } from "@/lib/format";
import { setConversationStatus } from "../actions";
import { ReplyForm } from "./reply-form";
import { cn } from "@/lib/utils";

export const metadata = { title: "Unterhaltung" };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireBusiness();
  const supabase = await createClient();
  const bid = ctx.business.id;
  const { data: conv } = await supabase
    .from("conversations")
    .select("id, status, channel, consent_given_at, created_at, customer:customers(id, name)")
    .eq("id", id)
    .eq("business_id", bid)
    .maybeSingle();
  if (!conv) notFound();
  const [{ data: messages }, { data: lead }] = await Promise.all([
    supabase.from("messages").select("id, role, content, created_at, metadata").eq("business_id", bid).eq("conversation_id", id).order("created_at").limit(500),
    supabase.from("leads").select("id").eq("business_id", bid).eq("conversation_id", id).maybeSingle(),
  ]);
  const customer = conv.customer as { id: string; name: string } | null;

  const statusButton = (status: string, label: string, Icon: typeof Bot, variant: "default" | "outline" = "outline") => (
    <form action={setConversationStatus}>
      <input type="hidden" name="id" value={conv.id} />
      <input type="hidden" name="status" value={status} />
      <Button type="submit" size="sm" variant={variant}>
        <Icon /> {label}
      </Button>
    </form>
  );

  return (
    <div className="grid gap-4">
      <div>
        <Link href="/dashboard/nachrichten" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Alle Unterhaltungen
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{customer?.name ?? "Website-Besucher"}</h1>
          <ConversationStatusBadge status={conv.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          Begonnen {formatDateTime(conv.created_at)}
          {conv.consent_given_at && " · Einwilligung erteilt"}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {conv.status === "ai_active" && statusButton("human_takeover", "Gespräch übernehmen", Hand, "default")}
        {conv.status === "human_takeover" && statusButton("ai_active", "An KI zurückgeben", Bot)}
        {conv.status !== "closed" && statusButton("closed", "Schließen", Lock)}
        {lead && (
          <Button asChild size="sm" variant="outline">
            <Link href={`/dashboard/anfragen/${lead.id}`}>
              <Inbox /> Zur Anfrage
            </Link>
          </Button>
        )}
      </div>
      <Card>
        <CardContent className="grid gap-3">
          <ol className="grid gap-3" aria-label="Nachrichtenverlauf">
            {messages?.map((m) =>
              m.role === "system" ? (
                <li key={m.id} className="text-center text-xs text-muted-foreground">
                  {m.content} · {formatDateTime(m.created_at)}
                </li>
              ) : (
                <li
                  key={m.id}
                  className={cn(
                    "max-w-[85%] rounded-xl px-3 py-2 text-sm",
                    m.role === "customer" ? "ml-auto bg-primary text-primary-foreground" : m.role === "staff" ? "border border-highlight bg-accent" : "border bg-muted",
                  )}
                >
                  <span className="mb-0.5 block text-xs opacity-70">
                    {m.role === "customer" ? "Kunde" : m.role === "staff" ? "Mitarbeiter" : "KI-Assistent"} · {formatDateTime(m.created_at)}
                    {(m.metadata as { outcome?: string } | null)?.outcome === "guardrail" && " · Schutzregel angewendet"}
                  </span>
                  <span className="whitespace-pre-wrap">{m.content}</span>
                </li>
              ),
            )}
          </ol>
          {conv.status !== "closed" && (conv.channel === "phone" || conv.channel === "whatsapp") && (
            <p className="border-t pt-4 text-sm text-muted-foreground">
              {conv.channel === "phone"
                ? "Dieses Gespräch kam über das Telefon. Rufen Sie den Kunden unter der Nummer in der Anfrage zurück."
                : "Antworten aus dem Dashboard gehen noch nicht an WhatsApp. Rufen Sie den Kunden unter der Nummer in der Anfrage zurück."}
            </p>
          )}
          {conv.status !== "closed" && conv.channel === "widget" && (
            <div className="border-t pt-4">
              <ReplyForm id={conv.id} aiActive={conv.status === "ai_active"} />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
