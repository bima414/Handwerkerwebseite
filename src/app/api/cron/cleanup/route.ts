import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { safeEqual } from "@/lib/security";
import { logError, logSystemActivity } from "@/lib/audit";
import { processAutoFeedback, processEmailOutbox } from "@/lib/email/outbox";
import { cronMailbox } from "@/lib/mailbox/service";

/**
 * Tägliche Bereinigung (Vercel Cron, siehe vercel.json): Chatverläufe nach Aufbewahrungsfrist,
 * abgelaufene Rate-Limit-Zähler, liegengebliebene Benachrichtigungs-Mails, automatische Bewertungsbitten. Geschützt per Bearer-Token (CRON_SECRET).
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Nicht autorisiert." }, { status: 401 });
  }
  const { data, error } = await createServiceClient().rpc("purge_expired_conversations");
  if (error) {
    await logError("cron.cleanup", error.message);
    return NextResponse.json({ error: "Bereinigung fehlgeschlagen." }, { status: 500 });
  }
  const email = await processEmailOutbox(100).catch(async (e) => {
    await logError("cron.cleanup.email", e);
    return null;
  });
  const feedback = await processAutoFeedback(100).catch(async (e) => {
    await logError("cron.cleanup.auto_feedback", e);
    return null;
  });
  // Postfächer abrufen (auf Vercel Hobby nur einmal am Tag; öfter erst mit Vercel Pro) und alte Kopien löschen.
  const mailbox = await cronMailbox().catch(async (e) => {
    await logError("cron.cleanup.mailbox", e);
    return null;
  });
  await logSystemActivity({
    actorType: "system",
    action: "cron.cleanup",
    metadata: { conversations_deleted: data ?? 0, emails_sent: email?.sent ?? 0, feedback_requests_sent: feedback?.sent ?? 0, mailboxes_synced: mailbox?.synced ?? 0, mails_purged: mailbox?.purged ?? 0 },
  });
  return NextResponse.json({ ok: true, conversations_deleted: data ?? 0 });
}
