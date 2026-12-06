"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import Link from "next/link";
import { useActionState } from "react";
import { submitContact } from "./actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import type { FormState } from "@/lib/validation/common";

export function ContactForm({ topic }: { topic?: string }) {
  const [state, action] = useActionState<FormState, FormData>(submitContact, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  if (state.ok) {
    return <p className="rounded-xl bg-success-soft p-6 text-success">{state.message}</p>;
  }
  return (
    <form {...keep} action={action} className="relative grid gap-4">
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Fax <input type="text" name="company_fax" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="name" error={e.name}>
          <Input id="name" name="name" autoComplete="name" />
        </Field>
        <Field label="Betrieb" htmlFor="company" optional>
          <Input id="company" name="company" autoComplete="organization" />
        </Field>
        <Field label="E-Mail" htmlFor="email" error={e.email}>
          <Input id="email" name="email" type="email" autoComplete="email" />
        </Field>
        <Field label="Telefon" htmlFor="phone" error={e.phone} optional>
          <Input id="phone" name="phone" type="tel" autoComplete="tel" />
        </Field>
      </div>
      <Field label="Worum geht es?" htmlFor="topic">
        <NativeSelect id="topic" name="topic" defaultValue={topic && ["demo", "premium", "datenschutz"].includes(topic) ? topic : "allgemein"}>
          <option value="allgemein">Allgemeine Frage</option>
          <option value="demo">Persönliche Demo</option>
          <option value="premium">Premium / Anbindung an eigene Software</option>
          <option value="datenschutz">Datenschutz</option>
        </NativeSelect>
      </Field>
      <Field label="Nachricht" htmlFor="message" error={e.message}>
        <Textarea id="message" name="message" rows={5} />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent" className="mt-0.5 size-4" />
        <span>
          Ich bin einverstanden, dass meine Angaben zur Bearbeitung meiner Anfrage gespeichert werden. Hinweise in der{" "}
          <Link href="/datenschutz" className="underline">
            Datenschutzerklärung
          </Link>
          .
        </span>
      </label>
      {e.consent && <p className="text-xs font-medium text-destructive">{e.consent}</p>}
      <FormMessage state={state} />
      <SubmitButton className="justify-self-start" pendingText="Wird gesendet …">
        Nachricht senden
      </SubmitButton>
    </form>
  );
}
