"use client";

import { useActionState, useState } from "react";
import { Check, Copy, Mail, Star } from "lucide-react";
import { createFeedbackRequest, type FeedbackLinkState } from "./actions";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * emailTo: Adresse des Kunden, wenn eine Einwilligung vorliegt und der Versanddienst eingerichtet ist.
 * Dann kann die Bewertungsbitte direkt verschickt werden; der Server prüft beides erneut.
 */
export function FeedbackRequestButton({ leadId, emailTo, status }: { leadId: string; emailTo?: string | null; status?: string | null }) {
  const [state, action] = useActionState<FeedbackLinkState, FormData>(createFeedbackRequest, {});
  const [copied, setCopied] = useState(false);
  if (state.link) {
    return (
      <div className="grid gap-2 text-sm">
        {state.emailedTo && (
          <p className="text-emerald-700" data-testid="feedback-emailed" role="status">
            Bewertungsbitte an {state.emailedTo} gesendet.
          </p>
        )}
        {state.emailError && (
          <p className="text-destructive" role="alert">
            {state.emailError}
          </p>
        )}
        <p className="text-muted-foreground">Persönlicher Link für Ihren Kunden (30 Tage gültig, einmalig nutzbar):</p>
        <div className="flex gap-2">
          <Input readOnly value={state.link} aria-label="Feedback-Link" onFocus={(e) => e.currentTarget.select()} />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Link kopieren"
            onClick={async () => {
              await navigator.clipboard.writeText(state.link!);
              setCopied(true);
            }}
          >
            {copied ? <Check /> : <Copy />}
          </Button>
        </div>
        {state.emailedTo ? null : state.mailto ? (
          <Button asChild variant="outline" size="sm" className="justify-self-start">
            <a href={state.mailto}>
              <Mail /> Per E-Mail senden
            </a>
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground" data-testid="feedback-consent-hint">
            Für diesen Kunden ist keine Einwilligung in Bewertungsanfragen per E-Mail hinterlegt. Geben Sie den Link persönlich weiter
            (z. B. bei der Abnahme oder auf der Rechnung) oder tragen Sie die Einwilligung in der Kundenakte ein. Bewertungsbitten per
            E-Mail ohne Einwilligung sind unzulässige Werbung (BGH, VI ZR 225/17).
          </p>
        )}
      </div>
    );
  }
  if (status) return <p className="text-sm text-muted-foreground">{status}</p>;
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="lead_id" value={leadId} />
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      {emailTo ? (
        <div className="flex flex-wrap gap-2">
          <SubmitButton size="sm" name="delivery" value="email" pendingText="Wird gesendet …">
            <Mail /> Per E-Mail an {emailTo} senden
          </SubmitButton>
          <SubmitButton variant="outline" size="sm" name="delivery" value="link" pendingText="Wird erstellt …">
            <Star /> Nur Link erstellen
          </SubmitButton>
        </div>
      ) : (
        <SubmitButton variant="outline" size="sm" pendingText="Wird erstellt …">
          <Star /> Feedback anfragen
        </SubmitButton>
      )}
    </form>
  );
}
