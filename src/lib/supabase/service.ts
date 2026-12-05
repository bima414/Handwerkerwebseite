import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { serverEnv } from "@/lib/env";

let cached: SupabaseClient<Database> | null = null;

/**
 * Service-Role-Client: UMGEHT Row Level Security.
 * Nur verwenden für: öffentliche Widget-/Feedback-API (immer mit explizitem business_id-Filter),
 * Stripe-Webhooks, Cron-Jobs und den Admin-Bereich nach Admin-Prüfung.
 */
export function createServiceClient(): SupabaseClient<Database> {
  if (!cached) {
    cached = createClient<Database>(serverEnv.supabaseUrl, serverEnv.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cached;
}
