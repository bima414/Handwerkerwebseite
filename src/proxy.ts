import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";
import { checkAdminAccess } from "@/lib/auth/admin-access";

const PROTECTED_PREFIXES = ["/dashboard", "/onboarding", "/admin", "/mfa"];

const isUnder = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

function forbidden(path: string, access: "not_admin" | "mfa_required") {
  const body =
    access === "mfa_required"
      ? `<!doctype html><html lang="de"><meta charset="utf-8"><title>Zweiter Faktor erforderlich</title><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem"><h1>Zweiter Faktor erforderlich</h1><p>Der Admin-Bereich ist nur mit bestätigtem zweiten Faktor erreichbar.</p><p><a href="/mfa?next=${encodeURIComponent(path)}">Zur Bestätigung</a></p></body></html>`
      : `<!doctype html><html lang="de"><meta charset="utf-8"><title>Kein Zugriff</title><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem"><h1>Kein Zugriff</h1><p>Dieser Bereich ist Plattform-Admins vorbehalten.</p><p><a href="/dashboard">Zum Dashboard</a></p></body></html>`;
  return new NextResponse(body, {
    status: 403,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-admin-access": access },
  });
}

/**
 * Erneuert die Supabase-Sitzung (Cookies) und leitet unangemeldete Nutzer von geschützten Bereichen um.
 * Admin-Bereich: Plattform-Admin mit zweitem Faktor (aal2), sonst 403 – für jede Anfrage, auch Server Actions (POST).
 * Die übrige Autorisierung erfolgt im Data Access Layer (src/lib/auth) und per RLS.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  if (!user && PROTECTED_PREFIXES.some((p) => isUnder(path, p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(path)}`;
    return NextResponse.redirect(url);
  }

  if (user && isUnder(path, "/admin")) {
    const access = await checkAdminAccess(supabase);
    if (access === "not_admin" || access === "mfa_required" || access === "anonymous") {
      const denied = forbidden(path, access === "mfa_required" ? "mfa_required" : "not_admin");
      response.cookies.getAll().forEach((c) => denied.cookies.set(c));
      return denied;
    }
  }

  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/onboarding/:path*", "/admin/:path*", "/mfa/:path*", "/login", "/registrieren"],
};
