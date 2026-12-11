"use server";

import { revalidatePath } from "next/cache";
import { z } from "@/lib/zod";
import { requireBusiness, requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { serviceInputSchema } from "@/lib/validation/business";
import { fieldErrorsFrom, formToObject, optionalPhone, trimmed, type FormState } from "@/lib/validation/common";
import { logActivity } from "@/lib/audit";
import { generateAssistantReply } from "@/lib/ai/assistant";
import { getProvider } from "@/lib/ai/provider";
import { formatOpeningHours, parseOpeningHours } from "@/lib/scheduling/opening-hours";
import type { ChatTurn } from "@/lib/ai/schema";
import { createServiceClient } from "@/lib/supabase/service";
import { rateLimit } from "@/lib/security";

const PATH = "/dashboard/ki-mitarbeiter";

async function adminCtx() {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner", "admin"]);
  return { ctx, supabase: await createClient() };
}

const assistantSchema = z.object({
  assistant_name: z.string().trim().min(2, "Mindestens 2 Zeichen").max(80),
  greeting: z.string().trim().min(2).max(500),
  service_area: trimmed(2000),
  display_phone: optionalPhone,
  excluded_services: trimmed(4000),
  escalation_rules: trimmed(4000),
  emergency_info: trimmed(2000),
});

export async function updateAssistant(_prev: FormState, formData: FormData): Promise<FormState> {
  const { ctx, supabase } = await adminCtx();
  const parsed = assistantSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  if (!ctx.can("advanced_ai")) {
    // Basic: Name und Begrüßung sind fest; Wissensinhalte bleiben änderbar.
    delete (parsed.data as Partial<typeof parsed.data>).assistant_name;
  }
  const { error } = await supabase
    .from("business_settings")
    .update({ ...parsed.data, display_phone: parsed.data.display_phone ?? null })
    .eq("business_id", ctx.business.id);
  if (error) return { error: "Speichern fehlgeschlagen." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "assistant.updated" });
  revalidatePath(PATH);
  return { ok: true, message: "Einstellungen gespeichert." };
}

export async function saveService(_prev: FormState, formData: FormData): Promise<FormState> {
  const { ctx, supabase } = await adminCtx();
  const raw = formToObject(formData);
  const parsed = serviceInputSchema.safeParse({ ...raw, duration_minutes: raw.duration_minutes || null });
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const row = { ...parsed.data, duration_minutes: parsed.data.duration_minutes ?? null, is_active: raw.is_active !== "false" };
  const id = raw.id && /^[0-9a-f-]{36}$/.test(raw.id) ? raw.id : null;
  const { error } = id
    ? await supabase.from("services").update(row).eq("id", id).eq("business_id", ctx.business.id)
    : await supabase.from("services").insert({ ...row, business_id: ctx.business.id });
  if (error) return { error: "Leistung konnte nicht gespeichert werden." };
  revalidatePath(PATH);
  return { ok: true, message: "Leistung gespeichert." };
}

export async function deleteService(formData: FormData) {
  const { ctx, supabase } = await adminCtx();
  const id = z.string().uuid().parse(formData.get("id"));
  await supabase.from("services").delete().eq("id", id).eq("business_id", ctx.business.id);
  revalidatePath(PATH);
}

const docSchema = z.object({
  kind: z.enum(["faq", "price_list", "company_info", "service_area", "note"]),
  title: z.string().trim().min(2, "Titel zu kurz").max(200),
  content: z.string().trim().min(1, "Inhalt fehlt").max(20000),
});

export async function saveDocument(_prev: FormState, formData: FormData): Promise<FormState> {
  const { ctx, supabase } = await adminCtx();
  const raw = formToObject(formData);
  const parsed = docSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const row = { ...parsed.data, is_published: raw.is_published !== "false" };
  const id = raw.id && /^[0-9a-f-]{36}$/.test(raw.id) ? raw.id : null;
  const { error } = id
    ? await supabase.from("knowledge_documents").update(row).eq("id", id).eq("business_id", ctx.business.id)
    : await supabase.from("knowledge_documents").insert({ ...row, business_id: ctx.business.id, created_by: ctx.userId });
  if (error) return { error: "Eintrag konnte nicht gespeichert werden." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: id ? "knowledge.updated" : "knowledge.created" });
  revalidatePath(PATH);
  return { ok: true, message: "Gespeichert." };
}

export async function toggleDocument(formData: FormData) {
  const { ctx, supabase } = await adminCtx();
  const id = z.string().uuid().parse(formData.get("id"));
  const publish = formData.get("publish") === "true";
  await supabase.from("knowledge_documents").update({ is_published: publish }).eq("id", id).eq("business_id", ctx.business.id);
  revalidatePath(PATH);
}

export async function deleteDocument(formData: FormData) {
  const { ctx, supabase } = await adminCtx();
  const id = z.string().uuid().parse(formData.get("id"));
  await supabase.from("knowledge_documents").delete().eq("id", id).eq("business_id", ctx.business.id);
  revalidatePath(PATH);
}

const widgetSchema = z.object({
  brand_color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Farbe im Format #RRGGBB"),
  logo_url: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null)
    .pipe(z.string().url().startsWith("https://", "Logo-URL muss mit https:// beginnen").nullable()),
  privacy_policy_url: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null)
    .pipe(z.string().url("Ungültige Adresse").nullable()),
  widget_allowed_origins: z
    .string()
    .max(2000)
    .optional()
    .transform((v) =>
      (v ?? "")
        .split(/[\s,]+/)
        .map((o) => o.trim().replace(/\/$/, ""))
        .filter(Boolean),
    )
    .pipe(z.array(z.string().regex(/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i, "Origins im Format https://www.beispiel.de")).max(10)),
  widget_enabled: z.enum(["on"]).optional(),
});

export async function updateWidget(_prev: FormState, formData: FormData): Promise<FormState> {
  const { ctx, supabase } = await adminCtx();
  const parsed = widgetSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const d = parsed.data;
  const [a, b] = await Promise.all([
    supabase.from("businesses").update({ brand_color: d.brand_color, logo_url: d.logo_url }).eq("id", ctx.business.id),
    supabase
      .from("business_settings")
      .update({ privacy_policy_url: d.privacy_policy_url, widget_allowed_origins: d.widget_allowed_origins, widget_enabled: d.widget_enabled === "on" })
      .eq("business_id", ctx.business.id),
  ]);
  if (a.error || b.error) return { error: "Speichern fehlgeschlagen." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "widget.updated" });
  revalidatePath(PATH);
  return { ok: true, message: "Widget-Einstellungen gespeichert." };
}

export type TestChatState = { history: ChatTurn[]; error?: string; note?: string };

/** Probechat im Dashboard – identische Logik wie das Widget, ohne Speicherung von Kundendaten. */
export async function testAssistant(prev: TestChatState, formData: FormData): Promise<TestChatState> {
  const ctx = await requireBusiness();
  const text = z.string().trim().min(1).max(2000).safeParse(formData.get("message"));
  if (!text.success) return { ...prev, error: "Bitte eine Nachricht eingeben." };
  if (!(await rateLimit(`testchat:${ctx.business.id}`, 30, 600))) return { ...prev, error: "Zu viele Testnachrichten. Bitte kurz warten." };
  const supabase = await createClient();
  const bid = ctx.business.id;
  const [{ data: s }, { data: services }, { data: docs }] = await Promise.all([
    supabase.from("business_settings").select("*").eq("business_id", bid).single(),
    supabase.from("services").select("name, description, price_info, duration_minutes").eq("business_id", bid).eq("is_active", true),
    supabase.from("knowledge_documents").select("kind, title, content").eq("business_id", bid).eq("is_published", true).limit(100),
  ]);
  if (!s) return { ...prev, error: "Einstellungen nicht gefunden." };
  // Verlauf kommt vom Client: nur gültige Rollen/Längen übernehmen.
  const prior = (Array.isArray(prev.history) ? prev.history : [])
    .filter((t): t is ChatTurn => (t.role === "customer" || t.role === "assistant") && typeof t.content === "string")
    .map((t) => ({ role: t.role, content: t.content.slice(0, 2000) }));
  const history: ChatTurn[] = [...prior, { role: "customer" as const, content: text.data }].slice(-20);
  const provider = getProvider();
  const result = await generateAssistantReply({
    knowledge: {
      businessName: ctx.business.name,
      industry: ctx.business.industry,
      assistantName: s.assistant_name,
      phone: s.display_phone ?? ctx.business.phone,
      serviceArea: s.service_area,
      openingHours: formatOpeningHours(parseOpeningHours(s.opening_hours)),
      services: services ?? [],
      excludedServices: s.excluded_services,
      escalationRules: s.escalation_rules,
      emergencyInfo: s.emergency_info,
      documents: docs ?? [],
      appointmentsEnabled: ctx.can("appointments"),
    },
    history,
    provider,
  });
  if (provider) {
    // ai_usage ist für Kunden schreibgeschützt; Protokollierung serverseitig.
    await createServiceClient().from("ai_usage").insert({
      business_id: bid, provider: result.provider, model: result.model,
      input_tokens: result.usage.inputTokens, output_tokens: result.usage.outputTokens, outcome: result.outcome,
    });
  }
  const notes: Record<string, string> = {
    guardrail: "Schutzregel angewendet (z. B. Notfall, Beschwerde oder nicht hinterlegter Preis).",
    disabled: "Kein KI-Anbieter konfiguriert – so antwortet das Widget derzeit.",
    error: "Die KI war nicht erreichbar; es wurde die sichere Standardantwort verwendet.",
  };
  return {
    history: [...history, { role: "assistant" as const, content: result.reply }],
    note: notes[result.outcome] ?? (result.needsHuman ? "Der Assistent würde dieses Gespräch an Ihr Team übergeben." : undefined),
  };
}
