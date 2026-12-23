"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBusiness, requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { logActivity } from "@/lib/audit";
import { scheduleNotificationDelivery } from "@/lib/notify";
import { buildDemoData, LIVE_LEADS } from "@/lib/demo/data";

// Steuerung der Vorführung. Jede Aktion bricht ab, wenn der eigene Betrieb kein Musterbetrieb ist.

async function requireDemoBusiness() {
  const ctx = await requireBusiness();
  requireRole(ctx, ["owner", "admin"]);
  if (!ctx.business.is_demo) throw new Error("Nur im Musterbetrieb möglich.");
  return ctx;
}

/** Vorführmodus ein- oder ausschalten. */
export async function setDemoMode(formData: FormData) {
  const ctx = await requireDemoBusiness();
  const on = formData.get("on") === "true";
  // demo_mode ändert nur die Service-Role (kein Spaltenrecht für eingeloggte Nutzer).
  const { error } = await createServiceClient().from("businesses").update({ demo_mode: on }).eq("id", ctx.business.id).eq("is_demo", true);
  if (error) throw new Error("Der Vorführmodus konnte nicht umgeschaltet werden.");
  await logActivity(await createClient(), { businessId: ctx.business.id, actorId: ctx.userId, action: on ? "demo.mode_on" : "demo.mode_off", entityType: "business", entityId: ctx.business.id });
  revalidatePath("/dashboard", "layout");
  redirect(on ? "/dashboard/anfragen" : "/dashboard");
}

/** Beispieldaten neu anlegen: alles aus der letzten Vorführung verschwindet, die Zeitpunkte passen wieder zu heute. */
export async function resetDemoData() {
  const ctx = await requireDemoBusiness();
  const { error } = await createServiceClient().rpc("reset_demo_business", { p_business_id: ctx.business.id, p_data: buildDemoData() });
  if (error) throw new Error("Die Beispieldaten konnten nicht erneuert werden.");
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/anfragen");
}

/** Beispielanfrage eingehen lassen: erscheint in den Anfragen und klingelt auf den angemeldeten Geräten. */
export async function simulateLead() {
  const ctx = await requireDemoBusiness();
  // Mit dem Client des angemeldeten Nutzers, RLS gilt also auch hier.
  const supabase = await createClient();
  const bid = ctx.business.id;
  const { count } = await supabase.from("leads").select("id", { count: "exact", head: true }).eq("business_id", bid);
  const sample = LIVE_LEADS[(count ?? 0) % LIVE_LEADS.length];

  const { data: customer } = await supabase.from("customers").insert({ business_id: bid, name: sample.name, phone: sample.phone, city: "Musterstadt", source: sample.source }).select("id").single();
  const { data: conversation } = await supabase.from("conversations").insert({ business_id: bid, channel: sample.source, customer_id: customer?.id ?? null }).select("id").single();
  if (!customer || !conversation) throw new Error("Die Beispielanfrage konnte nicht angelegt werden.");
  const at = Date.now();
  await supabase.from("messages").insert([
    { business_id: bid, conversation_id: conversation.id, role: "customer", content: sample.concern, created_at: new Date(at - 1000).toISOString() },
    { business_id: bid, conversation_id: conversation.id, role: "assistant", content: sample.reply, created_at: new Date(at).toISOString() },
  ]);
  const { data: lead } = await supabase
    .from("leads")
    .insert({ business_id: bid, customer_id: customer.id, conversation_id: conversation.id, customer_name: sample.name, phone: sample.phone, concern: sample.concern, source: sample.source })
    .select("id")
    .single();
  if (!lead) throw new Error("Die Beispielanfrage konnte nicht angelegt werden.");
  await supabase.from("notifications").insert({ business_id: bid, type: "new_lead", title: `Neue Anfrage: ${sample.name}`, body: sample.concern, link: `/dashboard/anfragen/${lead.id}` });
  scheduleNotificationDelivery();
  revalidatePath("/dashboard", "layout");
}
