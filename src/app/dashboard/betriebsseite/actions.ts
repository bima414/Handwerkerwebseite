"use server";

import { revalidatePath } from "next/cache";
import { requireBusiness, requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { fieldErrorsFrom, formToObject, type FormState } from "@/lib/validation/common";
import { missingForPublish, pageContentSchema, pagePath } from "@/lib/business-page";
import { serverEnv } from "@/lib/env";
import { logActivity } from "@/lib/audit";

const PATH = "/dashboard/betriebsseite";
const privacyUrl = (slug: string) => `${serverEnv.appUrl}${pagePath(slug)}/datenschutz`;

/** Inhalte speichern (legt die Seite beim ersten Speichern an, unveröffentlicht). */
export async function savePage(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner", "admin"]);
  const parsed = pageContentSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const { data: existing } = await supabase.from("business_pages").select("published, slug").eq("business_id", ctx.business.id).maybeSingle();
  if (existing?.published && parsed.data.legal_name.trim().length < 2) {
    return { fieldErrors: { legal_name: "Für eine veröffentlichte Seite ist die Firmierung Pflicht." } };
  }
  const { error } = await supabase.from("business_pages").upsert({ business_id: ctx.business.id, ...parsed.data }, { onConflict: "business_id" });
  if (error?.code === "23505") return { fieldErrors: { slug: "Diese Adresse ist bereits vergeben. Bitte eine andere wählen." } };
  if (error) return { error: "Speichern fehlgeschlagen." };
  if (existing && existing.slug !== parsed.data.slug) {
    // Neue Adresse: automatisch gesetzten Datenschutz-Link im Chat mitziehen.
    await supabase
      .from("business_settings")
      .update({ privacy_policy_url: privacyUrl(parsed.data.slug) })
      .eq("business_id", ctx.business.id)
      .eq("privacy_policy_url", privacyUrl(existing.slug));
    revalidatePath(pagePath(existing.slug), "layout");
  }
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "page.saved", entityType: "business", entityId: ctx.business.id });
  revalidatePath(PATH);
  revalidatePath(pagePath(parsed.data.slug), "layout");
  return { ok: true, message: "Betriebsseite gespeichert." };
}

/** Veröffentlichen: Pflichtangaben fürs Impressum und Bestätigung des Betriebs. */
export async function publishPage(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner", "admin"]);
  if (formData.get("confirm") !== "on") {
    return { fieldErrors: { confirm: "Bitte bestätigen Sie, dass Sie Impressum und Datenschutzhinweise geprüft haben." } };
  }
  const supabase = await createClient();
  const [{ data: page }, { data: settings }] = await Promise.all([
    supabase.from("business_pages").select("slug, legal_name").eq("business_id", ctx.business.id).maybeSingle(),
    supabase.from("business_settings").select("privacy_policy_url").eq("business_id", ctx.business.id).single(),
  ]);
  if (!page) return { error: "Bitte speichern Sie die Seite zuerst." };
  const missing = missingForPublish(page, ctx.business);
  if (missing.length) return { error: `Es fehlen noch: ${missing.join(", ")}.` };
  const { error } = await supabase
    .from("business_pages")
    .update({ published: true, published_at: new Date().toISOString() })
    .eq("business_id", ctx.business.id);
  if (error) return { error: "Veröffentlichen fehlgeschlagen." };
  // Ohne eigene Datenschutzerklärung verlinkt das Chatfenster die Hinweise der Betriebsseite.
  if (settings && !settings.privacy_policy_url) {
    await supabase
      .from("business_settings")
      .update({ privacy_policy_url: privacyUrl(page.slug) })
      .eq("business_id", ctx.business.id);
  }
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "page.published", entityType: "business", entityId: ctx.business.id });
  revalidatePath(PATH);
  revalidatePath(pagePath(page.slug), "layout");
  return { ok: true, message: "Ihre Betriebsseite ist jetzt öffentlich erreichbar." };
}

export async function unpublishPage(): Promise<FormState> {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner", "admin"]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("business_pages")
    .update({ published: false })
    .eq("business_id", ctx.business.id)
    .select("slug")
    .maybeSingle();
  if (error) return { error: "Offline nehmen fehlgeschlagen." };
  if (data) {
    // Den beim Veröffentlichen automatisch gesetzten Datenschutz-Link wieder entfernen, sonst zeigt der Chat auf eine 404.
    await supabase
      .from("business_settings")
      .update({ privacy_policy_url: null })
      .eq("business_id", ctx.business.id)
      .eq("privacy_policy_url", privacyUrl(data.slug));
  }
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "page.unpublished", entityType: "business", entityId: ctx.business.id });
  revalidatePath(PATH);
  if (data) revalidatePath(pagePath(data.slug), "layout");
  return { ok: true, message: "Die Betriebsseite ist offline." };
}
