import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

export type AdminAccess = "anonymous" | "not_admin" | "mfa_required" | "ok";

/**
 * Zugriffsprüfung für den Admin-Bereich, genutzt vom Proxy (Antwort 403) und vom Data Access Layer.
 * getClaims() prüft das JWT (Signatur bzw. Auth-Server); aal2 setzt Supabase Auth erst nach dem zweiten Faktor.
 */
export async function checkAdminAccess(supabase: SupabaseClient<Database>): Promise<AdminAccess> {
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return "anonymous";
  const { data: row } = await supabase.from("platform_admins").select("user_id").eq("user_id", claims.sub).maybeSingle();
  if (!row) return "not_admin";
  return claims.aal === "aal2" ? "ok" : "mfa_required";
}
