import { expect, test, type Page } from "@playwright/test";
import { Socket } from "node:net";
import nodemailer, { type SendMailOptions } from "nodemailer";
import { createTenant, deleteTenant, adminClient, type TestTenant } from "../helpers/supabase";

/**
 * Postfach im Dashboard gegen einen echten Mailserver (GreenMail im Docker-Container, siehe
 * tests/api/mailbox.test.ts). Verbinden über das Formular, Abruf, Markierung wichtiger Mails nach Regeln,
 * Freigabe eines Entwurfs, Versand über das Konto des Betriebs.
 *
 * Die KI ist im Test ausgeschaltet. Der KI-Entwurf wird deshalb wie von der KI geschrieben in die
 * Datenbank gelegt; Markierungen und Versand sind echt.
 */

async function reachable(port: number) {
  return new Promise<boolean>((resolve) => {
    const s = new Socket();
    s.setTimeout(1000);
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => resolve(false));
    s.once("timeout", () => (s.destroy(), resolve(false)));
    s.connect(port, "127.0.0.1");
  });
}

let t: TestTenant;
const shots = process.env.E2E_SCREENSHOT_DIR ?? "test-results";

async function deliver(mail: SendMailOptions) {
  const tr = nodemailer.createTransport({ host: "127.0.0.1", port: 3025, secure: false, ignoreTLS: true });
  await tr.sendMail({ to: "info@betrieb.test", ...mail });
  tr.close();
}

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(t.email);
  await page.getByLabel("Passwort", { exact: true }).fill(t.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.beforeAll(async () => {
  test.skip(!(await reachable(993)), "GreenMail läuft nicht (siehe tests/api/mailbox.test.ts)");
  t = await createTenant("e2e-postfach");
  const admin = adminClient();
  await admin.from("businesses").update({ name: "Elektro Schröder", onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
  await admin.from("subscriptions").update({ plan_id: "pro" }).eq("business_id", t.businessId);
  await deliver({
    from: '"Bauunternehmung Krüger GmbH" <bauleitung@krueger-bau.de>',
    subject: "Nachunternehmervertrag Bauvorhaben Jöllenbeck",
    text: "Sehr geehrte Damen und Herren,\nanbei der Vertragsentwurf für die Elektroinstallation. Bitte senden Sie ihn bis spätestens 08.01. unterschrieben zurück.\n\nBauunternehmung Krüger GmbH\nGeschäftsführer: T. Krüger\nAmtsgericht Bielefeld HRB 40123",
    attachments: [{ filename: "Vertragsentwurf_Joellenbeck.pdf", content: "PDF" }],
  });
  await deliver({
    from: '"Max Becker" <max.becker@gmx.de>',
    subject: "Wallbox für unser Haus in Schildesche",
    text: "Guten Tag,\nwir haben ein E-Auto bestellt und bräuchten eine Wallbox in der Garage. Wann hätten Sie Zeit, sich das anzusehen? Ich bin unter 0171 2345678 erreichbar.\n\nViele Grüße\nMax Becker",
  });
  await deliver({
    from: '"BG BAU" <service@bgbau.de>',
    subject: "Ihre Unbedenklichkeitsbescheinigung",
    text: "Sehr geehrte Damen und Herren,\nanbei erhalten Sie die angeforderte Unbedenklichkeitsbescheinigung.",
    attachments: [{ filename: "Unbedenklichkeitsbescheinigung_2027.pdf", content: "PDF" }],
  });
  await deliver({
    from: '"Elektrogroßhandel Weber GmbH" <buchhaltung@weber-grosshandel.de>',
    subject: "Zahlungserinnerung Rechnung 2026-4711",
    text: "Sehr geehrte Damen und Herren,\nfür die Rechnung 2026-4711 ist noch ein Betrag von 1.284,50 € offen. Bitte überweisen Sie bis spätestens 22.12.",
  });
  await deliver({
    from: '"Baumarkt Angebote" <newsletter@baumarkt-angebote.de>',
    subject: "Nur diese Woche: 20 % auf Werkzeug",
    text: "Jetzt zugreifen!",
    headers: { "List-Unsubscribe": "<mailto:abmelden@baumarkt-angebote.de>" },
  });
  await deliver({
    from: '"Sandra Yilmaz" <s.yilmaz@web.de>',
    subject: "Steckdose im Bad ohne Strom",
    text: "Hallo, seit gestern geht die Steckdose im Bad nicht mehr. Die Sicherung ist drin. Können Sie vorbeikommen?",
  });
});
test.afterAll(async () => deleteTenant(t));

test("Postfach verbinden, wichtige Mails sehen, Entwurf freigeben und senden", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  await page.getByRole("link", { name: "Postfach" }).first().click();
  await expect(page.getByLabel("Ihr E-Mail-Anbieter")).toBeVisible();
  await page.screenshot({ path: `${shots}/postfach-1-verbinden.png`, fullPage: true });

  await page.getByLabel("Ihr E-Mail-Anbieter").selectOption("andere");
  await page.getByLabel("E-Mail-Adresse").fill("info@betrieb.test");
  await page.getByLabel("Passwort bzw. App-Passwort").fill("falsch");
  await page.getByLabel("Absendername (optional)").fill("Elektro Schröder");
  await page.getByLabel("Posteingangsserver (IMAP)").fill("localhost");
  await page.getByLabel("Postausgangsserver (SMTP)").fill("localhost");
  await page.getByRole("button", { name: "Postfach verbinden" }).click();
  await expect(page.getByText(/Anmeldung abgelehnt/)).toBeVisible();

  await page.getByLabel("Passwort bzw. App-Passwort").fill("geheim123");
  await page.getByRole("button", { name: "Postfach verbinden" }).click();
  const list = page.getByTestId("mail-list");
  await expect(list).toBeVisible({ timeout: 20_000 });

  // Ansicht "Wichtig": Vertrag, BG BAU, Mahnung. Kein Newsletter, keine Kundenmail.
  await expect(list.getByText("Nachunternehmervertrag Bauvorhaben Jöllenbeck")).toBeVisible();
  await expect(list.getByText("Ihre Unbedenklichkeitsbescheinigung")).toBeVisible();
  await expect(list.getByText("Zahlungserinnerung Rechnung 2026-4711")).toBeVisible();
  await expect(list.getByText("Nur diese Woche")).toHaveCount(0);
  // Die Baufirma ist geschäftlich, nicht Behörde ("Amtsgericht" steht nur im Impressum).
  await expect(list.getByRole("link", { name: /Bauunternehmung Krüger/ }).getByText("Behörde oder Amt")).toHaveCount(0);
  await expect(list.getByText("Wallbox für unser Haus")).toHaveCount(0);
  await page.screenshot({ path: `${shots}/postfach-2-wichtig.png`, fullPage: true });

  await page.getByRole("link", { name: /^Alle/ }).click();
  await expect(list.getByText("Wallbox für unser Haus in Schildesche")).toBeVisible();
  await expect(list.getByText("Nur diese Woche: 20 % auf Werkzeug")).toBeVisible();
  await page.screenshot({ path: `${shots}/postfach-3-alle.png`, fullPage: true });

  // KI-Entwurf wie von der KI geschrieben (im Test ist die KI aus).
  const admin = adminClient();
  const { data: m } = await admin.from("mail_messages").select("id").eq("business_id", t.businessId).like("subject", "Wallbox%").single();
  await admin.from("mail_drafts").insert({
    business_id: t.businessId,
    message_id: m!.id,
    source: "ki",
    body: "Guten Tag Herr Becker,\n\nvielen Dank für Ihre Anfrage. Gern sehen wir uns die Garage an und beraten Sie zur passenden Wallbox. Für einen Termin vor Ort rufen wir Sie in den nächsten Tagen unter 0171 2345678 an.\n\nMit freundlichen Grüßen\nElektro Schröder",
  });
  await admin.from("mail_messages").update({ status: "entwurf", ai_summary: "Kunde braucht eine Wallbox in der Garage und fragt nach einem Besichtigungstermin." }).eq("id", m!.id);

  await page.goto(`/dashboard/postfach/${m!.id}`);
  await expect(page.getByText("Entwurf der KI")).toBeVisible();
  await page.screenshot({ path: `${shots}/postfach-4-entwurf.png`, fullPage: true });
  await page.getByRole("button", { name: "Entwurf freigeben und senden" }).click();
  await expect(page.getByText(/KI-Entwurf freigegeben/)).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: `${shots}/postfach-5-gesendet.png`, fullPage: true });

  // Mail vom Amt: Markierung sichtbar, Anhang genannt.
  const { data: bg } = await admin.from("mail_messages").select("id").eq("business_id", t.businessId).like("subject", "Ihre Unbedenklichkeit%").single();
  await page.goto(`/dashboard/postfach/${bg!.id}`);
  await expect(page.getByText("Sozialversicherung und Unbedenklichkeit").first()).toBeVisible();
  await expect(page.getByText("Unbedenklichkeitsbescheinigung_2027.pdf")).toBeVisible();
  await page.screenshot({ path: `${shots}/postfach-6-amt.png`, fullPage: true });
});

test("auf dem Handy", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto("/dashboard/postfach");
  await expect(page.getByTestId("mail-list")).toBeVisible();
  await page.screenshot({ path: `${shots}/postfach-7-handy.png`, fullPage: true });
});
