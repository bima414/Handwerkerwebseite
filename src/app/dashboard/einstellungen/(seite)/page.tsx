import type { Metadata } from "next";
import { Download } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { parseOpeningHours } from "@/lib/scheduling/opening-hours";
import { SupportForm } from "@/components/support/support-form";
import { EmailNotificationsForm, OpeningHoursForm, PasswordForm, PrivacyForm, ProfileForm } from "../forms";
import { emailConfigured } from "@/lib/email/send";
import { vapidPublicKey } from "@/lib/push/send";
import { PushSettings } from "../push-settings";

export const metadata: Metadata = { title: "Einstellungen" };

const ROLE_LABEL: Record<string, string> = { owner: "Inhaber", admin: "Administrator", staff: "Mitarbeiter" };

export default async function EinstellungenPage() {
  const ctx = await requireBusiness();
  const canManage = ctx.role === "owner" || ctx.role === "admin";
  const supabase = await createClient();
  const [{ data: settings }, { data: members }, { data: activity }, { data: tickets }, { data: devices }] = await Promise.all([
    supabase.from("business_settings").select("opening_hours, data_retention_days, privacy_policy_url, email_notifications, lead_confirmation_email, auto_feedback_request").eq("business_id", ctx.business.id).single(),
    supabase.from("business_members").select("role, created_at, user:users(id, full_name)").eq("business_id", ctx.business.id).order("created_at"),
    canManage
      ? supabase.from("activity_logs").select("id, action, actor_type, actor_id, created_at").eq("business_id", ctx.business.id).order("created_at", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as never[] }),
    supabase.from("support_tickets").select("id, subject, status, admin_note, created_at").eq("business_id", ctx.business.id).order("created_at", { ascending: false }).limit(10),
    // RLS: nur die eigenen Geräte des angemeldeten Nutzers.
    supabase.from("push_subscriptions").select("id").eq("business_id", ctx.business.id),
  ]);
  const TICKET_STATUS: Record<string, string> = { open: "Offen", in_progress: "In Bearbeitung", resolved: "Gelöst", closed: "Geschlossen" };
  const names = new Map((members ?? []).map((m) => [m.user?.id, m.user?.full_name]));

  return (
    <>
      <PageHeader title="Einstellungen" description="Betriebsdaten, Arbeitszeiten, Datenschutz und Zugang." />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Betriebsdaten</CardTitle>
            {!canManage && <CardDescription>Nur Inhaber und Administratoren können diese Daten ändern.</CardDescription>}
          </CardHeader>
          <CardContent>
            <ProfileForm profile={ctx.business} disabled={!canManage} />
          </CardContent>
        </Card>

        {canManage && settings && (
          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle>Arbeitszeiten</CardTitle>
              <CardDescription>Grundlage für die Terminvorschläge Ihres KI-Mitarbeiters.</CardDescription>
            </CardHeader>
            <CardContent>
              <OpeningHoursForm initial={parseOpeningHours(settings.opening_hours)} />
            </CardContent>
          </Card>
        )}

        {canManage && settings && (
          <Card>
            <CardHeader>
              <CardTitle>Datenschutz</CardTitle>
              <CardDescription>Aufbewahrung und Einwilligungstext im Chat.</CardDescription>
            </CardHeader>
            <CardContent>
              <PrivacyForm retention={settings.data_retention_days} policyUrl={settings.privacy_policy_url} />
            </CardContent>
          </Card>
        )}

        {canManage && settings && (
          <Card>
            <CardHeader>
              <CardTitle>E-Mails</CardTitle>
              <CardDescription>Benachrichtigungen an Sie und automatische E-Mails an Ihre Kunden.</CardDescription>
            </CardHeader>
            <CardContent>
              <EmailNotificationsForm settings={settings} address={ctx.business.email} configured={emailConfigured()} feedbackIncluded={ctx.can("feedback")} />
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Push-Benachrichtigungen aufs Handy</CardTitle>
            <CardDescription>Neue Anfragen sofort als Mitteilung auf diesem Gerät, kostenlos und ohne App-Store.</CardDescription>
          </CardHeader>
          <CardContent>
            <PushSettings publicKey={vapidPublicKey()} devices={(devices ?? []).length} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Datenexport</CardTitle>
            <CardDescription>Alle Daten Ihres Betriebs als JSON-Datei (Kunden, Anfragen, Chats, Termine, Feedback …).</CardDescription>
          </CardHeader>
          <CardContent>
            {ctx.role === "owner" ? (
              <Button asChild variant="outline">
                <a href="/dashboard/einstellungen/export" download>
                  <Download /> Export herunterladen
                </a>
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">Nur der Inhaber kann einen vollständigen Export erstellen.</p>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Zur Löschung des gesamten Kontos wenden Sie sich bitte an den Support. Einzelne Kunden löschen Sie direkt in der Kundenansicht.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Team</CardTitle>
            <CardDescription>Mitarbeiter-Einladungen folgen in einer späteren Version.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {(members ?? []).map((m) => (
                <li key={m.user?.id ?? m.created_at} className="flex items-center justify-between py-2">
                  <span>
                    {m.user?.full_name || "Unbenannt"}
                    {m.user?.id === ctx.userId && <span className="text-muted-foreground"> (Sie)</span>}
                  </span>
                  <Badge variant="outline">{ROLE_LABEL[m.role] ?? m.role}</Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Zugang</CardTitle>
            <CardDescription>Angemeldet als {ctx.email}</CardDescription>
          </CardHeader>
          <CardContent>
            <PasswordForm />
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Support</CardTitle>
            <CardDescription>Fragen oder Probleme? Schreiben Sie dem HandwerkAI-Team.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 lg:grid-cols-2">
            <SupportForm />
            <ul className="divide-y text-sm">
              {(tickets ?? []).length === 0 && <li className="py-2 text-muted-foreground">Noch keine Supportanfragen.</li>}
              {(tickets ?? []).map((t) => (
                <li key={t.id} className="py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">{t.subject}</span>
                    <Badge variant="outline">{TICKET_STATUS[t.status] ?? t.status}</Badge>
                  </div>
                  {t.admin_note && <p className="mt-1 text-xs text-muted-foreground">Antwort: {t.admin_note}</p>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        {canManage && (
          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle>Aktivitätsprotokoll</CardTitle>
              <CardDescription>Die letzten 30 Änderungen in Ihrem Betrieb.</CardDescription>
            </CardHeader>
            <CardContent>
              {(activity ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">Noch keine Einträge.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {activity!.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="font-mono text-xs">{a.action}</span>
                      <span className="text-muted-foreground">
                        {(a.actor_id && names.get(a.actor_id)) || (a.actor_type === "system" ? "System" : a.actor_type === "assistant" ? "KI" : a.actor_type === "admin" ? "Plattform-Support" : "–")} · {formatDateTime(a.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
