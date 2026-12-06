"use server";

import { headers } from "next/headers";
import { z } from "@/lib/zod";
import { createServiceClient } from "@/lib/supabase/service";
import { clientIp, hashIp, rateLimit, sha256 } from "@/lib/security";
import type { FormState } from "@/lib/validation/common";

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
  return { ok: true, message: "Vielen Dank für Ihre Rückmeldung!" };
}
