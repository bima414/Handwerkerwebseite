"use client";

import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { ITEM_KIND, totals } from "@/lib/documents/items";
import { formatEuro } from "@/lib/format";
import type { FormState } from "@/lib/validation/common";

type EditorItem = { kind: string; description: string; quantity: string; unit: string; unit_price: string };

export type DocumentEditorValues = {
  title: string;
  description: string;
  vat_rate: number;
  valid_until: string;
  customer_id: string;
  lead_id: string;
  items: EditorItem[];
};

const emptyItem = (): EditorItem => ({ kind: "labor", description: "", quantity: "1", unit: "Std.", unit_price: "" });
const num = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || 0;

export function DocumentEditor({
  action,
  id,
  initial,
  customers,
  showValidUntil = true,
  titleLabel = "Titel",
  validUntilLabel = "Gültig bis",
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  id?: string;
  initial?: Partial<DocumentEditorValues>;
  customers: { id: string; name: string }[];
  showValidUntil?: boolean;
  titleLabel?: string;
  validUntilLabel?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const [v, setV] = useState<DocumentEditorValues>({
    title: "",
    description: "",
    vat_rate: 19,
    valid_until: "",
    customer_id: "",
    lead_id: "",
    items: [emptyItem()],
    ...initial,
  });
  const sums = useMemo(
    () => totals(v.items.map((i) => ({ quantity: num(i.quantity), unit_price_cents: Math.round(num(i.unit_price) * 100) })), v.vat_rate),
    [v.items, v.vat_rate],
  );
  const setItem = (idx: number, patch: Partial<EditorItem>) => setV((s) => ({ ...s, items: s.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)) }));

  return (
    <form action={formAction} className="grid gap-5">
      {id && <input type="hidden" name="id" value={id} />}
      <input type="hidden" name="payload" value={JSON.stringify(v)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={titleLabel} htmlFor="doc-title" className="sm:col-span-2">
          <Input id="doc-title" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="z. B. Installation Wallbox 11 kW" />
        </Field>
        <Field label="Kunde" htmlFor="doc-customer" optional>
          <NativeSelect id="doc-customer" value={v.customer_id} onChange={(e) => setV({ ...v, customer_id: e.target.value })}>
            <option value="">– kein Kunde zugeordnet –</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="MwSt. (%)" htmlFor="doc-vat">
            <NativeSelect id="doc-vat" value={String(v.vat_rate)} onChange={(e) => setV({ ...v, vat_rate: Number(e.target.value) })}>
              <option value="19">19 %</option>
              <option value="7">7 %</option>
              <option value="0">0 %</option>
            </NativeSelect>
          </Field>
          {showValidUntil && (
            <Field label={validUntilLabel} htmlFor="doc-valid" optional>
              <Input id="doc-valid" type="date" value={v.valid_until} onChange={(e) => setV({ ...v, valid_until: e.target.value })} />
            </Field>
          )}
        </div>
        <Field label="Beschreibung / Hinweise" htmlFor="doc-desc" className="sm:col-span-2" optional>
          <Textarea id="doc-desc" rows={3} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
        </Field>
      </div>

      <div className="space-y-3">
        <p className="text-sm font-medium">Positionen</p>
        {v.items.map((item, idx) => (
          <div key={idx} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[110px_1fr_80px_80px_110px_auto] sm:items-end">
            <Field label="Art" htmlFor={`kind-${idx}`}>
              <NativeSelect id={`kind-${idx}`} value={item.kind} onChange={(e) => setItem(idx, { kind: e.target.value })}>
                {Object.entries(ITEM_KIND).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Beschreibung" htmlFor={`desc-${idx}`}>
              <Input id={`desc-${idx}`} value={item.description} onChange={(e) => setItem(idx, { description: e.target.value })} />
            </Field>
            <Field label="Menge" htmlFor={`qty-${idx}`}>
              <Input id={`qty-${idx}`} inputMode="decimal" value={item.quantity} onChange={(e) => setItem(idx, { quantity: e.target.value })} />
            </Field>
            <Field label="Einheit" htmlFor={`unit-${idx}`}>
              <Input id={`unit-${idx}`} value={item.unit} onChange={(e) => setItem(idx, { unit: e.target.value })} />
            </Field>
            <Field label="Einzelpreis €" htmlFor={`price-${idx}`}>
              <Input id={`price-${idx}`} inputMode="decimal" placeholder="0,00" value={item.unit_price} onChange={(e) => setItem(idx, { unit_price: e.target.value })} />
            </Field>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Position entfernen"
              disabled={v.items.length === 1}
              onClick={() => setV({ ...v, items: v.items.filter((_, i) => i !== idx) })}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={() => setV({ ...v, items: [...v.items, emptyItem()] })}>
          <Plus /> Position hinzufügen
        </Button>
      </div>

      <dl className="ml-auto grid w-full max-w-xs grid-cols-2 gap-1 text-sm">
        <dt className="text-muted-foreground">Netto</dt>
        <dd className="text-right tabular-nums">{formatEuro(sums.net)}</dd>
        <dt className="text-muted-foreground">MwSt. {v.vat_rate} %</dt>
        <dd className="text-right tabular-nums">{formatEuro(sums.vat)}</dd>
        <dt className="font-medium">Brutto</dt>
        <dd className="text-right font-medium tabular-nums">{formatEuro(sums.gross)}</dd>
      </dl>
      <FormMessage state={state} />
      <SubmitButton className="justify-self-start">Entwurf speichern</SubmitButton>
    </form>
  );
}
