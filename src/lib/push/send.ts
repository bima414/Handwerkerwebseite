import "server-only";
import { after } from "next/server";
import { sendNotification, WebPushError, type PushSubscription } from "web-push";
import { createServiceClient } from "@/lib/supabase/service";
import { logError } from "@/lib/audit";
import { pushPayload } from "./content";

/** Push ist eingerichtet, wenn ein VAPID-Schlüsselpaar hinterlegt ist (kostenlos, einmal erzeugen: npx web-push generate-vapid-keys). */
export function pushConfigured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export function vapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY ?? null;
}

function vapidDetails() {
  return {
    subject: process.env.VAPID_SUBJECT || "mailto:support@handwerkai.de",
    publicKey: process.env.VAPID_PUBLIC_KEY!,
    privateKey: process.env.VAPID_PRIVATE_KEY!,
  };
}

export type StoredSubscription = { id: string; endpoint: string; p256dh: string; auth: string };
export type PushResult = { id: string; ok: boolean; gone: boolean; error?: string };

/** Sendet eine Nachricht an ein Gerät. 404/410 heißt: Das Gerät hat sich abgemeldet, der Eintrag kann weg. */
export async function sendPush(sub: StoredSubscription, payload: string, urgency: "normal" | "high" = "normal"): Promise<PushResult> {
  const target: PushSubscription = { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } };
  try {
    await sendNotification(target, payload, { vapidDetails: vapidDetails(), TTL: 24 * 60 * 60, urgency, timeout: 10_000 });
    return { id: sub.id, ok: true, gone: false };
  } catch (e) {
    const status = e instanceof WebPushError ? e.statusCode : 0;
    return { id: sub.id, ok: false, gone: status === 404 || status === 410, error: status ? `HTTP ${status}` : String(e).slice(0, 200) };
  }
}

/** Ergebnisse zurückschreiben: abgemeldete Geräte löschen, Fehler zählen (ab 10 Fehlern in Folge löschen). */
async function recordResults(results: PushResult[]) {
  const db = createServiceClient();
  for (const r of results) {
    if (r.ok) {
      await db.from("push_subscriptions").update({ last_success_at: new Date().toISOString(), failures: 0 }).eq("id", r.id);
    } else if (r.gone) {
      await db.from("push_subscriptions").delete().eq("id", r.id);
    } else {
      const { data } = await db.from("push_subscriptions").select("failures").eq("id", r.id).maybeSingle();
      if (!data) continue;
      if (data.failures + 1 >= 10) await db.from("push_subscriptions").delete().eq("id", r.id);
      else await db.from("push_subscriptions").update({ failures: data.failures + 1 }).eq("id", r.id);
    }
  }
}

export type PushRun = { notifications: number; sent: number; failed: number; skipped: boolean };

/**
 * Verschickt neue Benachrichtigungen als Push an die Geräte der Mitglieder des Betriebs.
 * Richtet sich eine Benachrichtigung an einen bestimmten Nutzer, bekommt nur dieser sie.
 */
export async function processPushNotifications(limit = 50): Promise<PushRun> {
  const run: PushRun = { notifications: 0, sent: 0, failed: 0, skipped: false };
  if (!pushConfigured()) return { ...run, skipped: true };
  const db = createServiceClient();
  const { data: notes, error } = await db.rpc("claim_push_notifications", { p_limit: limit });
  if (error) {
    await logError("push", error.message);
    return run;
  }
  for (const note of notes ?? []) {
    run.notifications++;
    // Gesperrte oder noch nicht freigeschaltete Betriebe bekommen keine Push-Nachrichten.
    const { data: business } = await db.from("businesses").select("status").eq("id", note.business_id).maybeSingle();
    if (business?.status !== "active") continue;
    const { data: members } = await db.from("business_members").select("user_id").eq("business_id", note.business_id);
    const users = (members ?? []).map((m) => m.user_id).filter((u) => !note.user_id || u === note.user_id);
    if (!users.length) continue;
    const { data: subs } = await db
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("business_id", note.business_id)
      .in("user_id", users);
    if (!subs?.length) continue;
    const { payload, urgency } = pushPayload(note.type, note.link);
    const results = await Promise.all(subs.map((s) => sendPush(s, payload, urgency)));
    await recordResults(results);
    for (const r of results) {
      if (r.ok) run.sent++;
      else run.failed++;
    }
  }
  return run;
}

export { recordResults as recordPushResults };

/** Stößt den Push-Versand nach Abschluss der aktuellen Anfrage an. Außerhalb eines Request-Kontexts passiert nichts. */
export function schedulePush() {
  if (!pushConfigured()) return;
  try {
    after(async () => {
      try {
        await processPushNotifications();
      } catch (e) {
        await logError("push", e);
      }
    });
  } catch {
    // kein Request-Kontext
  }
}
