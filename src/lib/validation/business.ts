import { z } from "@/lib/zod";
import { openingHoursSchema } from "@/lib/scheduling/opening-hours";
import { optionalPhone, trimmed } from "./common";

export const serviceInputSchema = z.object({
  name: z.string().trim().min(2, "Name der Leistung (mind. 2 Zeichen)").max(200),
  description: trimmed(4000).default(""),
  price_info: trimmed(500)
    .optional()
    .transform((v) => (v ? v : null)),
  duration_minutes: z.coerce
    .number()
    .int()
    .min(15, "Mindestens 15 Minuten")
    .max(600, "Höchstens 600 Minuten")
    .optional()
    .nullable(),
});

export const faqInputSchema = z.object({
  question: z.string().trim().min(3, "Frage zu kurz").max(300),
  answer: z.string().trim().min(2, "Antwort fehlt").max(4000),
});

export const onboardingSchema = z.object({
  assistant_name: z.string().trim().min(2).max(80),
  greeting: z.string().trim().min(2).max(500),
  services: z.array(serviceInputSchema).min(1, "Bitte mindestens eine Leistung angeben.").max(50),
  service_area: z.string().trim().min(2, "Bitte Ihr Einsatzgebiet angeben.").max(2000),
  opening_hours: openingHoursSchema,
  display_phone: optionalPhone,
  excluded_services: trimmed(4000),
  faqs: z.array(faqInputSchema).max(30),
  escalation_rules: trimmed(4000),
  emergency_info: trimmed(2000),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;
