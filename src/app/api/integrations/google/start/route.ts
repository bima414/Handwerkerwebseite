import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env";
import { authorizationUrl, googleCalendarConfigured, newOAuthState, sealState } from "@/lib/integrations/google-calendar";
import { calendarManager, COOKIE, COOKIE_PATH } from "../_auth";

export const dynamic = "force-dynamic";

const back = (code: string) => NextResponse.redirect(`${serverEnv.appUrl}/dashboard/termine?google=${code}`, 303);

export async function GET() {
  const ctx = await calendarManager();
  if (!ctx) return back("keine-berechtigung");
  if (!googleCalendarConfigured()) return back("nicht-eingerichtet");

  const state = newOAuthState(ctx.business.id, ctx.userId);
  const res = NextResponse.redirect(authorizationUrl(state), 303);
  res.cookies.set(COOKIE, sealState(state), {
    httpOnly: true,
    secure: serverEnv.appUrl.startsWith("https://"),
    sameSite: "lax",
    path: COOKIE_PATH,
    maxAge: 600,
  });
  return res;
}
