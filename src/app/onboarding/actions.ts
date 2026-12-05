"use server";

import { redirect } from "next/navigation";
import { requireBusiness, requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { onboardingSchema } from "@/lib/validation/business";
import { fieldErrorsFrom, type FormState } from "@/lib/validation/common";
import { logActivity } from "@/lib/audit";

export async function completeOnboarding(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness({ allowOnboarding: true });
  requireRole(ctx, ["owner", "admin"]);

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
  const supabase = await createClient();
  const businessId = ctx.business.id;

  const { error: settingsError } = await supabase
    .from("business_settings")
    .update({
      assistant_name: d.assistant_name,
      greeting: d.greeting,
      service_area: d.service_area,
      opening_hours: d.opening_hours,
      display_phone: d.display_phone ?? ctx.business.phone,
      excluded_services: d.excluded_services,
      escalation_rules: d.escalation_rules,
      emergency_info: d.emergency_info,
    })
    .eq("business_id", businessId);
  if (settingsError) return { error: "Einstellungen konnten nicht gespeichert werden." };

  // Onboarding kann wiederholt werden – vorhandene Onboarding-Daten werden ersetzt, nicht dupliziert.
  if (!ctx.business.onboarding_completed_at) {
    await supabase.from("services").delete().eq("business_id", businessId);
    await supabase.from("knowledge_documents").delete().eq("business_id", businessId).eq("kind", "faq");
  }

  const { error: servicesError } = await supabase.from("services").insert(
    d.services.map((s) => ({
      business_id: businessId,
      name: s.name,
      description: s.description,
      price_info: s.price_info,
      duration_minutes: s.duration_minutes ?? null,
    })),
  );
  if (servicesError) return { error: "Leistungen konnten nicht gespeichert werden." };

  if (d.faqs.length) {
    const { error: faqError } = await supabase.from("knowledge_documents").insert(
      d.faqs.map((f) => ({
        business_id: businessId,
        kind: "faq",
        title: f.question,
        content: f.answer,
        created_by: ctx.userId,
      })),
    );
    if (faqError) return { error: "Häufige Fragen konnten nicht gespeichert werden." };
  }

  const { error: bizError } = await supabase
    .from("businesses")
    .update({ onboarding_completed_at: new Date().toISOString() })
    .eq("id", businessId);
  if (bizError) return { error: "Onboarding konnte nicht abgeschlossen werden." };

  await logActivity(supabase, { businessId, actorId: ctx.userId, action: "onboarding.completed", entityType: "business", entityId: businessId });
  redirect("/dashboard?willkommen=1");
}
