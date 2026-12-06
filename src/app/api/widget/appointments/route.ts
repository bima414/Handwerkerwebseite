import type { NextRequest } from "next/server";
import { businessFor, handle, json, limit, preflight, readJson } from "../_lib";
import { appointmentSchema } from "@/lib/widget/schemas";
import { authorizeConversation, requestAppointment } from "@/lib/widget/service";

export const OPTIONS = preflight;

export async function POST(req: NextRequest) {
  return handle(async () => {
    const body = appointmentSchema.parse(await readJson(req));
    await limit(req, `appt:${body.business}`, 5, 3600);
    const wb = await businessFor(req, body.business);
    const conv = await authorizeConversation(wb, body.conversation, req.headers.get("x-widget-token"));
    const result = await requestAppointment(wb, conv, body.start, body.service);
    return json(result, 201);
  });
}
