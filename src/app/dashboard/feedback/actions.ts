"use server";

import { revalidatePath } from "next/cache";
import { requireBusiness, requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { randomToken, sha256 } from "@/lib/security";
import { serverEnv } from "@/lib/env";
import { logActivity } from "@/lib/audit";
import { canEmailFeedbackRequest, feedbackEmailContent, feedbackMailto, googleReviewUrlSchema } from "@/lib/reviews";
import { emailConfigured, sendEmail } from "@/lib/email/send";
import { createServiceClient } from "@/lib/supabase/service";
import { logError } from "@/lib/audit";
import { fieldErrorsFrom, formToObject, type FormState } from "@/lib/validation/common";
import { z } from "zod";

export type FeedbackLinkState = {
  link?: string;
  mailto?: string;
  consentMissing?: boolean;
  /** Adresse, an die die Bewertungsbitte über den Versanddienst gegangen ist. */
  emailedTo?: string;
  /** Versand war gewünscht, ist aber fehlgeschlagen. Der Link bleibt nutzbar. */
  emailError?: string;
  error?: string;
};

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
  const { data: created, error } = await supabase.from("feedback").insert({
    business_id: ctx.business.id,
    lead_id: lead.id,
    customer_id: lead.customer_id,
    token_hash: sha256(token),
    created_by: ctx.userId,
  }).select("id").single();
  if (error || !created) return { error: "Feedbackanfrage konnte nicht erstellt werden." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "feedback.requested", entityType: "lead", entityId: lead.id });
  revalidatePath(`/dashboard/anfragen/${lead.id}`);
  const link = `${serverEnv.appUrl}/feedback/${token}`;

  // E-Mail-Vorlage nur, wenn der Kunde in Bewertungsanfragen per E-Mail eingewilligt hat (BGH VI ZR 225/17).
  const { data: customer } = lead.customer_id
    ? await supabase.from("customers").select("email, feedback_consent_at").eq("id", lead.customer_id).eq("business_id", ctx.business.id).maybeSingle()
    : { data: null };
  if (canEmailFeedbackRequest(customer)) {
    const to = customer!.email!;
    if (formData.get("delivery") === "email" && emailConfigured()) {
      const sent = await sendFeedbackEmail({ businessId: ctx.business.id, feedbackId: created.id, to, businessName: ctx.business.name, replyTo: ctx.business.email, link });
      await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: sent.ok ? "feedback.emailed" : "feedback.email_failed", entityType: "lead", entityId: lead.id });
      return sent.ok ? { link, emailedTo: to } : { link, mailto: feedbackMailto({ to, businessName: ctx.business.name, link }), emailError: "Die E-Mail konnte nicht versendet werden. Bitte geben Sie den Link selbst weiter." };
    }
    return { link, mailto: feedbackMailto({ to, businessName: ctx.business.name, link }) };
  }
  return { link, consentMissing: true };
}

/**
 * Versendet die Bewertungsbitte über Scaleway und protokolliert den Versuch in email_outbox.
 * Der Inhalt (mit Einmal-Link) wird nicht gespeichert, daher gibt es hier keine spätere Wiederholung.
 */
async function sendFeedbackEmail(p: { businessId: string; feedbackId: string; to: string; businessName: string; replyTo: string | null; link: string }) {
  const db = createServiceClient();
  const { data: log } = await db
    .from("email_outbox")
    .insert({ business_id: p.businessId, kind: "feedback_request", feedback_id: p.feedbackId, status: "sending", attempts: 1, locked_at: new Date().toISOString() })
    .select("id")
    .single();
  const result = await sendEmail({
    to: { email: p.to },
    fromName: p.businessName,
    replyTo: p.replyTo ?? undefined,
    ...feedbackEmailContent({ businessName: p.businessName, link: p.link }),
  });
  if (log) {
    await db
      .from("email_outbox")
      .update(
        result.ok
          ? { status: "sent", sent_at: new Date().toISOString(), provider_message_id: result.messageId, locked_at: null }
          : { status: "failed", last_error: result.error, locked_at: null },
      )
      .eq("id", log.id);
  }
  if (!result.ok) await logError("email.feedback", result.error, { feedback_id: p.feedbackId }, p.businessId);
  return result;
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
