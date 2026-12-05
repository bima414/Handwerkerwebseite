"use client";

import { useActionState } from "react";
import { CreditCard } from "lucide-react";
import { startCardSetup } from "./actions";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormMessage } from "@/components/forms/field";
import type { FormState } from "@/lib/validation/common";

export function CardSetupButton() {
  const [state, action] = useActionState<FormState, FormData>(() => startCardSetup(), {});
  return (
    <form action={action} className="grid gap-2">
      <SubmitButton pendingText="Weiterleitung zu Stripe …" className="justify-self-start">
        <CreditCard /> Karte hinterlegen und Testphase starten
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
