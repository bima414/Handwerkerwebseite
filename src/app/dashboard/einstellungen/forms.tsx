"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { useActionState, useState } from "react";
import { changePassword, updateEmailNotifications, updateOpeningHours, updatePrivacy, updateProfile } from "./actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { OpeningHoursEditor } from "@/components/business/opening-hours-editor";
import { INDUSTRIES, type FormState } from "@/lib/validation/common";
import type { OpeningHours } from "@/lib/scheduling/opening-hours";

type Profile = {
  name: string;
  contact_name: string;
  industry: string;
  email: string | null;
  phone: string | null;
  street: string | null;
  postal_code: string | null;
  city: string | null;
  website: string | null;
};

export function ProfileForm({ profile, disabled }: { profile: Profile; disabled: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(updateProfile, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-4">
      <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
        <Field label="Firmenname" htmlFor="name" error={e.name}>
          <Input id="name" name="name" defaultValue={profile.name} />
        </Field>
        <Field label="Ansprechpartner" htmlFor="contact_name" error={e.contact_name}>
          <Input id="contact_name" name="contact_name" defaultValue={profile.contact_name} />
        </Field>
        <Field label="Branche" htmlFor="industry" error={e.industry}>
          <NativeSelect id="industry" name="industry" defaultValue={profile.industry}>
            {Object.entries(INDUSTRIES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="E-Mail" htmlFor="email" error={e.email}>
          <Input id="email" name="email" type="email" defaultValue={profile.email ?? ""} />
        </Field>
        <Field label="Telefon" htmlFor="phone" error={e.phone}>
          <Input id="phone" name="phone" type="tel" defaultValue={profile.phone ?? ""} />
        </Field>
        <Field label="Website" htmlFor="website" hint="Das Chatwidget läuft nur auf dieser Domain. Änderungen bitte über den Support.">
          <Input id="website" defaultValue={profile.website ?? ""} readOnly disabled />
        </Field>
        <Field label="Straße und Hausnummer" htmlFor="street" error={e.street} className="sm:col-span-2">
          <Input id="street" name="street" defaultValue={profile.street ?? ""} />
        </Field>
        <Field label="PLZ" htmlFor="postal_code" error={e.postal_code}>
          <Input id="postal_code" name="postal_code" inputMode="numeric" defaultValue={profile.postal_code ?? ""} />
        </Field>
        <Field label="Ort" htmlFor="city" error={e.city}>
          <Input id="city" name="city" defaultValue={profile.city ?? ""} />
        </Field>
      </fieldset>
      <FormMessage state={state} />
      {!disabled && <SubmitButton className="justify-self-start">Speichern</SubmitButton>}
    </form>
  );
}

export function OpeningHoursForm({ initial }: { initial: OpeningHours }) {
  const [state, action] = useActionState<FormState, FormData>(updateOpeningHours, {});
  const keep = useKeepFormValues(state);
  const [hours, setHours] = useState(initial);
  return (
    <form {...keep} action={action} className="grid gap-4">
      <input type="hidden" name="opening_hours" value={JSON.stringify(hours)} />
      <OpeningHoursEditor value={hours} onChange={setHours} />
      <FormMessage state={state} />
      <SubmitButton className="justify-self-start">Arbeitszeiten speichern</SubmitButton>
    </form>
  );
}

export function PrivacyForm({ retention, policyUrl }: { retention: number; policyUrl: string | null }) {
  const [state, action] = useActionState<FormState, FormData>(updatePrivacy, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-4">
      <Field
        label="Chatverläufe löschen nach (Tagen)"
        htmlFor="data_retention_days"
        error={e.data_retention_days}
        hint="Chatverläufe ohne neue Nachricht werden danach automatisch gelöscht. Daraus entstandene Anfragen und Kunden bleiben erhalten."
      >
        <Input id="data_retention_days" name="data_retention_days" type="number" min={30} max={3650} defaultValue={retention} />
      </Field>
      <Field label="Link zu Ihrer Datenschutzerklärung" htmlFor="privacy_policy_url" error={e.privacy_policy_url} hint="Wird im Chatfenster bei der Einwilligung verlinkt." optional>
        <Input id="privacy_policy_url" name="privacy_policy_url" defaultValue={policyUrl ?? ""} placeholder="https://www.ihre-firma.de/datenschutz" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton className="justify-self-start">Speichern</SubmitButton>
    </form>
  );
}

export function EmailNotificationsForm({
  settings,
  address,
  configured,
  feedbackIncluded,
}: {
  settings: { email_notifications: boolean; lead_confirmation_email: boolean; auto_feedback_request: boolean };
  address: string | null;
  configured: boolean;
  feedbackIncluded: boolean;
}) {
  const [state, action] = useActionState<FormState, FormData>(updateEmailNotifications, {});
  return (
    <form action={action} className="grid gap-4">
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="email_notifications" defaultChecked={settings.email_notifications} className="mt-0.5 size-4" />
        <span>
          E-Mail an Sie bei neuen Anfragen, Rückrufwünschen, Terminanfragen, Übergaben an das Team und negativen Bewertungen
          {address ? ` an ${address}` : ""}.
        </span>
      </label>
      {!address && <p className="text-xs text-muted-foreground">Tragen Sie oben in den Betriebsdaten eine E-Mail-Adresse ein, sonst kann nichts zugestellt werden.</p>}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="lead_confirmation_email" defaultChecked={settings.lead_confirmation_email} className="mt-0.5 size-4" />
        <span>
          Eingangsbestätigung an Kunden, die im Chat eine Anfrage mit E-Mail-Adresse abschicken. Die Mail nennt nur Ihren Betrieb und Ihre
          Telefonnummer, nicht den Inhalt der Anfrage. Antworten darauf gehen an Ihre Adresse.
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="auto_feedback_request" defaultChecked={settings.auto_feedback_request} disabled={!feedbackIncluded} className="mt-0.5 size-4" />
        <span>
          Bewertungsbitte automatisch am Tag nach dem Abschluss eines Auftrags senden. Nur an Kunden, die in Bewertungsanfragen per E-Mail
          eingewilligt haben, höchstens einmal in 90 Tagen je Kunde.
          {!feedbackIncluded && " Feedbackmanagement ist in Ihrem Tarif nicht enthalten."}
        </span>
      </label>
      {!configured && <p className="text-xs text-muted-foreground">Der E-Mail-Versand der Plattform ist noch nicht eingerichtet. Bis dahin werden keine E-Mails verschickt, Benachrichtigungen erscheinen nur im Dashboard.</p>}
      <FormMessage state={state} />
      <SubmitButton className="justify-self-start">Speichern</SubmitButton>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(changePassword, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-4 sm:grid-cols-2">
      <Field label="Neues Passwort" htmlFor="password" error={e.password} hint="Mindestens 10 Zeichen, Buchstaben und Ziffern.">
        <Input id="password" name="password" type="password" autoComplete="new-password" />
      </Field>
      <Field label="Wiederholen" htmlFor="password_confirm" error={e.password_confirm}>
        <Input id="password_confirm" name="password_confirm" type="password" autoComplete="new-password" />
      </Field>
      <div className="sm:col-span-2 grid gap-3">
        <FormMessage state={state} />
        <SubmitButton variant="outline" className="justify-self-start">
          Passwort ändern
        </SubmitButton>
      </div>
    </form>
  );
}
