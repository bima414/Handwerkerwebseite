import { expect, test } from "@playwright/test";
import { createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

// Lokale Supabase stellt E-Mails in Mailpit zu (kein echter Versand).
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
let t: TestTenant;

test.beforeAll(async () => {
  t = await createTenant("e2e-reset");
});
test.afterAll(async () => deleteTenant(t));

async function latestMailLink(to: string) {
  for (let i = 0; i < 20; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const data = (await res.json()) as { messages: { ID: string }[] };
    if (data.messages?.length) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${data.messages[0].ID}`)).json()) as { Text: string };
      const link = msg.Text.match(/https?:\/\/\S+verify\S+/)?.[0];
      if (link) return link.replace(/[)\]>]+$/, "");
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Keine E-Mail gefunden");
}

test("Passwort vergessen → Link → neues Passwort → Anmeldung", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `203.0.113.${Math.floor(Math.random() * 250)}` });
  await page.goto("/login");
  await page.getByRole("link", { name: "Passwort vergessen?" }).click();
  await expect(page).toHaveURL(/\/passwort-vergessen/);
  await page.getByLabel("E-Mail-Adresse").fill(t.email);
  await page.getByRole("button", { name: "Link anfordern" }).click();
  await expect(page.getByText(/Falls ein Konto mit dieser E-Mail-Adresse besteht/)).toBeVisible();

  const link = await latestMailLink(t.email);
  await page.goto(link);
  await expect(page).toHaveURL(/\/passwort-neu/);
  await page.getByLabel("Neues Passwort").fill("Neues-Passwort-2027");
  await page.getByLabel("Passwort wiederholen").fill("Neues-Passwort-2027");
  await page.getByRole("button", { name: "Passwort speichern" }).click();
  await expect(page).toHaveURL(/\/(dashboard|onboarding)/);

  // Alte Sitzung beenden, mit neuem Passwort anmelden
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse").fill(t.email);
  await page.getByLabel("Passwort", { exact: true }).fill("Neues-Passwort-2027");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/(dashboard|onboarding)/);
});

test("Link funktioniert in einem anderen Browser (z. B. Mail-App auf dem Handy)", async ({ page, browser }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `203.0.113.${Math.floor(Math.random() * 250)}` });
  await page.goto("/passwort-vergessen");
  await page.getByLabel("E-Mail-Adresse").fill(t.email);
  await page.getByRole("button", { name: "Link anfordern" }).click();
  await expect(page.getByText(/Falls ein Konto mit dieser E-Mail-Adresse besteht/)).toBeVisible();
  const link = await latestMailLink(t.email);

  // Neuer Kontext ohne Cookies des anfordernden Browsers
  const other = await browser.newContext();
  const phone = await other.newPage();
  await phone.goto(link);
  await expect(phone).toHaveURL(/\/passwort-neu$/);
  expect(phone.url()).not.toContain("access_token");
  await phone.getByLabel("Neues Passwort").fill("Handy-Passwort-2027");
  await phone.getByLabel("Passwort wiederholen").fill("Handy-Passwort-2027");
  await phone.getByRole("button", { name: "Passwort speichern" }).click();
  await expect(phone).toHaveURL(/\/(dashboard|onboarding)/);
  await other.close();
});

test("Link ohne Sitzungsdaten führt zur Anmeldung", async ({ page }) => {
  await page.goto("/auth/link#error=access_denied&error_description=Email+link+is+invalid+or+has+expired");
  await expect(page).toHaveURL(/\/login\?fehler=link/);
});

test("Unbekannte E-Mail erhält dieselbe Antwort (keine Konto-Enumeration)", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `203.0.113.${Math.floor(Math.random() * 250)}` });
  await page.goto("/passwort-vergessen");
  await page.getByLabel("E-Mail-Adresse").fill("gibt-es-nicht@example.test");
  await page.getByRole("button", { name: "Link anfordern" }).click();
  await expect(page.getByText(/Falls ein Konto mit dieser E-Mail-Adresse besteht/)).toBeVisible();
});
