import { expect, test } from "@playwright/test";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

/** Einstellungen für Push und Kunden-E-Mails, Service Worker und Web-App-Manifest. */
let t: TestTenant;

test.describe.configure({ mode: "serial" });


test.beforeAll(async () => {
  t = await createTenant("e2e-push");
  await adminClient().from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
  await adminClient().from("subscriptions").update({ plan_id: "premium", status: "active" }).eq("business_id", t.businessId);
});

test.afterAll(async () => {
  await deleteTenant(t);
});

test("Einstellungen zeigen Push fürs Gerät und speichern die Kunden-E-Mails", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(t.email);
  await page.getByLabel("Passwort", { exact: true }).fill(t.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  // Headless Chromium meldet Mitteilungen immer als blockiert; für die Anzeige den Ausgangszustand eines normalen Browsers nachbilden.
  await page.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "default" }));
  await page.goto("/dashboard/einstellungen");

  await expect(page.getByTestId("push-settings")).toHaveAttribute("data-status", "off");
  await expect(page.getByRole("button", { name: "Auf diesem Gerät einschalten" })).toBeVisible();
  await expect(page.getByText("Für Ihr Konto ist noch kein Gerät angemeldet.")).toBeVisible();
  await expect(page.getByText(/enthält keine Kundendaten/)).toBeVisible();

  const confirmation = page.getByRole("checkbox", { name: /Eingangsbestätigung an Kunden/ });
  const auto = page.getByRole("checkbox", { name: /Bewertungsbitte automatisch/ });
  await expect(confirmation).toBeChecked();
  await expect(auto).not.toBeChecked();
  await confirmation.uncheck();
  await auto.check();
  await page.locator("form").filter({ has: confirmation }).getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("E-Mail-Einstellungen gespeichert.")).toBeVisible();
  const { data } = await adminClient().from("business_settings").select("lead_confirmation_email, auto_feedback_request").eq("business_id", t.businessId).single();
  expect(data).toEqual({ lead_confirmation_email: false, auto_feedback_request: true });
});

test("Service Worker und Manifest werden ausgeliefert", async ({ request }) => {
  const sw = await request.get("/sw.js");
  expect(sw.status()).toBe(200);
  expect(sw.headers()["content-type"]).toContain("javascript");
  expect(sw.headers()["cache-control"]).toContain("no-cache");
  expect(await sw.text()).toContain("showNotification");
  const manifest = await request.get("/manifest.webmanifest");
  expect(await manifest.json()).toMatchObject({ start_url: "/dashboard", display: "standalone" });
});
