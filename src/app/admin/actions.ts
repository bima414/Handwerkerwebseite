"use server";

import { revalidatePath } from "next/cache";
import { z } from "@/lib/zod";
import { requireAdmin } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/service";
import { logSystemActivity } from "@/lib/audit";
import { FEATURES } from "@/lib/billing/features";
import { fieldErrorsFrom, formToObject, type FormState } from "@/lib/validation/common";

// Alle Admin-Aktionen: Prüfung der Plattform-Admin-Rolle bei jedem Aufruf, Ausführung mit Service-Role,
// lückenlose Protokollierung (actor_type = admin).

const uuid = z.string().uuid();

export async function suspendBusiness(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = uuid.parse(formData.get("id"));
  const reason = z.string().trim().min(3, "Bitte einen Grund angeben.").max(500).safeParse(formData.get("reason"));
  if (!reason.success) return { fieldErrors: { reason: reason.error.issues[0].message } };
  const { error } = await createServiceClient().from("businesses").update({ status: "suspended", suspended_reason: reason.data }).eq("id", id);
  if (error) return { error: "Sperren fehlgeschlagen." };
  await logSystemActivity({ businessId: id, actorId: admin.id, actorType: "admin", action: "admin.business_suspended", entityType: "business", entityId: id, metadata: { reason: reason.data } });
  revalidatePath(`/admin/betriebe/${id}`);
  return { ok: true, message: "Betrieb gesperrt." };
}

export async function unsuspendBusiness(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.parse(formData.get("id"));
  await createServiceClient().from("businesses").update({ status: "active", suspended_reason: null }).eq("id", id).eq("status", "suspended");
  await logSystemActivity({ businessId: id, actorId: admin.id, actorType: "admin", action: "admin.business_unsuspended", entityType: "business", entityId: id });
  revalidatePath(`/admin/betriebe/${id}`);
}

/** Neuen Betrieb freischalten: erst danach Dashboard, Widget und Testphase. */
export async function approveBusiness(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.parse(formData.get("id"));
  const { error } = await createServiceClient().rpc("approve_business", { p_business_id: id, p_admin: admin.id });
  if (error) throw new Error("Freischaltung fehlgeschlagen.");
  revalidatePath(`/admin/betriebe/${id}`);
  revalidatePath("/admin/betriebe");
  revalidatePath("/admin");
}

const subscriptionOverride = z.object({
  id: uuid,
  plan_id: z.string().regex(/^[a-z0-9_]{2,32}$/),
  status: z.enum(["trialing", "active", "past_due", "canceled", "unpaid", "paused"]),
  trial_ends_at: z
    .string()
    .optional()
    .transform((v) => v || null)
    .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()),
});

/** Manuelle Anpassung (z. B. Premium-Individualvertrag, Testphase verlängern). Stripe-Webhooks überschreiben bei aktiven Stripe-Abos. */
export async function overrideSubscription(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = subscriptionOverride.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const { id, plan_id, status, trial_ends_at } = parsed.data;
  const db = createServiceClient();
  const { data: current } = await db.from("subscriptions").select("card_verified_at").eq("business_id", id).maybeSingle();
  // Setzt der Admin eine Testphase, gilt das als bewusste Freigabe ohne Kartenprüfung.
  const adminTrial = status === "trialing" && !current?.card_verified_at;
  const { error } = await db
    .from("subscriptions")
    .update({
      plan_id,
      status,
      trial_ends_at: trial_ends_at ? new Date(`${trial_ends_at}T23:59:59+01:00`).toISOString() : null,
      ...(adminTrial ? { card_verified_at: new Date().toISOString() } : {}),
    })
    .eq("business_id", id);
  if (error) return { error: "Speichern fehlgeschlagen (existiert der Tarif?)." };
  await logSystemActivity({ businessId: id, actorId: admin.id, actorType: "admin", action: "admin.subscription_override", entityType: "subscription", metadata: { plan_id, status, trial_ends_at, trial_without_card: adminTrial } });
  revalidatePath(`/admin/betriebe/${id}`);
  return { ok: true, message: "Abonnement angepasst." };
}

const featureKeys = Object.keys(FEATURES) as [string, ...string[]];
const planSchema = z.object({
  id: z.string().regex(/^[a-z0-9_]{2,32}$/),
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(500).default(""),
  price: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Math.round(Number(v.replace(",", ".")) * 100)))
    .pipe(z.number().int().min(0).max(10_000_000).nullable()),
  stripe_price_id: z
    .string()
    .trim()
    .transform((v) => v || null)
    .pipe(z.string().regex(/^price_[A-Za-z0-9]+$/, "Format: price_…").nullable()),
  sort_order: z.coerce.number().int().min(0).max(100),
  is_active: z.enum(["on"]).optional(),
});

export async function savePlan(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = planSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const features = formData.getAll("features").map(String).filter((f) => (featureKeys as string[]).includes(f));
  const p = parsed.data;
  const { error } = await createServiceClient()
    .from("plans")
    .upsert({ id: p.id, name: p.name, description: p.description, price_cents: p.price, stripe_price_id: p.stripe_price_id, sort_order: p.sort_order, is_active: p.is_active === "on", features });
  if (error) return { error: "Speichern fehlgeschlagen." };
  await logSystemActivity({ actorId: admin.id, actorType: "admin", action: "admin.plan_saved", entityType: "plan", metadata: { id: p.id, price_cents: p.price, features } });
  revalidatePath("/admin/tarife");
  return { ok: true, message: `Tarif „${p.name}“ gespeichert.` };
}

export async function updateTicket(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.parse(formData.get("id"));
  const status = z.enum(["open", "in_progress", "resolved", "closed"]).parse(formData.get("status"));
  const note = z.string().trim().max(5000).parse(formData.get("admin_note") ?? "");
  const { data } = await createServiceClient().from("support_tickets").update({ status, admin_note: note || null }).eq("id", id).select("business_id").single();
  await logSystemActivity({ businessId: data?.business_id, actorId: admin.id, actorType: "admin", action: "admin.ticket_updated", entityType: "support_ticket", entityId: id, metadata: { status } });
  revalidatePath("/admin/support");
}

export async function closeContactRequest(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.parse(formData.get("id"));
  await createServiceClient().from("contact_requests").update({ status: "done" }).eq("id", id);
  await logSystemActivity({ actorId: admin.id, actorType: "admin", action: "admin.contact_done", entityType: "contact_request", entityId: id });
  revalidatePath("/admin/support");
}

const channelNumberSchema = z
  .object({
    business_id: uuid,
    channel: z.enum(["phone", "whatsapp"]),
    external_id: z.string().trim().max(64),
    display_number: z.string().trim().max(50).default(""),
  })
  .superRefine((v, ctx) => {
    if (v.channel === "phone" && !/^\+[1-9]\d{5,14}$/.test(v.external_id)) {
      ctx.addIssue({ code: "custom", path: ["external_id"], message: "Twilio-Nummer im Format +49301234567 eintragen." });
    }
    if (v.channel === "whatsapp" && !/^\d{5,64}$/.test(v.external_id)) {
      ctx.addIssue({ code: "custom", path: ["external_id"], message: "Die Phone-Number-ID aus dem WhatsApp Manager besteht nur aus Ziffern." });
    }
  });

/** Telefon- oder WhatsApp-Nummer einem Betrieb zuordnen (Einrichtung durch den Plattform-Betreiber). */
export async function addChannelNumber(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = channelNumberSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const d = parsed.data;
  const { data, error } = await createServiceClient()
    .from("channel_numbers")
    .insert({
      business_id: d.business_id,
      channel: d.channel,
      provider: d.channel === "phone" ? "twilio" : "meta",
      external_id: d.external_id,
      display_number: d.display_number || (d.channel === "phone" ? d.external_id : ""),
    })
    .select("id")
    .single();
  if (error) return { error: error.code === "23505" ? "Diese Nummer ist bereits einem Betrieb zugeordnet." : "Speichern fehlgeschlagen." };
  await logSystemActivity({ businessId: d.business_id, actorId: admin.id, actorType: "admin", action: "admin.channel_number_added", entityType: "channel_number", entityId: data.id, metadata: { channel: d.channel } });
  revalidatePath(`/admin/betriebe/${d.business_id}`);
  return { ok: true, message: "Nummer zugeordnet." };
}

export async function toggleChannelNumber(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.parse(formData.get("id"));
  const active = formData.get("active") === "true";
  const { data } = await createServiceClient().from("channel_numbers").update({ is_active: active }).eq("id", id).select("business_id").single();
  if (!data) return;
  await logSystemActivity({ businessId: data.business_id, actorId: admin.id, actorType: "admin", action: active ? "admin.channel_number_enabled" : "admin.channel_number_disabled", entityType: "channel_number", entityId: id });
  revalidatePath(`/admin/betriebe/${data.business_id}`);
}

export async function deleteChannelNumber(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.parse(formData.get("id"));
  const { data } = await createServiceClient().from("channel_numbers").delete().eq("id", id).select("business_id").single();
  if (!data) return;
  await logSystemActivity({ businessId: data.business_id, actorId: admin.id, actorType: "admin", action: "admin.channel_number_deleted", entityType: "channel_number", entityId: id });
  revalidatePath(`/admin/betriebe/${data.business_id}`);
}
