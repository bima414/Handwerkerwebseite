import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { clientIp, hashIp, rateLimit } from "@/lib/security";
import { isOriginAllowed, resolveBusiness, WidgetError, type WidgetBusiness } from "@/lib/widget/service";
import { logError } from "@/lib/audit";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Widget-Token",
  "Access-Control-Max-Age": "86400",
};

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
}

export function preflight() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function limit(req: NextRequest, scope: string, max: number, windowSeconds: number) {
  const ok = await rateLimit(`widget:${scope}:${hashIp(clientIp(req.headers))}`, max, windowSeconds);
  if (!ok) throw new WidgetError(429, "rate_limited", "Zu viele Anfragen. Bitte warten Sie einen Moment.");
}

/**
 * Anfrage von einer Seite dieser Plattform selbst (Betriebsseite unter /betrieb/...)?
 * Browser senden bei gleicher Herkunft nicht immer einen Origin-Header, aber immer Sec-Fetch-Site.
 * Beides kann eine fremde Webseite im Browser nicht fälschen.
 */
export function isSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (origin) return origin.toLowerCase() === req.nextUrl.origin.toLowerCase();
  return req.headers.get("sec-fetch-site") === "same-origin";
}

/** Löst den Betrieb auf und prüft die optionale Origin-Allowlist (gilt nicht für die eigene Betriebsseite). */
export async function businessFor(req: NextRequest, publicId: string): Promise<WidgetBusiness> {
  const wb = await resolveBusiness(publicId);
  if (!isSameOrigin(req) && !isOriginAllowed(wb.settings, req.headers.get("origin"), wb.business.website_domain)) {
    throw new WidgetError(403, "origin", "Dieser Chat ist für diese Webseite nicht freigegeben.");
  }
  return wb;
}

export async function handle(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof WidgetError) return json({ error: error.code, message: error.message }, error.status);
    if (error instanceof ZodError) {
      return json({ error: "invalid", message: error.issues[0]?.message ?? "Ungültige Eingabe.", fields: error.issues.map((i) => i.path.join(".")) }, 400);
    }
    if (error instanceof SyntaxError) return json({ error: "invalid", message: "Ungültige Eingabe." }, 400);
    await logError("widget.api", error);
    return json({ error: "error", message: "Es ist ein Fehler aufgetreten. Bitte versuchen Sie es später erneut." }, 500);
  }
}

export async function readJson(req: NextRequest) {
  const text = await req.text();
  if (text.length > 10_000) throw new WidgetError(413, "too_large", "Anfrage zu groß.");
  return JSON.parse(text) as unknown;
}
