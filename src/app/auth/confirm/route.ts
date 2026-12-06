import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_TYPES: EmailOtpType[] = ["signup", "email", "recovery", "email_change", "invite", "magiclink"];

/**
 * Bestätigungslink aus den Supabase-E-Mails im token_hash-Verfahren.
 * Anders als /auth/callback (PKCE) braucht dieser Weg keinen Cookie aus dem Browser, in dem
 * registriert wurde. Der Link funktioniert daher auch, wenn die Mail-App ihn in einem anderen
 * Browser öffnet. Voraussetzung: Die E-Mail-Vorlagen in Supabase verlinken auf diese Route.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const nextParam = searchParams.get("next") ?? (type === "recovery" ? "/passwort-neu" : "/onboarding");
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") && !nextParam.startsWith("/\\") ? nextParam : "/dashboard";

  if (tokenHash && type && ALLOWED_TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }
  return NextResponse.redirect(`${origin}/login?fehler=link`);
}
