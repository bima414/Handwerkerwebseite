import { z } from "@/lib/zod";

/**
 * Betriebsseite: von der Plattform gehostete Seite unter /betrieb/<slug> für Betriebe ohne (gute) eigene Website.
 * Reine Funktionen und Schemas, nutzbar im Dashboard, auf der öffentlichen Seite und in Tests.
 */

export const PAGE_PATH_PREFIX = "/betrieb";

/** Muss zum Check in Migration 20261211000300_business_pages.sql passen. */
export const SLUG_RE = /^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$/;

/** Muss zum Check in Migration 20261211000300_business_pages.sql passen (nur Google-Domains, keine offene Weiterleitung). */
export const GOOGLE_PROFILE_URL_RE =
  /^https:\/\/(g\.page|maps\.app\.goo\.gl|goo\.gl\/maps|search\.google\.com|(www\.|maps\.)?google\.(com|de|at|ch|nl|be|lu|fr|it|es|pl|dk|co\.uk))\//;

const UMLAUTS: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };

/** "Elektro Müller & Söhne GmbH" → "elektro-mueller-soehne-gmbh" */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => UMLAUTS[c])
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

/** Vorschlag aus Firmenname und Ort, z. B. "elektro-mueller-rosenheim". */
export function suggestSlug(name: string, city: string | null): string {
  const base = slugify(name);
  const citySlug = city ? slugify(city) : "";
  const pick = citySlug && !base.includes(citySlug) ? slugify(`${name} ${city}`) : base;
  if (SLUG_RE.test(pick)) return pick;
  if (SLUG_RE.test(base)) return base;
  return `betrieb-${Math.random().toString(36).slice(2, 8)}`;
}

export function pagePath(slug: string) {
  return `${PAGE_PATH_PREFIX}/${slug}`;
}

/** Link für Google ("Termin vereinbaren") und andere Stellen: öffnet die Seite mit offenem Chatfenster. */
export function chatLink(appUrl: string, slug: string) {
  return `${appUrl}${pagePath(slug)}#chat`;
}

const optionalText = (max: number) => z.string().trim().max(max, `Maximal ${max} Zeichen.`).optional().transform((v) => v ?? "");

export const pageContentSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(SLUG_RE, "3 bis 60 Zeichen: Kleinbuchstaben, Ziffern und Bindestriche, nicht am Anfang oder Ende.")
    .refine((s) => !s.includes("--"), "Bitte keine doppelten Bindestriche."),
  headline: optionalText(150),
  about: optionalText(3000),
  show_opening_hours: z
    .string()
    .optional()
    .transform((v) => v === "on"),
  legal_name: optionalText(200),
  legal_representative: optionalText(300),
  register_entry: optionalText(200),
  vat_id: z
    .string()
    .trim()
    .toUpperCase()
    .transform((v) => v.replace(/\s/g, ""))
    .refine((v) => v === "" || /^DE[0-9]{9}$/.test(v), "Format: DE und 9 Ziffern, z. B. DE123456789."),
  chamber: optionalText(300),
  professional_title: optionalText(300),
  google_profile_url: z
    .string()
    .trim()
    .max(500, "Maximal 500 Zeichen.")
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(
      z
        .string()
        .regex(GOOGLE_PROFILE_URL_RE, "Bitte den Link zu Ihrem Eintrag in Google Maps einfügen (beginnt z. B. mit https://maps.app.goo.gl/).")
        .nullable(),
    ),
});

export type PageContent = z.infer<typeof pageContentSchema>;

type ImprintBusiness = {
  name: string;
  email: string | null;
  phone: string | null;
  street: string | null;
  postal_code: string | null;
  city: string | null;
};

/**
 * Was fehlt, damit die Seite veröffentlicht werden darf? Grundlage: § 5 DDG (Name, Anschrift, schnelle
 * elektronische Kontaktaufnahme inkl. E-Mail). Register, USt-IdNr., Kammer und Berufsbezeichnung hängen von
 * Rechtsform und Handwerk ab und werden deshalb nur angezeigt, wenn ausgefüllt. Kein Ersatz für eine
 * anwaltliche Prüfung.
 */
export function missingForPublish(page: Pick<PageContent, "legal_name">, business: ImprintBusiness): string[] {
  const missing: string[] = [];
  if (page.legal_name.trim().length < 2) missing.push("Firmierung für das Impressum");
  if (!business.street?.trim()) missing.push("Straße und Hausnummer (Einstellungen)");
  if (!business.postal_code?.trim() || !business.city?.trim()) missing.push("PLZ und Ort (Einstellungen)");
  if (!business.email?.trim()) missing.push("E-Mail (Einstellungen)");
  if (!business.phone?.trim()) missing.push("Telefon (Einstellungen)");
  return missing;
}

/** Nur https-Logos (Widget macht es genauso); alles andere wird nicht angezeigt. */
export function safeLogoUrl(url: string | null | undefined): string | null {
  return url && /^https:\/\//.test(url) ? url : null;
}

/** tel:-Link aus einer frei eingegebenen Nummer. */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/\(0\)/g, "").replace(/[^+0-9]/g, "")}`;
}
