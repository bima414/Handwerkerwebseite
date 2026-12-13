import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

export type AdminAccess = "anonymous" | "not_admin" | "mfa_required" | "ok";

/**
 * Zugriffsprüfung für den Admin-Bereich, genutzt vom Proxy (Antwort 403) und vom Data Access Layer.
 * getClaims() prüft das JWT (Signatur bzw. Auth-Server); aal2 setzt Supabase Auth erst nach dem zweiten Faktor.
 */
/** Ist der Nutzer Plattform-Admin? (RLS: jeder sieht nur seine eigene Zeile in platform_admins) */
export async function isPlatformAdmin(supabase: SupabaseClient<Database>, userId: string): Promise<boolean> {
  const { data } = await supabase.from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle();
  return Boolean(data);
}

/**
 * Muss der Admin-Bereich den zweiten Faktor (aal2) verlangen?
 * Standard: ja. Nur außerhalb der Produktion (VERCEL_ENV ist nicht "production") lässt sich das mit
 * ADMIN_MFA_REQUIRED=false abschalten, z. B. auf Staging. In Produktion gilt MFA immer, auch wenn die Variable falsch gesetzt ist.
 * Vor dem Livegang muss die Variable entfernt werden (siehe ROADMAP.md).
 */
export function isAdminMfaRequired(env: Record<string, string | undefined> = process.env): boolean {
  if (env.VERCEL_ENV === "production") return true;
  return env.ADMIN_MFA_REQUIRED?.trim().toLowerCase() !== "false";
}

export async function checkAdminAccess(supabase: SupabaseClient<Database>): Promise<AdminAccess> {
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return "anonymous";
  if (!(await isPlatformAdmin(supabase, claims.sub))) return "not_admin";
  if (!isAdminMfaRequired()) return "ok";
  return claims.aal === "aal2" ? "ok" : "mfa_required";
}
