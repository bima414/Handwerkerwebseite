import "server-only";
import { after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { serverEnv } from "@/lib/env";
import { logError } from "@/lib/audit";
import { appointmentMovedEmailContent, isValidEmail, leadConfirmationEmailContent, notificationEmailContent, type EmailMessage } from "./content";
import { emailConfigured, sendEmail } from "./send";
import { feedbackEmailContent } from "@/lib/reviews";
import { randomToken, sha256 } from "@/lib/security";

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

    const message = await buildMessage(db, job);
    if (!message) {
      await finish({ status: "failed", last_error: FAILED_REASON[job.kind] ?? FAILED_REASON.notification });
      run.failed++;
      continue;
    }

    const result = await sendEmail(message);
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

type ServiceDb = ReturnType<typeof createServiceClient>;
type OutboxJob = {
  kind: string;
  business_id: string;
  notification_id: string | null;
  lead_id: string | null;
  appointment_id: string | null;
  previous_starts_at: string | null;
  created_at: string;
};

const FAILED_REASON: Record<string, string> = {
  notification: "Benachrichtigung oder Empfängeradresse fehlt.",
  lead_confirmation: "Anfrage oder Kundenadresse fehlt.",
  appointment_moved: "Termin abgesagt, schon vorbei, wieder verschoben, Kundenadresse fehlt oder Hinweis älter als 2 Tage.",
};

/** Ein Verschiebungshinweis, der so lange liegen blieb (z. B. weil der Versand noch nicht eingerichtet war), geht nicht mehr raus. */
const MOVED_MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000;

/** Baut die Mail zu einem Eintrag der Warteschlange aus den aktuellen Daten (Inhalte werden nicht gespeichert). */
async function buildMessage(db: ServiceDb, job: OutboxJob): Promise<EmailMessage | null> {
  if (job.kind === "appointment_moved") return buildMovedMessage(db, job);
  if (job.kind === "lead_confirmation") {
    const [{ data: lead }, { data: business }, { data: settings }] = await Promise.all([
      db.from("leads").select("email").eq("id", job.lead_id!).eq("business_id", job.business_id).maybeSingle(),
      db.from("businesses").select("name, email, phone, website, status").eq("id", job.business_id).maybeSingle(),
      db.from("business_settings").select("display_phone, privacy_policy_url, lead_confirmation_email").eq("business_id", job.business_id).maybeSingle(),
    ]);
    if (!lead?.email || !isValidEmail(lead.email) || !business || business.status !== "active" || !settings?.lead_confirmation_email) return null;
    return {
      to: { email: lead.email },
      fromName: business.name,
      replyTo: business.email ?? undefined,
      ...leadConfirmationEmailContent({
        businessName: business.name,
        phone: settings.display_phone ?? business.phone,
        website: business.website,
        privacyUrl: settings.privacy_policy_url,
      }),
    };
  }
  const [{ data: note }, { data: business }] = await Promise.all([
    db.from("notifications").select("title, body, link").eq("id", job.notification_id!).eq("business_id", job.business_id).maybeSingle(),
    db.from("businesses").select("name, email").eq("id", job.business_id).maybeSingle(),
  ]);
  if (!note || !business?.email) return null;
  const content = notificationEmailContent({ title: note.title, body: note.body, link: note.link, appUrl: serverEnv.appUrl });
  return { to: { email: business.email, name: business.name }, ...content };
}

async function buildMovedMessage(db: ServiceDb, job: OutboxJob): Promise<EmailMessage | null> {
  if (!job.appointment_id || !job.previous_starts_at) return null;
  if (Date.now() - new Date(job.created_at).getTime() > MOVED_MAX_AGE_MS) return null;
  const { data: appt } = await db
    .from("appointments")
    .select("starts_at, status, lead:leads(email), customer:customers(email)")
    .eq("id", job.appointment_id)
    .eq("business_id", job.business_id)
    .maybeSingle();
  if (!appt || !["requested", "confirmed"].includes(appt.status)) return null;
  // Schon vorbei oder inzwischen zurückverschoben: Hinweis wäre falsch.
  if (new Date(appt.starts_at).getTime() < Date.now() || new Date(appt.starts_at).getTime() === new Date(job.previous_starts_at).getTime()) return null;
  const email = appt.lead?.email || appt.customer?.email;
  if (!isValidEmail(email)) return null;
  const [{ data: business }, { data: settings }] = await Promise.all([
    db.from("businesses").select("name, email, phone, status").eq("id", job.business_id).maybeSingle(),
    db.from("business_settings").select("display_phone, privacy_policy_url").eq("business_id", job.business_id).maybeSingle(),
  ]);
  if (!business || business.status !== "active") return null;
  return {
    to: { email },
    fromName: business.name,
    replyTo: business.email ?? undefined,
    ...appointmentMovedEmailContent({
      businessName: business.name,
      previous: job.previous_starts_at,
      next: appt.starts_at,
      phone: settings?.display_phone ?? business.phone,
      privacyUrl: settings?.privacy_policy_url ?? null,
    }),
  };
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

export type AutoFeedbackRun = { sent: number; failed: number; skipped: boolean };

/**
 * Automatische Bewertungsbitten (täglicher Cron). Nur für Betriebe, die sie eingeschaltet haben, nur an Kunden
 * mit dokumentierter Einwilligung, frühestens 20 Stunden nach Abschluss des Auftrags (Auswahl in due_auto_feedback).
 * Schlägt der Versand fehl, wird die Feedbackanfrage wieder entfernt, damit der nächste Lauf es erneut versucht.
 */
export async function processAutoFeedback(limit = 50): Promise<AutoFeedbackRun> {
  const run: AutoFeedbackRun = { sent: 0, failed: 0, skipped: false };
  if (!emailConfigured()) return { ...run, skipped: true };
  const db = createServiceClient();
  const { data: due, error } = await db.rpc("due_auto_feedback", { p_limit: limit });
  if (error) {
    await logError("email.auto_feedback", error.message);
    return run;
  }
  for (const item of due ?? []) {
    if (!isValidEmail(item.email)) continue;
    const token = randomToken();
    const { data: created, error: insertError } = await db
      .from("feedback")
      .insert({ business_id: item.business_id, lead_id: item.lead_id, customer_id: item.customer_id, token_hash: sha256(token) })
      .select("id")
      .single();
    if (insertError || !created) {
      await logError("email.auto_feedback", insertError?.message ?? "Feedbackanfrage nicht angelegt", { lead_id: item.lead_id }, item.business_id);
      run.failed++;
      continue;
    }
    const sent = await sendFeedbackEmail({
      businessId: item.business_id,
      feedbackId: created.id,
      to: item.email,
      businessName: item.business_name,
      replyTo: item.business_email,
      link: `${serverEnv.appUrl}/feedback/${token}`,
    });
    if (sent.ok) {
      await db.from("activity_logs").insert({ business_id: item.business_id, actor_type: "system", action: "feedback.auto_emailed", entity_type: "lead", entity_id: item.lead_id });
      run.sent++;
    } else {
      await db.from("feedback").delete().eq("id", created.id).eq("business_id", item.business_id);
      run.failed++;
    }
  }
  return run;
}
