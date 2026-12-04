import type { NextRequest } from "next/server";
import { businessFor, handle, json, limit, preflight, readJson } from "../_lib";
import { messageSchema, publicIdSchema, uuidSchema } from "@/lib/widget/schemas";
import { authorizeConversation, handleCustomerMessage, listMessages, WidgetError } from "@/lib/widget/service";
import { rateLimit } from "@/lib/security";

export const OPTIONS = preflight;

/** Neue Nachrichten abrufen (z. B. Antworten eines Mitarbeiters nach Übernahme). */
export async function GET(req: NextRequest) {
  return handle(async () => {
    const sp = req.nextUrl.searchParams;
    const publicId = publicIdSchema.parse(sp.get("business"));
    const conversationId = uuidSchema.parse(sp.get("conversation"));
    const after = sp.get("after");
    await limit(req, `poll:${conversationId}`, 60, 60);
    const wb = await businessFor(req, publicId);
    const conv = await authorizeConversation(wb, conversationId, req.headers.get("x-widget-token"));
    const messages = await listMessages(wb, conversationId, after && !Number.isNaN(Date.parse(after)) ? after : undefined);
    return json({ status: conv.status, messages });
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const body = messageSchema.parse(await readJson(req));
    await limit(req, `msg:${body.conversation}`, 20, 600);
    await limit(req, `msg-ip:${body.business}`, 60, 3600);
    const wb = await businessFor(req, body.business);
    // Kostenschutz: Obergrenze an KI-Nachrichten pro Betrieb und Tag.
    if (!(await rateLimit(`widget:daily:${wb.business.id}`, 3000, 86400))) {
      throw new WidgetError(429, "rate_limited", "Der Chat ist heute stark ausgelastet. Bitte rufen Sie uns an.");
    }
    const conv = await authorizeConversation(wb, body.conversation, req.headers.get("x-widget-token"));
    const result = await handleCustomerMessage(wb, body.conversation, conv.status, body.content);
    return json(result);
  });
}
