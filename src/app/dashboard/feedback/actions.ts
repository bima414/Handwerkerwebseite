"use server";

import { revalidatePath } from "next/cache";
import { requireBusiness, requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { randomToken, sha256 } from "@/lib/security";
import { serverEnv } from "@/lib/env";
import { logActivity } from "@/lib/audit";
import { canEmailFeedbackRequest, feedbackMailto, googleReviewUrlSchema } from "@/lib/reviews";
import { fieldErrorsFrom, formToObject, type FormState } from "@/lib/validation/common";
import { z } from "@/lib/zod";

export type FeedbackLinkState = { link?: string; mailto?: string; consentMissing?: boolean; error?: string };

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
  const link = `${serverEnv.appUrl}/feedback/${token}`;

  // E-Mail-Vorlage nur, wenn der Kunde in Bewertungsanfragen per E-Mail eingewilligt hat (BGH VI ZR 225/17).
  const { data: customer } = lead.customer_id
    ? await supabase.from("customers").select("email, feedback_consent_at").eq("id", lead.customer_id).eq("business_id", ctx.business.id).maybeSingle()
    : { data: null };
  if (canEmailFeedbackRequest(customer)) {
    return { link, mailto: feedbackMailto({ to: customer!.email!, businessName: ctx.business.name, link }) };
  }
  return { link, consentMissing: true };
}

/** Bewertungslink aus dem Google-Unternehmensprofil speichern (nur Inhaber/Administratoren). */
export async function saveGoogleReviewUrl(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner", "admin"]);
  const parsed = z.object({ google_review_url: googleReviewUrlSchema }).safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase
    .from("business_settings")
    .update({ google_review_url: parsed.data.google_review_url })
    .eq("business_id", ctx.business.id);
  if (error) return { error: "Speichern fehlgeschlagen." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "settings.google_review_url", entityType: "business", entityId: ctx.business.id });
  revalidatePath("/dashboard/feedback");
  return { ok: true, message: parsed.data.google_review_url ? "Google-Bewertungslink gespeichert." : "Google-Bewertungslink entfernt." };
}
