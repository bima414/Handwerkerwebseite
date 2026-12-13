"use server";

import { revalidatePath } from "next/cache";
import { z } from "@/lib/zod";
import { fromZonedTime } from "date-fns-tz";
import { requireBusiness, requireRole, type BusinessContext } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, formToObject, trimmed, type FormState } from "@/lib/validation/common";
import { logActivity, logError } from "@/lib/audit";
import { STATES } from "@/lib/scheduling/holidays";
import { addAppointmentEvent, disconnect, removeAppointmentEvent } from "@/lib/integrations/google-calendar";

const PATH = "/dashboard/termine";
const TZ = "Europe/Berlin";

async function appointmentCtx() {
  const ctx = await requireBusiness();
  if (!ctx.can("appointments")) throw new Error("Der Terminassistent ist in Ihrem Tarif nicht enthalten.");
  return { ctx, supabase: await createClient() };
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Gleicht einen Termin mit dem verbundenen Google Kalender ab: bestätigt = eintragen, abgesagt = löschen.
 * Ein Fehler bei Google hält die Bestätigung in HandwerkAI nicht auf, er landet im Fehlerprotokoll.
 */
async function syncCalendar(supabase: Supabase, businessId: string, id: string, status: string) {
  try {
    const { data: a } = await supabase
      .from("appointments")
      .select("id, starts_at, ends_at, external_event_id")
      .eq("id", id)
      .eq("business_id", businessId)
      .maybeSingle();
    if (!a) return;
    if (status === "confirmed" && !a.external_event_id) {
      const eventId = await addAppointmentEvent(businessId, a);
      if (eventId) {
        await supabase.from("appointments").update({ external_event_id: eventId, external_calendar: "google" }).eq("id", id).eq("business_id", businessId);
      }
    } else if (status === "canceled" && a.external_event_id) {
      await removeAppointmentEvent(businessId, a.external_event_id);
      await supabase.from("appointments").update({ external_event_id: null, external_calendar: null }).eq("id", id).eq("business_id", businessId);
    }
  } catch (error) {
    await logError("google_calendar.sync", error, { status }, businessId);
  }
}

const createSchema = z.object({
  title: z.string().trim().min(2, "Titel angeben").max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum wählen"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Uhrzeit wählen"),
  duration: z.coerce.number().int().min(15).max(600),
  location: trimmed(300).optional(),
  notes: trimmed(4000).default(""),
  lead_id: z
    .string()
    .optional()
    .transform((v) => v || null)
    .pipe(z.string().uuid().nullable()),
});

export async function createAppointment(_prev: FormState, formData: FormData): Promise<FormState> {
  const { ctx, supabase } = await appointmentCtx();
  const parsed = createSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const d = parsed.data;
  const start = fromZonedTime(`${d.date}T${d.time}:00`, TZ);
  const end = new Date(start.getTime() + d.duration * 60_000);

  let customerId: string | null = null;
  if (d.lead_id) {
    const { data: lead } = await supabase.from("leads").select("customer_id").eq("id", d.lead_id).eq("business_id", ctx.business.id).maybeSingle();
    if (!lead) return { error: "Anfrage nicht gefunden." };
    customerId = lead.customer_id;
  }
  const { data: settings } = await supabase.from("business_settings").select("buffer_minutes").eq("business_id", ctx.business.id).single();

  const { data, error } = await supabase
    .from("appointments")
    .insert({
      business_id: ctx.business.id,
      lead_id: d.lead_id,
      customer_id: customerId,
      title: d.title,
      notes: d.notes,
      location: d.location || null,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      buffer_minutes: settings?.buffer_minutes ?? 0,
      status: "confirmed",
      source: "manual",
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23P01") return { error: "Der Termin überschneidet sich mit einem bestehenden Termin (inkl. Pufferzeit)." };
    return { error: "Termin konnte nicht gespeichert werden." };
  }
  if (d.lead_id) await supabase.from("leads").update({ status: "appointment_confirmed" }).eq("id", d.lead_id).eq("business_id", ctx.business.id);
  await syncCalendar(supabase, ctx.business.id, data.id, "confirmed");
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "appointment.created", entityType: "appointment", entityId: data.id });
  revalidatePath(PATH);
  return { ok: true, message: "Termin eingetragen." };
}

export async function setAppointmentStatus(formData: FormData) {
  const { ctx, supabase } = await appointmentCtx();
  const id = z.string().uuid().parse(formData.get("id"));
  const status = z.enum(["confirmed", "canceled", "completed"]).parse(formData.get("status"));
  const { data: appt } = await supabase.from("appointments").update({ status }).eq("id", id).eq("business_id", ctx.business.id).select("lead_id").maybeSingle();
  if (appt?.lead_id) {
    const leadStatus = status === "confirmed" ? "appointment_confirmed" : status === "completed" ? "completed" : "in_progress";
    await supabase.from("leads").update({ status: leadStatus }).eq("id", appt.lead_id).eq("business_id", ctx.business.id);
  }
  if (appt) await syncCalendar(supabase, ctx.business.id, id, status);
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: `appointment.${status}`, entityType: "appointment", entityId: id });
  revalidatePath(PATH);
}

const timeOffSchema = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Startdatum wählen"),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enddatum wählen"),
    reason: trimmed(200).default(""),
  })
  .refine((v) => v.to >= v.from, { message: "Ende muss nach dem Beginn liegen.", path: ["to"] });

export async function addTimeOff(_prev: FormState, formData: FormData): Promise<FormState> {
  const { ctx, supabase } = await appointmentCtx();
  requireRole(ctx, ["owner", "admin"]);
  const parsed = timeOffSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const startsAt = fromZonedTime(`${parsed.data.from}T00:00:00`, TZ);
  const endDay = new Date(`${parsed.data.to}T00:00:00Z`);
  endDay.setUTCDate(endDay.getUTCDate() + 1);
  const endsAt = fromZonedTime(`${endDay.toISOString().slice(0, 10)}T00:00:00`, TZ);
  const { error } = await supabase
    .from("time_off")
    .insert({ business_id: ctx.business.id, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), reason: parsed.data.reason });
  if (error) return { error: "Abwesenheit konnte nicht gespeichert werden." };
  revalidatePath(PATH);
  return { ok: true, message: "Abwesenheit eingetragen." };
}

export async function deleteTimeOff(formData: FormData) {
  const { ctx, supabase } = await appointmentCtx();
  requireRole(ctx, ["owner", "admin"]);
  const id = z.string().uuid().parse(formData.get("id"));
  await supabase.from("time_off").delete().eq("id", id).eq("business_id", ctx.business.id);
  revalidatePath(PATH);
}

const rulesSchema = z.object({
  default_appointment_minutes: z.coerce.number().int().min(15).max(600),
  buffer_minutes: z.coerce.number().int().min(0).max(240),
  min_notice_hours: z.coerce.number().int().min(0).max(720),
  booking_horizon_days: z.coerce.number().int().min(1).max(180),
  holiday_state: z.enum(Object.keys(STATES) as [string, ...string[]]),
  appointment_auto_confirm: z.enum(["on"]).optional(),
});

export async function updateRules(_prev: FormState, formData: FormData): Promise<FormState> {
  const { ctx, supabase } = await appointmentCtx();
  requireRole(ctx as BusinessContext, ["owner", "admin"]);
  const parsed = rulesSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const { error } = await supabase
    .from("business_settings")
    .update({ ...parsed.data, appointment_auto_confirm: parsed.data.appointment_auto_confirm === "on" })
    .eq("business_id", ctx.business.id);
  if (error) return { error: "Speichern fehlgeschlagen." };
  revalidatePath(PATH);
  return { ok: true, message: "Terminregeln gespeichert." };
}

export async function disconnectGoogleCalendar() {
  const { ctx, supabase } = await appointmentCtx();
  requireRole(ctx, ["owner", "admin"]);
  await disconnect(ctx.business.id);
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "integration.google_calendar.disconnected" });
  revalidatePath(PATH);
}
