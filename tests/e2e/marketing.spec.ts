import { expect, test } from "@playwright/test";

test("Startseite zeigt Kernbotschaft und Handlungsaufforderungen", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Dein digitaler Mitarbeiter");
  await expect(page.getByRole("link", { name: "Jetzt kostenlos testen" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Demo ansehen" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Funktionen entdecken" })).toBeVisible();
});

test("Preisseite lädt Tarife aus der Datenbank", async ({ page }) => {
  await page.goto("/preise");
  await expect(page.getByText(/^49,00\s€/)).toBeVisible();
  await expect(page.getByText(/^99,00\s€/)).toBeVisible();
  await expect(page.getByText(/^149,00\s€/)).toBeVisible();
  await expect(page.getByText("Individuell", { exact: true })).toHaveCount(0);
});

test("Rechtstexte sind als ungeprüfter Entwurf gekennzeichnet", async ({ page }) => {
  for (const path of ["/impressum", "/datenschutz", "/agb"]) {
    await page.goto(path);
    await expect(page.getByText("Entwurf – nicht juristisch geprüft.")).toBeVisible();
  }
});

test("Geschützte Bereiche leiten ohne Anmeldung zum Login", async ({ page }) => {
  await page.goto("/dashboard/kunden");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Fkunden/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
});

test("Kontaktformular speichert Anfrage und behält Eingaben bei Fehlern", async ({ page }) => {
  // Eigene (simulierte) Client-IP, damit die Ratenbegrenzung andere Testläufe nicht beeinflusst.
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 250)}` });
  await page.goto("/kontakt?betreff=demo");
  await page.getByLabel("Name", { exact: true }).fill("E2E Tester");
  await page.getByLabel("E-Mail", { exact: true }).fill("e2e-kontakt@example.test");
  await page.getByLabel("Nachricht").fill("Bitte um eine kurze Vorführung, danke.");
  await page.getByRole("button", { name: "Nachricht senden" }).click();
  await expect(page.getByText("Bitte stimmen Sie der Verarbeitung")).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("E2E Tester");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Nachricht senden" }).click();
  await expect(page.getByText("Vielen Dank!")).toBeVisible();
});
