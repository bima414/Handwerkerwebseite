import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { serverEnv } from "@/lib/env";

/**
 * Client für Aktionen, die einen E-Mail-Link auslösen (Registrierung, Passwort vergessen).
 * Er nutzt das Implicit-Verfahren statt PKCE: Der Link trägt die Sitzung selbst und braucht
 * keinen Cookie aus dem Browser, in dem angefordert wurde. So funktioniert er auch, wenn die
 * Mail auf einem anderen Gerät geöffnet wird, ohne dass die Supabase-Vorlagen geändert werden.
 * Der Link landet auf /auth/link, das die Sitzung aus dem URL-Fragment übernimmt.
 * Speichert selbst keine Sitzung.
 */
export function createLinkClient() {
  return createSupabaseClient<Database>(serverEnv.supabaseUrl, serverEnv.supabaseAnonKey, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
