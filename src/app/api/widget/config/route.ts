import type { NextRequest } from "next/server";
import { businessFor, handle, json, limit, preflight } from "../_lib";
import { publicIdSchema } from "@/lib/widget/schemas";
import { publicConfig } from "@/lib/widget/service";

export const OPTIONS = preflight;

export async function GET(req: NextRequest) {
  return handle(async () => {
    const publicId = publicIdSchema.parse(req.nextUrl.searchParams.get("business"));
    await limit(req, `config:${publicId}`, 120, 60);
    const wb = await businessFor(req, publicId);
    return json(publicConfig(wb));
  });
}
