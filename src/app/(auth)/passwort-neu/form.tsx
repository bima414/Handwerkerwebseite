"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { useActionState } from "react";
import { setNewPassword } from "../actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import type { FormState } from "@/lib/validation/common";

export function NewPasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(setNewPassword, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-4" noValidate>
      <Field label="Neues Passwort" htmlFor="password" error={e.password}>
        <Input id="password" name="password" type="password" autoComplete="new-password" />
      </Field>
      <Field label="Passwort wiederholen" htmlFor="password_confirm" error={e.password_confirm}>
        <Input id="password_confirm" name="password_confirm" type="password" autoComplete="new-password" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton pendingText="Wird gespeichert …">Passwort speichern</SubmitButton>
    </form>
  );
}
