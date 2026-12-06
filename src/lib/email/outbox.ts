import "server-only";
import { after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { serverEnv } from "@/lib/env";
import { logError } from "@/lib/audit";
import { notificationEmailContent } from "./content";
import { emailConfigured, sendEmail } from "./send";
import { feedbackEmailContent } from "@/lib/reviews";

const MAX_ATTEMPTS = 5;
/** Wartezeit vor dem nächsten Versuch: 1, 5, 30, 120 Minuten. */
const BACKOFF_MINUTES = [1, 5, 30, 120];

export type OutboxRun = { sent: number; failed: number; retried: number; skipped: boolean };

/**
 * Versendet fällige Benachrichtigungs-Mails aus der Warteschlange.
 * Wird nach dem Anlegen einer Benachrichtigung (per after()) und als Rückfallebene vom Cron aufgerufen.
 * Ohne eingerichteten Versand bleiben die Einträge unangetastet auf "pending".
 */
export async function processEmailOutbox(limit = 20): Promise<OutboxRun> {
  const run: OutboxRun = { sent: 0, failed: 0, retried: 0, skipped: false };
  if (!emailConfigured()) return { ...run, skipped: true };
  const db = createServiceClient();
  const { data: jobs, error } = await db.rpc("claim_email_outbox", { p_limit: limit });
  if (error) {
    await logError("email.outbox", error.message);
    return run;
  }

  for (const job of jobs ?? []) {
    const finish = async (patch: { status: "sent" | "failed" | "pending"; last_error?: string | null; provider_message_id?: string | null; next_attempt_at?: string; sent_at?: string }) => {
      await db.from("email_outbox").update({ ...patch, locked_at: null }).eq("id", job.id);
    };

    const [{ data: note }, { data: business }] = await Promise.all([
      db.from("notifications").select("title, body, link").eq("id", job.notification_id!).eq("business_id", job.business_id).maybeSingle(),
      db.from("businesses").select("name, email").eq("id", job.business_id).maybeSingle(),
    ]);
    if (!note || !business?.email) {
      await finish({ status: "failed", last_error: "Benachrichtigung oder Empfängeradresse fehlt." });
      run.failed++;
      continue;
    }

    const content = notificationEmailContent({ title: note.title, body: note.body, link: note.link, appUrl: serverEnv.appUrl });
    const result = await sendEmail({ to: { email: business.email, name: business.name }, ...content });
    if (result.ok) {
      await finish({ status: "sent", sent_at: new Date().toISOString(), provider_message_id: result.messageId, last_error: null });
      run.sent++;
    } else if (result.retryable && job.attempts < MAX_ATTEMPTS) {
      const wait = BACKOFF_MINUTES[Math.min(job.attempts - 1, BACKOFF_MINUTES.length - 1)];
      await finish({ status: "pending", last_error: result.error, next_attempt_at: new Date(Date.now() + wait * 60_000).toISOString() });
      run.retried++;
    } else {
      await finish({ status: "failed", last_error: result.error });
      await logError("email.outbox", result.error, { outbox_id: job.id }, job.business_id);
      run.failed++;
    }
  }
  return run;
}

/**
 * Stößt den Versand nach Abschluss der aktuellen Anfrage an, ohne die Antwort zu verzögern.
 * Außerhalb eines Request-Kontexts (z. B. in Tests) passiert nichts; dann greift der Cron.
 */
export function scheduleEmailOutbox() {
  if (!emailConfigured()) return;
  try {
    after(async () => {
      try {
        await processEmailOutbox();
      } catch (e) {
        await logError("email.outbox", e);
      }
    });
  } catch {
    // kein Request-Kontext
  }
}

/**
 * Versendet die Bewertungsbitte über Scaleway und protokolliert den Versuch in email_outbox.
 * Der Inhalt (mit Einmal-Link) wird nicht gespeichert, daher gibt es hier keine spätere Wiederholung.
 */
export async function sendFeedbackEmail(p: { businessId: string; feedbackId: string; to: string; businessName: string; replyTo: string | null; link: string }) {
  const db = createServiceClient();
  const { data: log } = await db
    .from("email_outbox")
    .insert({ business_id: p.businessId, kind: "feedback_request", feedback_id: p.feedbackId, status: "sending", attempts: 1, locked_at: new Date().toISOString() })
    .select("id")
    .single();
  const result = await sendEmail({
    to: { email: p.to },
    fromName: p.businessName,
    replyTo: p.replyTo ?? undefined,
    ...feedbackEmailContent({ businessName: p.businessName, link: p.link }),
  });
  if (log) {
    await db
      .from("email_outbox")
      .update(
        result.ok
          ? { status: "sent", sent_at: new Date().toISOString(), provider_message_id: result.messageId, locked_at: null }
          : { status: "failed", last_error: result.error, locked_at: null },
      )
      .eq("id", log.id);
  }
  if (!result.ok) await logError("email.feedback", result.error, { feedback_id: p.feedbackId }, p.businessId);
  return result;
}
