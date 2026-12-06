"use server";

import { revalidatePath } from "next/cache";
import { z } from "@/lib/zod";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";
import type { FormState } from "@/lib/validation/common";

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
  const { data: conv } = await supabase.from("conversations").select("id, status").eq("id", id.data).eq("business_id", ctx.business.id).maybeSingle();
  if (!conv) return { error: "Unterhaltung nicht gefunden." };
  if (conv.status === "closed") return { error: "Die Unterhaltung ist geschlossen." };
  // Wer schreibt, übernimmt automatisch – sonst würden KI und Mensch parallel antworten.
  if (conv.status === "ai_active") {
    await supabase.from("conversations").update({ status: "human_takeover", taken_over_by: ctx.userId }).eq("id", conv.id).eq("business_id", ctx.business.id);
  }
  const { error } = await supabase
    .from("messages")
    .insert({ business_id: ctx.business.id, conversation_id: conv.id, role: "staff", content: content.data, author_id: ctx.userId });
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
