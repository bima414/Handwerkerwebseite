import { expect, test } from "@playwright/test";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

let t: TestTenant;

test.beforeAll(async () => {
  // Kundenwebsite im Test läuft auf localhost:3199, das Widget ist an diese Domain gebunden.
  t = await createTenant("e2e-widget", { website: "http://localhost:3199" });
  const admin = adminClient();
  await admin.from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
  const day = [{ start: "08:00", end: "18:00" }];
  await admin
    .from("business_settings")
    .update({ opening_hours: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day }, min_notice_hours: 0, holiday_state: "HH", assistant_name: "Lisa" })
    .eq("business_id", t.businessId);
});
test.afterAll(async () => deleteTenant(t));

test("Widget auf fremder Website: Einwilligung, Notfall, Kontaktdaten → Anfrage im Dashboard", async ({ page, baseURL }) => {
  // Simulierte Kundenwebsite auf anderer Origin (anderer Port; Loopback, damit Chromiums
  // Private-Network-Access-Schutz den Test nicht blockiert). Bindet das Script vom App-Server ein.
  await page.route("http://localhost:3199/kunde.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="de"><body><h1>Elektro Muster</h1><script src="${baseURL}/widget.js" data-business-id="${t.publicId}" async></script></body></html>`,
    }),
  );
  await page.goto("http://localhost:3199/kunde.html");
  await page.getByRole("button", { name: "Chat öffnen" }).click();
  await expect(page.getByRole("dialog", { name: "Chat" })).toBeVisible();

  // Ohne Einwilligung kein Eingabefeld aktiv
  await page.getByRole("button", { name: "Chat starten" }).click();
  await expect(page.getByText("Bitte stimmen Sie der Verarbeitung zu, um den Chat zu nutzen.")).toBeVisible();
  await page.getByRole("dialog", { name: "Chat" }).getByRole("checkbox").check();
  await page.getByRole("button", { name: "Chat starten" }).click();

  const input = page.getByRole("textbox", { name: "Nachricht" });
  await expect(input).toBeEnabled();
  await input.fill("Es riecht verbrannt aus dem Sicherungskasten!");
  await page.getByRole("button", { name: "Senden", exact: true }).click();
  await expect(page.getByText(/Notruf 112/)).toBeVisible();

  const { data: conv } = await adminClient().from("conversations").select("id, consent_given_at, status").eq("business_id", t.businessId).single();
  expect(conv?.consent_given_at).not.toBeNull();
  // Notfall → dringende Benachrichtigung an das Team
  const { data: notes } = await adminClient().from("notifications").select("type").eq("business_id", t.businessId);
  expect(notes?.some((n) => n.type === "human_handoff")).toBe(true);

  // Kontaktformular im Widget → Anfrage (Lead) für genau diesen Betrieb
  const dialog = page.getByRole("dialog", { name: "Chat" });
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Klara Kundin");
  await dialog.getByRole("textbox", { name: "Telefon", exact: true }).fill("0170 7654321");
  await dialog.getByRole("textbox", { name: "Ihr Anliegen" }).fill("Brandgeruch am Sicherungskasten");
  await dialog.getByRole("button", { name: "Anfrage senden" }).click();
  await expect.poll(async () => {
    const { data } = await adminClient().from("leads").select("customer_name, source, business_id").eq("business_id", t.businessId);
    return data?.map((l) => `${l.customer_name}|${l.source}`);
  }).toEqual(["Klara Kundin|widget"]);
});

test("Widget mit ungültiger Betriebs-ID bleibt unsichtbar", async ({ page, baseURL }) => {
  await page.route("http://localhost:3199/kunde2.html", (route) =>
    route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body><script src="${baseURL}/widget.js" data-business-id="hw_000000000000000000000000" async></script></body></html>` }),
  );
  await page.goto("http://localhost:3199/kunde2.html");
  await page.waitForTimeout(1500);
  await expect(page.getByRole("button", { name: "Chat öffnen" })).toHaveCount(0);
});

test("Eigener Knopf und Link mit #chat öffnen das Chatfenster (z. B. Terminlink aus dem Google-Profil)", async ({ page, baseURL }) => {
  await page.route(/http:\/\/localhost:3199\/kunde3\.html.*/, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="de"><body><h1>Elektro Muster</h1><a href="#chat" data-handwerkai-open>Anfrage stellen</a><script src="${baseURL}/widget.js" data-business-id="${t.publicId}" async></script></body></html>`,
    }),
  );
  await page.goto("http://localhost:3199/kunde3.html#chat");
  await expect(page.getByRole("dialog", { name: "Chat" })).toBeVisible();

  await page.goto("http://localhost:3199/kunde3.html");
  await expect(page.getByRole("button", { name: "Chat öffnen" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Chat" })).toBeHidden();
  await page.getByRole("link", { name: "Anfrage stellen" }).click();
  await expect(page.getByRole("dialog", { name: "Chat" })).toBeVisible();
});
