import type { NextRequest } from "next/server";
import { businessFor, handle, json, limit, preflight, readJson } from "../_lib";
import { startSchema } from "@/lib/widget/schemas";
import { startConversation } from "@/lib/widget/service";

export const OPTIONS = preflight;

/** Startet eine Unterhaltung – nur mit ausdrücklicher Einwilligung in die Datenverarbeitung. */
export async function POST(req: NextRequest) {
  return handle(async () => {
    const body = startSchema.parse(await readJson(req));
    await limit(req, `start:${body.business}`, 10, 3600);
    const wb = await businessFor(req, body.business);
    const { conversationId, token } = await startConversation(wb);
    return json({ conversation: conversationId, token, greeting: wb.settings.greeting }, 201);
  });
}
