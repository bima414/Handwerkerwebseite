"use server";

import { revalidatePath } from "next/cache";
import { z } from "@/lib/zod";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";
import type { FormState } from "@/lib/validation/common";
import { whatsappConfig } from "@/lib/channels/config";
import { sendWhatsappText } from "@/lib/channels/meta";

/** WhatsApp erlaubt freie Antworten nur bis 24 Stunden nach der letzten Nachricht des Kunden. */
const WHATSAPP_WINDOW_MS = 24 * 3600_000;

const idSchema = z.string().uuid();

/** Menschliche Übernahme: KI antwortet in dieser Unterhaltung nicht mehr. */
export async function setConversationStatus(formData: FormData) {
  const ctx = await requireBusiness();
  const id = idSchema.parse(formData.get("id"));
  const status = z.enum(["ai_active", "human_takeover", "closed"]).parse(formData.get("status"));
  const supabase = await createClient();
  await supabase
    .from("conversations")
    .update({ status, taken_over_by: status === "human_takeover" ? ctx.userId : null })
    .eq("id", id)
    .eq("business_id", ctx.business.id);
  const note =
    status === "human_takeover" ? "Ein Mitarbeiter hat das Gespräch übernommen." : status === "ai_active" ? "Der digitale Assistent ist wieder aktiv." : null;
  if (note) await supabase.from("messages").insert({ business_id: ctx.business.id, conversation_id: id, role: "system", content: note, author_id: ctx.userId });
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: `conversation.${status}`, entityType: "conversation", entityId: id });
  revalidatePath(`/dashboard/nachrichten/${id}`);
}

export async function sendStaffMessage(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  const id = idSchema.safeParse(formData.get("id"));
  const content = z.string().trim().min(1).max(4000).safeParse(formData.get("content"));
  if (!id.success || !content.success) return { error: "Bitte eine Nachricht eingeben." };
  const supabase = await createClient();
  const { data: conv } = await supabase
    .from("conversations")
    .select("id, status, channel, customer:customers(phone)")
    .eq("id", id.data)
    .eq("business_id", ctx.business.id)
    .maybeSingle();
  if (!conv) return { error: "Unterhaltung nicht gefunden." };
  if (conv.status === "closed") return { error: "Die Unterhaltung ist geschlossen." };
  if (conv.channel !== "widget" && conv.channel !== "whatsapp") return { error: "In diesem Kanal kann nicht aus dem Dashboard geantwortet werden." };

  // WhatsApp: erst senden, dann speichern. Schlägt das Senden fehl, steht keine Nachricht im Verlauf, die der Kunde nie bekam.
  if (conv.channel === "whatsapp") {
    const cfg = whatsappConfig();
    if (!cfg) return { error: "WhatsApp ist auf dieser Installation nicht eingerichtet." };
    const [{ data: lastCustomer }, { data: numbers }] = await Promise.all([
      supabase.from("messages").select("created_at").eq("business_id", ctx.business.id).eq("conversation_id", conv.id).eq("role", "customer").order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("channel_numbers").select("external_id").eq("business_id", ctx.business.id).eq("channel", "whatsapp").eq("is_active", true),
    ]);
    if (!lastCustomer || Date.now() - new Date(lastCustomer.created_at).getTime() > WHATSAPP_WINDOW_MS) {
      return { error: "Die letzte Nachricht des Kunden ist älter als 24 Stunden. WhatsApp erlaubt dann keine freie Antwort mehr. Bitte rufen Sie an." };
    }
    if (numbers?.length !== 1) return { error: "Für Ihren Betrieb ist nicht genau eine WhatsApp-Nummer aktiv. Bitte wenden Sie sich an den Support." };
    const to = (conv.customer?.phone ?? "").replace(/\D/g, "");
    if (to.length < 6) return { error: "Zu diesem Kunden ist keine WhatsApp-Nummer gespeichert." };
    const sent = await sendWhatsappText(cfg, numbers[0].external_id, to, content.data).catch(() => ({ ok: false, status: 0 }));
    if (!sent.ok) return { error: "WhatsApp hat die Nachricht nicht angenommen. Bitte später erneut versuchen oder anrufen." };
  }
  // Wer schreibt, übernimmt automatisch – sonst würden KI und Mensch parallel antworten.
  if (conv.status === "ai_active") {
    await supabase.from("conversations").update({ status: "human_takeover", taken_over_by: ctx.userId }).eq("id", conv.id).eq("business_id", ctx.business.id);
  }
  const { error } = await supabase
    .from("messages")
    .insert({
      business_id: ctx.business.id,
      conversation_id: conv.id,
      role: "staff",
      content: content.data,
      author_id: ctx.userId,
      metadata: conv.channel === "whatsapp" ? { channel: "whatsapp", sent: true } : {},
    });
  if (error) return { error: "Nachricht konnte nicht gesendet werden." };
  await supabase.from("conversations").update({ last_message_at: new Date().toISOString() }).eq("id", conv.id).eq("business_id", ctx.business.id);
  revalidatePath(`/dashboard/nachrichten/${conv.id}`);
  return { ok: true };
}

export async function markNotificationsRead() {
  const ctx = await requireBusiness();
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("business_id", ctx.business.id).is("read_at", null);
  revalidatePath("/dashboard", "layout");
}
