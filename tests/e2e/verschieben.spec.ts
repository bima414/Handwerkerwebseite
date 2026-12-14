import { expect, test } from "@playwright/test";
import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { createTenant, deleteTenant, adminClient, type TestTenant } from "../helpers/supabase";

/**
 * Fall aus KW 51: Kunde fragt im Chat Dienstag 10:30 an, der Betrieb trägt manuell Mittwoch 13:00 ein.
 * Der alte Termin darf nicht stehen bleiben: Das Formular fragt nach und ersetzt ihn, der Kunde sieht
 * den Hinweis im Chat-Verlauf. Danach Verschieben direkt am Termin.
 */

let t: TestTenant;
let conversationId = "";
const TZ = "Europe/Berlin";
const now = new Date();
const isoDay = Number(formatInTimeZone(now, TZ, "i"));
const nextMonday = new Date(now.getTime() + (8 - isoDay) * 86400_000);
const day = (offset: number) => formatInTimeZone(new Date(fromZonedTime(`${formatInTimeZone(nextMonday, TZ, "yyyy-MM-dd")}T12:00:00`, TZ).getTime() + offset * 86400_000), TZ, "yyyy-MM-dd");
const tuesday = day(1);
const wednesday = day(2);
const thursday = day(3);
const at = (date: string, hhmm: string) => fromZonedTime(`${date}T${hhmm}:00`, TZ).toISOString();

test.beforeAll(async () => {
  t = await createTenant("e2e-verschieben");
  const admin = adminClient();
  await admin.from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
  await admin.from("subscriptions").update({ plan_id: "premium", status: "active" }).eq("business_id", t.businessId);
  const { data: conv } = await admin.from("conversations").insert({ business_id: t.businessId, channel: "widget" }).select("id").single();
  conversationId = conv!.id;
  const { data: lead } = await admin
    .from("leads")
    .insert({ business_id: t.businessId, customer_name: "tung tung", concern: "Licht flackert", phone: "0151 000000", source: "manual", conversation_id: conversationId })
    .select("id")
    .single();
  const { error } = await admin.from("appointments").insert({
    business_id: t.businessId,
    lead_id: lead!.id,
    title: "tung tung: Licht flackert",
    starts_at: at(tuesday, "10:30"),
    ends_at: at(tuesday, "11:30"),
    status: "confirmed",
    source: "widget",
  });
  if (error) throw error;
});
test.afterAll(async () => deleteTenant(t));

test("neuer Termin für denselben Kunden ersetzt den alten, Verschieben am Termin", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-Mail-Adresse", { exact: true }).fill(t.email);
  await page.getByLabel("Passwort", { exact: true }).fill(t.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto(`/dashboard/termine?woche=${day(0)}`);
  await expect(page.getByRole("link", { name: /10:30.*tung tung/ })).toBeVisible();

  // Manuell eintragen wie im Screenshot: nur der Name als Titel, Mittwoch 13 Uhr.
  await page.getByLabel("Titel").fill("tung tung");
  await page.getByLabel("Datum", { exact: true }).fill(wednesday);
  await page.getByLabel("Uhrzeit", { exact: true }).fill("13:00");
  await page.getByRole("button", { name: "Termin eintragen" }).click();
  await expect(page.getByText(/Für diesen Kunden steht schon ein Termin im Kalender/)).toBeVisible();
  await expect(page.getByText(/um 10:30 Uhr/)).toBeVisible();
  await page.getByText(/Für diesen Kunden steht schon ein Termin/).scrollIntoViewIfNeeded();
  await page.screenshot({ path: process.env.E2E_SCREENSHOT_VERSCHIEBEN ?? "test-results/verschieben-nachfrage.png" });
  await page.getByRole("button", { name: "Alten Termin ersetzen" }).click();
  await expect(page.getByText(/Termin verschoben\. Der alte Termin .* ist entfernt\./)).toBeVisible();

  await expect(page.getByRole("link", { name: /13:00.*tung tung/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /10:30.*tung tung/ })).toHaveCount(0);

  const admin = adminClient();
  const { data: active } = await admin.from("appointments").select("starts_at").eq("business_id", t.businessId).in("status", ["requested", "confirmed"]);
  expect(active).toHaveLength(1);
  expect(new Date(active![0].starts_at).toISOString()).toBe(at(wednesday, "13:00"));
  const { data: msgs } = await admin.from("messages").select("content").eq("conversation_id", conversationId);
  expect(msgs?.[0]?.content).toContain("wurde verschoben");

  // "Zusätzlich eintragen" legt bewusst einen zweiten Termin an.
  await page.getByLabel("Titel").fill("tung tung");
  await page.getByLabel("Datum", { exact: true }).fill(thursday);
  await page.getByLabel("Uhrzeit", { exact: true }).fill("08:00");
  await page.getByRole("button", { name: "Termin eintragen" }).click();
  await page.getByRole("button", { name: "Zusätzlich eintragen" }).click();
  await expect(page.getByText("Termin eingetragen.")).toBeVisible();

  // Verschieben direkt am Termin (Klick im Kalender öffnet die Liste).
  await page.getByRole("link", { name: /13:00.*tung tung/ }).click();
  await expect(page).toHaveURL(/ansicht=liste#termin-/);
  const card = page.locator(`[id^="termin-"]`).filter({ hasText: "13:00" });
  await card.getByText("Verschieben", { exact: true }).click();
  await card.getByLabel("Uhrzeit").fill("15:00");
  await card.getByRole("button", { name: "Termin verschieben" }).click();
  await expect(page.getByText(/Der Kunde sieht den Hinweis im Website-Chat\./)).toBeVisible();
  await expect(page.locator(`[id^="termin-"]`).filter({ hasText: "15:00" })).toBeVisible();
});
