"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod";
import { requireBusiness, requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { documentSchema, toCents, totals } from "@/lib/documents/items";
import { fieldErrorsFrom, type FormState } from "@/lib/validation/common";
import { logActivity } from "@/lib/audit";

async function offersCtx() {
  const ctx = await requireBusiness();
  if (!ctx.can("offers")) throw new Error("Angebote sind in Ihrem Tarif nicht enthalten.");
  return { ctx, supabase: await createClient() };
}

export async function saveOffer(_prev: FormState, formData: FormData): Promise<FormState> {
  const { ctx, supabase } = await offersCtx();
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
  const net = totals(items, d.vat_rate).net;
  const fields = {
    title: d.title,
    description: d.description,
    vat_rate: d.vat_rate,
    valid_until: d.valid_until,
    customer_id: d.customer_id,
    lead_id: d.lead_id,
    net_total_cents: net,
  };

  let offerId = id;
  if (offerId) {
    const { data, error } = await supabase.from("offers").update(fields).eq("id", offerId).eq("business_id", ctx.business.id).eq("status", "draft").select("id").maybeSingle();
    if (error || !data) return { error: "Nur Entwürfe können bearbeitet werden." };
    const { error: delError } = await supabase.from("offer_items").delete().eq("offer_id", offerId).eq("business_id", ctx.business.id);
    if (delError) return { error: "Positionen konnten nicht aktualisiert werden." };
  } else {
    const { data, error } = await supabase.from("offers").insert({ ...fields, business_id: ctx.business.id, created_by: ctx.userId }).select("id").single();
    if (error) return { error: "Angebot konnte nicht gespeichert werden." };
    offerId = data.id;
  }
  const { error: itemsError } = await supabase.from("offer_items").insert(
    items.map((i) => ({
      business_id: ctx.business.id,
      offer_id: offerId!,
      position: i.position,
      kind: i.kind,
      description: i.description,
      quantity: i.quantity,
      unit: i.unit,
      unit_price_cents: i.unit_price_cents,
    })),
  );
  if (itemsError) return { error: "Positionen konnten nicht gespeichert werden." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: id ? "offer.updated" : "offer.created", entityType: "offer", entityId: offerId! });
  revalidatePath("/dashboard/angebote");
  if (!id) redirect(`/dashboard/angebote/${offerId}`);
  revalidatePath(`/dashboard/angebote/${offerId}`);
  return { ok: true, message: "Entwurf gespeichert." };
}

/** Menschliche Freigabe: vergibt die Angebotsnummer und friert den Inhalt ein (DB-Trigger erzwingt das zusätzlich). */
export async function approveOffer(formData: FormData) {
  const { ctx, supabase } = await offersCtx();
  requireRole(ctx, ["owner", "admin"]);
  const id = z.string().uuid().parse(formData.get("id"));
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 5; attempt++) {
    const { count } = await supabase.from("offers").select("id", { count: "exact", head: true }).eq("business_id", ctx.business.id).like("number", `A-${year}-%`);
    const number = `A-${year}-${String((count ?? 0) + 1 + attempt).padStart(4, "0")}`;
    const { error } = await supabase
      .from("offers")
      .update({ status: "approved", approved_by: ctx.userId, approved_at: new Date().toISOString(), number })
      .eq("id", id)
      .eq("business_id", ctx.business.id)
      .eq("status", "draft");
    if (!error) break;
    if (error.code !== "23505") throw new Error("Freigabe fehlgeschlagen.");
  }
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "offer.approved", entityType: "offer", entityId: id });
  revalidatePath(`/dashboard/angebote/${id}`);
  revalidatePath("/dashboard/angebote");
}

const NEXT_STATUS: Record<string, string[]> = { approved: ["sent", "accepted", "rejected"], sent: ["accepted", "rejected", "expired"] };

export async function setOfferStatus(formData: FormData) {
  const { ctx, supabase } = await offersCtx();
  const id = z.string().uuid().parse(formData.get("id"));
  const status = z.enum(["sent", "accepted", "rejected", "expired"]).parse(formData.get("status"));
  const { data: offer } = await supabase.from("offers").select("status").eq("id", id).eq("business_id", ctx.business.id).single();
  if (!offer || !NEXT_STATUS[offer.status]?.includes(status)) throw new Error("Ungültiger Statuswechsel.");
  await supabase.from("offers").update({ status }).eq("id", id).eq("business_id", ctx.business.id);
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: `offer.${status}`, entityType: "offer", entityId: id });
  revalidatePath(`/dashboard/angebote/${id}`);
  revalidatePath("/dashboard/angebote");
}

export async function deleteOffer(formData: FormData) {
  const { ctx, supabase } = await offersCtx();
  requireRole(ctx, ["owner", "admin"]);
  const id = z.string().uuid().parse(formData.get("id"));
  await supabase.from("offers").delete().eq("id", id).eq("business_id", ctx.business.id).eq("status", "draft");
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "offer.deleted", entityType: "offer", entityId: id });
  revalidatePath("/dashboard/angebote");
  redirect("/dashboard/angebote");
}

/** Übernimmt ein angenommenes Angebot als Rechnungsentwurf. */
export async function createInvoiceFromOffer(formData: FormData) {
  const { ctx, supabase } = await offersCtx();
  if (!ctx.can("invoices")) throw new Error("Rechnungen sind in Ihrem Tarif nicht enthalten.");
  const id = z.string().uuid().parse(formData.get("id"));
  const { data: offer } = await supabase.from("offers").select("*, items:offer_items(*)").eq("id", id).eq("business_id", ctx.business.id).single();
  if (!offer || offer.status !== "accepted") throw new Error("Nur angenommene Angebote können übernommen werden.");
  const { data: invoice, error } = await supabase
    .from("invoices")
    .insert({ business_id: ctx.business.id, customer_id: offer.customer_id, offer_id: offer.id, title: offer.title, notes: offer.description, vat_rate: offer.vat_rate, net_total_cents: offer.net_total_cents, created_by: ctx.userId })
    .select("id")
    .single();
  if (error) throw new Error("Rechnungsentwurf konnte nicht angelegt werden.");
  if (offer.items.length) {
    await supabase.from("invoice_items").insert(
      offer.items.map((i) => ({
        business_id: ctx.business.id,
        invoice_id: invoice.id,
        position: i.position,
        kind: i.kind,
        description: i.description,
        quantity: i.quantity,
        unit: i.unit,
        unit_price_cents: i.unit_price_cents,
      })),
    );
  }
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "invoice.created_from_offer", entityType: "invoice", entityId: invoice.id });
  redirect(`/dashboard/rechnungen/${invoice.id}`);
}
