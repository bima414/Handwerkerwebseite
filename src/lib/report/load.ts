import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { parseOpeningHours } from "@/lib/scheduling/opening-hours";
import { buildMonthlyReport, monthRange, type MonthKey, type MonthlyReport } from "./monthly";

/**
 * Lädt die Zahlen eines Monats und rechnet den Bericht. Mit dem Client des angemeldeten Nutzers
 * greift RLS (nur der eigene Betrieb). Es werden nur Zeitpunkte, Quellen und Ergebnisse gelesen,
 * keine Namen, Anliegen oder Nachrichten.
 */
export async function loadMonthlyReport(
  supabase: SupabaseClient<Database>,
  businessId: string,
  month: MonthKey,
): Promise<MonthlyReport | null> {
  const { data: settings } = await supabase
    .from("business_settings")
    .select("opening_hours, holiday_state, timezone")
    .eq("business_id", businessId)
    .maybeSingle();
  if (!settings) return null;
  const timezone = settings.timezone || "Europe/Berlin";
  const { from, to } = monthRange(month, timezone);
  const range = { p_business_id: businessId, p_from: from.toISOString(), p_to: to.toISOString() };

  const [conversations, leads, timeOff] = await Promise.all([
    supabase.rpc("conversation_activity", range),
    supabase.rpc("lead_outcomes", range),
    supabase
      .from("time_off")
      .select("starts_at, ends_at")
      .eq("business_id", businessId)
      .lt("starts_at", to.toISOString())
      .gt("ends_at", from.toISOString()),
  ]);
  if (conversations.error || leads.error) return null;

  return buildMonthlyReport({
    month,
    working: {
      openingHours: parseOpeningHours(settings.opening_hours),
      holidayState: settings.holiday_state,
      timezone,
      timeOff: timeOff.data ?? [],
    },
    conversations: conversations.data ?? [],
    leads: leads.data ?? [],
  });
}
