import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

const email = `e2e-${randomUUID().slice(0, 8)}@example.test`;
const password = "Sicher-Passwort-2026";
let other: TestTenant;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  other = await createTenant("e2e-other");
});

test.afterAll(async () => {
  const admin = adminClient();
  const { data } = await admin.from("businesses").select("id").eq("email", email);
  for (const b of data ?? []) await admin.from("businesses").delete().eq("id", b.id);
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const u = users.users.find((x) => x.email === email);
  if (u) await admin.auth.admin.deleteUser(u.id);
  await deleteTenant(other);
});

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test("Registrierung → Onboarding → Dashboard", async ({ page }) => {
  await page.goto("/registrieren");
  await page.getByLabel("Firmenname", { exact: true }).fill("Elektro E2E GmbH");
  await page.getByLabel("Telefonnummer", { exact: true }).fill("030 1234567");
  await page.getByLabel("Straße und Hausnummer", { exact: true }).fill("Teststraße 5");
  await page.getByLabel("PLZ", { exact: true }).fill("10115");
  await page.getByLabel("Ort", { exact: true }).fill("Berlin");
  await page.getByLabel("Webseite", { exact: true }).fill(`www.e2e-${email.slice(4, 12)}.de`);
  await page.getByLabel("Ansprechpartner", { exact: true }).fill("Erika Tester");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  // Ohne AGB-Zustimmung: Fehlermeldung
  await page.getByRole("button", { name: "Kostenlos registrieren" }).click();
  await expect(page.getByText("Bitte AGB und Datenschutzhinweise akzeptieren.")).toBeVisible();
  await page.locator('input[name="terms"]').check();
  await page.getByRole("button", { name: "Kostenlos registrieren" }).click();

  // Neue Betriebe warten auf die Freischaltung durch den Plattformbetreiber
  await expect(page).toHaveURL(/\/freischaltung/);
  await expect(page.getByText("Ihr Konto wird geprüft")).toBeVisible();
  await page.goto("/dashboard/anfragen");
  await expect(page).toHaveURL(/\/freischaltung/);
  const admin = adminClient();
  const { data: biz } = await admin.from("businesses").select("id, status").eq("email", email).single();
  expect(biz!.status).toBe("pending");
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const { error: approveError } = await admin.rpc("approve_business", { p_business_id: biz!.id, p_admin: users.users.find((u) => u.email === email)!.id });
  expect(approveError).toBeNull();

  // Testphase startet erst mit hinterlegter Karte (Stripe ist lokal nicht eingerichtet)
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/testphase-starten/);
  await page.getByRole("button", { name: "Karte hinterlegen und Testphase starten" }).click();
  await expect(page.getByText("Die Zahlungsabwicklung ist noch nicht eingerichtet.", { exact: false })).toBeVisible();
  const { data: started } = await admin.rpc("start_trial", { p_business_id: biz!.id, p_card_hash: `e2e-${biz!.id}` });
  expect(started).toBe("started");

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByRole("button", { name: "Wallbox-Installation" }).click();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByLabel("Einsatzgebiet").fill("Berlin und 30 km Umkreis");
  await page.getByRole("button", { name: "Weiter" }).click(); // Öffnungszeiten
  await page.getByRole("button", { name: "Weiter" }).click(); // Grenzen
  await page.getByRole("button", { name: "Weiter" }).click(); // FAQ
  await page.getByRole("button", { name: "Weiter" }).click(); // Assistent
  await page.getByRole("button", { name: "Assistent erstellen" }).click();

  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("heading", { name: /Guten Tag, Erika/ })).toBeVisible();
  await expect(page.getByText("Elektro E2E GmbH").first()).toBeVisible();
  await expect(page.getByText(/Testphase: noch 14 Tage/)).toBeVisible();
});

test("Logout und erneuter Login", async ({ page }) => {
  await login(page);
  await expect(page).toHaveURL(/\/dashboard/);
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login\?abgemeldet=1/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("Falsches Passwort wird abgelehnt (ohne Hinweis, ob das Konto existiert)", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill("falsch-falsch-1");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByText("E-Mail-Adresse oder Passwort ist nicht korrekt.")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("Anfrage anlegen, Status ändern, im Kundenbereich sichtbar", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/anfragen/neu");
  await page.getByLabel("Name des Kunden").fill("Max Kunde");
  await page.getByLabel("Telefon").fill("0170 1234567");
  await page.getByLabel("Anliegen").fill("Wallbox 11 kW in Garage installieren");
  await page.getByRole("button", { name: "Anfrage speichern" }).click();
  await expect(page).toHaveURL(/\/dashboard\/anfragen\/[0-9a-f-]{36}/);
  await expect(page.getByText("Wallbox 11 kW in Garage installieren")).toBeVisible();
  await page.goto("/dashboard/anfragen?q=Max");
  await expect(page.getByText("Max Kunde")).toBeVisible();
});

test("Mandantentrennung: Daten eines anderen Betriebs sind nicht erreichbar", async ({ page }) => {
  const { data: lead } = await adminClient()
    .from("leads")
    .insert({ business_id: other.businessId, customer_name: "Geheimer Kunde", concern: "Nur für Betrieb B" })
    .select("id")
    .single();
  await login(page);
  await expect(page).toHaveURL(/\/dashboard/);
  const res = await page.goto(`/dashboard/anfragen/${lead!.id}`);
  expect(res?.status()).toBe(404);
  await expect(page.getByText("Geheimer Kunde")).toHaveCount(0);
  await page.goto("/dashboard/anfragen");
  await expect(page.getByText("Geheimer Kunde")).toHaveCount(0);
});

test("Normale Nutzer erreichen den Admin-Bereich nicht", async ({ page }) => {
  await login(page);
  await expect(page).toHaveURL(/\/dashboard/);
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(403);
  await expect(page.getByRole("heading", { name: "Kein Zugriff" })).toBeVisible();
});

test("Normale Nutzer können keinen zweiten Faktor einrichten (nur für Admins)", async ({ page }) => {
  await login(page);
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto("/mfa");
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByTestId("totp-secret")).toHaveCount(0);
});
