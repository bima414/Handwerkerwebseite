import { Badge } from "@/components/ui/badge";
import { ITEM_KIND, totals } from "@/lib/documents/items";
import { formatDate, formatEuro } from "@/lib/format";

type Item = { id: string; kind: string; description: string; quantity: number; unit: string; unit_price_cents: number; position: number };

export function StatusBadge({ map, status }: { map: Record<string, { label: string; variant: "outline" | "info" | "default" | "success" | "danger" }>; status: string }) {
  const s = map[status] ?? { label: status, variant: "default" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

/** Druckfreundliche Ansicht eines freigegebenen Dokuments. */
export function DocumentView({
  kind,
  business,
  customer,
  number,
  title,
  description,
  date,
  validUntil,
  vatRate,
  items,
}: {
  kind: "Angebot" | "Rechnung";
  business: { name: string; street: string | null; postal_code: string | null; city: string | null; phone: string | null; email: string | null };
  customer: { name: string; street: string | null; postal_code: string | null; city: string | null } | null;
  number: string | null;
  title?: string;
  description?: string;
  date: string | null;
  validUntil?: string | null;
  vatRate: number;
  items: Item[];
}) {
  const sorted = [...items].sort((a, b) => a.position - b.position);
  const sums = totals(sorted, Number(vatRate));
  return (
    <article className="rounded-xl border bg-white p-6 text-sm print:border-0 print:p-0 sm:p-10">
      <header className="flex flex-col justify-between gap-6 sm:flex-row">
        <div>
          <p className="text-xs text-muted-foreground">
            {business.name} · {business.street} · {business.postal_code} {business.city}
          </p>
          {customer ? (
            <address className="mt-3 not-italic">
              {customer.name}
              <br />
              {customer.street}
              <br />
              {customer.postal_code} {customer.city}
            </address>
          ) : (
            <p className="mt-3 text-muted-foreground">Kein Empfänger zugeordnet</p>
          )}
        </div>
        <div className="text-right">
          <p className="font-semibold">{business.name}</p>
          <p className="text-muted-foreground">
            {business.phone}
            <br />
            {business.email}
          </p>
        </div>
      </header>
      <h2 className="mt-8 text-lg font-semibold">
        {kind} {number ?? "(Entwurf)"}
      </h2>
      <p className="text-muted-foreground">
        {date && `Datum: ${formatDate(date)}`}
        {validUntil && ` · gültig bis ${formatDate(validUntil)}`}
      </p>
      {title && <p className="mt-4 font-medium">{title}</p>}
      {description && <p className="mt-2 whitespace-pre-line">{description}</p>}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[520px]">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-2 pr-2">Pos.</th>
              <th className="py-2 pr-2">Beschreibung</th>
              <th className="py-2 pr-2 text-right">Menge</th>
              <th className="py-2 pr-2 text-right">Einzelpreis</th>
              <th className="py-2 text-right">Gesamt</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((i, idx) => (
              <tr key={i.id} className="border-b align-top">
                <td className="py-2 pr-2">{idx + 1}</td>
                <td className="py-2 pr-2">
                  {i.description}
                  <span className="block text-xs text-muted-foreground">{ITEM_KIND[i.kind as keyof typeof ITEM_KIND]}</span>
                </td>
                <td className="py-2 pr-2 text-right tabular-nums">
                  {Number(i.quantity).toLocaleString("de-DE")} {i.unit}
                </td>
                <td className="py-2 pr-2 text-right tabular-nums">{formatEuro(i.unit_price_cents)}</td>
                <td className="py-2 text-right tabular-nums">{formatEuro(Math.round(Number(i.quantity) * i.unit_price_cents))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="ml-auto mt-4 grid max-w-xs grid-cols-2 gap-1">
        <dt className="text-muted-foreground">Netto</dt>
        <dd className="text-right tabular-nums">{formatEuro(sums.net)}</dd>
        <dt className="text-muted-foreground">MwSt. {Number(vatRate).toLocaleString("de-DE")} %</dt>
        <dd className="text-right tabular-nums">{formatEuro(sums.vat)}</dd>
        <dt className="font-semibold">Gesamt</dt>
        <dd className="text-right font-semibold tabular-nums">{formatEuro(sums.gross)}</dd>
      </dl>
    </article>
  );
}
