import { z } from "@/lib/zod";

/**
 * Reine Hilfsfunktionen für Push-Benachrichtigungen (ohne Netzwerk, ohne Geheimnisse).
 *
 * Push-Nachrichten erscheinen auf dem Sperrbildschirm. Deshalb enthalten sie keine Kundendaten
 * (kein Name, kein Anliegen), nur die Art des Ereignisses. Die Details stehen im Dashboard.
 */

/** Muss mit dem Check in der Migration 20261212000200 übereinstimmen: nur die Push-Dienste der Browser. */
export const PUSH_ENDPOINT_RE =
  /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)\//;

const base64url = z.string().regex(/^[A-Za-z0-9_-]+=*$/, "Ungültiger Schlüssel.");

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().max(1000).regex(PUSH_ENDPOINT_RE, "Dieser Push-Dienst wird nicht unterstützt."),
  keys: z.object({ p256dh: base64url.max(200), auth: base64url.max(100) }),
  device_label: z.string().trim().max(100).optional().default(""),
});

export type PushNotificationType = "new_lead" | "callback" | "appointment_request" | "negative_feedback" | "human_handoff" | "system";

const TITLES: Record<PushNotificationType, string> = {
  new_lead: "Neue Anfrage",
  callback: "Rückruf gewünscht",
  appointment_request: "Neue Terminanfrage",
  negative_feedback: "Kritische Bewertung erhalten",
  human_handoff: "Kunde möchte mit Ihnen sprechen",
  system: "Neue Systemnachricht",
};

/** Eilige Ereignisse: Der Kunde wartet gerade im Chat oder auf Rückruf. */
const URGENT = new Set<PushNotificationType>(["new_lead", "callback", "human_handoff", "appointment_request"]);

export function pushPayload(type: string, link: string | null) {
  const t = (type in TITLES ? type : "system") as PushNotificationType;
  // Nur interne Pfade: Ein Klick auf die Nachricht öffnet nie eine fremde Seite.
  const url = link && link.startsWith("/") && !link.startsWith("//") ? link : "/dashboard/nachrichten?tab=notifications";
  return {
    payload: JSON.stringify({ title: TITLES[t], body: "Details im Dashboard ansehen.", url, tag: t }),
    urgency: URGENT.has(t) ? ("high" as const) : ("normal" as const),
  };
}

export function testPushPayload(url = "/dashboard/einstellungen") {
  return JSON.stringify({ title: "Testnachricht von HandwerkAI", body: "Push-Benachrichtigungen funktionieren auf diesem Gerät.", url, tag: "test" });
}
