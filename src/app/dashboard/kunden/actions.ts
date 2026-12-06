"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBusiness, requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { customerSchema } from "@/lib/validation/crm";
import { fieldErrorsFrom, formToObject, type FormState } from "@/lib/validation/common";
import { logActivity } from "@/lib/audit";

function toRow(d: ReturnType<typeof customerSchema.parse>) {
  return {
    name: d.name,
    email: d.email ?? null,
    phone: d.phone ?? null,
    street: d.street || null,
    postal_code: d.postal_code || null,
    city: d.city || null,
    notes: d.notes,
  };
}

export async function saveCustomer(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  const raw = formToObject(formData);
  const parsed = customerSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const id = raw.id && /^[0-9a-f-]{36}$/.test(raw.id) ? raw.id : null;

  const consentSource = parsed.data.feedback_consent_source;

  if (id) {
    const { data: current } = await supabase.from("customers").select("feedback_consent_at, feedback_consent_source").eq("id", id).eq("business_id", ctx.business.id).maybeSingle();
    if (!current) return { error: "Kunde konnte nicht gespeichert werden." };
    // Zeitpunkt der Einwilligung bleibt erhalten, solange sich die Art nicht ändert.
    const consent = consentSource
      ? { feedback_consent_source: consentSource, feedback_consent_at: current.feedback_consent_source === consentSource ? current.feedback_consent_at : new Date().toISOString() }
      : { feedback_consent_source: null, feedback_consent_at: null };
    const { data, error } = await supabase.from("customers").update({ ...toRow(parsed.data), ...consent }).eq("id", id).eq("business_id", ctx.business.id).select("id").maybeSingle();
    if (error || !data) return { error: "Kunde konnte nicht gespeichert werden." };
    await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "customer.updated", entityType: "customer", entityId: id });
    if (current.feedback_consent_source !== consentSource) {
      await logActivity(supabase, {
        businessId: ctx.business.id, actorId: ctx.userId, action: consentSource ? "customer.feedback_consent_given" : "customer.feedback_consent_revoked",
        entityType: "customer", entityId: id, metadata: { source: consentSource },
      });
    }
    revalidatePath(`/dashboard/kunden/${id}`);
    return { ok: true, message: "Gespeichert." };
  }
  const { data, error } = await supabase
    .from("customers")
    .insert({
      ...toRow(parsed.data),
      business_id: ctx.business.id,
      source: "manual",
      feedback_consent_source: consentSource,
      feedback_consent_at: consentSource ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  if (error) return { error: "Kunde konnte nicht gespeichert werden." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "customer.created", entityType: "customer", entityId: data.id });
  redirect(`/dashboard/kunden/${data.id}`);
}

/** DSGVO-Löschung eines Kunden (Art. 17). Verknüpfte Anfragen bleiben ohne Personenbezug erhalten. */
export async function deleteCustomer(formData: FormData) {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner", "admin"]);
  const id = String(formData.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  const supabase = await createClient();
  // Personenbezogene Daten in Anfragen anonymisieren, Unterhaltungen löschen
  const { data: leads } = await supabase.from("leads").select("id, conversation_id").eq("business_id", ctx.business.id).eq("customer_id", id);
  for (const l of leads ?? []) {
    await supabase.from("leads").update({ customer_name: "Gelöschter Kunde", phone: null, email: null, concern: "[gelöscht]" }).eq("id", l.id).eq("business_id", ctx.business.id);
    if (l.conversation_id) await supabase.from("conversations").delete().eq("id", l.conversation_id).eq("business_id", ctx.business.id);
  }
  await supabase.from("customers").delete().eq("id", id).eq("business_id", ctx.business.id);
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "customer.deleted", entityType: "customer", entityId: id });
  revalidatePath("/dashboard/kunden");
  redirect("/dashboard/kunden?geloescht=1");
}
