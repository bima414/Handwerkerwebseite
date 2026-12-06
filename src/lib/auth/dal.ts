import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { needsCardForTrial, hasFeature, type Feature } from "@/lib/billing/features";
import { checkAdminAccess } from "@/lib/auth/admin-access";
import type { Tables } from "@/types/database";

export type Role = "owner" | "admin" | "staff";

export type BusinessContext = {
  userId: string;
  email: string;
  fullName: string;
  role: Role;
  business: Tables<"businesses">;
  subscription: (Tables<"subscriptions"> & { plan: Tables<"plans"> | null }) | null;
  can: (feature: Feature) => boolean;
};

/** Serverseitig validierter Nutzer (getUser prüft das JWT gegen Supabase Auth). */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

/** Lädt Betrieb, Rolle und Abonnement des angemeldeten Nutzers (oder null). */
async function loadBusinessContext(): Promise<BusinessContext | null> {
  const user = await getUser();
  if (!user) return null;
  const supabase = await createClient();

  const { data: membership } = await supabase
    .from("business_members")
    .select("role, business:businesses(*)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!membership?.business) return null;
  const business = membership.business as Tables<"businesses">;

  const [{ data: subscription }, { data: profile }] = await Promise.all([
    supabase.from("subscriptions").select("*, plan:plans(*)").eq("business_id", business.id).maybeSingle(),
    supabase.from("users").select("full_name").eq("id", user.id).maybeSingle(),
  ]);

  const sub = subscription as BusinessContext["subscription"];
  return {
    userId: user.id,
    email: user.email ?? "",
    fullName: profile?.full_name ?? "",
    role: membership.role as Role,
    business,
    subscription: sub,
    can: (feature: Feature) => hasFeature(sub, feature),
  };
}

export const getBusinessContext = cache(loadBusinessContext);

/**
 * Für alle Dashboard-Seiten: angemeldet, Betrieb vorhanden, nicht gesperrt, Onboarding abgeschlossen.
 */
export async function requireBusiness(options: { allowOnboarding?: boolean } = {}) {
  const user = await requireUser();
  let ctx = await getBusinessContext();
  if (!ctx) {
    // Registrierung mit E-Mail-Bestätigung: Betrieb wird beim ersten Login aus den Metadaten angelegt.
    const created = await createBusinessFromMetadata(user.user_metadata ?? {});
    if (!created) redirect("/registrieren?fehler=betrieb");
    ctx = await loadBusinessContext();
    if (!ctx) redirect("/registrieren?fehler=betrieb");
  }
  if (ctx.business.status === "suspended") redirect("/gesperrt");
  // Neue Betriebe warten auf die Freischaltung durch den Plattformbetreiber.
  if (ctx.business.status === "pending") redirect("/freischaltung");
  // Testphase beginnt erst mit hinterlegter Zahlungskarte (Schutz vor Mehrfachanmeldungen).
  if (needsCardForTrial(ctx.subscription)) redirect("/testphase-starten");
  if (!options.allowOnboarding && !ctx.business.onboarding_completed_at) redirect("/onboarding");
  return ctx;
}

type PendingBusiness = {
  company_name?: string;
  full_name?: string;
  industry?: string;
  phone?: string;
  street?: string;
  postal_code?: string;
  city?: string;
  website?: string;
};

export async function createBusinessFromMetadata(meta: Record<string, unknown>) {
  const p = meta as PendingBusiness;
  if (!p.company_name) return false;
  const supabase = await createClient();
  const user = await getUser();
  const { error } = await supabase.rpc("create_business", {
    p_name: p.company_name,
    p_contact_name: p.full_name ?? "",
    p_industry: p.industry ?? "elektro",
    p_phone: p.phone ?? "",
    p_email: user?.email ?? "",
    p_street: p.street ?? "",
    p_postal_code: p.postal_code ?? "",
    p_city: p.city ?? "",
    p_website: p.website ?? undefined,
  });
  return !error;
}

export function requireRole(ctx: BusinessContext, roles: Role[]) {
  if (!roles.includes(ctx.role)) {
    throw new Error("Keine Berechtigung für diese Aktion.");
  }
}

export const isPlatformAdmin = cache(async () => {
  const user = await getUser();
  if (!user) return false;
  const supabase = await createClient();
  const { data } = await supabase.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle();
  return Boolean(data);
});

/**
 * Admin-Bereich: Plattform-Admin UND zweiter Faktor (aal2). Prüfung bei jeder Anfrage.
 * Der Proxy antwortet vorher schon mit 403; diese Prüfung ist die zweite Linie (auch für Server Actions).
 */
export async function requireAdmin() {
  const user = await requireUser();
  const access = await checkAdminAccess(await createClient());
  if (access === "mfa_required") redirect("/mfa?next=/admin");
  if (access !== "ok") redirect("/dashboard");
  return user;
}
