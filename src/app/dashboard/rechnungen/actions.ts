"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod";
import { requireBusiness, requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { documentSchema, toCents, totals } from "@/lib/documents/items";
import { fieldErrorsFrom, type FormState } from "@/lib/validation/common";
import { logActivity } from "@/lib/audit";

async function invoicesCtx() {
  const ctx = await requireBusiness();
  if (!ctx.can("invoices")) throw new Error("Rechnungen sind in Ihrem Tarif nicht enthalten.");
  return { ctx, supabase: await createClient() };
}

export async function saveInvoice(_prev: FormState, formData: FormData): Promise<FormState> {
  const { ctx, supabase } = await invoicesCtx();
  const id = formData.get("id") ? z.string().uuid().parse(formData.get("id")) : null;
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { error: "Ungültige Eingabe." };
  }
  const parsed = documentSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Bitte Eingaben prüfen.", fieldErrors: fieldErrorsFrom(parsed.error) };
  const d = parsed.data;
  const items = d.items.map((i, position) => ({ ...i, unit_price_cents: toCents(i.unit_price), position }));
  const fields = {
    title: d.title,
    notes: d.description,
    vat_rate: d.vat_rate,
    due_date: d.valid_until,
    customer_id: d.customer_id,
    lead_id: d.lead_id,
    net_total_cents: totals(items, d.vat_rate).net,
  };
  let invoiceId = id;
  if (invoiceId) {
    const { data, error } = await supabase.from("invoices").update(fields).eq("id", invoiceId).eq("business_id", ctx.business.id).eq("status", "draft").select("id").maybeSingle();
    if (error || !data) return { error: "Nur Entwürfe können bearbeitet werden." };
    const { error: delError } = await supabase.from("invoice_items").delete().eq("invoice_id", invoiceId).eq("business_id", ctx.business.id);
    if (delError) return { error: "Positionen konnten nicht aktualisiert werden." };
  } else {
    const { data, error } = await supabase.from("invoices").insert({ ...fields, business_id: ctx.business.id, created_by: ctx.userId }).select("id").single();
    if (error) return { error: "Rechnung konnte nicht gespeichert werden." };
    invoiceId = data.id;
  }
  const { error: itemsError } = await supabase.from("invoice_items").insert(
    items.map((i) => ({
      business_id: ctx.business.id,
      invoice_id: invoiceId!,
      position: i.position,
      kind: i.kind,
      description: i.description,
      quantity: i.quantity,
      unit: i.unit,
      unit_price_cents: i.unit_price_cents,
    })),
  );
  if (itemsError) return { error: "Positionen konnten nicht gespeichert werden." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: id ? "invoice.updated" : "invoice.created", entityType: "invoice", entityId: invoiceId! });
  revalidatePath("/dashboard/rechnungen");
  if (!id) redirect(`/dashboard/rechnungen/${invoiceId}`);
  revalidatePath(`/dashboard/rechnungen/${invoiceId}`);
  return { ok: true, message: "Entwurf gespeichert." };
}

export async function approveInvoice(formData: FormData) {
  const { ctx, supabase } = await invoicesCtx();
  requireRole(ctx, ["owner", "admin"]);
  const id = z.string().uuid().parse(formData.get("id"));
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 5; attempt++) {
    const { count } = await supabase.from("invoices").select("id", { count: "exact", head: true }).eq("business_id", ctx.business.id).like("number", `R-${year}-%`);
    const number = `R-${year}-${String((count ?? 0) + 1 + attempt).padStart(4, "0")}`;
    const { error } = await supabase
      .from("invoices")
      .update({ status: "approved", approved_by: ctx.userId, approved_at: new Date().toISOString(), number, service_date: new Date().toISOString().slice(0, 10) })
      .eq("id", id)
      .eq("business_id", ctx.business.id)
      .eq("status", "draft");
    if (!error) break;
    if (error.code !== "23505") throw new Error("Freigabe fehlgeschlagen.");
  }
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "invoice.approved", entityType: "invoice", entityId: id });
  revalidatePath(`/dashboard/rechnungen/${id}`);
  revalidatePath("/dashboard/rechnungen");
}

const NEXT_STATUS: Record<string, string[]> = { approved: ["sent", "paid", "canceled"], sent: ["paid", "canceled"] };

export async function setInvoiceStatus(formData: FormData) {
  const { ctx, supabase } = await invoicesCtx();
  const id = z.string().uuid().parse(formData.get("id"));
  const status = z.enum(["sent", "paid", "canceled"]).parse(formData.get("status"));
  if (status === "canceled") requireRole(ctx, ["owner", "admin"]);
  const { data: invoice } = await supabase.from("invoices").select("status").eq("id", id).eq("business_id", ctx.business.id).single();
  if (!invoice || !NEXT_STATUS[invoice.status]?.includes(status)) throw new Error("Ungültiger Statuswechsel.");
  await supabase.from("invoices").update({ status }).eq("id", id).eq("business_id", ctx.business.id);
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: `invoice.${status}`, entityType: "invoice", entityId: id });
  revalidatePath(`/dashboard/rechnungen/${id}`);
  revalidatePath("/dashboard/rechnungen");
}

export async function deleteInvoice(formData: FormData) {
  const { ctx, supabase } = await invoicesCtx();
  requireRole(ctx, ["owner", "admin"]);
  const id = z.string().uuid().parse(formData.get("id"));
  // Nur Entwürfe – freigegebene Rechnungen werden storniert, nie gelöscht.
  await supabase.from("invoices").delete().eq("id", id).eq("business_id", ctx.business.id).eq("status", "draft");
  revalidatePath("/dashboard/rechnungen");
  redirect("/dashboard/rechnungen");
}
