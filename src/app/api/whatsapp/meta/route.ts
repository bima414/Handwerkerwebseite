import { after, NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/security";
import { whatsappConfig } from "@/lib/channels/config";
import { parseWhatsappWebhook, verifyMetaSignature } from "@/lib/channels/meta";
import { processWhatsappMessages } from "@/lib/channels/whatsapp";

/**
 * Webhook der WhatsApp Business Platform (Meta Cloud API).
 * GET: einmalige Bestätigung beim Einrichten (hub.verify_token). POST: eingehende Nachrichten, signiert mit dem
 * App-Secret. Meta erwartet schnell ein 200; die Antwort der KI wird danach erzeugt und gesendet (after()).
 * Ausgeschaltet (Standard, WHATSAPP_PROVIDER nicht "meta"): 404.
 */

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const cfg = whatsappConfig();
  if (!cfg) return new NextResponse(null, { status: 404 });
  const sp = req.nextUrl.searchParams;
  const challenge = sp.get("hub.challenge") ?? "";
  if (sp.get("hub.mode") !== "subscribe" || !safeEqual(sp.get("hub.verify_token") ?? "", cfg.verifyToken) || !/^[\w-]{1,200}$/.test(challenge)) {
    return new NextResponse(null, { status: 403 });
  }
  return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(req: NextRequest) {
  const cfg = whatsappConfig();
  if (!cfg) return new NextResponse(null, { status: 404 });
  const raw = await req.text();
  if (raw.length > 500_000) return new NextResponse(null, { status: 413 });
  if (!verifyMetaSignature(cfg.appSecret, raw, req.headers.get("x-hub-signature-256"))) {
    return new NextResponse(null, { status: 401 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const messages = parseWhatsappWebhook(body);
  if (messages.length) after(() => processWhatsappMessages(cfg, messages));
  return NextResponse.json({ received: true });
}
