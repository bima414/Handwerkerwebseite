import "server-only";
import { cache } from "react";
import { createServiceClient } from "@/lib/supabase/service";
import { hasFeature, isSubscriptionUsable, type SubscriptionLike } from "@/lib/billing/features";
import { parseOpeningHours, type OpeningHours } from "@/lib/scheduling/opening-hours";
import { SLUG_RE } from "@/lib/business-page";

/**
 * Lädt eine veröffentlichte Betriebsseite für die öffentliche Ansicht.
 *
 * SICHERHEIT: Einziger Zugriff ist die Datenbankfunktion page_resolve (nur service_role). Sie liefert nur
 * veröffentlichte Seiten aktiver Betriebe und nur die Spalten, die auf die Seite gehören, nie Kundendaten.
 * tests/unit/service-role-allowlist.test.ts stellt sicher, dass hier kein .from(...) auftaucht.
 */

export type PublicPage = {
  page: {
    slug: string;
    headline: string;
    about: string;
    show_opening_hours: boolean;
    legal_name: string;
    legal_representative: string;
    register_entry: string;
    vat_id: string;
    chamber: string;
    professional_title: string;
    google_profile_url: string | null;
    updated_at: string;
  };
  business: {
    public_id: string;
    name: string;
    industry: string;
    email: string | null;
    phone: string | null;
    street: string | null;
    postal_code: string | null;
    city: string | null;
    website: string | null;
    logo_url: string | null;
    brand_color: string;
  };
  settings: { service_area: string; display_phone: string | null; opening_hours: OpeningHours; widget_enabled: boolean; data_retention_days: number };
  services: { name: string; description: string; price_info: string | null }[];
  /** Chatfenster auf der Seite einblenden (Widget eingeschaltet und im Tarif enthalten). */
  chatAvailable: boolean;
};

type Raw = Omit<PublicPage, "chatAvailable" | "settings"> & {
  settings: Omit<PublicPage["settings"], "opening_hours"> & { opening_hours: unknown };
  subscription: SubscriptionLike | null;
};

/** null = Seite gibt es nicht, ist nicht veröffentlicht, Betrieb gesperrt oder Abo abgelaufen (alles 404). */
export const loadPublicPage = cache(async (slug: string): Promise<PublicPage | null> => {
  const normalized = slug.toLowerCase();
  if (!SLUG_RE.test(normalized)) return null;
  const { data, error } = await createServiceClient().rpc("page_resolve", { p_slug: normalized });
  if (error) throw new Error(`page_resolve: ${error.message}`);
  const raw = data as Raw | null;
  if (!raw || !isSubscriptionUsable(raw.subscription)) return null;
  const { subscription, settings, ...rest } = raw;
  return {
    ...rest,
    settings: { ...settings, opening_hours: parseOpeningHours(settings.opening_hours) },
    chatAvailable: settings.widget_enabled && hasFeature(subscription, "widget"),
  };
});
