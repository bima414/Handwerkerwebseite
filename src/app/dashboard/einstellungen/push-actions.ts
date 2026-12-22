"use server";

import { revalidatePath } from "next/cache";
import { requireBusiness } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";
import { pushSubscriptionSchema, testPushPayload } from "@/lib/push/content";
import { pushConfigured, recordPushResults, sendPush } from "@/lib/push/send";

const PATH = "/dashboard/einstellungen";
export type PushActionResult = { ok: boolean; message: string };

/** Meldet dieses Gerät für Push-Benachrichtigungen an. Jedes Mitglied verwaltet nur eigene Geräte (RLS). */
export async function savePushSubscription(input: unknown): Promise<PushActionResult> {
  const ctx = await requireBusiness();
  if (!pushConfigured()) return { ok: false, message: "Push-Benachrichtigungen sind auf der Plattform noch nicht eingerichtet." };
  const parsed = pushSubscriptionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Dieser Browser liefert keine unterstützte Push-Adresse." };
  const supabase = await createClient();
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      business_id: ctx.business.id,
      user_id: ctx.userId,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      device_label: parsed.data.device_label,
      failures: 0,
    },
    { onConflict: "user_id,endpoint" },
  );
  if (error) return { ok: false, message: "Das Gerät konnte nicht gespeichert werden." };
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "push.subscribed", entityType: "user", entityId: ctx.userId });
  revalidatePath(PATH);
  return { ok: true, message: "Push-Benachrichtigungen sind auf diesem Gerät eingeschaltet." };
}

/** Meldet dieses Gerät ab (Endpunkt kommt vom Browser). */
export async function deletePushSubscription(endpoint: unknown): Promise<PushActionResult> {
  const ctx = await requireBusiness();
  if (typeof endpoint !== "string" || endpoint.length > 1000) return { ok: false, message: "Ungültiges Gerät." };
  const supabase = await createClient();
  await supabase.from("push_subscriptions").delete().eq("business_id", ctx.business.id).eq("user_id", ctx.userId).eq("endpoint", endpoint);
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "push.unsubscribed", entityType: "user", entityId: ctx.userId });
  revalidatePath(PATH);
  return { ok: true, message: "Push-Benachrichtigungen sind auf diesem Gerät ausgeschaltet." };
}

/** Testnachricht an alle eigenen Geräte. */
export async function sendTestPush(): Promise<PushActionResult> {
  const ctx = await requireBusiness();
  if (!pushConfigured()) return { ok: false, message: "Push-Benachrichtigungen sind auf der Plattform noch nicht eingerichtet." };
  const supabase = await createClient();
  const { data: subs } = await supabase.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("business_id", ctx.business.id).eq("user_id", ctx.userId);
  if (!subs?.length) return { ok: false, message: "Für Ihr Konto ist noch kein Gerät angemeldet." };
  const results = await Promise.all(subs.map((s) => sendPush(s, testPushPayload(ctx.demoMode ? "/dashboard/handy" : undefined))));
  await recordPushResults(results);
  const ok = results.filter((r) => r.ok).length;
  return ok
    ? { ok: true, message: ok === 1 ? "Testnachricht verschickt." : `Testnachricht an ${ok} Geräte verschickt.` }
    : { ok: false, message: "Die Testnachricht konnte nicht zugestellt werden. Bitte schalten Sie Push auf dem Gerät aus und wieder ein." };
}
