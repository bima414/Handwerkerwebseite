import { expect, test, type Page } from "@playwright/test";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

/**
 * E-Mail-Versand gegen die nachgebildete Scaleway-API (tests/e2e/mock-scaleway.mjs).
 * Bewertungsbitten gehen nur an Kunden mit Einwilligung; negative Bewertungen lösen eine Mail an den Betrieb aus.
 */
const MAIL_URL = `http://127.0.0.1:${process.env.E2E_MAIL_PORT ?? 3199}`;
type SentMail = { url: string; to: { email: string }[]; from: { name: string }; subject: string; text: string; additional_headers?: { key: string; value: string }[] };

let t: TestTenant;
let withConsent: string;
let withoutConsent: string;
const customerEmail = `kunde-${Date.now()}@example.test`;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  t = await createTenant("e2e-mail");
  const admin = adminClient();
  await admin.from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
  await admin.from("subscriptions").update({ plan_id: "premium", status: "active" }).eq("business_id", t.businessId);

  const { data: c1 } = await t.client
    .from("customers")
    .insert({ business_id: t.businessId, name: "Erika Einverstanden", email: customerEmail, feedback_consent_at: new Date().toISOString(), feedback_consent_source: "written" })
    .select("id")
    .single();
  const { data: c2 } = await t.client.from("customers").insert({ business_id: t.businessId, name: "Otto Ohne", email: `ohne-${customerEmail}` }).select("id").single();
  const lead = async (customerId: string, name: string) =>
    (await admin.from("leads").insert({ business_id: t.businessId, customer_id: customerId, customer_name: name, concern: "Wallbox", status: "completed" }).select("id").single()).data!.id;
  withConsent = await lead(c1!.id, "Erika Einverstanden");
  withoutConsent = await lead(c2!.id, "Otto Ohne");
});

test.afterAll(async () => {
  await deleteTenant(t);
});

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(t.email);
  await page.getByLabel("Passwort", { exact: true }).fill(t.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

async function mailsTo(address: string): Promise<SentMail[]> {
  const all = (await (await fetch(`${MAIL_URL}/__sent`)).json()) as SentMail[];
  return all.filter((m) => m.to.some((r) => r.email === address));
}

test("Bewertungsbitte per E-Mail an Kunden mit Einwilligung", async ({ page }) => {
  await login(page);
  await page.goto(`/dashboard/anfragen/${withConsent}`);
  await page.getByRole("button", { name: `Per E-Mail an ${customerEmail} senden` }).click();
  await expect(page.getByTestId("feedback-emailed")).toHaveText(`Bewertungsbitte an ${customerEmail} gesendet.`);

  const [mail] = await mailsTo(customerEmail);
  expect(mail.url).toBe("/transactional-email/v1alpha1/regions/fr-par/emails");
  expect(mail.from.name).toBe("Elektro e2e-mail");
  expect(mail.subject).toBe("Ihre Meinung zu unserem Auftrag (Elektro e2e-mail)");
  expect(mail.additional_headers).toEqual([{ key: "Reply-To", value: t.email }]);
  const link = mail.text.match(/http:\/\/localhost:\d+\/feedback\/[A-Za-z0-9_-]+/)?.[0];
  expect(link).toBeTruthy();

  // Der Link in der Mail ist derselbe wie im Dashboard und funktioniert
  await expect(page.getByLabel("Feedback-Link")).toHaveValue(link!);
  const { data: log } = await adminClient().from("email_outbox").select("status, provider_message_id").eq("business_id", t.businessId).eq("kind", "feedback_request").single();
  expect(log).toMatchObject({ status: "sent" });

  // Negative Bewertung -> Benachrichtigung samt E-Mail an den Betrieb
  await page.goto(link!.replace(/^http:\/\/localhost:\d+/, ""));
  await page.getByRole("button", { name: "1 von 5 Sternen" }).click();
  await page.getByRole("button", { name: "Bewertung absenden" }).click();
  await expect(page.getByText("Vielen Dank für Ihre Rückmeldung!")).toBeVisible();
  await expect.poll(async () => (await mailsTo(t.email)).map((m) => m.subject)).toContain("HandwerkAI: Negative Bewertung erhalten (1 von 5)");
});

test("ohne Einwilligung kein Versand, nur Link", async ({ page }) => {
  await login(page);
  await page.goto(`/dashboard/anfragen/${withoutConsent}`);
  await expect(page.getByRole("button", { name: /Per E-Mail an/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Feedback anfragen" }).click();
  await expect(page.getByTestId("feedback-consent-hint")).toBeVisible();
  expect(await mailsTo(`ohne-${customerEmail}`)).toEqual([]);
});
