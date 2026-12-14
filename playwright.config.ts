import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

// Lokale Supabase-Schlüssel für Test-Helfer (Service-Role nur in Tests, nie im Browser).
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PORT = Number(process.env.E2E_PORT ?? 3100);
const MAIL_PORT = Number(process.env.E2E_MAIL_PORT ?? 3199);
const E2E_MAIL_URL = `http://127.0.0.1:${MAIL_PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
    trace: "off",
    // Die Widget-Tests laden widget.js von localhost in eine Seite auf anderem Port. Chromiums
    // Local-Network-Access-Prüfung würde das lokal blockieren (in Produktion sind beide öffentlich).
    launchOptions: { args: ["--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights"] },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/ },
  ],
  webServer: [
    {
      // Nachgebildete Scaleway-API, damit E-Mail-Versand ohne echtes Konto getestet wird
      command: `node tests/e2e/mock-scaleway.mjs ${MAIL_PORT}`,
      url: E2E_MAIL_URL,
      reuseExistingServer: !process.env.CI,
    },
    {
      // Produktionsbuild testen (vorher `npm run build`)
      command: `npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        EMAIL_PROVIDER: "scaleway",
        SCW_SECRET_KEY: "e2e-scw-secret",
        SCW_PROJECT_ID: "e2e-project",
        SCW_TEM_API_URL: E2E_MAIL_URL,
        EMAIL_FROM: "noreply@mail.example.de",
        // Nur für Tests erzeugtes Schlüsselpaar (kein Geheimnis, nie produktiv verwenden)
        VAPID_PUBLIC_KEY: "BGFJ59WQEo6AXaRZBC0KSd_NsU37tq4g9Rge_ShGBjJsv7Fn-lilp9EzsWq736VoJ8J2xKt4Tbw50RMptcHk9Oc",
        VAPID_PRIVATE_KEY: "8iibliDxsSbybx5Km6QhfAliecKc4XBHv5uBF48W3FU",
        VAPID_SUBJECT: "mailto:test@example.de",
        // Postfach-Test gegen einen lokalen Mailserver (GreenMail im Docker-Container, siehe tests/e2e/postfach.spec.ts)
        MAILBOX_ALLOW_PRIVATE_HOSTS: "true",
      },
    },
  ],
});
