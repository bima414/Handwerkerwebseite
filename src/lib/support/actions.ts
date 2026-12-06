"use server";

import { revalidatePath } from "next/cache";
import { z } from "@/lib/zod";
import { getBusinessContext } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, formToObject, type FormState } from "@/lib/validation/common";
import { rateLimit } from "@/lib/security";

const ticketSchema = z.object({
  subject: z.string().trim().min(3, "Betreff (mind. 3 Zeichen)").max(200),
  body: z.string().trim().min(10, "Bitte beschreiben Sie Ihr Anliegen (mind. 10 Zeichen).").max(10_000),
});

/** Supportanfrage an das HandwerkAI-Team – funktioniert auch für gesperrte Betriebe. */
export async function createSupportTicket(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getBusinessContext();
  if (!ctx) return { error: "Bitte melden Sie sich an." };
  const parsed = ticketSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  if (!(await rateLimit(`support:${ctx.userId}`, 5, 3600))) return { error: "Zu viele Anfragen. Bitte später erneut versuchen." };
  const supabase = await createClient();
  const { error } = await supabase.from("support_tickets").insert({ business_id: ctx.business.id, created_by: ctx.userId, ...parsed.data });
  if (error) return { error: "Anfrage konnte nicht gesendet werden." };
  revalidatePath("/dashboard/einstellungen");
  return { ok: true, message: "Danke! Wir melden uns per E-Mail bei Ihnen." };
}
