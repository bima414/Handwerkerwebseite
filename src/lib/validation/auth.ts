import { z } from "@/lib/zod";
import { emailSchema, INDUSTRIES, passwordSchema, phoneSchema, requiredText, urlSchema } from "./common";

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Bitte Passwort eingeben.").max(72),
});

export const registerSchema = z.object({
  company_name: requiredText("Firmenname").min(2, "Mindestens 2 Zeichen."),
  full_name: requiredText("Ansprechpartner"),
  email: emailSchema,
  password: passwordSchema,
  phone: phoneSchema,
  industry: z.enum(Object.keys(INDUSTRIES) as [keyof typeof INDUSTRIES, ...(keyof typeof INDUSTRIES)[]], {
    message: "Bitte Branche wählen.",
  }),
  street: requiredText("Straße und Hausnummer"),
  postal_code: z.string().trim().regex(/^[0-9]{5}$/, "Bitte eine fünfstellige Postleitzahl angeben."),
  city: requiredText("Ort", 100),
  // Pflichtangabe: Das Chatwidget läuft nur auf dieser Domain, je Domain gibt es eine Testphase.
  website: urlSchema.refine((v) => Boolean(v && new URL(v).hostname.includes(".")), "Bitte die Webseite Ihres Betriebs angeben, z. B. www.elektro-muster.de."),
  terms: z.literal("on", { message: "Bitte AGB und Datenschutzhinweise akzeptieren." }),
});

export type RegisterInput = z.infer<typeof registerSchema>;

/** Einrichtung durch den Plattformbetreiber: Stammdaten wie bei der Registrierung, ohne Passwort und AGB-Haken. */
export const adminSetupSchema = registerSchema.omit({ password: true, terms: true }).extend({
  trial_without_card: z.enum(["on"]).optional(),
});

export type AdminSetupInput = z.infer<typeof adminSetupSchema>;
