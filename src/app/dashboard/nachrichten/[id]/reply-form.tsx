"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { useActionState, useEffect, useRef } from "react";
import { Send } from "lucide-react";
import { sendStaffMessage } from "../actions";
import { SubmitButton } from "@/components/forms/submit-button";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/validation/common";

export function ReplyForm({ id, aiActive }: { id: string; aiActive: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(sendStaffMessage, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  const keep = useKeepFormValues(state, ref);
  return (
    <form {...keep} action={action} className="grid gap-2">
      <input type="hidden" name="id" value={id} />
      <Textarea name="content" placeholder="Antwort an den Kunden …" rows={3} maxLength={4000} aria-label="Antwort" />
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{aiActive ? "Mit dem Senden übernehmen Sie das Gespräch; die KI pausiert." : "Der Kunde sieht Ihre Antwort im Chatfenster."}</p>
        <SubmitButton size="sm" pendingText="Senden …">
          <Send /> Senden
        </SubmitButton>
      </div>
    </form>
  );
}
