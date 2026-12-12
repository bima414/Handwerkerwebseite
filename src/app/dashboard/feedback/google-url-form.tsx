"use client";

import { useActionState } from "react";
import { saveGoogleReviewUrl } from "./actions";
import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import type { FormState } from "@/lib/validation/common";

export function GoogleReviewUrlForm({ url, disabled }: { url: string | null; disabled: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(saveGoogleReviewUrl, {});
  const keep = useKeepFormValues(state);
  return (
    <form {...keep} action={action} className="grid gap-3">
      <Field
        label="Google-Bewertungslink"
        htmlFor="google_review_url"
        error={state.fieldErrors?.google_review_url}
        hint="Im Google-Unternehmensprofil unter „Rezensionen anfordern“ bzw. „Bewertungslink teilen“. Jeder Kunde sieht diesen Link nach dem Feedback, unabhängig von seiner Bewertung."
        optional
      >
        <Input id="google_review_url" name="google_review_url" defaultValue={url ?? ""} placeholder="https://g.page/r/…/review" disabled={disabled} />
      </Field>
      <FormMessage state={state} />
      {!disabled && <SubmitButton className="justify-self-start">Speichern</SubmitButton>}
    </form>
  );
}
