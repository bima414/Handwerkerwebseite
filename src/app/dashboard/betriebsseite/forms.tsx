"use client";

import { useActionState, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { publishPage, savePage, unpublishPage } from "./actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/validation/common";

export type PageValues = {
  slug: string;
  headline: string;
  about: string;
  show_opening_hours: boolean;
  legal_name: string;
  legal_representative: string;
  register_entry: string;
  vat_id: string;
  chamber: string;
  professional_title: string;
  google_profile_url: string | null;
};

export function PageForm({ values, appUrl, disabled }: { values: PageValues; appUrl: string; disabled: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(savePage, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-6">
      <fieldset disabled={disabled} className="grid gap-4">
        <legend className="mb-2 font-semibold">Inhalt</legend>
        <Field label="Adresse der Seite" htmlFor="slug" error={e.slug} hint={`${appUrl}/betrieb/… Kleinbuchstaben, Ziffern und Bindestriche.`}>
          <Input id="slug" name="slug" defaultValue={values.slug} autoComplete="off" />
        </Field>
        <Field label="Überschrift" htmlFor="headline" error={e.headline} hint="Ein Satz, z. B. „Ihr Elektriker für Rosenheim und Umgebung“." optional>
          <Input id="headline" name="headline" defaultValue={values.headline} maxLength={150} />
        </Field>
        <Field label="Über den Betrieb" htmlFor="about" error={e.about} hint="Wer Sie sind, seit wann, was Sie besonders gut können." optional>
          <Textarea id="about" name="about" defaultValue={values.about} rows={5} maxLength={3000} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox name="show_opening_hours" defaultChecked={values.show_opening_hours} /> Arbeitszeiten auf der Seite zeigen
        </label>
        <p className="text-sm text-muted-foreground">
          Leistungen und Einzugsgebiet kommen aus „KI-Mitarbeiter“, Telefon, E-Mail und Adresse aus „Einstellungen“. So pflegen Sie alles nur an einer Stelle.
        </p>
      </fieldset>

      <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Impressum</legend>
        <Field label="Firmierung" htmlFor="legal_name" error={e.legal_name} hint="Wie im Handelsregister oder Gewerbeschein, z. B. „Elektro Muster GmbH“ oder „Max Muster, Elektrotechnik“." className="sm:col-span-2">
          <Input id="legal_name" name="legal_name" defaultValue={values.legal_name} />
        </Field>
        <Field label="Vertreten durch" htmlFor="legal_representative" error={e.legal_representative} hint="Bei GmbH oder UG: Geschäftsführer." optional>
          <Input id="legal_representative" name="legal_representative" defaultValue={values.legal_representative} />
        </Field>
        <Field label="Registereintrag" htmlFor="register_entry" error={e.register_entry} hint="z. B. Amtsgericht München, HRB 123456" optional>
          <Input id="register_entry" name="register_entry" defaultValue={values.register_entry} />
        </Field>
        <Field label="USt-IdNr." htmlFor="vat_id" error={e.vat_id} hint="Nur wenn vorhanden, z. B. DE123456789." optional>
          <Input id="vat_id" name="vat_id" defaultValue={values.vat_id} />
        </Field>
        <Field label="Zuständige Handwerkskammer" htmlFor="chamber" error={e.chamber} hint="z. B. Handwerkskammer für München und Oberbayern" optional>
          <Input id="chamber" name="chamber" defaultValue={values.chamber} />
        </Field>
        <Field label="Berufsbezeichnung" htmlFor="professional_title" error={e.professional_title} hint="z. B. Elektrotechnikermeister (verliehen in Deutschland)" optional className="sm:col-span-2">
          <Input id="professional_title" name="professional_title" defaultValue={values.professional_title} />
        </Field>
      </fieldset>

      <fieldset disabled={disabled} className="grid gap-4">
        <legend className="mb-2 font-semibold">Google</legend>
        <Field
          label="Link zu Ihrem Google-Eintrag"
          htmlFor="google_profile_url"
          error={e.google_profile_url}
          hint="In Google Maps Ihren Eintrag öffnen, „Teilen“ antippen und den Link hier einfügen. Die Seite zeigt dann „Bewertungen auf Google ansehen“."
          optional
        >
          <Input id="google_profile_url" name="google_profile_url" defaultValue={values.google_profile_url ?? ""} placeholder="https://maps.app.goo.gl/…" />
        </Field>
      </fieldset>

      <FormMessage state={state} />
      {!disabled && <SubmitButton className="justify-self-start">Speichern</SubmitButton>}
    </form>
  );
}

export function PublishForm({ missing }: { missing: string[] }) {
  const [state, action] = useActionState<FormState, FormData>(publishPage, {});
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-4">
      {missing.length > 0 && <p className="text-sm text-warning">Vor dem Veröffentlichen fehlen noch: {missing.join(", ")}.</p>}
      <label className="flex items-start gap-2 text-sm">
        <Checkbox name="confirm" className="mt-0.5" />
        <span>
          Ich habe Impressum und Datenschutzhinweise der Seite geprüft. Für die Angaben ist mein Betrieb verantwortlich.
        </span>
      </label>
      {e.confirm && <p className="text-xs font-medium text-destructive">{e.confirm}</p>}
      <FormMessage state={state} />
      <SubmitButton className="justify-self-start" disabled={missing.length > 0}>
        Veröffentlichen
      </SubmitButton>
    </form>
  );
}

export function UnpublishForm() {
  const [state, action] = useActionState<FormState>(unpublishPage, {});
  return (
    <form action={action} className="grid gap-3">
      <FormMessage state={state} />
      <SubmitButton variant="outline" className="justify-self-start">
        Offline nehmen
      </SubmitButton>
    </form>
  );
}

export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex gap-2">
        <Input readOnly value={value} aria-label={label} className="font-mono text-xs" onFocus={(ev) => ev.currentTarget.select()} />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`${label} kopieren`}
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
    </div>
  );
}
