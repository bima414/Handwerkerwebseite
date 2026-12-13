import "server-only";
import { createHmac } from "node:crypto";
import { sha256 } from "@/lib/security";

/**
 * Schalter für Telefon und WhatsApp. Standard ist "disabled": Dann antworten die Webhooks mit 404,
 * es entstehen keine Kosten und es wird nichts gespeichert. Eingeschaltet wird nur über Umgebungsvariablen
 * (siehe TELEFON-WHATSAPP.md), nie aus dem Code heraus.
 */

export type PhoneConfig = { provider: "twilio"; authToken: string; voice: string };
export type WhatsappConfig = { provider: "meta"; appSecret: string; verifyToken: string; accessToken: string; graphVersion: string };

function channelSecret(): string | null {
  const s = process.env.CHANNEL_SECRET ?? "";
  return s.length >= 32 ? s : null;
}

export function phoneConfig(): PhoneConfig | null {
  if (process.env.PHONE_PROVIDER !== "twilio") return null;
  const authToken = process.env.TWILIO_AUTH_TOKEN ?? "";
  if (!authToken || !channelSecret()) return null;
  return { provider: "twilio", authToken, voice: process.env.TWILIO_VOICE || "Polly.Vicki-Neural" };
}

export function whatsappConfig(): WhatsappConfig | null {
  if (process.env.WHATSAPP_PROVIDER !== "meta") return null;
  const appSecret = process.env.WHATSAPP_APP_SECRET ?? "";
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN ?? "";
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN ?? "";
  if (!appSecret || verifyToken.length < 16 || !accessToken || !channelSecret()) return null;
  return { provider: "meta", appSecret, verifyToken, accessToken, graphVersion: process.env.WHATSAPP_GRAPH_VERSION || "v23.0" };
}

/**
 * Hash, über den eine Telefon- oder WhatsApp-Unterhaltung wiedergefunden wird (conversations.access_token_hash).
 * HMAC mit Server-Geheimnis: Aus Telefonnummern allein lässt er sich nicht berechnen, und kein Website-Besucher
 * kann über die Widget-API eine solche Unterhaltung erreichen (dort wird ein Browser-Token gehasht).
 */
export function channelTokenHash(parts: string[]): string {
  const secret = channelSecret();
  if (!secret) throw new Error("CHANNEL_SECRET fehlt oder ist kürzer als 32 Zeichen.");
  const key = createHmac("sha256", secret).update(parts.join("\u0000")).digest("hex");
  return sha256(key);
}

/** Pseudonym für Rate Limits und Duplikatprüfung (keine Telefonnummern im Klartext in Hilfstabellen). */
export function channelPseudonym(value: string): string {
  const secret = channelSecret() ?? "";
  return createHmac("sha256", secret).update(value).digest("hex");
}
