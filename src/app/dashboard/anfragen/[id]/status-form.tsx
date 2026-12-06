"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { useActionState } from "react";
import { updateLead } from "../actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { NativeSelect } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { LEAD_STATUS, LEAD_STATUSES } from "@/lib/format";
import type { FormState } from "@/lib/validation/common";

export function LeadStatusForm({
  id,
  status,
  assignedTo,
  wonValueCents,
  members,
}: {
  id: string;
  status: string;
  assignedTo: string | null;
  wonValueCents: number | null;
  members: { id: string; name: string }[];
}) {
  const [state, action] = useActionState<FormState, FormData>(updateLead, {});
  const keep = useKeepFormValues(state);
  return (
    <form {...keep} action={action} className="grid gap-4">
      <input type="hidden" name="id" value={id} />
      <Field label="Status" htmlFor="status">
        <NativeSelect id="status" name="status" defaultValue={status}>
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {LEAD_STATUS[s].label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Zuständig" htmlFor="assigned_to">
        <NativeSelect id="assigned_to" name="assigned_to" defaultValue={assignedTo ?? ""}>
          <option value="">Niemand</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field
        label="Auftragswert netto (€)"
        htmlFor="won_value"
        optional
        hint="Nur nötig, wenn Sie die Rechnung nicht in HandwerkAI schreiben. Zählt in der Übersicht als Umsatz aus dieser Anfrage."
      >
        <Input
          id="won_value"
          name="won_value"
          inputMode="decimal"
          placeholder="z. B. 1.290,50"
          defaultValue={wonValueCents === null ? "" : (wonValueCents / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 })}
        />
      </Field>
      <FormMessage state={state} />
      <SubmitButton>Speichern</SubmitButton>
    </form>
  );
}
