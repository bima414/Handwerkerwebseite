"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod";
import { requireAdmin } from "@/lib/auth/dal";
import { createServiceClient } from "@/lib/supabase/service";
import { logError, logSystemActivity } from "@/lib/audit";
import { serverEnv } from "@/lib/env";
import { hashInviteToken, newInviteToken } from "@/lib/auth/invite";
import { buildDemoData } from "@/lib/demo/data";
import { adminSetupSchema } from "@/lib/validation/auth";
import { onboardingSchema } from "@/lib/validation/business";
import { fieldErrorsFrom, formToObject, type FormState } from "@/lib/validation/common";

type InviteState = FormState & { link?: string; expiresAt?: string };

// Einrichtung eines Betriebs durch den Plattformbetreiber ("wir richten das für Sie ein").
// Jede Aktion prüft Admin-Rolle und zweiten Faktor (requireAdmin) und läuft mit Service-Role.
// Geschrieben werden nur Stammdaten, Leistungen und Einstellungen. Gesprächs- und Kundendaten liest hier nichts.

const uuid = z.string().uuid();

/** Schritt 1: Inhaber-Konto (ohne Passwort) und freigeschalteten Betrieb anlegen. */
export async function createBusinessForCustomer(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = adminSetupSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const d = parsed.data;
  const db = createServiceClient();

  // Konto ohne Passwort; der Inhaber setzt es über den Einladungslink selbst.
  const { data: created, error: userError } = await db.auth.admin.createUser({
    email: d.email,
    email_confirm: true,
    user_metadata: { full_name: d.full_name, phone: d.phone },
  });
  if (userError || !created.user) {
    if (userError?.code === "email_exists" || userError?.status === 422) {
      return { fieldErrors: { email: "Für diese E-Mail-Adresse gibt es schon ein Konto." } };
    }
    await logError("admin.setup_create_user", userError, {});
    return { error: "Das Konto konnte nicht angelegt werden." };
  }

  const { data: businessId, error } = await db.rpc("admin_create_business", {
    p_admin: admin.id,
    p_owner: created.user.id,
    p_name: d.company_name,
    p_contact_name: d.full_name,
    p_industry: d.industry,
    p_phone: d.phone,
    p_email: d.email,
    p_street: d.street,
    p_postal_code: d.postal_code,
    p_city: d.city,
    p_website: d.website ?? "",
    p_trial_without_card: d.trial_without_card === "on",
  });
  if (error || !businessId) {
    // Kein halbes Konto zurücklassen.
    await db.auth.admin.deleteUser(created.user.id);
    await logError("admin.setup_create_business", error, {});
    return { error: "Der Betrieb konnte nicht angelegt werden. Ist die Webseite gültig?" };
  }
  revalidatePath("/admin/betriebe");
  redirect(`/admin/betriebe/${businessId}/einrichten`);
}

/** Schritt 2: KI-Mitarbeiter einrichten (gleiche Angaben wie im Onboarding des Betriebs). */
export async function completeOnboardingForCustomer(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const businessId = uuid.safeParse(formData.get("business_id"));
  if (!businessId.success) return { error: "Ungültiger Betrieb." };
  const id = businessId.data;

  let payload: unknown;
  try {
    payload = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { error: "Ungültige Eingabe." };
  }
  const parsed = onboardingSchema.safeParse(payload);
  if (!parsed.success) {
    return { error: "Bitte prüfen Sie die markierten Angaben.", fieldErrors: fieldErrorsFrom(parsed.error) };
  }
  const d = parsed.data;
  const db = createServiceClient();

  const { data: biz } = await db.from("businesses").select("id, phone, onboarding_completed_at").eq("id", id).maybeSingle();
  if (!biz) return { error: "Betrieb nicht gefunden." };
  if (biz.onboarding_completed_at) return { error: "Der KI-Mitarbeiter ist schon eingerichtet. Änderungen macht der Betrieb im Dashboard." };

  const { error: settingsError } = await db
    .from("business_settings")
    .update({
      assistant_name: d.assistant_name,
      greeting: d.greeting,
      service_area: d.service_area,
      opening_hours: d.opening_hours,
      display_phone: d.display_phone ?? biz.phone,
      excluded_services: d.excluded_services,
      escalation_rules: d.escalation_rules,
      emergency_info: d.emergency_info,
    })
    .eq("business_id", id);
  if (settingsError) return { error: "Einstellungen konnten nicht gespeichert werden." };

  // Wiederholter Versuch nach einem Fehler: keine doppelten Einträge.
  await db.from("services").delete().eq("business_id", id);
  await db.from("knowledge_documents").delete().eq("business_id", id).eq("kind", "faq");

  const { error: servicesError } = await db.from("services").insert(
    d.services.map((s) => ({
      business_id: id,
      name: s.name,
      description: s.description,
      price_info: s.price_info,
      duration_minutes: s.duration_minutes ?? null,
    })),
  );
  if (servicesError) return { error: "Leistungen konnten nicht gespeichert werden." };

  if (d.faqs.length) {
    const { error: faqError } = await db.from("knowledge_documents").insert(
      d.faqs.map((f) => ({ business_id: id, kind: "faq", title: f.question, content: f.answer })),
    );
    if (faqError) return { error: "Häufige Fragen konnten nicht gespeichert werden." };
  }

  const { error: bizError } = await db.from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", id);
  if (bizError) return { error: "Einrichtung konnte nicht abgeschlossen werden." };

  await logSystemActivity({ businessId: id, actorId: admin.id, actorType: "admin", action: "admin.onboarding_completed_for_customer", entityType: "business", entityId: id });
  revalidatePath(`/admin/betriebe/${id}`);
  redirect(`/admin/betriebe/${id}?eingerichtet=1#einrichtung`);
}

/** Schritt 3: Einladungslink für den Inhaber (7 Tage gültig, einmalig, ein neuer Link macht den alten ungültig). */
export async function createOwnerInvite(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("business_id"));
  if (!id.success) return { error: "Ungültiger Betrieb." };
  const token = newInviteToken();
  const { data: expiresAt, error } = await createServiceClient().rpc("create_owner_invite", {
    p_business_id: id.data,
    p_token_hash: hashInviteToken(token),
    p_admin: admin.id,
  });
  if (error || !expiresAt) return { error: "Der Link konnte nicht erstellt werden." };
  revalidatePath(`/admin/betriebe/${id.data}`);
  return { ok: true, link: `${serverEnv.appUrl}/einladung/${token}`, expiresAt };
}

/** Musterbetrieb für Vorführungen: eigenes Konto ohne Passwort, erfundene Daten, Vorführmodus zunächst aus. */
export async function createDemoBusiness(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const email = z.string().trim().toLowerCase().email("Bitte eine gültige E-Mail-Adresse eingeben.").max(320).safeParse(formData.get("email"));
  if (!email.success) return { fieldErrors: { email: email.error.issues[0].message } };
  const db = createServiceClient();
  const { data: created, error: userError } = await db.auth.admin.createUser({ email: email.data, email_confirm: true, user_metadata: { full_name: "Max Muster" } });
  if (userError || !created.user) {
    if (userError?.code === "email_exists" || userError?.status === 422) {
      return { fieldErrors: { email: "Für diese E-Mail-Adresse gibt es schon ein Konto." } };
    }
    await logError("admin.demo_create_user", userError, {});
    return { error: "Das Konto konnte nicht angelegt werden." };
  }
  const { data: businessId, error } = await db.rpc("admin_create_demo_business", { p_admin: admin.id, p_owner: created.user.id });
  if (error || !businessId) {
    await db.auth.admin.deleteUser(created.user.id);
    await logError("admin.demo_create_business", error, {});
    return { error: "Der Musterbetrieb konnte nicht angelegt werden." };
  }
  const { error: seedError } = await db.rpc("reset_demo_business", { p_business_id: businessId, p_data: buildDemoData() });
  // Der Betrieb steht trotzdem; die Daten lassen sich im Dashboard mit "Beispieldaten auffrischen" nachholen.
  if (seedError) await logError("admin.demo_seed", seedError, {}, businessId);
  revalidatePath("/admin/betriebe");
  redirect(`/admin/betriebe/${businessId}#einrichtung`);
}
