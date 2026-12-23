import { CalendarCheck, Euro, Inbox, Moon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SourceBadge } from "@/components/dashboard/source-badge";
import { formatEuro } from "@/lib/format";
import { allChannels, headlineAllChannels, type MonthlyReport } from "@/lib/report/monthly";

const CHANNELS = ["widget", "phone", "whatsapp", "email"];

/** Bericht im Vorführmodus: alle Kanäle zusammen, drei Zahlen, dann die Aufteilung. Gleiche Zählregeln wie der normale Bericht. */
export function DemoReport({ report }: { report: MonthlyReport }) {
  const total = allChannels(report);
  const kpis = [
    { label: "Anfragen", value: String(total.leads), sub: `davon ${report.afterHoursAllLeads} außerhalb der Arbeitszeit`, icon: Inbox, id: "demo-leads" },
    { label: "Aufträge", value: String(total.won), sub: "aus diesen Anfragen", icon: CalendarCheck, id: "demo-won" },
    { label: "Umsatz (netto)", value: formatEuro(total.revenue_cents), sub: "aus diesen Aufträgen", icon: Euro, id: "demo-revenue" },
  ];
  return (
    <>
      <Card className="border-primary/40 bg-primary/5">
        <CardContent className="flex items-start gap-3">
          <Moon className="mt-1 size-5 shrink-0 text-primary" aria-hidden />
          <p className="text-lg font-medium" data-testid="report-headline">{headlineAllChannels(report)}</p>
        </CardContent>
      </Card>
      <div className="grid gap-4 sm:grid-cols-3">
        {kpis.map((k) => (
          <Card key={k.id}>
            <CardContent>
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><k.icon className="size-4" aria-hidden /> {k.label}</p>
              <p className="mt-2 text-3xl font-semibold tabular-nums" data-testid={k.id}>{k.value}</p>
              <p className="mt-1 text-xs text-muted-foreground">{k.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Woher die Anfragen kamen</CardTitle>
        </CardHeader>
        <CardContent>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="pb-2 font-medium">Kanal</th><th className="pb-2 text-right font-medium">Anfragen</th><th className="pb-2 text-right font-medium">Aufträge</th><th className="pb-2 text-right font-medium">Umsatz</th></tr>
            </thead>
            <tbody className="divide-y tabular-nums">
              {CHANNELS.map((c) => {
                const b = report.bySource[c];
                return (
                  <tr key={c}>
                    <td className="py-2.5"><SourceBadge source={c} /></td>
                    <td className="text-right">{b?.leads ?? 0}</td>
                    <td className="text-right">{b?.won ?? 0}</td>
                    <td className="text-right">{formatEuro(b?.revenue_cents ?? 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </>
  );
}
