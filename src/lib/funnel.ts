/** Zeilen aus public.lead_funnel (je Quelle). */
export type FunnelRow = {
  source: string;
  leads: number;
  with_appointment: number;
  won: number;
  revenue_cents: number;
  paid_cents: number;
};

export type FunnelSummary = Omit<FunnelRow, "source"> & { conversion: number | null };

export const FUNNEL_PERIODS = { "30": 30, "90": 90, "365": 365 } as const;
export type FunnelPeriod = keyof typeof FUNNEL_PERIODS;

export function parsePeriod(v: string | undefined): FunnelPeriod {
  return v && v in FUNNEL_PERIODS ? (v as FunnelPeriod) : "90";
}

function sum(rows: FunnelRow[]): FunnelSummary {
  const s = rows.reduce(
    (acc, r) => ({
      leads: acc.leads + Number(r.leads),
      with_appointment: acc.with_appointment + Number(r.with_appointment),
      won: acc.won + Number(r.won),
      revenue_cents: acc.revenue_cents + Number(r.revenue_cents),
      paid_cents: acc.paid_cents + Number(r.paid_cents),
    }),
    { leads: 0, with_appointment: 0, won: 0, revenue_cents: 0, paid_cents: 0 },
  );
  return { ...s, conversion: s.leads ? s.won / s.leads : null };
}

/** Chatwidget getrennt von allen anderen Quellen, damit der Betrieb den Beitrag des Widgets sieht. */
export function summarizeFunnel(rows: FunnelRow[]) {
  return {
    widget: sum(rows.filter((r) => r.source === "widget")),
    other: sum(rows.filter((r) => r.source !== "widget")),
  };
}

export const formatPercent = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)} %`);
