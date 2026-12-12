import { expect, test, type Page } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

/**
 * Erfolgsmessung im Dashboard und Google-Weiterleitung im Feedback.
 * Kernregel: Jeder Kunde sieht den Google-Knopf, egal ob er 1 oder 5 Sterne vergibt.
 */
let t: TestTenant;
const GOOGLE_URL = "https://g.page/r/E2E-TEST/review";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  t = await createTenant("e2e-funnel");
  const admin = adminClient();
  await admin.from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
  await admin.from("subscriptions").update({ plan_id: "premium", status: "active" }).eq("business_id", t.businessId);

  // Zwei Widget-Anfragen: eine mit bezahlter Rechnung über 1.200 €, eine ohne Ergebnis
  const { data: won } = await admin
    .from("leads")
    .insert({ business_id: t.businessId, customer_name: "Widget Kunde", concern: "Wallbox", source: "widget", status: "completed" })
    .select("id")
    .single();
  await admin.from("leads").insert({ business_id: t.businessId, customer_name: "Nur gefragt", concern: "Preis?", source: "widget" });
  const { data: inv } = await t.client.from("invoices").insert({ business_id: t.businessId, lead_id: won!.id, net_total_cents: 120_000 }).select("id").single();
  await t.client.from("invoices").update({ status: "approved", approved_by: t.userId, approved_at: new Date().toISOString(), number: "R-E2E-1" }).eq("id", inv!.id);
  await t.client.from("invoices").update({ status: "paid" }).eq("id", inv!.id);
});

test.afterAll(async () => {
  await deleteTenant(t);
});

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(t.email);
  await page.getByLabel("Passwort", { exact: true }).fill(t.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

async function feedbackToken() {
  const token = randomBytes(32).toString("base64url");
  const { error } = await adminClient()
    .from("feedback")
    .insert({ business_id: t.businessId, token_hash: createHash("sha256").update(token).digest("hex") });
  if (error) throw error;
  return token;
}

test("Dashboard zeigt Anfragen, Aufträge und Umsatz aus dem Widget", async ({ page }) => {
  await login(page);
  await expect(page.getByTestId("funnel-leads")).toHaveText("2");
  await expect(page.getByTestId("funnel-won")).toHaveText("1");
  await expect(page.getByText("Abschlussquote 50 %")).toBeVisible();
  await expect(page.getByTestId("funnel-revenue")).toContainText("1.200,00");
  await page.getByRole("link", { name: "Letzte 30 Tage" }).click();
  await expect(page).toHaveURL(/zeitraum=30/);
});

test("Google-Link nur mit Google-Domain speicherbar", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/feedback");
  const input = page.getByLabel("Google-Bewertungslink");
  await input.fill("https://evil.example/review");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText(/Bewertungslink aus Ihrem Google-Unternehmensprofil/)).toBeVisible();
  await input.fill(GOOGLE_URL);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Google-Bewertungslink gespeichert.")).toBeVisible();
});

for (const stars of [1, 5]) {
  test(`nach ${stars} Stern(en) erscheint derselbe Google-Knopf`, async ({ page }) => {
    const token = await feedbackToken();
    await page.route("https://g.page/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<h1>Google</h1>" }));
    await page.goto(`/feedback/${token}`);
    await page.getByRole("button", { name: `${stars} von 5 Sternen` }).click();
    await page.getByRole("button", { name: "Bewertung absenden" }).click();
    await expect(page.getByText("Vielen Dank für Ihre Rückmeldung!")).toBeVisible();
    const google = page.getByTestId("google-review");
    await expect(google).toHaveCount(1);
    await google.getByRole("button", { name: "Auf Google bewerten" }).click();
    await expect(page).toHaveURL(GOOGLE_URL);

    const { data } = await adminClient()
      .from("feedback")
      .select("rating, google_redirect_at")
      .eq("token_hash", createHash("sha256").update(token).digest("hex"))
      .single();
    expect(data!.rating).toBe(stars);
    expect(data!.google_redirect_at).not.toBeNull();
  });
}
