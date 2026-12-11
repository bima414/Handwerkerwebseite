"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { useActionState } from "react";
import { addChannelNumber, overrideSubscription, savePlan, suspendBusiness } from "./actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { FEATURES } from "@/lib/billing/features";
import type { FormState } from "@/lib/validation/common";

export function SuspendForm({ id }: { id: string }) {
  const [state, action] = useActionState<FormState, FormData>(suspendBusiness, {});
  const keep = useKeepFormValues(state);
  return (
    <form {...keep} action={action} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      <Field label="Grund (für den Betrieb sichtbar)" htmlFor="reason" error={state.fieldErrors?.reason}>
        <Input id="reason" name="reason" placeholder="z. B. Verstoß gegen AGB, offene Zahlung" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton variant="destructive" className="justify-self-start">
        Betrieb sperren
      </SubmitButton>
    </form>
  );
}

export function SubscriptionForm({ id, plans, current }: { id: string; plans: { id: string; name: string }[]; current: { plan_id: string; status: string; trial_ends_at: string | null } }) {
  const [state, action] = useActionState<FormState, FormData>(overrideSubscription, {});
  const keep = useKeepFormValues(state);
  return (
    <form {...keep} action={action} className="grid gap-3 sm:grid-cols-3 sm:items-end">
      <input type="hidden" name="id" value={id} />
      <Field label="Tarif" htmlFor="plan_id">
        <NativeSelect id="plan_id" name="plan_id" defaultValue={current.plan_id}>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Status" htmlFor="status">
        <NativeSelect id="status" name="status" defaultValue={current.status}>
          {["trialing", "active", "past_due", "canceled", "unpaid", "paused"].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Testphase bis" htmlFor="trial_ends_at" optional>
        <Input id="trial_ends_at" name="trial_ends_at" type="date" defaultValue={current.trial_ends_at?.slice(0, 10) ?? ""} />
      </Field>
      <div className="grid gap-2 sm:col-span-3">
        <FormMessage state={state} />
        <SubmitButton variant="outline" className="justify-self-start">
          Abo manuell anpassen
        </SubmitButton>
      </div>
    </form>
  );
}

type Plan = { id: string; name: string; description: string; price_cents: number | null; stripe_price_id: string | null; features: string[]; is_active: boolean; sort_order: number };

export function PlanForm({ plan }: { plan?: Plan }) {
  const [state, action] = useActionState<FormState, FormData>(savePlan, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="ID" htmlFor={`id-${plan?.id ?? "new"}`} error={e.id}>
          <Input id={`id-${plan?.id ?? "new"}`} name="id" defaultValue={plan?.id} readOnly={Boolean(plan)} placeholder="z. B. pro" />
        </Field>
        <Field label="Name" htmlFor={`name-${plan?.id ?? "new"}`} error={e.name}>
          <Input id={`name-${plan?.id ?? "new"}`} name="name" defaultValue={plan?.name} />
        </Field>
        <Field label="Preis €/Monat (leer = individuell)" htmlFor={`price-${plan?.id ?? "new"}`} error={e.price}>
          <Input id={`price-${plan?.id ?? "new"}`} name="price" inputMode="decimal" defaultValue={plan?.price_cents != null ? String(plan.price_cents / 100).replace(".", ",") : ""} />
        </Field>
        <Field label="Reihenfolge" htmlFor={`sort-${plan?.id ?? "new"}`} error={e.sort_order}>
          <Input id={`sort-${plan?.id ?? "new"}`} name="sort_order" type="number" defaultValue={plan?.sort_order ?? 0} />
        </Field>
      </div>
      <Field label="Beschreibung" htmlFor={`desc-${plan?.id ?? "new"}`}>
        <Input id={`desc-${plan?.id ?? "new"}`} name="description" defaultValue={plan?.description} />
      </Field>
      <Field label="Stripe-Preis-ID" htmlFor={`stripe-${plan?.id ?? "new"}`} error={e.stripe_price_id} hint="Preisänderungen hier ändern nicht den Preis in Stripe – dort einen neuen Preis anlegen und die ID eintragen.">
        <Input id={`stripe-${plan?.id ?? "new"}`} name="stripe_price_id" defaultValue={plan?.stripe_price_id ?? ""} placeholder="price_…" />
      </Field>
      <fieldset className="grid gap-1.5 sm:grid-cols-3">
        <legend className="mb-1 text-sm font-medium">Funktionen</legend>
        {Object.entries(FEATURES).map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="features" value={k} defaultChecked={plan?.features.includes(k)} className="size-4" />
            {label}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="is_active" defaultChecked={plan?.is_active ?? true} className="size-4" /> Aktiv (auf Preisseite sichtbar)
      </label>
      <FormMessage state={state} />
      <SubmitButton size="sm" className="justify-self-start">
        {plan ? "Speichern" : "Tarif anlegen"}
      </SubmitButton>
    </form>
  );
}

export function ChannelNumberForm({ businessId }: { businessId: string }) {
  const [state, action] = useActionState<FormState, FormData>(addChannelNumber, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-3 sm:grid-cols-3 sm:items-end">
      <input type="hidden" name="business_id" value={businessId} />
      <Field label="Kanal" htmlFor="channel" error={e.channel}>
        <NativeSelect id="channel" name="channel" defaultValue="phone">
          <option value="phone">Telefon (Twilio)</option>
          <option value="whatsapp">WhatsApp (Meta)</option>
        </NativeSelect>
      </Field>
      <Field label="Twilio-Nummer bzw. WhatsApp Phone-Number-ID" htmlFor="external_id" error={e.external_id}>
        <Input id="external_id" name="external_id" placeholder="+49301234567 oder 1234567890" />
      </Field>
      <Field label="Anzeige für den Betrieb" htmlFor="display_number" optional error={e.display_number}>
        <Input id="display_number" name="display_number" placeholder="z. B. 030 1234567" />
      </Field>
      <div className="grid gap-2 sm:col-span-3">
        <FormMessage state={state} />
        <SubmitButton variant="outline" className="justify-self-start">
          Nummer zuordnen
        </SubmitButton>
      </div>
    </form>
  );
}
