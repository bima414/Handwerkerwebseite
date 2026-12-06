import { z } from "@/lib/zod";

export const publicIdSchema = z.string().regex(/^hw_[a-f0-9]{24}$/);
export const uuidSchema = z.string().uuid();

export const startSchema = z.object({
  business: publicIdSchema,
  consent: z.literal(true),
  // Honeypot – muss leer sein
  website: z.string().max(0).optional(),
});

export const messageSchema = z.object({
  business: publicIdSchema,
  conversation: uuidSchema,
  content: z.string().trim().min(1).max(2000),
});

export const contactSchema = z
  .object({
    business: publicIdSchema,
    conversation: uuidSchema,
    name: z.string().trim().min(2, "Bitte Ihren Namen angeben.").max(100),
    phone: z.string().trim().max(30).regex(/^[+0-9 ()/\-]*$/, "Ungültige Telefonnummer.").optional().default(""),
    email: z.string().trim().toLowerCase().max(320).optional().default(""),
    concern: z.string().trim().min(3, "Bitte Ihr Anliegen kurz beschreiben.").max(2000),
    city: z.string().trim().max(100).optional().default(""),
    // Freiwillig, standardmäßig nein: Einwilligung in eine Bewertungsanfrage per E-Mail nach dem Auftrag
    feedback_consent: z.boolean().optional().default(false),
  })
  .refine((v) => v.phone.replace(/\D/g, "").length >= 6 || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email), {
    message: "Bitte Telefonnummer oder E-Mail-Adresse angeben.",
    path: ["phone"],
  })
  .refine((v) => !v.email || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email), {
    message: "Ungültige E-Mail-Adresse.",
    path: ["email"],
  });

export const appointmentSchema = z.object({
  business: publicIdSchema,
  conversation: uuidSchema,
  start: z.string().datetime(),
  service: uuidSchema.optional(),
});
