import { z } from "@/lib/zod";

export const trimmed = (max: number) => z.string().trim().max(max, `Maximal ${max} Zeichen.`);
export const requiredText = (label: string, max = 200) =>
  z.string().trim().min(1, `${label} ist erforderlich.`).max(max, `Maximal ${max} Zeichen.`);

export const phoneSchema = z
  .string()
  .trim()
  .min(5, "Bitte eine gültige Telefonnummer angeben.")
  .max(50)
  .regex(/^[+0-9 ()/\-]+$/, "Bitte nur Ziffern, Leerzeichen und + ( ) / - verwenden.");

export const optionalPhone = z
  .string()
  .trim()
  .max(50)
  .regex(/^[+0-9 ()/\-]*$/, "Bitte nur Ziffern, Leerzeichen und + ( ) / - verwenden.")
  .optional()
  .transform((v) => (v ? v : undefined));

export const emailSchema = z.string().trim().toLowerCase().email("Bitte eine gültige E-Mail-Adresse angeben.").max(320);

export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(320)
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(z.string().email("Bitte eine gültige E-Mail-Adresse angeben.").optional());

export const passwordSchema = z
  .string()
  .min(10, "Das Passwort muss mindestens 10 Zeichen lang sein.")
  .max(72, "Maximal 72 Zeichen.")
  .regex(/[A-Za-z]/, "Das Passwort muss Buchstaben enthalten.")
  .regex(/[0-9]/, "Das Passwort muss mindestens eine Ziffer enthalten.");

export const urlSchema = z
  .string()
  .trim()
  .max(300)
  .optional()
  .transform((v) => {
    if (!v) return undefined;
    return /^https?:\/\//i.test(v) ? v : `https://${v}`;
  })
  .pipe(z.string().url("Bitte eine gültige Webadresse angeben.").optional());

export const INDUSTRIES = {
  elektro: "Elektro / Elektrotechnik",
  sanitaer_heizung: "Sanitär, Heizung, Klima",
  maler: "Maler & Lackierer",
  tischler: "Tischler / Schreiner",
  dachdecker: "Dachdecker",
  sonstiges: "Sonstiges Handwerk",
} as const;

export type FormState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
};

export function fieldErrorsFrom(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export function formToObject(formData: FormData): Record<string, string> {
  const obj: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (typeof v === "string" && !k.startsWith("$ACTION")) obj[k] = v;
  }
  return obj;
}
