import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { NAV_ITEMS } from "../../src/components/dashboard/nav-items";
import { adminClient } from "../helpers/supabase";
import { createPlatformAdmin, deleteUser, freshCode, type TestAdmin } from "../helpers/mfa";

// Vorführmodus: Admin legt den Musterbetrieb an, im Dashboard wird umgeschaltet, eine Beispielanfrage geht ein.

test.describe.configure({ mode: "serial", timeout: 120_000 });

const email = `e2e-muster-${randomUUID().slice(0, 8)}@example.test`;
const password = "Muster-Passwort-2026";
const SHOTS = process.env.DEMO_SCREENSHOTS;
let admin: TestAdmin;
if (SHOTS) test.use({ deviceScaleFactor: 2 });

test.beforeAll(async () => {
  admin = await createPlatformAdmin({ withFactor: true, label: "demo" });
});
test.afterAll(async () => {
  const db = adminClient();
  const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 });
  const u = users.users.find((x) => x.email === email);
  if (u) {
    const { data } = await db.from("business_members").select("business_id").eq("user_id", u.id);
    for (const m of data ?? []) await db.from("businesses").delete().eq("id", m.business_id);
    await db.auth.admin.deleteUser(u.id);
  }
  await deleteUser(admin);
});

const menu = (page: Page) => page.getByRole("navigation", { name: "Hauptnavigation" }).getByRole("link");
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
async function login(page: Page, mail: string, pw: string, next: string) {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 250)}` });
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(mail);
  await page.getByLabel("Passwort", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Anmelden" }).click();
}

test("Admin legt den Musterbetrieb an", async ({ page }) => {
  await login(page, admin.email, admin.password, "/admin/betriebe");
  await page.getByLabel("Code aus der App").fill(await freshCode(admin.secret!));
  await page.getByRole("button", { name: "Bestätigen" }).click();
  await page.getByRole("link", { name: "Musterbetrieb anlegen" }).click();
  await page.getByLabel("E-Mail-Adresse (Login)").fill(email);
  await page.getByRole("button", { name: "Musterbetrieb anlegen" }).click();
  await page.getByRole("button", { name: "Einladungslink erstellen" }).click();
  const link = await page.getByTestId("invite-link").inputValue();

  await page.context().clearCookies();
  await page.goto(new URL(link).pathname);
  await page.getByRole("button", { name: "Einladung annehmen und Passwort festlegen" }).click();
  await page.getByLabel("Neues Passwort", { exact: true }).fill(password);
  await page.getByLabel("Passwort wiederholen", { exact: true }).fill(password);
  await page.getByRole("button", { name: /Passwort speichern/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  // Standard: Vorführmodus aus, volles Menü
  await expect(menu(page)).toHaveCount(NAV_ITEMS.length);
});

test("Vorführmodus zeigt nur vier Bereiche und lässt sich wieder ausschalten", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await login(page, email, password, "/dashboard");
  await page.getByRole("button", { name: "Vorführmodus starten" }).click();
  await expect(page.getByRole("heading", { name: "Anfragen", exact: true })).toBeVisible();
  await expect(menu(page)).toHaveText([/Anfragen/, "Termine", "Aufs Handy", "Monatsbericht"]);
  for (const s of ["Website-Chat", "Telefon", "WhatsApp", "E-Mail"]) await expect(page.getByTestId("lead-list").getByText(s, { exact: true }).first()).toBeVisible();
  await shot(page, "1-anfragen");

  await page.getByRole("link", { name: /Sabine Beispiel/ }).click();
  await expect(page.getByText("Etwa 12 Meter, das Haus ist von 1998.")).toBeVisible();
  for (const hidden of ["Kundenakte", "Unterhaltung öffnen", "Rechnung", "Feedback", "Zuständig"]) await expect(page.getByRole("main").getByText(hidden, { exact: true })).toHaveCount(0);
  await page.getByLabel("Status").selectOption("completed");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert.")).toBeVisible();
  // Die Auswahl springt nach dem Speichern nicht auf den alten Wert zurück
  await expect(page.getByLabel("Status")).toHaveValue("completed");
  await shot(page, "2-anfrage-im-detail");

  await menu(page).filter({ hasText: "Termine" }).click();
  await expect(page.getByText("2 Terminwünsche warten")).toBeVisible();
  for (const hidden of ["Terminregeln", "Google Kalender", "Abwesenheiten"]) await expect(page.getByText(hidden, { exact: true })).toHaveCount(0);
  await shot(page, "3-termine");

  await menu(page).filter({ hasText: "Aufs Handy" }).click();
  await page.getByRole("button", { name: "Beispielanfrage auslösen" }).click();
  await expect(page.getByTestId("notification-list").getByText(/Neue Anfrage: /)).toHaveCount(1);
  await shot(page, "4-aufs-handy");

  await menu(page).filter({ hasText: "Monatsbericht" }).click();
  await expect(page.getByTestId("demo-won")).toHaveText("10");
  await expect(page.getByTestId("demo-revenue")).toContainText("13.020,00");
  await shot(page, "5-monatsbericht");

  await page.getByRole("button", { name: "Vorführmodus beenden" }).click();
  await expect(menu(page)).toHaveCount(NAV_ITEMS.length);
  // Auffrischen entfernt die Beispielanfrage aus der Vorführung wieder
  await page.getByRole("button", { name: "Beispieldaten auffrischen" }).click();
  await expect(page.getByRole("heading", { name: "Kundenanfragen" })).toBeVisible();
  await expect(page.getByTestId("lead-list").getByText(/Neumuster|Neuprobe|Neuvorlage/)).toHaveCount(0);
});

test("Auf dem Handy: vier Bereiche und Schalter im Menü", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, email, password, "/dashboard");
  await page.getByRole("button", { name: "Menü öffnen" }).click();
  await page.getByRole("button", { name: "Vorführmodus starten" }).click();
  await expect(page.getByRole("heading", { name: "Anfragen", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shot(page, "6-handy");
});
