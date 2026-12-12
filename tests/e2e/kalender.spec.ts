import { expect, test } from "@playwright/test";
import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { createTenant, deleteTenant, adminClient, type TestTenant } from "../helpers/supabase";

/** Wochenkalender im Dashboard: Termine und Abwesenheiten erscheinen am richtigen Tag, ohne CSP-Verstoß. */

let t: TestTenant;
const TZ = "Europe/Berlin";
// Mittwoch der nächsten Woche (unabhängig vom heutigen Wochentag)
const now = new Date();
const isoDay = Number(formatInTimeZone(now, TZ, "i"));
const wednesday = formatInTimeZone(new Date(now.getTime() + (7 - isoDay + 3) * 86400_000), TZ, "yyyy-MM-dd");
const thursday = formatInTimeZone(new Date(fromZonedTime(`${wednesday}T12:00:00`, TZ).getTime() + 86400_000), TZ, "yyyy-MM-dd");

test.beforeAll(async () => {
  t = await createTenant("e2e-kalender");
  const admin = adminClient();
  await admin.from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
  const at = (date: string, hhmm: string) => fromZonedTime(`${date}T${hhmm}:00`, TZ).toISOString();
  const { error } = await admin.from("appointments").insert([
    { business_id: t.businessId, title: "Wallbox montieren", starts_at: at(wednesday, "09:00"), ends_at: at(wednesday, "11:00"), status: "confirmed", source: "manual" },
    { business_id: t.businessId, title: "Zählerschrank prüfen", starts_at: at(wednesday, "13:30"), ends_at: at(wednesday, "14:30"), status: "requested", source: "widget" },
  ]);
  if (error) throw error;
  const off = await admin.from("time_off").insert({ business_id: t.businessId, starts_at: at(thursday, "00:00"), ends_at: at(thursday, "23:59"), reason: "Fortbildung" });
  if (off.error) throw off.error;
});
test.afterAll(async () => deleteTenant(t));

test("Wochenkalender zeigt Termine, Anfragen und Abwesenheiten der gewählten Woche", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => (window as unknown as { __csp: string[] }).__csp.push(`${e.effectiveDirective} ${e.blockedURI}`));
  });
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(t.email);
  await page.getByLabel("Passwort", { exact: true }).fill(t.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto("/dashboard/termine");
  await expect(page.getByRole("link", { name: "Woche", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Nächste Woche" }).or(page.getByRole("link", { name: "Nächste Woche" })).click();
  await expect(page).toHaveURL(/woche=/);

  const confirmed = page.getByRole("link", { name: /09:00.*Wallbox montieren/ });
  const requested = page.getByRole("link", { name: /13:30.*Anfrage/ });
  await expect(confirmed).toBeVisible();
  await expect(requested).toBeVisible();
  await expect(page.getByText("Abwesend: Fortbildung")).toBeVisible();

  // Der Termin am Vormittag steht über dem am Nachmittag, beide in derselben Spalte
  const a = (await confirmed.boundingBox())!;
  const b = (await requested.boundingBox())!;
  expect(a.y).toBeLessThan(b.y);
  expect(Math.abs(a.x - b.x)).toBeLessThan(2);
  expect(a.height).toBeGreaterThan(b.height * 1.5);

  await page.screenshot({ path: process.env.E2E_SCREENSHOT ?? "test-results/kalender.png", fullPage: true });
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);

  await requested.click();
  await expect(page).toHaveURL(/ansicht=liste#termin-/);
  await expect(page.getByRole("button", { name: "Bestätigen" })).toBeVisible();
});
