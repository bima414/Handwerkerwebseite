import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Lock } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/dashboard/page-header";
import { AppointmentStatusBadge } from "@/components/dashboard/status-badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate, formatTime, formatWeekday, TIMEZONE } from "@/lib/format";
import { formatInTimeZone } from "date-fns-tz";
import { setAppointmentStatus, deleteTimeOff, disconnectGoogleCalendar } from "../actions";
import { googleCalendarConfigured } from "@/lib/integrations/google-calendar";
import { AppointmentForm, RescheduleForm, RulesForm, TimeOffForm } from "../forms";
import { WeekCalendar } from "@/components/dashboard/week-calendar";
import { mondayOf, shiftDate, weekDays } from "@/lib/scheduling/week";
import { parseOpeningHours } from "@/lib/scheduling/opening-hours";

export const metadata: Metadata = { title: "Termine" };

type Search = Promise<{ anfrage?: string; ansicht?: string; google?: string; woche?: string }>;

const GOOGLE_MESSAGES: Record<string, { text: string; ok: boolean }> = {
  verbunden: { ok: true, text: "Google Kalender ist verbunden. Belegte Zeiten aus Google bietet die KI nicht mehr an, bestätigte Termine erscheinen in Ihrem Kalender." },
  "nur-lesen": { ok: true, text: "Google Kalender ist verbunden, aber nur zum Lesen. Bestätigte Termine werden nicht in Google eingetragen. Für das Eintragen bitte neu verbinden und beide Häkchen setzen." },
  abgebrochen: { ok: false, text: "Die Verbindung mit Google wurde abgebrochen." },
  abgelaufen: { ok: false, text: "Die Anmeldung bei Google hat zu lange gedauert oder kam aus einem anderen Browser. Bitte erneut verbinden." },
  "keine-berechtigung": { ok: false, text: "Nur Inhaber und Administratoren können den Google Kalender verbinden." },
  "nicht-eingerichtet": { ok: false, text: "Die Google-Anbindung ist auf dem Server noch nicht eingerichtet." },
  fehler: { ok: false, text: "Google hat die Verbindung nicht bestätigt. Bitte später erneut versuchen." },
};

function StatusButton({ id, status, label, variant = "outline" }: { id: string; status: string; label: string; variant?: "outline" | "default" | "ghost" }) {
  return (
    <form action={setAppointmentStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <Button type="submit" size="sm" variant={variant}>
        {label}
      </Button>
    </form>
  );
}

export default async function TerminePage({ searchParams }: { searchParams: Search }) {
  const ctx = await requireBusiness();
  if (!ctx.can("appointments")) {
    return (
      <>
        <PageHeader title="Termine" />
        <EmptyState icon={<Lock />} title="Der Terminassistent ist ab Tarif Pro enthalten">
          <Button asChild className="mt-3">
            <Link href="/dashboard/abonnement">Tarif ansehen</Link>
          </Button>
        </EmptyState>
      </>
    );
  }
  const { anfrage, ansicht, google: googleResult, woche } = await searchParams;
  const view: "week" | "list" | "past" = ansicht === "erledigt" ? "past" : ansicht === "liste" ? "list" : "week";
  const past = view === "past";
  const monday = mondayOf(woche, TIMEZONE);
  const [weekStart] = weekDays(monday, TIMEZONE);
  const weekEnd = weekDays(shiftDate(monday, 7), TIMEZONE)[0].start;
  const canManage = ctx.role === "owner" || ctx.role === "admin";
  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  let query = supabase
    .from("appointments")
    .select("id, title, starts_at, ends_at, status, location, notes, source, lead:leads(id, customer_name, phone)")
    .eq("business_id", ctx.business.id);
  query = past
    ? query.lt("starts_at", nowIso).order("starts_at", { ascending: false })
    : query.gte("ends_at", nowIso).in("status", ["requested", "confirmed"]).order("starts_at", { ascending: true });
  const [{ data: appointments }, { data: settings }, { data: timeOff }, { data: lead }, { data: google }, { data: weekAppointments }, { data: weekTimeOff }] = await Promise.all([
    query.limit(200),
    supabase.from("business_settings").select("*").eq("business_id", ctx.business.id).single(),
    supabase.from("time_off").select("id, starts_at, ends_at, reason").eq("business_id", ctx.business.id).gte("ends_at", nowIso).order("starts_at"),
    anfrage
      ? supabase.from("leads").select("id, concern, customer_name").eq("id", anfrage).eq("business_id", ctx.business.id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("integrations").select("status, connected_at, last_error, metadata").eq("business_id", ctx.business.id).eq("provider", "google_calendar").maybeSingle(),
    view === "week"
      ? supabase
          .from("appointments")
          .select("id, title, starts_at, ends_at, status, lead:leads(customer_name)")
          .eq("business_id", ctx.business.id)
          .in("status", ["requested", "confirmed", "completed"])
          .lt("starts_at", weekEnd.toISOString())
          .gt("ends_at", weekStart.start.toISOString())
          .order("starts_at")
          .limit(500)
      : Promise.resolve({ data: null }),
    view === "week"
      ? supabase
          .from("time_off")
          .select("id, starts_at, ends_at, reason")
          .eq("business_id", ctx.business.id)
          .lt("starts_at", weekEnd.toISOString())
          .gt("ends_at", weekStart.start.toISOString())
      : Promise.resolve({ data: null }),
  ]);

  const groups = new Map<string, NonNullable<typeof appointments>>();
  for (const a of appointments ?? []) {
    const key = formatInTimeZone(a.starts_at, TIMEZONE, "yyyy-MM-dd");
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  const requested = (appointments ?? []).filter((a) => a.status === "requested").length;
  const googleConnected = google?.status === "connected";
  const googleError = google?.status === "error";
  const googleCanWrite = (google?.metadata as { can_write?: boolean } | null)?.can_write === true;
  const googleReady = googleCalendarConfigured();
  const googleMessage = googleResult ? GOOGLE_MESSAGES[googleResult] : undefined;

  return (
    <>
      <PageHeader
        title="Termine"
        description={ctx.demoMode ? "Terminwünsche Ihrer Kunden bestätigen Sie mit einem Klick." : "Alle Zeiten in deutscher Zeit (Europe/Berlin). Überschneidungen inkl. Pufferzeit verhindert die Datenbank."}
        actions={
          <div className="flex rounded-lg border p-0.5 text-sm">
            <Link href="/dashboard/termine" className={`rounded-md px-3 py-1 ${view === "week" ? "bg-secondary font-medium" : ""}`}>
              Woche
            </Link>
            <Link href="/dashboard/termine?ansicht=liste" className={`rounded-md px-3 py-1 ${view === "list" ? "bg-secondary font-medium" : ""}`}>
              Anstehend
            </Link>
            <Link href="/dashboard/termine?ansicht=erledigt" className={`rounded-md px-3 py-1 ${past ? "bg-secondary font-medium" : ""}`}>
              Vergangen
            </Link>
          </div>
        }
      />
      {/* Wochenansicht über die volle Breite, die Formulare darunter; Listen mit Seitenspalte. */}
      <div className={view === "week" ? "space-y-6" : "grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"}>
        <div className="space-y-6">
          {!past && requested > 0 && (
            <p className="rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning">
              {requested === 1 ? "1 Terminwunsch wartet" : `${requested} Terminwünsche warten`} auf Ihre Bestätigung.
              {view === "week" && (
                <>
                  {" "}
                  <Link href="/dashboard/termine?ansicht=liste" className="font-medium underline underline-offset-2">
                    Jetzt ansehen
                  </Link>
                </>
              )}
            </p>
          )}
          {view === "week" ? (
            <WeekCalendar
              monday={monday}
              timezone={settings?.timezone ?? TIMEZONE}
              opening={parseOpeningHours(settings?.opening_hours)}
              holidayState={settings?.holiday_state ?? ""}
              appointments={(weekAppointments ?? []).map((a) => ({
                id: a.id,
                title: a.title,
                starts_at: a.starts_at,
                ends_at: a.ends_at,
                status: a.status,
                customer: a.lead?.customer_name ?? null,
              }))}
              timeOff={(weekTimeOff ?? []).map((t) => ({ ...t, reason: t.reason ?? "" }))}
            />
          ) : groups.size === 0 ? (
            <EmptyState icon={<CalendarDays />} title={past ? "Keine vergangenen Termine" : "Keine anstehenden Termine"}>
              {!past && "Terminwünsche aus dem Website-Chat und manuell eingetragene Termine erscheinen hier."}
            </EmptyState>
          ) : (
            [...groups.entries()].map(([day, items]) => (
              <section key={day}>
                <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{formatWeekday(items[0].starts_at)}</h2>
                <div className="space-y-2">
                  {items.map((a) => (
                    <Card key={a.id} id={`termin-${a.id}`} className="scroll-mt-20 py-4 target:ring-2 target:ring-ring">
                      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium tabular-nums">
                              {formatTime(a.starts_at)}–{formatTime(a.ends_at)}
                            </span>
                            <AppointmentStatusBadge status={a.status} />
                            {a.source === "widget" && <Badge variant="outline">Website-Chat</Badge>}
                          </div>
                          <p className="mt-1 truncate">{a.title}</p>
                          <p className="text-sm text-muted-foreground">
                            {a.lead ? (
                              <Link href={`/dashboard/anfragen/${a.lead.id}`} className="underline-offset-2 hover:underline">
                                {a.lead.customer_name}
                              </Link>
                            ) : null}
                            {a.lead?.phone ? ` · ${a.lead.phone}` : ""}
                            {a.location ? ` · ${a.location}` : ""}
                          </p>
                          {a.notes && <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{a.notes}</p>}
                          {!past && (a.status === "requested" || a.status === "confirmed") && (
                            <details className="mt-2 text-sm">
                              <summary className="cursor-pointer font-medium text-primary underline-offset-2 hover:underline">Verschieben</summary>
                              <RescheduleForm
                                id={a.id}
                                date={formatInTimeZone(a.starts_at, TIMEZONE, "yyyy-MM-dd")}
                                time={formatInTimeZone(a.starts_at, TIMEZONE, "HH:mm")}
                                duration={Math.max(15, Math.round((new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60_000))}
                              />
                            </details>
                          )}
                        </div>
                        {!past && (
                          <div className="flex shrink-0 flex-wrap gap-2">
                            {a.status === "requested" && <StatusButton id={a.id} status="confirmed" label="Bestätigen" variant="default" />}
                            {a.status === "confirmed" && new Date(a.starts_at) < new Date() && <StatusButton id={a.id} status="completed" label="Erledigt" />}
                            <StatusButton id={a.id} status="canceled" label={a.status === "requested" ? "Ablehnen" : "Absagen"} variant="ghost" />
                          </div>
                        )}
                        {past && a.status === "confirmed" && <StatusButton id={a.id} status="completed" label="Als erledigt markieren" />}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </section>
            ))
          )}
          {view === "list" && !ctx.demoMode && (
            <p className="text-xs text-muted-foreground">
              Hinweis: Verschieben Sie einen Termin, wird der alte Zeitpunkt frei und der Kunde informiert (per E-Mail, wenn eine Adresse gespeichert und der Versand eingerichtet ist, und im Website-Chat, wenn er dort angefragt hat). Bei Bestätigungen und Absagen informieren Sie den Kunden bitte selbst.
            </p>
          )}
        </div>

        <div className={view === "week" ? "grid grid-cols-1 items-start gap-6 lg:grid-cols-2 2xl:grid-cols-4" : "space-y-6"}>
          <Card>
            <CardHeader>
              <CardTitle>Termin eintragen</CardTitle>
              {lead && <CardDescription>Für Anfrage von {lead.customer_name}</CardDescription>}
            </CardHeader>
            <CardContent>
              <AppointmentForm lead={lead ? { id: lead.id, title: `${lead.customer_name}: ${lead.concern}`.slice(0, 200) } : undefined} defaultDuration={settings?.default_appointment_minutes ?? 60} />
            </CardContent>
          </Card>

          {/* Vorführmodus: Abwesenheiten, Regeln und Google-Anbindung sind Einrichtung und bleiben ausgeblendet. */}
          {!ctx.demoMode && (
            <>
          <Card>
            <CardHeader>
              <CardTitle>Abwesenheiten</CardTitle>
              <CardDescription>Urlaub, Betriebsferien – an diesen Tagen bietet die KI keine Termine an. Gesetzliche Feiertage werden automatisch berücksichtigt.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {(timeOff ?? []).length > 0 && (
                <ul className="space-y-2 text-sm">
                  {timeOff!.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 rounded-md bg-muted px-3 py-2">
                      <span>
                        {formatDate(t.starts_at)} – {formatDate(new Date(new Date(t.ends_at).getTime() - 1))}
                        {t.reason && <span className="text-muted-foreground"> · {t.reason}</span>}
                      </span>
                      {canManage && (
                        <form action={deleteTimeOff}>
                          <input type="hidden" name="id" value={t.id} />
                          <Button type="submit" size="sm" variant="ghost" aria-label="Abwesenheit löschen">
                            Löschen
                          </Button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canManage ? <TimeOffForm /> : <p className="text-sm text-muted-foreground">Nur Inhaber und Administratoren können Abwesenheiten pflegen.</p>}
            </CardContent>
          </Card>

          {canManage && settings && (
            <Card>
              <CardHeader>
                <CardTitle>Terminregeln</CardTitle>
                <CardDescription>
                  Arbeitszeiten pflegen Sie unter{" "}
                  <Link href="/dashboard/einstellungen" className="underline">
                    Einstellungen
                  </Link>
                  .
                </CardDescription>
              </CardHeader>
              <CardContent>
                <RulesForm values={settings} />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-2">
                Google Kalender
                <Badge variant={googleConnected ? "success" : googleError ? "danger" : "outline"}>
                  {googleConnected ? "Verbunden" : googleError ? "Fehler" : "Nicht verbunden"}
                </Badge>
              </CardTitle>
              <CardDescription>
                {googleConnected
                  ? googleCanWrite
                    ? "Belegte Zeiten aus Ihrem Google Kalender bietet die KI nicht an. Termine, die Sie hier bestätigen, erscheinen dort als „Kundentermin (HandwerkAI)“, ohne Kundendaten."
                    : "Belegte Zeiten aus Ihrem Google Kalender bietet die KI nicht an. Bestätigte Termine werden nicht in Google eingetragen (nur Lesezugriff erteilt)."
                  : googleError
                    ? google?.last_error ?? "Google hat den Zugriff beendet. Bitte neu verbinden. Solange bietet der Website-Chat keine Termine an."
                    : "Verbinden Sie Ihren Google Kalender, damit die KI keine Zeiten vorschlägt, an denen Sie schon verplant sind. HandwerkAI sieht dabei nur „belegt von bis“, keine Titel oder Orte Ihrer Termine."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {googleMessage && (
                <p role="status" className={`rounded-md px-3 py-2 text-sm ${googleMessage.ok ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>
                  {googleMessage.text}
                </p>
              )}
              {!canManage ? (
                <p className="text-sm text-muted-foreground">Nur Inhaber und Administratoren können den Kalender verbinden.</p>
              ) : !googleReady ? (
                <p className="text-sm text-muted-foreground">Die Google-Anbindung ist auf dem Server noch nicht eingerichtet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {/* Normaler Link statt Formular: Die Weiterleitung zu Google ist eine Navigation, kein Formularversand (CSP form-action). */}
                  <Button asChild size="sm" variant={googleConnected ? "outline" : "default"}>
                    <a href="/api/integrations/google/start">{googleConnected || googleError ? "Neu verbinden" : "Google Kalender verbinden"}</a>
                  </Button>
                  {(googleConnected || googleError) && (
                    <form action={disconnectGoogleCalendar}>
                      <Button type="submit" size="sm" variant="ghost">
                        Trennen
                      </Button>
                    </form>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
            </>
          )}
        </div>
      </div>
    </>
  );
}
