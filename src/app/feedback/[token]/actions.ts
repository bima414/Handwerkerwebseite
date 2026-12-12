"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod";
import { createServiceClient } from "@/lib/supabase/service";
import { clientIp, hashIp, rateLimit, sha256 } from "@/lib/security";
import type { FormState } from "@/lib/validation/common";
import { GOOGLE_REVIEW_URL_RE } from "@/lib/reviews";
import { scheduleNotificationDelivery } from "@/lib/notify";

const schema = z.object({
  token: z.string().min(20).max(200),
  rating: z.coerce.number().int().min(1, "Bitte eine Bewertung wählen.").max(5),
  comment: z.string().trim().max(4000).optional(),
  suggestion: z.string().trim().max(4000).optional(),
});

/** Öffentliche Abgabe einer Bewertung über den Einmal-Link. Keine Anreize, keine Filterung. */
export async function submitFeedback(_prev: FormState, formData: FormData): Promise<FormState> {
  const ip = hashIp(clientIp(await headers()));
  if (!(await rateLimit(`feedback:${ip}`, 10, 3600))) return { error: "Zu viele Versuche. Bitte später erneut versuchen." };
  const parsed = schema.safeParse({
    token: formData.get("token"),
    rating: formData.get("rating") ?? 0,
    comment: formData.get("comment") ?? undefined,
    suggestion: formData.get("suggestion") ?? undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };

  const db = createServiceClient();
  const { data, error } = await db
    .from("feedback")
    .update({
      rating: parsed.data.rating,
      comment: parsed.data.comment || null,
      suggestion: parsed.data.suggestion || null,
      submitted_at: new Date().toISOString(),
    })
    .eq("token_hash", sha256(parsed.data.token))
    .is("submitted_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: "Dieser Link ist ungültig, abgelaufen oder wurde bereits verwendet." };
  // Negative Bewertungen erzeugen per Trigger eine Benachrichtigung samt E-Mail an den Betrieb.
  if (parsed.data.rating <= 2) scheduleNotificationDelivery();
  return { ok: true, message: "Vielen Dank für Ihre Rückmeldung!" };
}

/**
 * Weiter zu Google. Für jeden Kunden gleich, unabhängig von der abgegebenen Sternezahl
 * (Google-Richtlinien verbieten das Vorfiltern positiver Bewertungen, ebenso § 5 UWG).
 * Erfasst nur den ersten Klick, damit der Betrieb sieht, wie viele Kunden den Weg zu Google gehen.
 */
export async function openGoogleReview(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) redirect("/");
  const ip = hashIp(clientIp(await headers()));
  const allowed = await rateLimit(`feedback-google:${ip}`, 30, 3600);

  const db = createServiceClient();
  const { data } = await db
    .from("feedback")
    .select("id, business_id, expires_at, google_redirect_at, business:businesses(status)")
    .eq("token_hash", sha256(token))
    .maybeSingle();
  const business = data?.business as { status: string } | null;
  if (!data || business?.status !== "active" || new Date(data.expires_at) <= new Date()) redirect(`/feedback/${token}`);

  const { data: settings } = await db.from("business_settings").select("google_review_url").eq("business_id", data.business_id).single();
  const url = settings?.google_review_url;
  if (!url || !GOOGLE_REVIEW_URL_RE.test(url)) redirect(`/feedback/${token}`);

  if (allowed && !data.google_redirect_at) {
    await db.from("feedback").update({ google_redirect_at: new Date().toISOString() }).eq("id", data.id).is("google_redirect_at", null);
  }
  redirect(url);
}
