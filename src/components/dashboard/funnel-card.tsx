import Link from "next/link";
import { TrendingUp } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatEuro } from "@/lib/format";
import { FUNNEL_PERIODS, formatPercent, type FunnelPeriod, type FunnelSummary } from "@/lib/funnel";
import { cn } from "@/lib/utils";

function Step({ label, value, sub, testId }: { label: string; value: string; sub?: string; testId: string }) {
  return (
    <div className="rounded-lg border bg-muted/40 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums sm:text-2xl" data-testid={testId}>
        {value}
      </p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function FunnelCard({ period, widget, other }: { period: FunnelPeriod; widget: FunnelSummary; other: FunnelSummary }) {
  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="size-4" /> Vom Chatwidget zum Auftrag
          </CardTitle>
          <CardDescription>Anfragen der letzten {period} Tage und was daraus wurde.</CardDescription>
        </div>
        <nav className="flex gap-1 text-xs" aria-label="Zeitraum">
          {(Object.keys(FUNNEL_PERIODS) as FunnelPeriod[]).map((p) => (
            <Link
              key={p}
              href={`/dashboard?zeitraum=${p}`}
              aria-label={`Letzte ${p} Tage`}
              aria-current={p === period ? "page" : undefined}
              className={cn("rounded-md border px-2 py-1", p === period ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
            >
              {p} T.
            </Link>
          ))}
        </nav>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Step label="Anfragen über das Widget" value={String(widget.leads)} testId="funnel-leads" />
          <Step label="davon mit Termin" value={String(widget.with_appointment)} testId="funnel-appointments" />
          <Step label="Aufträge" value={String(widget.won)} sub={`Abschlussquote ${formatPercent(widget.conversion)}`} testId="funnel-won" />
          <Step
            label="Umsatz netto"
            value={formatEuro(widget.revenue_cents)}
            sub={widget.paid_cents ? `davon bezahlt ${formatEuro(widget.paid_cents)}` : undefined}
            testId="funnel-revenue"
          />
        </div>
        <p className="text-sm text-muted-foreground">
          Zum Vergleich, andere Quellen (Telefon, E-Mail, manuell): {other.leads} Anfragen, {other.won} Aufträge, {formatEuro(other.revenue_cents)}.{" "}
          <Link href="/dashboard/bericht" className="font-medium text-foreground underline">
            Monatsbericht mit Anfragen außerhalb der Arbeitszeit
          </Link>
        </p>
        <p className="text-xs text-muted-foreground">
          Als Auftrag zählt eine Anfrage, wenn sie abgeschlossen ist, ein Angebot angenommen wurde, eine Rechnung freigegeben ist oder ein
          Auftragswert eingetragen wurde. Umsatz sind freigegebene Rechnungen ohne Stornos, sonst der eingetragene Auftragswert.
        </p>
      </CardContent>
    </Card>
  );
}
