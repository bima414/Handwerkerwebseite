"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { useActionState } from "react";
import { saveCustomer } from "./actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/validation/common";

type Customer = { id?: string; name?: string; email?: string | null; phone?: string | null; street?: string | null; postal_code?: string | null; city?: string | null; notes?: string };

export function CustomerForm({ customer }: { customer?: Customer }) {
  const [state, action] = useActionState<FormState, FormData>(saveCustomer, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-4">
      {customer?.id && <input type="hidden" name="id" value={customer.id} />}
      <Field label="Name" htmlFor="name" error={e.name}>
        <Input id="name" name="name" defaultValue={customer?.name ?? ""} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Telefon" htmlFor="phone" error={e.phone} optional>
          <Input id="phone" name="phone" type="tel" defaultValue={customer?.phone ?? ""} />
        </Field>
        <Field label="E-Mail" htmlFor="email" error={e.email} optional>
          <Input id="email" name="email" type="email" defaultValue={customer?.email ?? ""} />
        </Field>
      </div>
      <Field label="Straße und Hausnummer" htmlFor="street" optional>
        <Input id="street" name="street" defaultValue={customer?.street ?? ""} />
      </Field>
      <div className="grid grid-cols-[7rem_1fr] gap-4">
        <Field label="PLZ" htmlFor="postal_code" error={e.postal_code} optional>
          <Input id="postal_code" name="postal_code" inputMode="numeric" maxLength={5} defaultValue={customer?.postal_code ?? ""} />
        </Field>
        <Field label="Ort" htmlFor="city" optional>
          <Input id="city" name="city" defaultValue={customer?.city ?? ""} />
        </Field>
      </div>
      <Field label="Notizen" htmlFor="notes" optional>
        <Textarea id="notes" name="notes" defaultValue={customer?.notes ?? ""} />
      </Field>
      <FormMessage state={state} />
      <SubmitButton className="justify-self-start">Speichern</SubmitButton>
    </form>
  );
}
