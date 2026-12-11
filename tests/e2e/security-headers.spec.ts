import { expect, test, type Page } from "@playwright/test";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import { cookieHeader, createPlatformAdmin, deleteUser, sessionCookies, type TestAdmin } from "../helpers/mfa";

/**
 * Phase 3: Sicherheits-Header bei jeder Antwort, CSP (Report-Only) mit Nonce pro Antwort,
 * und keine Verstöße gegen script-src beim Durchklicken der App.
 */

const APP = path.resolve(process.cwd(), "src/app");

/** Alle statischen Seitenpfade eines App-Verzeichnisses (ohne dynamische Segmente). */
function pagesUnder(dir: string, prefix: string): string[] {
  const root = path.join(APP, dir);
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const full = path.join(d, n);
      if (statSync(full).isDirectory()) return n.startsWith("[") ? [] : walk(full);
      return n === "page.tsx" ? [path.relative(root, d)] : [];
    });
  return walk(root).map((rel) => `${prefix}${rel ? `/${rel.split(path.sep).join("/")}` : ""}`.replace(/\/\([^)]+\)/g, "") || "/");
}

const MARKETING = pagesUnder("(marketing)", "");
const AUTH = pagesUnder("(auth)", "");
const DASHBOARD = pagesUnder("dashboard", "/dashboard");

let tenant: TestTenant;
const PAGE_SLUG = `csp-seite-${Date.now()}`;
let admin: TestAdmin;

test.describe.configure({ mode: "serial", timeout: 180_000 });

test.beforeAll(async () => {
  tenant = await createTenant("csp");
  const db = adminClient();
  await db.from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", tenant.businessId);
  await db.from("subscriptions").update({ plan_id: "premium", status: "active" }).eq("business_id", tenant.businessId);
  admin = await createPlatformAdmin({ withFactor: false, label: "csp" });
  await db.from("business_pages").insert({ business_id: tenant.businessId, slug: PAGE_SLUG, legal_name: "Elektro CSP GmbH", published: true, google_profile_url: "https://maps.app.goo.gl/x" });
});
test.afterAll(async () => {
  await deleteTenant(tenant);
  await deleteUser(admin);
});

function expectBaseHeaders(h: Record<string, string>, what: string) {
  expect(h["strict-transport-security"], what).toBe("max-age=63072000; includeSubDomains; preload");
  expect(h["x-content-type-options"], what).toBe("nosniff");
  expect(h["referrer-policy"], what).toBe("strict-origin-when-cross-origin");
}

function nonceOf(csp: string | undefined): string {
  const m = csp?.match(/script-src[^;]*'nonce-([A-Za-z0-9+/=]+)'/);
  expect(m, `Nonce in ${csp}`).not.toBeNull();
  return m![1];
}

function expectCsp(h: Record<string, string>, html: string, what: string) {
  const csp = h["content-security-policy-report-only"];
  expect(csp, what).toBeDefined();
  const scriptSrc = csp.split(";").find((d) => d.trim().startsWith("script-src"))!;
  expect(scriptSrc).toContain("'strict-dynamic'");
  expect(scriptSrc).not.toContain("'unsafe-inline'");
  expect(scriptSrc).not.toContain("'unsafe-eval'");
  for (const d of ["object-src 'none'", "base-uri 'none'", "report-uri /api/csp-report"]) expect(csp).toContain(d);
  // Feedback-Links dürfen Betriebe einbetten (wie X-Frame-Options in next.config.ts), alle anderen Seiten nicht.
  if (what.startsWith("/feedback/")) expect(csp, what).not.toContain("frame-ancestors");
  else expect(csp, what).toContain("frame-ancestors 'none'");
  const nonce = nonceOf(csp);
  const scripts = html.match(/<script\b[^>]*>/g) ?? [];
  for (const s of scripts) expect(s, `${what}: Skript ohne passende Nonce`).toContain(`nonce="${nonce}"`);
  return nonce;
}

test("jede HTML-Seite hat CSP (Report-Only) mit eigener Nonce pro Antwort und alle Sicherheits-Header", async ({ request }) => {
  const pages = [...MARKETING, ...AUTH, "/feedback/ungueltiger-token-1234567890", "/gibt-es-nicht"];
  expect(MARKETING.length).toBeGreaterThanOrEqual(10);
  const nonces = new Set<string>();
  for (const p of pages) {
    const res = await request.get(p, { maxRedirects: 0 });
    const h = res.headers();
    expectBaseHeaders(h, p);
    if (res.status() === 200 && h["content-type"]?.includes("text/html")) nonces.add(expectCsp(h, await res.text(), p));
  }
  // Zweimal dieselbe Seite: unterschiedliche Nonce.
  const a = nonceOf((await request.get("/")).headers()["content-security-policy-report-only"]);
  const b = nonceOf((await request.get("/")).headers()["content-security-policy-report-only"]);
  expect(a).not.toBe(b);
  expect(nonces.size).toBeGreaterThanOrEqual(MARKETING.length);
});

test("Sicherheits-Header auch bei Weiterleitungen, 403, API, Widget und statischen Dateien", async ({ request }) => {
  const html = await (await request.get("/")).text();
  const asset = html.match(/\/_next\/static\/[^"]+\.js/)![0];
  const checks: { path: string; method?: "GET" | "POST"; headers?: Record<string, string>; status: number }[] = [
    { path: "/dashboard", status: 307 },
    { path: "/admin", status: 307 },
    { path: "/widget.js", status: 200 },
    { path: asset, status: 200 },
    { path: "/favicon.ico", status: 200 },
    { path: "/api/widget/config?business=hw_000000000000000000000000", status: 404 },
    { path: "/api/cron/cleanup", status: 401 },
    { path: "/api/csp-report", method: "POST", headers: { "content-type": "application/csp-report" }, status: 204 },
  ];
  const { jar } = await sessionCookies(admin);
  checks.push({ path: "/admin", headers: { cookie: cookieHeader(jar) }, status: 403 });
  for (const c of checks) {
    const res =
      c.method === "POST"
        ? await request.post(c.path, { headers: c.headers, data: JSON.stringify({ "csp-report": {} }), maxRedirects: 0 })
        : await request.get(c.path, { headers: c.headers, maxRedirects: 0 });
    expect(res.status(), c.path).toBe(c.status);
    expectBaseHeaders(res.headers(), `${c.method ?? "GET"} ${c.path} (${c.status})`);
  }
});

async function collectViolations(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      (window as unknown as { __csp: string[] }).__csp.push(`${e.effectiveDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`);
    });
  });
}

async function violations(page: Page) {
  return page.evaluate(() => (window as unknown as { __csp: string[] }).__csp ?? []);
}

test("beim Durchklicken von Website, Login und Dashboard entstehen keine Verstöße", async ({ page }) => {
  await collectViolations(page);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `192.0.2.${Math.floor(Math.random() * 250)}` });
  const found: string[] = [];
  const visit = async (p: string) => {
    await page.goto(p);
    await page.waitForLoadState("networkidle");
    found.push(...(await violations(page)).map((v) => `${p}: ${v}`));
  };
  for (const p of [...MARKETING, "/login", "/registrieren", "/passwort-vergessen"]) await visit(p);
  // Betriebsseite mit Chatfenster (Widget, strukturierte Daten, Markenfarbe)
  for (const p of [`/betrieb/${PAGE_SLUG}#chat`, `/betrieb/${PAGE_SLUG}/impressum`, `/betrieb/${PAGE_SLUG}/datenschutz`]) await visit(p);

  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(tenant.email);
  await page.getByLabel("Passwort", { exact: true }).fill(tenant.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  for (const p of DASHBOARD) await visit(p);

  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(admin.email);
  await page.getByLabel("Passwort", { exact: true }).fill(admin.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/mfa/);
  await page.getByRole("button", { name: "Einrichtung starten" }).click();
  await expect(page.getByAltText("QR-Code für die Authenticator-App")).toBeVisible();
  found.push(...(await violations(page)).map((v) => `/mfa: ${v}`));

  console.log(`CSP-Verstöße (${found.length}):\n${found.join("\n")}`);
  expect(found).toEqual([]);
});
