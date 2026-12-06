import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";
import { checkAdminAccess } from "@/lib/auth/admin-access";
import { buildCsp, createNonce, CSP_HEADER, CSP_REPORT_PATH, isFrameablePath } from "@/lib/csp";

const PROTECTED_PREFIXES = ["/dashboard", "/onboarding", "/admin", "/mfa"];
// Nur hier wird die Supabase-Sitzung erneuert (spart bei öffentlichen Seiten den Aufruf von Supabase Auth).
const SESSION_PREFIXES = [...PROTECTED_PREFIXES, "/login", "/registrieren"];

const isUnder = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

function forbidden(path: string, access: "not_admin" | "mfa_required") {
  const body =
    access === "mfa_required"
      ? `<!doctype html><html lang="de"><meta charset="utf-8"><title>Zweiter Faktor erforderlich</title><body><h1>Zweiter Faktor erforderlich</h1><p>Der Admin-Bereich ist nur mit bestätigtem zweiten Faktor erreichbar.</p><p><a href="/mfa?next=${encodeURIComponent(path)}">Zur Bestätigung</a></p></body></html>`
      : `<!doctype html><html lang="de"><meta charset="utf-8"><title>Kein Zugriff</title><body><h1>Kein Zugriff</h1><p>Dieser Bereich ist Plattform-Admins vorbehalten.</p><p><a href="/dashboard">Zum Dashboard</a></p></body></html>`;
  return new NextResponse(body, {
    status: 403,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-admin-access": access },
  });
}

/**
 * 1. CSP mit Nonce pro Antwort (Report-Only). Next.js liest die Nonce aus dem Request-Header und setzt sie an
 *    seine Skripte.
 * 2. Erneuert die Supabase-Sitzung und leitet Unangemeldete von geschützten Bereichen um.
 * 3. Admin-Bereich: Plattform-Admin mit zweitem Faktor (aal2), sonst 403 – für jede Anfrage, auch Server Actions.
 * Die übrige Autorisierung erfolgt im Data Access Layer (src/lib/auth) und per RLS.
 */
export async function proxy(request: NextRequest) {
  const nonce = createNonce();
  const csp = buildCsp(nonce, { frameable: isFrameablePath(request.nextUrl.pathname) });
  const withCsp = <T extends NextResponse>(res: T): T => {
    res.headers.set(CSP_HEADER, csp);
    res.headers.set("Reporting-Endpoints", `csp="${request.nextUrl.origin}${CSP_REPORT_PATH}"`);
    return res;
  };
  const forward = () => {
    const headers = new Headers(request.headers);
    headers.set(CSP_HEADER, csp);
    headers.set("x-nonce", nonce);
    return NextResponse.next({ request: { headers } });
  };

  const path = request.nextUrl.pathname;
  let response = forward();
  if (!SESSION_PREFIXES.some((p) => isUnder(path, p))) return withCsp(response);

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
          response = forward();
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && PROTECTED_PREFIXES.some((p) => isUnder(path, p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(path)}`;
    return withCsp(NextResponse.redirect(url));
  }

  if (user && isUnder(path, "/admin")) {
    const access = await checkAdminAccess(supabase);
    if (access !== "ok") {
      const denied = forbidden(path, access === "mfa_required" ? "mfa_required" : "not_admin");
      response.cookies.getAll().forEach((c) => denied.cookies.set(c));
      return withCsp(denied);
    }
  }

  return withCsp(response);
}

export const config = {
  // Alle Seiten außer statischen Dateien, Bildoptimierung, Widget-Skript und API-Routen.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|widget.js|api/).*)"],
};
