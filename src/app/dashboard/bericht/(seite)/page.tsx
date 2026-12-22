import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, Clock, MessageCircle, TrendingUp } from "lucide-react";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/dashboard/page-header";
import { PrintButton } from "@/components/documents/print-button";
import { formatEuro } from "@/lib/format";
import { loadMonthlyReport } from "@/lib/report/load";
import { currentMonth, headline, isMonthKey, monthLabel, previousMonth, shiftMonth } from "@/lib/report/monthly";
import { cn } from "@/lib/utils";
import { DemoReport } from "../demo-report";

export const metadata: Metadata = { title: "Monatsbericht" };

function Kpi({ label, value, sub, icon: Icon, testId }: { label: string; value: string; sub?: string; icon: typeof Clock; testId: string }) {
  return (
    <div className="rounded-lg border bg-muted/40 p-3">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="size-3.5" aria-hidden /> {label}
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums" data-testid={testId}>
        {value}
      </p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export default async function BerichtPage({ searchParams }: { searchParams: Promise<{ monat?: string }> }) {
  const ctx = await requireBusiness();
  const { monat } = await searchParams;
  const now = new Date();
  const latest = currentMonth(now);
  // Standard: Vormonat, weil der laufende Monat noch nicht vollständig ist.
  const month = isMonthKey(monat) && monat <= latest ? monat : previousMonth(now);
  const supabase = await createClient();
  const report = await loadMonthlyReport(supabase, ctx.business.id, month);
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(latest, -i));

  return (
    <div className="grid gap-6">
      <PageHeader
        title={`Monatsbericht ${monthLabel(month)}`}
        description={ctx.demoMode ? "Was reinkam und was daraus geworden ist." : "Was Ihr KI-Mitarbeiter in diesem Monat für Sie erledigt hat und was daraus geworden ist."}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <form className="flex items-center gap-2">
              <label htmlFor="monat" className="sr-only">
                Monat
              </label>
              <select id="monat" name="monat" defaultValue={month} className="h-9 rounded-md border bg-white px-2 text-sm">
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                    {m === latest ? " (laufend)" : ""}
                  </option>
                ))}
              </select>
              <button type="submit" className="h-9 rounded-md border px-3 text-sm hover:bg-muted">
                Anzeigen
              </button>
            </form>
            <PrintButton />
          </div>
        }
      />

      {!report ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">Der Bericht konnte nicht geladen werden. Bitte versuchen Sie es später erneut.</CardContent>
        </Card>
      ) : ctx.demoMode ? (
        <DemoReport report={report} />
      ) : (
        <>
          <Card className="border-primary/40 bg-primary/5">
            <CardContent className="py-5">
              <p className="text-lg font-medium" data-testid="report-headline">
                {headline(report)}
              </p>
              {month === latest && <p className="mt-1 text-xs text-muted-foreground">Der Monat läuft noch, die Zahlen ändern sich bis Monatsende.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="size-4" /> Außerhalb Ihrer Arbeitszeit
              </CardTitle>
              <CardDescription>Abends, am Wochenende, an Feiertagen und während eingetragener Abwesenheiten.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi icon={MessageCircle} label="Chats begonnen" value={String(report.chatsAfterHours)} sub={`davon ${report.chatsAfterHoursAnswered} von der KI beantwortet`} testId="report-chats-after-hours" />
              <Kpi icon={TrendingUp} label="Anfragen aufgenommen" value={String(report.afterHours.leads)} testId="report-leads-after-hours" />
              <Kpi icon={CalendarCheck} label="Aufträge daraus" value={String(report.afterHours.won)} testId="report-won-after-hours" />
              <Kpi icon={TrendingUp} label="Umsatz daraus (netto)" value={formatEuro(report.afterHours.revenue_cents)} testId="report-revenue-after-hours" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageCircle className="size-4" /> Chatwidget gesamt
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Kpi icon={MessageCircle} label="Chats" value={String(report.chats)} testId="report-chats" />
              <Kpi icon={TrendingUp} label="Anfragen" value={String(report.widget.leads)} testId="report-leads" />
              <Kpi icon={CalendarCheck} label="mit Termin" value={String(report.widget.appointments)} testId="report-appointments" />
              <Kpi icon={CalendarCheck} label="Aufträge" value={String(report.widget.won)} testId="report-won" />
              <Kpi icon={TrendingUp} label="Umsatz (netto)" value={formatEuro(report.widget.revenue_cents)} testId="report-revenue" />
            </CardContent>
          </Card>

          <p className="text-sm text-muted-foreground">
            Zum Vergleich, andere Quellen (Telefon, E-Mail, manuell): {report.other.leads} Anfragen, {report.other.won} Aufträge,{" "}
            {formatEuro(report.other.revenue_cents)}.
          </p>
          <p className={cn("rounded-lg bg-info-soft px-4 py-3 text-xs text-navy-900")}>
            So zählen wir: Als Auftrag gilt eine Anfrage, wenn Sie sie auf „Abgeschlossen“ setzen oder einen Auftragswert eintragen. Ohne
            diese Angabe kann der Bericht keine Aufträge zeigen.{" "}
            <Link href="/dashboard/anfragen" className="font-medium underline print:hidden">
              Zu den Anfragen
            </Link>
            . Arbeitszeiten, Feiertage und Abwesenheiten stammen aus Ihren Einstellungen.
          </p>
        </>
      )}
    </div>
  );
}
