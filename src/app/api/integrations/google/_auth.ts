import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getBusinessContext } from "@/lib/auth/dal";

export const COOKIE = "hwai_google_oauth";
export const COOKIE_PATH = "/api/integrations/google";

/**
 * Nur Inhaber und Administratoren eines aktiven Betriebs mit Terminassistent dürfen den Kalender verbinden.
 * API-Routen laufen nicht durch den Proxy, deshalb wird die Sitzung hier zusätzlich bei Supabase Auth geprüft.
 */
export async function calendarManager() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const ctx = await getBusinessContext();
  if (!ctx || ctx.userId !== data.user.id) return null;
  if (ctx.business.status === "suspended") return null;
  if (ctx.role !== "owner" && ctx.role !== "admin") return null;
  if (!ctx.can("appointments")) return null;
  return ctx;
}
