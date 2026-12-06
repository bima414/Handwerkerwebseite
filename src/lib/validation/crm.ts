import { z } from "@/lib/zod";
import { LEAD_STATUSES } from "@/lib/format";
import { optionalEmail, optionalPhone, requiredText, trimmed } from "./common";
import { euroInputToCents } from "@/lib/reviews";

export const leadCreateSchema = z.object({
  customer_name: requiredText("Name"),
  phone: optionalPhone,
  email: optionalEmail,
  concern: requiredText("Anliegen", 5000),
  preferred_time: trimmed(500).optional(),
  source: z.enum(["manual", "phone", "email", "whatsapp"]).default("manual"),
});

export const leadUpdateSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(LEAD_STATUSES as [string, ...string[]]),
  assigned_to: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(z.string().uuid().nullable()),
  // Auftragswert netto in Euro, wenn die Rechnung nicht in HandwerkAI geschrieben wird
  won_value: euroInputToCents,
});

export const customerSchema = z.object({
  name: requiredText("Name"),
  email: optionalEmail,
  phone: optionalPhone,
  street: trimmed(200).optional(),
  postal_code: z
    .string()
    .trim()
    .regex(/^[0-9]{0,5}$/, "Ungültige Postleitzahl")
    .optional(),
  city: trimmed(100).optional(),
  notes: trimmed(10000).default(""),
  // Einwilligung in Bewertungsanfragen per E-Mail; leer = keine Einwilligung
  feedback_consent_source: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(z.enum(["in_person", "written", "phone", "email", "widget"]).nullable()),
});
