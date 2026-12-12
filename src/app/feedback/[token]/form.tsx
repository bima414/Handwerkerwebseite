"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { useActionState, useState } from "react";
import { Star } from "lucide-react";
import { submitFeedback } from "./actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/validation/common";
import { cn } from "@/lib/utils";
import { GoogleReviewButton } from "./google-button";

export function FeedbackForm({ token, googleReview }: { token: string; googleReview: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(submitFeedback, {});
  const keep = useKeepFormValues(state);
  const [rating, setRating] = useState(0);
  if (state.ok) {
    return (
      <div className="grid gap-4">
        <FormMessage state={state} />
        {googleReview && (
          <GoogleReviewButton token={token} intro="Möchten Sie Ihre Erfahrung auch auf Google teilen? Das hilft anderen Kunden bei der Auswahl." />
        )}
      </div>
    );
  }
  return (
    <div className="grid gap-6">
      <form {...keep} action={action} className="grid gap-5">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="rating" value={rating} />
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Ihre Bewertung</legend>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((i) => (
              <button key={i} type="button" onClick={() => setRating(i)} aria-label={`${i} von 5 Sternen`} aria-pressed={rating === i} className="rounded p-1">
                <Star className={cn("size-9", i <= rating ? "fill-highlight text-highlight" : "text-border")} />
              </button>
            ))}
          </div>
        </fieldset>
        <Field label="Kommentar" htmlFor="comment" optional>
          <Textarea id="comment" name="comment" maxLength={4000} />
        </Field>
        <Field label="Was können wir besser machen?" htmlFor="suggestion" optional>
          <Textarea id="suggestion" name="suggestion" maxLength={4000} />
        </Field>
        <FormMessage state={state} />
        <SubmitButton disabled={!rating} pendingText="Wird gesendet …">
          Bewertung absenden
        </SubmitButton>
      </form>
      {googleReview && <GoogleReviewButton token={token} intro="Sie möchten lieber direkt öffentlich bewerten? Das geht auch ohne dieses Formular." />}
    </div>
  );
}
