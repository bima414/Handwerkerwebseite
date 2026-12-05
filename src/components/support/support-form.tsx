"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { useActionState, useEffect, useRef } from "react";
import { createSupportTicket } from "@/lib/support/actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/validation/common";

export function SupportForm() {
  const [state, action] = useActionState<FormState, FormData>(createSupportTicket, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  const e = state.fieldErrors ?? {};
  const keep = useKeepFormValues(state, ref);
  return (
    <form {...keep} action={action} className="grid gap-3">
      <Field label="Betreff" htmlFor="subject" error={e.subject}>
        <Input id="subject" name="subject" />
      </Field>
      <Field label="Nachricht" htmlFor="body" error={e.body}>
        <Textarea id="body" name="body" rows={4} />
      </Field>
      <FormMessage state={state} />
      <SubmitButton variant="outline" className="justify-self-start" pendingText="Wird gesendet …">
        Anfrage senden
      </SubmitButton>
    </form>
  );
}
