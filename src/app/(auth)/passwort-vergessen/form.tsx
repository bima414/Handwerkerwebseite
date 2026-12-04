"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { useActionState } from "react";
import { requestPasswordReset } from "../actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import type { FormState } from "@/lib/validation/common";

export function ResetRequestForm() {
  const [state, action] = useActionState<FormState, FormData>(requestPasswordReset, {});
  const keep = useKeepFormValues(state);
  if (state.ok) return <FormMessage state={state} />;
  return (
    <form {...keep} action={action} className="grid gap-4" noValidate>
      <Field label="E-Mail-Adresse" htmlFor="email" error={state.fieldErrors?.email}>
        <Input id="email" name="email" type="email" autoComplete="email" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton pendingText="Wird gesendet …">Link anfordern</SubmitButton>
    </form>
  );
}
