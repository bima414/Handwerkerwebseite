"use client";

import { useActionState } from "react";
import { acceptInvite } from "./actions";
import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import type { FormState } from "@/lib/validation/common";

export function AcceptInviteForm({ token }: { token: string }) {
  const [state, action] = useActionState<FormState, FormData>(acceptInvite, {});
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <SubmitButton pendingText="Einen Moment …">Einladung annehmen und Passwort festlegen</SubmitButton>
    </form>
  );
}
