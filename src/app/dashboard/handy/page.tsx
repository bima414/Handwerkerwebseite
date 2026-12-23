import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BellRing } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/dashboard/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SubmitButton } from "@/components/forms/submit-button";
import { PushSettings } from "@/app/dashboard/einstellungen/push-settings";
import { simulateLead } from "@/app/dashboard/vorfuehrung/actions";
import { vapidPublicKey } from "@/lib/push/send";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Aufs Handy" };

/** Nur im Vorführmodus: Push einschalten, Beispielanfrage auslösen, letzte Mitteilungen. Sonst liegt Push in den Einstellungen. */
export default async function HandyPage() {
  const ctx = await requireBusiness();
  if (!ctx.demoMode) redirect("/dashboard/einstellungen");
  const supabase = await createClient();
  const [{ data: notes }, { data: devices }] = await Promise.all([
    supabase.from("notifications").select("id, title, body, link, read_at, created_at").eq("business_id", ctx.business.id).order("created_at", { ascending: false }).limit(8),
    supabase.from("push_subscriptions").select("id").eq("business_id", ctx.business.id),
  ]);

  return (
    <>
      <PageHeader title="Aufs Handy" description="Jede neue Anfrage meldet sich sofort auf Ihrem Handy, auch auf der Baustelle." />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <CardHeader>
            <CardTitle>Letzte Mitteilungen</CardTitle>
          </CardHeader>
          <CardContent>
            {notes?.length ? (
              <ul className="divide-y" data-testid="notification-list">
                {notes.map((n) => (
                  <li key={n.id}>
                    <Link href={n.link ?? "/dashboard/anfragen"} className="flex gap-3 py-3 hover:bg-muted/50">
                      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-highlight")} />
                      <div className="min-w-0 flex-1">
                        <p className={cn("text-sm", !n.read_at && "font-semibold")}>{n.title}</p>
                        <p className="truncate text-sm text-muted-foreground">{n.body}</p>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatRelative(n.created_at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={<BellRing />} title="Noch keine Mitteilungen" />
            )}
          </CardContent>
        </Card>
        <div className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Ausprobieren</CardTitle>
              <CardDescription>Lässt eine erfundene Anfrage eingehen. Angemeldete Geräte bekommen eine Mitteilung.</CardDescription>
            </CardHeader>
            <CardContent>
              <form action={simulateLead}>
                <SubmitButton pendingText="Anfrage geht ein …">
                  <BellRing /> Beispielanfrage auslösen
                </SubmitButton>
              </form>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Dieses Gerät</CardTitle>
            </CardHeader>
            <CardContent>
              <PushSettings publicKey={vapidPublicKey()} devices={(devices ?? []).length} />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
