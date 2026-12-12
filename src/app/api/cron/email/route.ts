import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/security";
import { processEmailOutbox } from "@/lib/email/outbox";
import { processPushNotifications } from "@/lib/push/send";

/**
 * Versendet fällige Benachrichtigungs-Mails (Wiederholungen nach Fehlern).
 * Der Erstversand läuft direkt nach dem Anlegen der Benachrichtigung; dieser Endpunkt ist die Rückfallebene.
 * Auf Vercel Hobby sind Crons nur täglich möglich, daher ruft auch /api/cron/cleanup diese Funktion auf.
 * Häufigere Aufrufe (z. B. alle 5 Minuten) über einen externen Cron-Dienst mit Authorization: Bearer CRON_SECRET.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Nicht autorisiert." }, { status: 401 });
  }
  const run = await processEmailOutbox(50);
  // Push-Nachrichten, deren Sofortversand ausgefallen ist (nur innerhalb von 30 Minuten sinnvoll).
  const push = await processPushNotifications(50);
  return NextResponse.json({ ok: true, ...run, push });
}
