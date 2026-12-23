"use client";

import { useActionState, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { createBusinessForCustomer, createDemoBusiness, createOwnerInvite } from "./einrichtung";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { INDUSTRIES, type FormState } from "@/lib/validation/common";

export function SetupForm() {
  const [state, action] = useActionState<FormState, FormData>(createBusinessForCustomer, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-5" noValidate data-testid="setup-form">
      <FormMessage state={state} />
      <fieldset className="grid gap-4">
        <legend className="mb-1 text-sm font-semibold">Betrieb</legend>
        <Field label="Firmenname" htmlFor="company_name" error={e.company_name}>
          <Input id="company_name" name="company_name" placeholder="Elektro Muster GmbH" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Branche" htmlFor="industry" error={e.industry}>
            <NativeSelect id="industry" name="industry" defaultValue="elektro">
              {Object.entries(INDUSTRIES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Telefonnummer des Betriebs" htmlFor="phone" error={e.phone}>
            <Input id="phone" name="phone" type="tel" placeholder="030 1234567" />
          </Field>
        </div>
        <Field label="Straße und Hausnummer" htmlFor="street" error={e.street}>
          <Input id="street" name="street" />
        </Field>
        <div className="grid grid-cols-[7rem_1fr] gap-4">
          <Field label="PLZ" htmlFor="postal_code" error={e.postal_code}>
            <Input id="postal_code" name="postal_code" inputMode="numeric" maxLength={5} />
          </Field>
          <Field label="Ort" htmlFor="city" error={e.city}>
            <Input id="city" name="city" />
          </Field>
        </div>
        <Field label="Webseite" htmlFor="website" error={e.website} hint="Das Chatwidget antwortet nur auf dieser Domain.">
          <Input id="website" name="website" type="url" inputMode="url" placeholder="www.elektro-muster.de" />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="mb-1 text-sm font-semibold">Inhaber</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="full_name" error={e.full_name}>
            <Input id="full_name" name="full_name" placeholder="Max Mustermann" />
          </Field>
          <Field label="E-Mail-Adresse (Login)" htmlFor="email" error={e.email}>
            <Input id="email" name="email" type="email" />
          </Field>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <Checkbox name="trial_without_card" className="mt-0.5" />
          <span>
            Testphase ohne Kartenhinterlegung starten
            <span className="block text-xs text-muted-foreground">
              Nur für Betriebe, die Sie persönlich kennen. Ohne Haken hinterlegt der Inhaber beim ersten Login eine Karte (keine Abbuchung).
            </span>
          </span>
        </label>
      </fieldset>

      <SubmitButton pendingText="Wird angelegt …" className="justify-self-start">
        Betrieb anlegen und weiter
      </SubmitButton>
    </form>
  );
}

function CopyField({ value, testId }: { value: string; testId: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Input readOnly value={value} className="font-mono text-xs" data-testid={testId} onFocus={(e) => e.currentTarget.select()} />
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={async () => {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? <Check /> : <Copy />} {copied ? "Kopiert" : "Kopieren"}
      </Button>
    </div>
  );
}

export function InviteForm({ businessId, hasInvite }: { businessId: string; hasInvite: boolean }) {
  const [state, action] = useActionState<FormState & { link?: string; expiresAt?: string }, FormData>(createOwnerInvite, {});
  return (
    <div className="grid gap-3">
      <form action={action}>
        <input type="hidden" name="business_id" value={businessId} />
        <SubmitButton variant={hasInvite ? "outline" : "default"} pendingText="Link wird erstellt …">
          {hasInvite ? "Neuen Einladungslink erstellen" : "Einladungslink erstellen"}
        </SubmitButton>
      </form>
      {state.error && <FormMessage state={state} />}
      {state.link && (
        <div className="grid gap-2 rounded-lg border bg-muted/40 p-3">
          <p className="text-sm">
            Diesen Link dem Inhaber schicken (E-Mail, SMS oder WhatsApp). Er gilt 7 Tage und nur einmal. Der Inhaber legt damit sein Passwort fest.
            Der Link wird nur jetzt angezeigt.
          </p>
          <CopyField value={state.link} testId="invite-link" />
        </div>
      )}
    </div>
  );
}

export function DemoBusinessForm() {
  const [state, action] = useActionState<FormState, FormData>(createDemoBusiness, {});
  const keep = useKeepFormValues(state);
  return (
    <form {...keep} action={action} className="grid gap-4" noValidate>
      <FormMessage state={state} />
      <Field label="E-Mail-Adresse (Login)" htmlFor="email" error={state.fieldErrors?.email}>
        <Input id="email" name="email" type="email" />
      </Field>
      <SubmitButton pendingText="Wird angelegt …" className="justify-self-start">
        Musterbetrieb anlegen
      </SubmitButton>
    </form>
  );
}
