import { NextResponse, type NextRequest } from "next/server";
import { serverEnv } from "@/lib/env";
import { logActivity, logError } from "@/lib/audit";
import { createClient } from "@/lib/supabase/server";
import { completeConnection, googleCalendarConfigured, openState } from "@/lib/integrations/google-calendar";
import { calendarManager, COOKIE, COOKIE_PATH } from "../_auth";

export const dynamic = "force-dynamic";

function back(code: string) {
  const res = NextResponse.redirect(`${serverEnv.appUrl}/dashboard/termine?google=${code}`, 303);
  res.cookies.set(COOKIE, "", { path: COOKIE_PATH, maxAge: 0 });
  return res;
}

export async function GET(req: NextRequest) {
  if (!googleCalendarConfigured()) return back("nicht-eingerichtet");
  const sp = req.nextUrl.searchParams;
  const saved = openState(req.cookies.get(COOKIE)?.value);
  // Schutz gegen untergeschobene Rückkehr-Links (CSRF): state muss zum signierten Cookie dieses Browsers passen.
  if (!saved || sp.get("state") !== saved.state) return back("abgelaufen");
  if (sp.get("error")) return back("abgebrochen");
  const code = sp.get("code");
  if (!code) return back("abgebrochen");

  // Derselbe Nutzer, derselbe Betrieb, immer noch berechtigt.
  const ctx = await calendarManager();
  if (!ctx || ctx.userId !== saved.userId || ctx.business.id !== saved.businessId) return back("keine-berechtigung");

  try {
    const { canWrite } = await completeConnection(ctx.business.id, code, saved.verifier);
    await logActivity(await createClient(), {
      businessId: ctx.business.id,
      actorId: ctx.userId,
      action: "integration.google_calendar.connected",
      metadata: { can_write: canWrite },
    });
    return back(canWrite ? "verbunden" : "nur-lesen");
  } catch (error) {
    await logError("google_calendar.connect", error, {}, ctx.business.id);
    return back("fehler");
  }
}
