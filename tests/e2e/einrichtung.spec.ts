import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { adminClient } from "../helpers/supabase";
import { createPlatformAdmin, deleteUser, freshCode, type TestAdmin } from "../helpers/mfa";

// "Wir richten das für Sie ein": Plattformbetreiber legt Betrieb und KI-Mitarbeiter an, schickt den
// Einladungslink, der Inhaber setzt sein Passwort und landet im Dashboard mit Monatsbericht.

test.describe.configure({ mode: "serial", timeout: 120_000 });

const ownerEmail = `e2e-inhaber-${randomUUID().slice(0, 8)}@example.test`;
const ownerPassword = "Inhaber-Passwort-2026";
let admin: TestAdmin;
let invitePath = "";

test.beforeAll(async () => {
  admin = await createPlatformAdmin({ withFactor: true, label: "setup" });
});
test.afterAll(async () => {
  const db = adminClient();
  const { data } = await db.from("businesses").select("id").eq("email", ownerEmail);
  for (const b of data ?? []) await db.from("businesses").delete().eq("id", b.id);
  const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 });
  const u = users.users.find((x) => x.email === ownerEmail);
  if (u) await db.auth.admin.deleteUser(u.id);
  await deleteUser(admin);
});

async function adminLogin(page: Page) {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 250)}` });
  await page.goto("/login?next=%2Fadmin%2Fbetriebe");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(admin.email);
  await page.getByLabel("Passwort", { exact: true }).fill(admin.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.getByLabel("Code aus der App").fill(await freshCode(admin.secret!));
  await page.getByRole("button", { name: "Bestätigen" }).click();
  await expect(page.getByRole("heading", { name: "Betriebe" })).toBeVisible();
}

test("Admin richtet Betrieb und KI-Mitarbeiter ein und erstellt den Einladungslink", async ({ page }) => {
  await adminLogin(page);
  await page.getByRole("link", { name: "Betrieb für Kunden einrichten" }).click();

  const form = page.getByTestId("setup-form");
  await form.getByLabel("Firmenname").fill("Elektro Eingerichtet GmbH");
  await form.getByLabel("Telefonnummer des Betriebs").fill("030 7654321");
  await form.getByLabel("Straße und Hausnummer").fill("Musterweg 3");
  await form.getByLabel("PLZ").fill("10115");
  await form.getByLabel("Ort").fill("Berlin");
  await form.getByLabel("Webseite").fill(`www.eingerichtet-${randomUUID().slice(0, 8)}.de`);
  await form.getByLabel("Name", { exact: true }).fill("Ines Inhaber");
  await form.getByLabel("E-Mail-Adresse (Login)").fill(ownerEmail);
  await form.locator('input[name="trial_without_card"]').check();
  await page.getByRole("button", { name: "Betrieb anlegen und weiter" }).click();

  // Schritt 2: Onboarding-Assistent im Namen des Betriebs
  await expect(page.getByRole("heading", { name: "KI-Mitarbeiter für Elektro Eingerichtet GmbH einrichten" })).toBeVisible();
  await page.getByRole("button", { name: "Wallbox-Installation" }).click();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByLabel("Einsatzgebiet").fill("Berlin und 20 km Umkreis");
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Assistent erstellen" }).click();

  // Schritt 3: Einladungslink und Widget-Code
  const card = page.getByTestId("setup-card");
  await expect(card.getByText("✓ KI-Mitarbeiter eingerichtet")).toBeVisible();
  await expect(card.getByText("<script")).toBeVisible();
  await card.getByRole("button", { name: "Einladungslink erstellen" }).click();
  const link = await page.getByTestId("invite-link").inputValue();
  expect(link).toMatch(/\/einladung\/[A-Za-z0-9_-]{43}$/);
  invitePath = new URL(link).pathname;
  await page.reload();
  await expect(page.getByTestId("invite-status")).toContainText("Einladungslink offen");

  // Datenschutz: Einrichtungsseite zeigt keine Gesprächsinhalte
  await expect(page.getByText("keine Chat- oder Kundeninhalte")).toBeVisible();
});

test("Inhaber nimmt die Einladung an, setzt sein Passwort und sieht Dashboard und Monatsbericht", async ({ page }) => {
  expect(invitePath).not.toBe("");
  // Nur Öffnen verbraucht den Link nicht (Link-Vorschau in Messengern)
  await page.goto(invitePath);
  await page.goto(invitePath);
  await page.getByRole("button", { name: "Einladung annehmen und Passwort festlegen" }).click();
  await expect(page).toHaveURL(/\/passwort-neu/);
  await page.getByLabel("Neues Passwort", { exact: true }).fill(ownerPassword);
  await page.getByLabel("Passwort wiederholen", { exact: true }).fill(ownerPassword);
  await page.getByRole("button", { name: /Passwort speichern/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText("Elektro Eingerichtet GmbH").first()).toBeVisible();

  await page.getByRole("link", { name: "Monatsbericht" }).first().click();
  await expect(page.getByRole("heading", { name: /Monatsbericht/ })).toBeVisible();
  await expect(page.getByTestId("report-headline")).toContainText("keine Anfragen über das Chatwidget");

  // Zweites Einlösen klappt nicht
  await page.context().clearCookies();
  await page.goto(invitePath);
  await page.getByRole("button", { name: "Einladung annehmen und Passwort festlegen" }).click();
  await expect(page.getByText("ungültig, abgelaufen oder wurde schon benutzt")).toBeVisible();
});
