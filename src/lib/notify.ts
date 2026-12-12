import "server-only";
import { scheduleEmailOutbox } from "@/lib/email/outbox";
import { schedulePush } from "@/lib/push/send";

/**
 * Nach dem Anlegen einer Benachrichtigung (direkt oder per Trigger in der Datenbank) aufrufen:
 * stößt E-Mail und Push-Versand nach Abschluss der Anfrage an, ohne die Antwort zu verzögern.
 */
export function scheduleNotificationDelivery() {
  scheduleEmailOutbox();
  schedulePush();
}
