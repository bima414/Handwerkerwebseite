"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod";
import { requireBusiness, requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { emailSchema, fieldErrorsFrom, formToObject, INDUSTRIES, passwordSchema, phoneSchema, requiredText, urlSchema, type FormState } from "@/lib/validation/common";
import { openingHoursSchema } from "@/lib/scheduling/opening-hours";
import { logActivity } from "@/lib/audit";

const PATH = "/dashboard/einstellungen";

const profileSchema = z.object({
  name: requiredText("Firmenname").min(2, "Mindestens 2 Zeichen."),
  contact_name: requiredText("Ansprechpartner"),
  industry: z.enum(Object.keys(INDUSTRIES) as [keyof typeof INDUSTRIES, ...(keyof typeof INDUSTRIES)[]]),
  email: emailSchema,
  phone: phoneSchema,
  street: requiredText("Straße und Hausnummer"),
  postal_code: z.string().trim().regex(/^[0-9]{5}$/, "Bitte eine fünfstellige Postleitzahl angeben."),
  city: requiredText("Ort", 100),
});

export async function updateProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner", "admin"]);
  const parsed = profileSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase
    .from("businesses")
    .update(parsed.data)
    .eq("id", ctx.business.id);
  if (error) return { error: "Speichern fehlgeschlagen." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "business.updated", entityType: "business", entityId: ctx.business.id });
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "Betriebsdaten gespeichert." };
}

export async function updateOpeningHours(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner", "admin"]);
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("opening_hours") ?? ""));
  } catch {
    return { error: "Ungültige Eingabe." };
  }
  const parsed = openingHoursSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Bitte Zeiten prüfen." };
  const supabase = await createClient();
  const { error } = await supabase.from("business_settings").update({ opening_hours: parsed.data }).eq("business_id", ctx.business.id);
  if (error) return { error: "Speichern fehlgeschlagen." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "settings.opening_hours", entityType: "business", entityId: ctx.business.id });
  revalidatePath(PATH);
  return { ok: true, message: "Arbeitszeiten gespeichert." };
}

const privacySchema = z.object({
  data_retention_days: z.coerce.number().int().min(30, "Mindestens 30 Tage").max(3650, "Höchstens 10 Jahre"),
  privacy_policy_url: urlSchema,
});

export async function updatePrivacy(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner", "admin"]);
  const parsed = privacySchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase
    .from("business_settings")
    .update({ data_retention_days: parsed.data.data_retention_days, privacy_policy_url: parsed.data.privacy_policy_url ?? null })
    .eq("business_id", ctx.business.id);
  if (error) return { error: "Speichern fehlgeschlagen." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "settings.privacy", entityType: "business", entityId: ctx.business.id });
  revalidatePath(PATH);
  return { ok: true, message: "Datenschutzeinstellungen gespeichert." };
}

/** E-Mail an die Adresse des Betriebs bei neuen Anfragen, Rückrufwünschen, Terminanfragen, negativen Bewertungen. */
export async function updateEmailNotifications(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner", "admin"]);
  const values = {
    email_notifications: formData.get("email_notifications") === "on",
    lead_confirmation_email: formData.get("lead_confirmation_email") === "on",
    auto_feedback_request: formData.get("auto_feedback_request") === "on",
  };
  const supabase = await createClient();
  const { error } = await supabase.from("business_settings").update(values).eq("business_id", ctx.business.id);
  if (error) return { error: "Speichern fehlgeschlagen." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "settings.email_notifications", entityType: "business", entityId: ctx.business.id, metadata: values });
  revalidatePath(PATH);
  return { ok: true, message: "E-Mail-Einstellungen gespeichert." };
}

const passwordChangeSchema = z
  .object({ password: passwordSchema, password_confirm: z.string() })
  .refine((v) => v.password === v.password_confirm, { message: "Passwörter stimmen nicht überein.", path: ["password_confirm"] });

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  const parsed = passwordChangeSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  // Mit eingerichtetem zweiten Faktor (Plattform-Admins) verlangt Supabase dafür eine bestätigte Sitzung (aal2).
  if (error?.code === "insufficient_aal") redirect("/mfa?next=/dashboard/einstellungen");
  if (error) return { error: "Passwort konnte nicht geändert werden. Bitte melden Sie sich ggf. erneut an." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "user.password_changed", entityType: "user", entityId: ctx.userId });
  return { ok: true, message: "Passwort geändert." };
}
