import { z } from "@/lib/zod";

/**
 * Google-Bewertungslink des Betriebs.
 * Muss mit dem Check in der Migration 20261205000210 übereinstimmen: nur https und nur Google-Domains,
 * damit der öffentliche Feedback-Link nicht als offene Weiterleitung missbraucht werden kann.
 */
export const GOOGLE_REVIEW_URL_RE =
  /^https:\/\/(g\.page|maps\.app\.goo\.gl|search\.google\.com|(www\.|maps\.)?google\.(com|de|at|ch|nl|be|lu|fr|it|es|pl|dk|co\.uk))\//;

export const googleReviewUrlSchema = z
  .string()
  .trim()
  .max(500, "Maximal 500 Zeichen.")
  .optional()
  .transform((v) => (v ? v : null))
  .pipe(
    z
      .string()
      .regex(GOOGLE_REVIEW_URL_RE, "Bitte den Bewertungslink aus Ihrem Google-Unternehmensprofil einfügen (beginnt mit https://g.page/ oder https://search.google.com/).")
      .nullable(),
  );

export const CONSENT_SOURCES = {
  in_person: "Persönlich",
  written: "Schriftlich (z. B. Auftragsformular)",
  phone: "Telefonisch",
  email: "Per E-Mail",
  widget: "Im Chatfenster",
} as const;
export type ConsentSource = keyof typeof CONSENT_SOURCES;

/**
 * Darf der Betrieb diesen Kunden per E-Mail um eine Bewertung bitten?
 * Nur mit dokumentierter Einwilligung (BGH, Urteil vom 10.07.2018, VI ZR 225/17).
 */
export function canEmailFeedbackRequest(customer: { email: string | null; feedback_consent_at: string | null } | null | undefined) {
  return Boolean(customer?.email && customer.feedback_consent_at);
}

/** Text der Bewertungsbitte. Gleicher Text für alle Kunden, keine Anreize. */
export function feedbackEmailContent({ businessName, link }: { businessName: string; link: string }) {
  const subject = `Ihre Meinung zu unserem Auftrag (${businessName})`;
  const text = [
    "Guten Tag,",
    "",
    "vielen Dank für Ihren Auftrag. Wir würden uns über Ihre ehrliche Rückmeldung freuen, egal ob positiv oder kritisch:",
    link,
    "",
    "Sie können dieser Art von Nachricht jederzeit widersprechen, eine kurze Antwort auf diese E-Mail genügt.",
    "",
    "Mit freundlichen Grüßen",
    businessName,
  ].join("\n");
  return { subject, text };
}

/** Vorbefüllte E-Mail für das eigene Mailprogramm des Betriebs (wenn kein Versanddienst eingerichtet ist). */
export function feedbackMailto({ to, businessName, link }: { to: string; businessName: string; link: string }) {
  const { subject, text } = feedbackEmailContent({ businessName, link });
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
}

/** Eingabe "1.290,50" oder "1290.50" in Cent; leer = null. */
export const euroInputToCents = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? Number(v.replace(/\s|€/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) : null))
  .pipe(z.number({ message: "Bitte einen Betrag in Euro angeben." }).min(0, "Betrag ≥ 0").max(1_000_000_000).nullable())
  .transform((v) => (v === null ? null : Math.round(v * 100)));
