"use client";

import { useKeepFormValues } from "@/lib/hooks/use-keep-form-values";
import { useActionState, useEffect, useRef } from "react";
import { addTimeOff, createAppointment, rescheduleAppointment, updateRules, type AppointmentFormState } from "./actions";
import { Field, FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { STATES } from "@/lib/scheduling/holidays";
import type { FormState } from "@/lib/validation/common";

function useResetOnSuccess(state: FormState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return ref;
}

export function AppointmentForm({ lead, defaultDuration }: { lead?: { id: string; title: string }; defaultDuration: number }) {
  const [state, action] = useActionState<AppointmentFormState, FormData>(createAppointment, {});
  const ref = useResetOnSuccess(state);
  const e = state.fieldErrors ?? {};
  const keep = useKeepFormValues(state, ref);
  return (
    <form {...keep} action={action} className="grid gap-3">
      {lead && <input type="hidden" name="lead_id" value={lead.id} />}
      {state.replace && <input type="hidden" name="replace_id" value={state.replace.id} />}
      <Field label="Titel" htmlFor="title" error={e.title}>
        <Input id="title" name="title" defaultValue={lead?.title ?? ""} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Datum" htmlFor="date" error={e.date}>
          <Input id="date" name="date" type="date" />
        </Field>
        <Field label="Uhrzeit" htmlFor="time" error={e.time}>
          <Input id="time" name="time" type="time" step={900} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Dauer (Min.)" htmlFor="duration" error={e.duration}>
          <Input id="duration" name="duration" type="number" min={15} step={15} defaultValue={defaultDuration} />
        </Field>
        <Field label="Ort" htmlFor="location" optional>
          <Input id="location" name="location" />
        </Field>
      </div>
      <Field label="Notizen" htmlFor="notes" optional>
        <Textarea id="notes" name="notes" rows={2} />
      </Field>
      <FormMessage state={state} />
      {state.replace ? (
        <div role="alert" className="grid gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">
          <p>
            Für diesen Kunden steht schon ein Termin im Kalender ({state.replace.label}). Soll der alte Termin durch den neuen ersetzt werden?
            Der Kunde wird dann über die Verschiebung informiert.
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton name="mode" value="replace" size="sm">Alten Termin ersetzen</SubmitButton>
            <SubmitButton name="mode" value="add" size="sm" variant="outline">Zusätzlich eintragen</SubmitButton>
          </div>
        </div>
      ) : (
        <SubmitButton>Termin eintragen</SubmitButton>
      )}
    </form>
  );
}

/** Verschieben direkt am Termin: neue Zeit wählen, alte wird frei, Kunde wird informiert. */
export function RescheduleForm({ id, date, time, duration }: { id: string; date: string; time: string; duration: number }) {
  const [state, action] = useActionState<FormState, FormData>(rescheduleAppointment, {});
  const e = state.fieldErrors ?? {};
  const keep = useKeepFormValues(state);
  return (
    <form {...keep} action={action} className="mt-3 grid gap-3 rounded-md border bg-muted/40 p-3">
      <input type="hidden" name="id" value={id} />
      <div className="grid grid-cols-3 gap-3">
        <Field label="Neues Datum" htmlFor={`date-${id}`} error={e.date}>
          <Input id={`date-${id}`} name="date" type="date" defaultValue={date} />
        </Field>
        <Field label="Uhrzeit" htmlFor={`time-${id}`} error={e.time}>
          <Input id={`time-${id}`} name="time" type="time" step={900} defaultValue={time} />
        </Field>
        <Field label="Dauer (Min.)" htmlFor={`duration-${id}`} error={e.duration}>
          <Input id={`duration-${id}`} name="duration" type="number" min={15} step={15} defaultValue={duration} />
        </Field>
      </div>
      <FormMessage state={state} />
      <SubmitButton size="sm" className="justify-self-start" pendingText="Wird verschoben …">
        Termin verschieben
      </SubmitButton>
    </form>
  );
}

export function TimeOffForm() {
  const [state, action] = useActionState<FormState, FormData>(addTimeOff, {});
  const ref = useResetOnSuccess(state);
  const e = state.fieldErrors ?? {};
  const keep = useKeepFormValues(state, ref);
  return (
    <form {...keep} action={action} className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Von" htmlFor="from" error={e.from}>
          <Input id="from" name="from" type="date" />
        </Field>
        <Field label="Bis" htmlFor="to" error={e.to}>
          <Input id="to" name="to" type="date" />
        </Field>
      </div>
      <Field label="Grund" htmlFor="reason" optional>
        <Input id="reason" name="reason" placeholder="z. B. Betriebsurlaub" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton variant="outline" size="sm">Abwesenheit eintragen</SubmitButton>
    </form>
  );
}

export function RulesForm({
  values,
}: {
  values: { default_appointment_minutes: number; buffer_minutes: number; min_notice_hours: number; booking_horizon_days: number; holiday_state: string; appointment_auto_confirm: boolean };
}) {
  const [state, action] = useActionState<FormState, FormData>(updateRules, {});
  const keep = useKeepFormValues(state);
  const e = state.fieldErrors ?? {};
  return (
    <form {...keep} action={action} className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Standarddauer (Min.)" htmlFor="default_appointment_minutes" error={e.default_appointment_minutes}>
          <Input id="default_appointment_minutes" name="default_appointment_minutes" type="number" min={15} step={15} defaultValue={values.default_appointment_minutes} />
        </Field>
        <Field label="Puffer (Min.)" htmlFor="buffer_minutes" error={e.buffer_minutes} hint="Anfahrt / Nachbereitung">
          <Input id="buffer_minutes" name="buffer_minutes" type="number" min={0} step={5} defaultValue={values.buffer_minutes} />
        </Field>
        <Field label="Mindestvorlauf (Std.)" htmlFor="min_notice_hours" error={e.min_notice_hours}>
          <Input id="min_notice_hours" name="min_notice_hours" type="number" min={0} defaultValue={values.min_notice_hours} />
        </Field>
        <Field label="Buchbar für (Tage)" htmlFor="booking_horizon_days" error={e.booking_horizon_days}>
          <Input id="booking_horizon_days" name="booking_horizon_days" type="number" min={1} max={180} defaultValue={values.booking_horizon_days} />
        </Field>
      </div>
      <Field label="Bundesland (Feiertage)" htmlFor="holiday_state">
        <NativeSelect id="holiday_state" name="holiday_state" defaultValue={values.holiday_state}>
          {Object.entries(STATES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="appointment_auto_confirm" defaultChecked={values.appointment_auto_confirm} className="mt-0.5 size-4" />
        <span>
          Terminwünsche aus dem Chat automatisch bestätigen
          <span className="block text-xs text-muted-foreground">Sonst landen sie zur Freigabe in dieser Übersicht.</span>
        </span>
      </label>
      <FormMessage state={state} />
      <SubmitButton size="sm" className="justify-self-start">Regeln speichern</SubmitButton>
    </form>
  );
}
