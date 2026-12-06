import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** IP-Adresse wird nie im Klartext gespeichert – nur gesalzen gehasht für Rate Limiting. */
export function hashIp(ip: string) {
  return sha256(`${process.env.RATE_LIMIT_SALT ?? ""}:${ip}`).slice(0, 32);
}

function firstIp(value: string | null) {
  return value?.split(",")[0]?.trim() || null;
}

/**
 * Client-IP für Rate Limits.
 * Auf Vercel (VERCEL=1) zuerst x-vercel-forwarded-for: Vercel setzt den Wert selbst, ein Proxy vor Vercel
 * kann ihn laut Vercel-Doku nicht überschreiben (anders als x-forwarded-for). Danach x-real-ip.
 * Außerhalb von Vercel ist x-forwarded-for vom Client frei wählbar; das ist nur lokal und in Tests gedacht.
 */
export function clientIp(headers: Headers, onVercel = process.env.VERCEL === "1") {
  if (onVercel) {
    return firstIp(headers.get("x-vercel-forwarded-for")) || firstIp(headers.get("x-real-ip")) || "unknown";
  }
  return firstIp(headers.get("x-forwarded-for")) || firstIp(headers.get("x-real-ip")) || "unknown";
}

/** Fester Zeitfenster-Zähler in Postgres (funktioniert über alle Serverless-Instanzen). Bei DB-Fehler: fail closed. */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await createServiceClient().rpc("rate_limit_hit", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) return false;
  return data === true;
}
