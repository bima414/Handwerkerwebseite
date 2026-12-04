import { expect, test } from "@playwright/test";
import { createTenant, deleteTenant, adminClient, type TestTenant } from "../helpers/supabase";

let t: TestTenant;
test.beforeAll(async () => {
  t = await createTenant("e2e-mobile");
  await adminClient().from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
});
test.afterAll(async () => deleteTenant(t));

test("Mobil: Startseite ohne horizontales Scrollen, Menü funktioniert", async ({ page }) => {
  await page.goto("/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByLabel("Menü öffnen").click();
  await page.getByRole("banner").getByRole("link", { name: "Preise" }).click();
  await expect(page).toHaveURL(/\/preise/);
});

test("Mobil: Dashboard-Navigation über das Menü", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(t.email);
  await page.getByLabel("Passwort", { exact: true }).fill(t.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "Menü öffnen" }).click();
  await page.getByRole("link", { name: "Kunden", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/kunden/);
  await expect(page.getByRole("heading", { name: "Kunden" })).toBeVisible();
});
