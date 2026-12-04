"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { useActionState } from "react";
import { createLead } from "../actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import type { FormState } from "@/lib/validation/common";

export function NewLeadForm() {
  const [state, action] = useActionState<FormState, FormData>(createLead, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-4">
      <FormMessage state={state} />
      <Field label="Name des Kunden" htmlFor="customer_name" error={e.customer_name}>
        <Input id="customer_name" name="customer_name" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Telefon" htmlFor="phone" error={e.phone} optional>
          <Input id="phone" name="phone" type="tel" />
        </Field>
        <Field label="E-Mail" htmlFor="email" error={e.email} optional>
          <Input id="email" name="email" type="email" />
        </Field>
      </div>
      <Field label="Anliegen" htmlFor="concern" error={e.concern}>
        <Textarea id="concern" name="concern" rows={4} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Wunschtermin / Erreichbarkeit" htmlFor="preferred_time" optional>
          <Input id="preferred_time" name="preferred_time" placeholder="z. B. vormittags" />
        </Field>
        <Field label="Herkunft" htmlFor="source">
          <NativeSelect id="source" name="source" defaultValue="phone">
            <option value="phone">Telefon</option>
            <option value="email">E-Mail</option>
            <option value="manual">Sonstiges</option>
          </NativeSelect>
        </Field>
      </div>
      <SubmitButton className="justify-self-start">Anfrage speichern</SubmitButton>
    </form>
  );
}
