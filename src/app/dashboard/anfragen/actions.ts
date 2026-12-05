"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { leadCreateSchema, leadUpdateSchema } from "@/lib/validation/crm";
import { fieldErrorsFrom, formToObject, type FormState } from "@/lib/validation/common";
import { logActivity } from "@/lib/audit";

export async function createLead(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  const parsed = leadCreateSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const d = parsed.data;
  const supabase = await createClient();

  // Kunde anlegen oder per E-Mail/Telefon wiederfinden
  // Getrennte Abfragen statt .or(): Telefonnummern dürfen Klammern enthalten (keine Filter-Injection).
  let customerId: string | null = null;
  if (d.email) {
    const { data } = await supabase.from("customers").select("id").eq("business_id", ctx.business.id).eq("email", d.email).limit(1).maybeSingle();
    customerId = data?.id ?? null;
  }
  if (!customerId && d.phone) {
    const { data } = await supabase.from("customers").select("id").eq("business_id", ctx.business.id).eq("phone", d.phone).limit(1).maybeSingle();
    customerId = data?.id ?? null;
  }
  if (!customerId) {
    const { data: c, error } = await supabase
      .from("customers")
      .insert({ business_id: ctx.business.id, name: d.customer_name, email: d.email ?? null, phone: d.phone ?? null, source: d.source === "manual" ? "manual" : d.source })
      .select("id")
      .single();
    if (error) return { error: "Kunde konnte nicht gespeichert werden." };
    customerId = c.id;
  }

  const { data: lead, error } = await supabase
    .from("leads")
    .insert({
      business_id: ctx.business.id,
      customer_id: customerId,
      customer_name: d.customer_name,
      phone: d.phone ?? null,
      email: d.email ?? null,
      concern: d.concern,
      preferred_time: d.preferred_time || null,
      source: d.source,
      assigned_to: ctx.userId,
    })
    .select("id")
    .single();
  if (error) return { error: "Anfrage konnte nicht gespeichert werden." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "lead.created", entityType: "lead", entityId: lead.id });
  revalidatePath("/dashboard/anfragen");
  redirect(`/dashboard/anfragen/${lead.id}`);
}

export async function updateLead(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  const parsed = leadUpdateSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: parsed.error.issues.find((i) => i.path[0] === "won_value")?.message ?? "Ungültige Eingabe." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .update({ status: parsed.data.status, assigned_to: parsed.data.assigned_to, won_value_cents: parsed.data.won_value })
    .eq("id", parsed.data.id)
    .eq("business_id", ctx.business.id)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: "Änderung konnte nicht gespeichert werden." };
  await logActivity(supabase, {
    businessId: ctx.business.id, actorId: ctx.userId, action: "lead.updated", entityType: "lead", entityId: data.id,
    metadata: { status: parsed.data.status, won_value_cents: parsed.data.won_value },
  });
  revalidatePath(`/dashboard/anfragen/${data.id}`);
  revalidatePath("/dashboard/anfragen");
  revalidatePath("/dashboard");
  return { ok: true, message: "Gespeichert." };
}
