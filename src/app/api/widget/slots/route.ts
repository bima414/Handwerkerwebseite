import type { NextRequest } from "next/server";
import { businessFor, handle, json, limit, preflight } from "../_lib";
import { publicIdSchema, uuidSchema } from "@/lib/widget/schemas";
import { authorizeConversation, getSlots } from "@/lib/widget/service";

export const OPTIONS = preflight;

export async function GET(req: NextRequest) {
  return handle(async () => {
    const sp = req.nextUrl.searchParams;
    const publicId = publicIdSchema.parse(sp.get("business"));
    const conversationId = uuidSchema.parse(sp.get("conversation"));
    const service = sp.get("service") ? uuidSchema.parse(sp.get("service")) : undefined;
    await limit(req, `slots:${publicId}`, 30, 600);
    const wb = await businessFor(req, publicId);
    await authorizeConversation(wb, conversationId, req.headers.get("x-widget-token"));
    return json({ slots: await getSlots(wb, service) });
  });
}
