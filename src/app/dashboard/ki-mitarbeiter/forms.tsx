"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { useActionState, useEffect, useRef, useState } from "react";
import { Check, Copy, Pencil, Send } from "lucide-react";
import { saveDocument, saveService, testAssistant, updateAssistant, updateWidget, type TestChatState } from "./actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import type { FormState } from "@/lib/validation/common";
import { cn } from "@/lib/utils";

type Settings = {
  assistant_name: string;
  greeting: string;
  service_area: string;
  display_phone: string | null;
  excluded_services: string;
  escalation_rules: string;
  emergency_info: string;
};

export function AssistantForm({ settings, advanced }: { settings: Settings; advanced: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(updateAssistant, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name des Assistenten" htmlFor="assistant_name" error={e.assistant_name} hint={advanced ? undefined : "Anpassbar ab Tarif Pro"}>
          <Input id="assistant_name" name="assistant_name" defaultValue={settings.assistant_name} disabled={!advanced} />
          {!advanced && <input type="hidden" name="assistant_name" value={settings.assistant_name} />}
        </Field>
        <Field label="Telefonnummer für Kunden" htmlFor="display_phone" error={e.display_phone}>
          <Input id="display_phone" name="display_phone" type="tel" defaultValue={settings.display_phone ?? ""} />
        </Field>
      </div>
      <Field label="Begrüßung" htmlFor="greeting" error={e.greeting}>
        <Textarea id="greeting" name="greeting" defaultValue={settings.greeting} rows={2} />
      </Field>
      <Field label="Einsatzgebiet" htmlFor="service_area" error={e.service_area}>
        <Textarea id="service_area" name="service_area" defaultValue={settings.service_area} rows={2} />
      </Field>
      <Field label="Nicht angebotene Leistungen" htmlFor="excluded_services" error={e.excluded_services}>
        <Textarea id="excluded_services" name="excluded_services" defaultValue={settings.excluded_services} rows={2} />
      </Field>
      <Field label="Übergabe an Mitarbeiter bei" htmlFor="escalation_rules" error={e.escalation_rules}>
        <Textarea id="escalation_rules" name="escalation_rules" defaultValue={settings.escalation_rules} rows={2} />
      </Field>
      <Field label="Notfallhinweis" htmlFor="emergency_info" error={e.emergency_info} hint="Der Assistent verweist bei Gefahr immer zusätzlich auf den Notruf 112.">
        <Textarea id="emergency_info" name="emergency_info" defaultValue={settings.emergency_info} rows={2} />
      </Field>
      <FormMessage state={state} />
      <SubmitButton className="justify-self-start">Speichern</SubmitButton>
    </form>
  );
}

type Service = { id?: string; name: string; description: string; price_info: string | null; duration_minutes: number | null; is_active?: boolean };

export function ServiceForm({ service, onDone }: { service?: Service; onDone?: () => void }) {
  const [state, action] = useActionState<FormState, FormData>(saveService, {});
  const e = state.fieldErrors ?? {};
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) {
      if (!service) ref.current?.reset();
      onDone?.();
    }
  }, [state, service, onDone]);
  const keep = useKeepFormValues(state, ref);
  return (
    <form {...keep} action={action} className="grid gap-3 rounded-lg border bg-muted/40 p-3">
      {service?.id && <input type="hidden" name="id" value={service.id} />}
      <div className="grid gap-3 sm:grid-cols-[1fr_14rem_8rem]">
        <Field label="Leistung" htmlFor={`name-${service?.id ?? "new"}`} error={e.name}>
          <Input id={`name-${service?.id ?? "new"}`} name="name" defaultValue={service?.name} />
        </Field>
        <Field label="Preisangabe" htmlFor={`price-${service?.id ?? "new"}`} optional>
          <Input id={`price-${service?.id ?? "new"}`} name="price_info" defaultValue={service?.price_info ?? ""} placeholder="leer = kein Preis nennen" />
        </Field>
        <Field label="Dauer (Min.)" htmlFor={`dur-${service?.id ?? "new"}`} error={e.duration_minutes} optional>
          <Input id={`dur-${service?.id ?? "new"}`} name="duration_minutes" type="number" min={15} step={15} defaultValue={service?.duration_minutes ?? ""} />
        </Field>
      </div>
      <Field label="Beschreibung" htmlFor={`desc-${service?.id ?? "new"}`} optional>
        <Textarea id={`desc-${service?.id ?? "new"}`} name="description" rows={2} defaultValue={service?.description} />
      </Field>
      {service?.id && (
        <label className="flex items-center gap-2 text-sm">
          <input type="hidden" name="is_active" value="false" />
          <input type="checkbox" name="is_active" value="true" defaultChecked={service.is_active} className="size-4" /> Aktiv (der Assistent nennt diese Leistung)
        </label>
      )}
      <FormMessage state={state} />
      <div className="flex gap-2">
        <SubmitButton size="sm">{service?.id ? "Speichern" : "Leistung hinzufügen"}</SubmitButton>
        {onDone && service?.id && (
          <Button type="button" size="sm" variant="ghost" onClick={onDone}>
            Abbrechen
          </Button>
        )}
      </div>
    </form>
  );
}

export function EditableService({ service, children }: { service: Service; children: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <ServiceForm service={service} onDone={() => setEditing(false)} />;
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">{children}</div>
      <Button type="button" variant="ghost" size="icon" aria-label="Bearbeiten" onClick={() => setEditing(true)}>
        <Pencil />
      </Button>
    </div>
  );
}

export const DOC_KINDS = { faq: "Häufige Frage", price_list: "Preisliste", company_info: "Über das Unternehmen", service_area: "Einsatzgebiet", note: "Besonderer Hinweis" } as const;

export function DocumentForm({ doc, onDone }: { doc?: { id: string; kind: string; title: string; content: string }; onDone?: () => void }) {
  const [state, action] = useActionState<FormState, FormData>(saveDocument, {});
  const e = state.fieldErrors ?? {};
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) {
      if (!doc) ref.current?.reset();
      onDone?.();
    }
  }, [state, doc, onDone]);
  const key = doc?.id ?? "new";
  const keep = useKeepFormValues(state, ref);
  return (
    <form {...keep} action={action} className="grid gap-3 rounded-lg border bg-muted/40 p-3">
      {doc && <input type="hidden" name="id" value={doc.id} />}
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <Field label="Art" htmlFor={`kind-${key}`}>
          <NativeSelect id={`kind-${key}`} name="kind" defaultValue={doc?.kind ?? "faq"}>
            {Object.entries(DOC_KINDS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Titel / Frage" htmlFor={`title-${key}`} error={e.title}>
          <Input id={`title-${key}`} name="title" defaultValue={doc?.title} />
        </Field>
      </div>
      <Field label="Inhalt / Antwort" htmlFor={`content-${key}`} error={e.content}>
        <Textarea id={`content-${key}`} name="content" rows={4} defaultValue={doc?.content} />
      </Field>
      <FormMessage state={state} />
      <div className="flex gap-2">
        <SubmitButton size="sm">{doc ? "Speichern" : "Eintrag hinzufügen"}</SubmitButton>
        {onDone && doc && (
          <Button type="button" size="sm" variant="ghost" onClick={onDone}>
            Abbrechen
          </Button>
        )}
      </div>
    </form>
  );
}

export function EditableDocument({ doc, children }: { doc: { id: string; kind: string; title: string; content: string }; children: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <DocumentForm doc={doc} onDone={() => setEditing(false)} />;
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">{children}</div>
      <Button type="button" variant="ghost" size="icon" aria-label="Bearbeiten" onClick={() => setEditing(true)}>
        <Pencil />
      </Button>
    </div>
  );
}

export function EmbedCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-2">
      <pre className="overflow-x-auto rounded-lg bg-navy-950 p-4 text-xs text-white/90">
        <code>{code}</code>
      </pre>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={async () => {
          await navigator.clipboard.writeText(code);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? <Check /> : <Copy />} {copied ? "Kopiert" : "Code kopieren"}
      </Button>
    </div>
  );
}

export function WidgetForm({
  values,
}: {
  values: { brand_color: string; logo_url: string | null; privacy_policy_url: string | null; widget_allowed_origins: string[]; widget_enabled: boolean };
}) {
  const [state, action] = useActionState<FormState, FormData>(updateWidget, {});
  const keep = useKeepFormValues(state);
  const [color, setColor] = useState(values.brand_color);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-4">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="widget_enabled" defaultChecked={values.widget_enabled} className="size-4" /> Chatwidget aktiv
      </label>
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <Field label="Firmenfarbe" htmlFor="brand_color" error={e.brand_color}>
          <div className="flex items-center gap-2">
            <input type="color" aria-label="Farbe wählen" value={color} onChange={(ev) => setColor(ev.target.value)} className="h-10 w-12 cursor-pointer rounded border" />
            <Input id="brand_color" name="brand_color" value={color} onChange={(ev) => setColor(ev.target.value)} className="font-mono" />
          </div>
        </Field>
        <Field label="Logo-URL" htmlFor="logo_url" error={e.logo_url} optional hint="Öffentliche https-Adresse Ihres Logos (quadratisch).">
          <Input id="logo_url" name="logo_url" type="url" defaultValue={values.logo_url ?? ""} placeholder="https://www.ihre-seite.de/logo.png" />
        </Field>
      </div>
      <Field label="Link zu Ihrer Datenschutzerklärung" htmlFor="privacy_policy_url" error={e.privacy_policy_url} hint="Wird im Einwilligungshinweis des Chats verlinkt. Dringend empfohlen.">
        <Input id="privacy_policy_url" name="privacy_policy_url" type="url" defaultValue={values.privacy_policy_url ?? ""} placeholder="https://www.ihre-seite.de/datenschutz" />
      </Field>
      <Field
        label="Erlaubte Webseiten"
        htmlFor="widget_allowed_origins"
        error={e.widget_allowed_origins ?? Object.entries(e).find(([k]) => k.startsWith("widget_allowed_origins"))?.[1]}
        optional
        hint="Das Widget läuft grundsätzlich nur auf der Domain Ihres Betriebs (inkl. www und Subdomains). Hier können Sie es zusätzlich auf einzelne Adressen beschränken, z. B. https://www.ihre-seite.de (eine pro Zeile)."
      >
        <Textarea id="widget_allowed_origins" name="widget_allowed_origins" rows={2} defaultValue={values.widget_allowed_origins.join("\n")} />
      </Field>
      <FormMessage state={state} />
      <SubmitButton className="justify-self-start">Speichern</SubmitButton>
    </form>
  );
}

export function TestChat({ aiConfigured }: { aiConfigured: boolean }) {
  const [state, action] = useActionState<TestChatState, FormData>(testAssistant, { history: [] });
  const ref = useRef<HTMLFormElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    ref.current?.reset();
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [state]);
  return (
    <div className="grid gap-3">
      {!aiConfigured && (
        <p className="rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">
          Kein KI-Anbieter eingerichtet. Schutzregeln (Notfall/Beschwerde) und die Standardantwort lassen sich trotzdem testen.
        </p>
      )}
      <ol ref={listRef} className="grid max-h-80 min-h-32 gap-2 overflow-y-auto rounded-lg border bg-muted/50 p-3" aria-live="polite">
        {state.history.length === 0 && <li className="text-sm text-muted-foreground">Stellen Sie eine Frage, wie es ein Kunde tun würde – z. B. „Was kostet eine Wallbox?“</li>}
        {state.history.map((t, i) => (
          <li key={i} className={cn("max-w-[85%] rounded-xl px-3 py-2 text-sm whitespace-pre-wrap", t.role === "customer" ? "ml-auto bg-primary text-primary-foreground" : "border bg-background")}>
            {t.content}
          </li>
        ))}
      </ol>
      {state.note && <p className="text-xs text-muted-foreground">{state.note}</p>}
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      <form ref={ref} action={action} className="flex gap-2">
        <Input name="message" placeholder="Testnachricht …" aria-label="Testnachricht" maxLength={2000} />
        <SubmitButton pendingText="…" aria-label="Senden">
          <Send />
        </SubmitButton>
      </form>
    </div>
  );
}
