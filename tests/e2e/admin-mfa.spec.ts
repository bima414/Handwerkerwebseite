import { expect, test, type Page } from "@playwright/test";
import { createPlatformAdmin, deleteUser, freshCode, type TestAdmin } from "../helpers/mfa";

// Zwei-Faktor-Pflicht für Plattform-Admins gegen den Produktionsbuild (echte HTTP-Antworten des Servers).
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

test.describe.configure({ mode: "serial", timeout: 120_000 });

let admin: TestAdmin;
let recoveryCodes: string[] = [];

test.beforeAll(async () => {
  admin = await createPlatformAdmin({ withFactor: false, label: "e2e" });
});
test.afterAll(async () => deleteUser(admin));

async function login(page: Page, next = "/admin") {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 250)}` });
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(admin.email);
  await page.getByLabel("Passwort", { exact: true }).fill(admin.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
}

test("Admin ohne zweiten Faktor: 403 auf /admin, Einrichtung, danach Zugang", async ({ page }) => {
  await login(page);
  await expect(page).toHaveURL(/\/mfa\?next=%2Fadmin/);
  expect((await page.request.get("/admin")).status()).toBe(403);
  expect((await page.request.get("/admin/betriebe")).status()).toBe(403);

  await page.getByRole("button", { name: "Einrichtung starten" }).click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  admin.secret = secret;
  await page.getByLabel("Code aus der App").fill(await freshCode(secret));
  await page.getByRole("button", { name: "Faktor bestätigen" }).click();

  const list = page.getByRole("list", { name: "Wiederherstellungscodes" });
  await expect(list.getByRole("listitem")).toHaveCount(10);
  recoveryCodes = (await list.getByRole("listitem").allTextContents()).map((c) => c.trim());

  await page.getByRole("link", { name: "Codes gespeichert, weiter" }).click();
  await expect(page.getByRole("heading", { name: "Plattform-Übersicht" })).toBeVisible();
  expect((await page.request.get("/admin")).status()).toBe(200);
});

test("Neue Anmeldung: ohne Code 403, falscher Code abgelehnt, richtiger Code öffnet den Admin-Bereich", async ({ page }) => {
  await login(page);
  await expect(page.getByText("Anmeldung bestätigen", { exact: true })).toBeVisible();
  expect((await page.request.get("/admin")).status()).toBe(403);

  await page.getByLabel("Code aus der App").fill("000000");
  await page.getByRole("button", { name: "Bestätigen" }).click();
  await expect(page.getByText("Der Code ist nicht korrekt oder abgelaufen.")).toBeVisible();

  await page.getByLabel("Code aus der App").fill(await freshCode(admin.secret!));
  await page.getByRole("button", { name: "Bestätigen" }).click();
  await expect(page.getByRole("heading", { name: "Plattform-Übersicht" })).toBeVisible();
});

test("Passwort-Zurücksetzung per E-Mail verlangt den zweiten Faktor", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 250)}` });
  await page.goto("/passwort-vergessen");
  await page.getByLabel("E-Mail-Adresse").fill(admin.email);
  await page.getByRole("button", { name: "Link anfordern" }).click();
  await expect(page.getByText(/Falls ein Konto mit dieser E-Mail-Adresse besteht/)).toBeVisible();

  let link = "";
  for (let i = 0; i < 20 && !link; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${admin.email}"`)}`);
    const data = (await res.json()) as { messages: { ID: string }[] };
    if (data.messages?.length) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${data.messages[0].ID}`)).json()) as { Text: string };
      link = msg.Text.match(/https?:\/\/\S+verify\S+/)?.[0]?.replace(/[)\]>]+$/, "") ?? "";
    }
    if (!link) await new Promise((r) => setTimeout(r, 500));
  }
  expect(link).not.toBe("");

  await page.goto(link);
  await expect(page).toHaveURL(/\/passwort-neu/);
  // Sitzung aus dem Link: kein Zugang zum Admin-Bereich.
  expect((await page.request.get("/admin")).status()).toBe(403);

  const newPassword = "Admin-Neu-2027-xyz";
  await page.getByLabel("Neues Passwort").fill(newPassword);
  await page.getByLabel("Passwort wiederholen").fill(newPassword);
  await page.getByRole("button", { name: "Passwort speichern" }).click();
  await expect(page).toHaveURL(/\/mfa\?next=(%2F|\/)passwort-neu/);

  await page.getByLabel("Code aus der App").fill(await freshCode(admin.secret!));
  await page.getByRole("button", { name: "Bestätigen" }).click();
  await expect(page).toHaveURL(/\/passwort-neu/);
  await page.getByLabel("Neues Passwort").fill(newPassword);
  await page.getByLabel("Passwort wiederholen").fill(newPassword);
  await page.getByRole("button", { name: "Passwort speichern" }).click();
  await expect(page).not.toHaveURL(/\/passwort-neu|\/mfa/);
  admin.password = newPassword;
});

test("Wiederherstellungscode: einmal einlösbar, danach neuer Faktor Pflicht", async ({ page }) => {
  await login(page);
  await expect(page.getByText("Anmeldung bestätigen", { exact: true })).toBeVisible();
  await page.getByText("Kein Zugriff auf die App?").click();
  await page.getByLabel("Wiederherstellungscode").fill(recoveryCodes[0]);
  await page.getByRole("button", { name: "Code einlösen" }).click();

  await expect(page.getByText("Wiederherstellungscode eingelöst.")).toBeVisible();
  await expect(page.getByText("Zweiten Faktor einrichten", { exact: true })).toBeVisible();
  expect((await page.request.get("/admin")).status()).toBe(403);

  // Neuen Faktor einrichten; danach gilt der alte Code nicht mehr.
  await page.getByRole("button", { name: "Einrichtung starten" }).click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  admin.secret = secret;
  await page.getByLabel("Code aus der App").fill(await freshCode(secret));
  await page.getByRole("button", { name: "Faktor bestätigen" }).click();
  await expect(page.getByRole("list", { name: "Wiederherstellungscodes" }).getByRole("listitem")).toHaveCount(10);

  await page.context().clearCookies();
  await login(page);
  await page.getByText("Kein Zugriff auf die App?").click();
  await page.getByLabel("Wiederherstellungscode").fill(recoveryCodes[0]);
  await page.getByRole("button", { name: "Code einlösen" }).click();
  await expect(page.getByText("Dieser Wiederherstellungscode ist ungültig oder wurde bereits verwendet.")).toBeVisible();
  expect((await page.request.get("/admin")).status()).toBe(403);
});
