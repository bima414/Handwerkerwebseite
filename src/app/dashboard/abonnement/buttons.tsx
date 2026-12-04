"use client";

import { useActionState } from "react";
import { openPortal, startCheckout } from "./actions";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormMessage } from "@/components/forms/field";
import type { FormState } from "@/lib/validation/common";

export function CheckoutButton({ plan, label, disabled }: { plan: string; label: string; disabled?: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(startCheckout, {});
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="plan" value={plan} />
      <SubmitButton disabled={disabled} pendingText="Weiterleitung …" className="w-full">
        {label}
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function PortalButton() {
  const [state, action] = useActionState<FormState, FormData>(() => openPortal(), {});
  return (
    <form action={action} className="grid gap-2">
      <SubmitButton variant="outline" pendingText="Weiterleitung …">
        Kundenportal öffnen
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
