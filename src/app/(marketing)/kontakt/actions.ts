"use server";

import { headers } from "next/headers";
import { z } from "@/lib/zod";
import { createServiceClient } from "@/lib/supabase/service";
import { clientIp, hashIp, rateLimit } from "@/lib/security";
import { emailSchema, fieldErrorsFrom, formToObject, optionalPhone, type FormState } from "@/lib/validation/common";
import { logError } from "@/lib/audit";

const contactSchema = z.object({
  name: z.string().trim().min(2, "Bitte Ihren Namen angeben.").max(120),
  company: z.string().trim().max(200).default(""),
  email: emailSchema,
  phone: optionalPhone,
  topic: z.enum(["allgemein", "demo", "premium", "datenschutz"]).default("allgemein"),
  message: z.string().trim().min(10, "Bitte schreiben Sie uns kurz Ihr Anliegen (mind. 10 Zeichen).").max(5000),
  consent: z.literal("on", { message: "Bitte stimmen Sie der Verarbeitung Ihrer Angaben zu." }),
});

export async function submitContact(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = formToObject(formData);
  if (raw.company_fax) return { ok: true, message: "Vielen Dank für Ihre Nachricht." };
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const ip = hashIp(clientIp(await headers()));
  if (!(await rateLimit(`contact:${ip}`, 5, 3600))) return { error: "Zu viele Anfragen. Bitte versuchen Sie es später erneut." };
  const { name, company, email, phone, topic, message } = parsed.data;
  const data = { name, company, email, phone, topic, message };
  const { error } = await createServiceClient()
    .from("contact_requests")
    .insert({ ...data, phone: data.phone ?? null, consent_given_at: new Date().toISOString() });
  if (error) {
    await logError("contact.submit", error.message);
    return { error: "Ihre Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es später erneut." };
  }
  return { ok: true, message: "Vielen Dank! Wir melden uns so bald wie möglich per E-Mail bei Ihnen." };
}
