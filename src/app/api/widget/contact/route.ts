import type { NextRequest } from "next/server";
import { businessFor, handle, json, limit, preflight, readJson } from "../_lib";
import { contactSchema } from "@/lib/widget/schemas";
import { authorizeConversation, createLeadFromConversation } from "@/lib/widget/service";

export const OPTIONS = preflight;

/** Kontaktformular im Widget → Kunde + Anfrage im CRM des Betriebs. */
export async function POST(req: NextRequest) {
  return handle(async () => {
    const body = contactSchema.parse(await readJson(req));
    await limit(req, `contact:${body.business}`, 5, 3600);
    const wb = await businessFor(req, body.business);
    const conv = await authorizeConversation(wb, body.conversation, req.headers.get("x-widget-token"));
    const leadId = await createLeadFromConversation(wb, conv, body);
    return json({ ok: true, lead: leadId }, 201);
  });
}
