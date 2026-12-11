import { expect, test } from "@playwright/test";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

let t: TestTenant;

test.beforeAll(async () => {
  t = await createTenant("e2e-seite");
  const admin = adminClient();
  await admin.from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
  await admin.from("services").insert({ business_id: t.businessId, name: "Wallbox-Montage", description: "Inklusive Anmeldung beim Netzbetreiber." });
  await admin.from("business_settings").update({ service_area: "Berlin und 30 km Umkreis" }).eq("business_id", t.businessId);
  // Das Widget ist für eine fremde Domain freigegeben; auf der Betriebsseite muss es trotzdem laufen.
  await admin.from("business_settings").update({ widget_allowed_origins: ["https://elektro-e2e.de"] }).eq("business_id", t.businessId);
});
test.afterAll(async () => deleteTenant(t));

test("Betrieb legt seine Seite an, veröffentlicht sie, Kunden erreichen den Chat", async ({ page, context }) => {
  const slug = `e2e-seite-${t.businessId.slice(0, 8)}`;

  await page.goto(`/betrieb/${slug}`);
  await expect(page.getByRole("heading", { name: /nicht gefunden|404/i })).toBeVisible();

  await page.goto("/login?next=/dashboard/betriebsseite");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(t.email);
  await page.getByLabel("Passwort", { exact: true }).fill(t.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByRole("heading", { name: "Betriebsseite", level: 1 })).toBeVisible();

  await page.getByLabel("Adresse der Seite").fill(slug);
  await page.getByLabel(/Überschrift/).fill("Ihr Elektriker für Berlin");
  await page.getByLabel("Firmierung").fill("Elektro E2E GmbH");
  await page.getByLabel(/Link zu Ihrem Google-Eintrag/).fill("https://evil.example/x");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText(/Link zu Ihrem Eintrag in Google Maps/)).toBeVisible();
  await page.getByLabel(/Link zu Ihrem Google-Eintrag/).fill("https://maps.app.goo.gl/AbC123");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Betriebsseite gespeichert.")).toBeVisible();

  // Gespeichert, aber noch nicht öffentlich.
  const visitor = await context.browser()!.newContext();
  const anon = await visitor.newPage();
  expect((await anon.goto(`/betrieb/${slug}`))!.status()).toBe(404);

  await page.reload();
  await page.getByRole("button", { name: "Veröffentlichen" }).click();
  await expect(page.getByText(/Bitte bestätigen Sie/)).toBeVisible();
  await page.getByLabel(/Ich habe Impressum und Datenschutzhinweise/).check();
  await page.getByRole("button", { name: "Veröffentlichen" }).click();
  await expect(page.getByText("Öffentlich", { exact: true })).toBeVisible();

  // Öffentliche Seite für Besucher ohne Anmeldung.
  expect((await anon.goto(`/betrieb/${slug}`))!.status()).toBe(200);
  await expect(anon).toHaveTitle(/Elektro e2e-seite in Berlin/);
  await expect(anon.getByRole("heading", { name: "Ihr Elektriker für Berlin", level: 1 })).toBeVisible();
  await expect(anon.getByText("Wallbox-Montage")).toBeVisible();
  await expect(anon.getByText("Berlin und 30 km Umkreis")).toBeVisible();
  await expect(anon.getByRole("link", { name: "Bewertungen auf Google ansehen" })).toHaveAttribute("href", "https://maps.app.goo.gl/AbC123");
  const ld = JSON.parse((await anon.locator('script[type="application/ld+json"]').textContent())!);
  expect(ld).toMatchObject({ "@type": "Electrician", name: "Elektro e2e-seite", sameAs: ["https://maps.app.goo.gl/AbC123"] });

  // "Anfrage stellen" öffnet das Chatfenster (trotz Origin-Allowlist für eine andere Domain).
  await expect(anon.getByRole("button", { name: "Chat öffnen" })).toBeVisible();
  await anon.getByRole("link", { name: "Anfrage stellen" }).click();
  await expect(anon.getByRole("dialog", { name: "Chat" })).toBeVisible();

  // Link aus dem Google-Profil (#chat) öffnet den Chat direkt.
  const fromGoogle = await visitor.newPage();
  await fromGoogle.goto(`/betrieb/${slug}#chat`);
  await expect(fromGoogle.getByRole("dialog", { name: "Chat" })).toBeVisible();

  await anon.getByRole("link", { name: "Impressum" }).click();
  await expect(anon.getByText("Elektro E2E GmbH")).toBeVisible();
  await expect(anon.getByText("Teststraße 1")).toBeVisible();
  await anon.goto(`/betrieb/${slug}/datenschutz`);
  await expect(anon.getByRole("heading", { name: "Chat und Anfragen" })).toBeVisible();

  // Chat verlinkt ohne eigene Datenschutzerklärung die Hinweise der Betriebsseite.
  const { data: settings } = await adminClient().from("business_settings").select("privacy_policy_url").eq("business_id", t.businessId).single();
  expect(settings!.privacy_policy_url).toMatch(new RegExp(`/betrieb/${slug}/datenschutz$`));

  // Offline nehmen: Seite wieder 404, automatischer Datenschutz-Link entfernt.
  await page.getByRole("button", { name: "Offline nehmen" }).click();
  await expect(page.getByText("Nicht veröffentlicht", { exact: true })).toBeVisible();
  expect((await anon.goto(`/betrieb/${slug}`))!.status()).toBe(404);
  const { data: after } = await adminClient().from("business_settings").select("privacy_policy_url").eq("business_id", t.businessId).single();
  expect(after!.privacy_policy_url).toBeNull();
  await visitor.close();
});
