"use server";

import { revalidatePath } from "next/cache";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { randomToken, sha256 } from "@/lib/security";
import { serverEnv } from "@/lib/env";
import { logActivity } from "@/lib/audit";

export type FeedbackLinkState = { link?: string; error?: string };

/** Erzeugt einen einmaligen Feedback-Link für eine abgeschlossene Anfrage. */
export async function createFeedbackRequest(_prev: FeedbackLinkState, formData: FormData): Promise<FeedbackLinkState> {
  const ctx = await requireBusiness();
  if (!ctx.can("feedback")) return { error: "Feedbackmanagement ist in Ihrem Tarif nicht enthalten." };
  const leadId = String(formData.get("lead_id") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(leadId)) return { error: "Ungültige Anfrage." };
  const supabase = await createClient();
  const { data: lead } = await supabase.from("leads").select("id, customer_id, status").eq("id", leadId).eq("business_id", ctx.business.id).maybeSingle();
  if (!lead || lead.status !== "completed") return { error: "Feedback kann nur für abgeschlossene Aufträge angefragt werden." };

  const token = randomToken();
  const { error } = await supabase.from("feedback").insert({
    business_id: ctx.business.id,
    lead_id: lead.id,
    customer_id: lead.customer_id,
    token_hash: sha256(token),
    created_by: ctx.userId,
  });
  if (error) return { error: "Feedbackanfrage konnte nicht erstellt werden." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "feedback.requested", entityType: "lead", entityId: lead.id });
  revalidatePath(`/dashboard/anfragen/${lead.id}`);
  return { link: `${serverEnv.appUrl}/feedback/${token}` };
}
