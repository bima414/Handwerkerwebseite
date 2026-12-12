"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import Link from "next/link";
import { useActionState } from "react";
import { register } from "../actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { INDUSTRIES, type FormState } from "@/lib/validation/common";

export function RegisterForm() {
  const [state, action] = useActionState<FormState, FormData>(register, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-5" noValidate>
      <FormMessage state={state} />
      {/* Honeypot – für Menschen unsichtbar */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Fax <input type="text" name="company_fax" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <fieldset className="grid gap-4">
        <legend className="mb-1 text-sm font-semibold text-navy-800">Ihr Betrieb</legend>
        <Field label="Firmenname" htmlFor="company_name" error={e.company_name}>
          <Input id="company_name" name="company_name" autoComplete="organization" placeholder="Elektro Muster GmbH" />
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
          <Field label="Telefonnummer" htmlFor="phone" error={e.phone}>
            <Input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="030 1234567" />
          </Field>
        </div>
        <Field label="Straße und Hausnummer" htmlFor="street" error={e.street}>
          <Input id="street" name="street" autoComplete="street-address" />
        </Field>
        <div className="grid grid-cols-[7rem_1fr] gap-4">
          <Field label="PLZ" htmlFor="postal_code" error={e.postal_code}>
            <Input id="postal_code" name="postal_code" inputMode="numeric" autoComplete="postal-code" maxLength={5} />
          </Field>
          <Field label="Ort" htmlFor="city" error={e.city}>
            <Input id="city" name="city" autoComplete="address-level2" />
          </Field>
        </div>
        <Field label="Webseite" htmlFor="website" error={e.website} hint="Ihr Chatassistent läuft auf dieser Webseite. Eine spätere Änderung erfolgt über unseren Support.">
          <Input id="website" name="website" type="url" inputMode="url" placeholder="www.elektro-muster.de" />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4">
        <legend className="mb-1 text-sm font-semibold text-navy-800">Ihr Zugang</legend>
        <Field label="Ansprechpartner" htmlFor="full_name" error={e.full_name}>
          <Input id="full_name" name="full_name" autoComplete="name" placeholder="Max Mustermann" />
        </Field>
        <Field label="E-Mail-Adresse" htmlFor="email" error={e.email}>
          <Input id="email" name="email" type="email" autoComplete="email" />
        </Field>
        <Field label="Passwort" htmlFor="password" error={e.password} hint="Mindestens 10 Zeichen, mit Buchstaben und Ziffern.">
          <Input id="password" name="password" type="password" autoComplete="new-password" />
        </Field>
      </fieldset>

      <div className="grid gap-1">
        <label className="flex items-start gap-3 text-sm text-muted-foreground">
          <Checkbox name="terms" className="mt-0.5" />
          <span>
            Ich akzeptiere die{" "}
            <Link href="/agb" className="text-primary underline" target="_blank">
              AGB
            </Link>{" "}
            und habe die{" "}
            <Link href="/datenschutz" className="text-primary underline" target="_blank">
              Datenschutzhinweise
            </Link>{" "}
            gelesen.
          </span>
        </label>
        {e.terms && <p className="text-xs font-medium text-destructive">{e.terms}</p>}
      </div>

      <SubmitButton size="lg" pendingText="Konto wird erstellt …">Kostenlos registrieren</SubmitButton>
      <p className="text-center text-xs text-muted-foreground">14 Tage kostenlos testen. In der Testphase wird nichts abgebucht.</p>
    </form>
  );
}
