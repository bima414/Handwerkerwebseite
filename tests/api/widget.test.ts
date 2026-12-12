/**
 * Chatwidget-API: Mandantenzuordnung, Token-Schutz, Einwilligung, Anfragen, Termine, Doppelbuchung, Rate Limit.
 * Ruft die Next.js-Route-Handler direkt auf; Datenbank ist die lokale Supabase-Instanz.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { NextRequest } from "next/server";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import * as configRoute from "@/app/api/widget/config/route";
import * as conversationsRoute from "@/app/api/widget/conversations/route";
import * as messagesRoute from "@/app/api/widget/messages/route";
import * as contactRoute from "@/app/api/widget/contact/route";
import * as slotsRoute from "@/app/api/widget/slots/route";
import * as appointmentsRoute from "@/app/api/widget/appointments/route";

let a: TestTenant;
let b: TestTenant;
let ipCounter = 0;
const SITE = "https://elektro-widgettest.de";
const ORIGIN = "https://www.elektro-widgettest.de";

function req(method: string, path: string, opts: { body?: unknown; token?: string; ip?: string; origin?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-forwarded-for": opts.ip ?? `10.0.0.${++ipCounter % 250}` };
  if (opts.token) headers["x-widget-token"] = opts.token;
  // Das Widget antwortet nur auf der Domain des Betriebs: Standard ist die Origin der Test-Webseite.
  if (opts.origin !== "") headers.origin = opts.origin ?? ORIGIN;
  return new NextRequest(`http://localhost:3000${path}`, { method, headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
}

async function completeOnboarding(t: TestTenant) {
  const admin = adminClient();
  await admin.from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
  await admin.from("services").insert({ business_id: t.businessId, name: "Wallbox-Installation", price_info: "ab 890 €", duration_minutes: 120 });
  // Montag–Sonntag geöffnet, damit Tests unabhängig vom Wochentag Slots finden
  const day = [{ start: "08:00", end: "18:00" }];
  await admin
    .from("business_settings")
    .update({
      opening_hours: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day },
      min_notice_hours: 0,
      holiday_state: "HH",
      booking_horizon_days: 30,
    })
    .eq("business_id", t.businessId);
}

async function start(t: TestTenant) {
  const res = await conversationsRoute.POST(req("POST", "/api/widget/conversations", { body: { business: t.publicId, consent: true } }));
  expect(res.status).toBe(201);
  return (await res.json()) as { conversation: string; token: string };
}

beforeAll(async () => {
  // Beide Test-Betriebe auf derselben Domain, damit alle Anfragen mit derselben Standard-Origin laufen.
  a = await createTenant("wa", { website: SITE });
  b = await createTenant("wb", { website: SITE });
  await completeOnboarding(a);
  await completeOnboarding(b);
});

afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
});

describe("Widget-Konfiguration", () => {
  it("liefert öffentliche Daten des richtigen Betriebs, keine internen Felder", async () => {
    const res = await configRoute.GET(req("GET", `/api/widget/config?business=${a.publicId}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const data = await res.json();
    expect(data.name).toBe("Elektro wa");
    expect(data).not.toHaveProperty("id");
    expect(JSON.stringify(data)).not.toContain(a.businessId);
  });

  it("lehnt ungültige und unbekannte IDs ab", async () => {
    expect((await configRoute.GET(req("GET", "/api/widget/config?business=abc"))).status).toBe(400);
    expect((await configRoute.GET(req("GET", "/api/widget/config?business=hw_000000000000000000000000"))).status).toBe(404);
  });

  it("ist für gesperrte Betriebe nicht verfügbar", async () => {
    await adminClient().from("businesses").update({ status: "suspended" }).eq("id", b.businessId);
    expect((await configRoute.GET(req("GET", `/api/widget/config?business=${b.publicId}`))).status).toBe(404);
    await adminClient().from("businesses").update({ status: "active" }).eq("id", b.businessId);
  });

  it("ist für noch nicht freigeschaltete Betriebe nicht verfügbar", async () => {
    await adminClient().from("businesses").update({ status: "pending" }).eq("id", b.businessId);
    expect((await configRoute.GET(req("GET", `/api/widget/config?business=${b.publicId}`))).status).toBe(404);
    const res = await conversationsRoute.POST(req("POST", "/api/widget/conversations", { body: { business: b.publicId, consent: true } }));
    expect(res.status).toBe(404);
    await adminClient().from("businesses").update({ status: "active" }).eq("id", b.businessId);
  });

  it("respektiert die Origin-Allowlist innerhalb der eigenen Domain", async () => {
    await adminClient().from("business_settings").update({ widget_allowed_origins: ["https://shop.elektro-widgettest.de"] }).eq("business_id", a.businessId);
    expect((await configRoute.GET(req("GET", `/api/widget/config?business=${a.publicId}`, { origin: ORIGIN }))).status).toBe(403);
    expect((await configRoute.GET(req("GET", `/api/widget/config?business=${a.publicId}`, { origin: "https://shop.elektro-widgettest.de" }))).status).toBe(200);
    await adminClient().from("business_settings").update({ widget_allowed_origins: [] }).eq("business_id", a.businessId);
  });

  it("läuft auf der Betriebsseite der Plattform selbst (gleiche Herkunft), auch mit Allowlist", async () => {
    await adminClient().from("business_settings").update({ widget_allowed_origins: ["https://shop.elektro-widgettest.de"] }).eq("business_id", a.businessId);
    expect((await configRoute.GET(req("GET", `/api/widget/config?business=${a.publicId}`, { origin: "http://localhost:3000" }))).status).toBe(200);
    const sameOrigin = req("GET", `/api/widget/config?business=${a.publicId}`, { origin: "" });
    sameOrigin.headers.set("sec-fetch-site", "same-origin");
    expect((await configRoute.GET(sameOrigin)).status).toBe(200);
    const crossSite = req("GET", `/api/widget/config?business=${a.publicId}`, { origin: "" });
    crossSite.headers.set("sec-fetch-site", "cross-site");
    expect((await configRoute.GET(crossSite)).status).toBe(403);
    await adminClient().from("business_settings").update({ widget_allowed_origins: [] }).eq("business_id", a.businessId);
  });

  it("läuft nur auf der Domain des Betriebs", async () => {
    const config = (origin: string) => configRoute.GET(req("GET", `/api/widget/config?business=${a.publicId}`, { origin }));
    expect((await config("https://elektro-widgettest.de")).status).toBe(200);
    expect((await config("https://shop.elektro-widgettest.de")).status).toBe(200);
    expect((await config("https://andere-firma.de")).status).toBe(403);
    expect((await config("https://elektro-widgettest.de.evil.example")).status).toBe(403);
    expect((await config("https://fakeelektro-widgettest.de")).status).toBe(403);
    expect((await config("")).status).toBe(403);
    const conv = await conversationsRoute.POST(req("POST", "/api/widget/conversations", { body: { business: a.publicId, consent: true }, origin: "https://andere-firma.de" }));
    expect(conv.status).toBe(403);
  });
});

describe("Unterhaltungen", () => {
  it("erfordert Einwilligung", async () => {
    const res = await conversationsRoute.POST(req("POST", "/api/widget/conversations", { body: { business: a.publicId, consent: false } }));
    expect(res.status).toBe(400);
  });

  it("blockiert Bots über das Honeypot-Feld", async () => {
    const res = await conversationsRoute.POST(req("POST", "/api/widget/conversations", { body: { business: a.publicId, consent: true, website: "spam" } }));
    expect(res.status).toBe(400);
  });

  it("speichert Einwilligung und nur den Token-Hash", async () => {
    const { conversation, token } = await start(a);
    const { data } = await adminClient().from("conversations").select("business_id, consent_given_at, access_token_hash").eq("id", conversation).single();
    expect(data?.business_id).toBe(a.businessId);
    expect(data?.consent_given_at).not.toBeNull();
    expect(data?.access_token_hash).not.toBe(token);
    expect(data?.access_token_hash).toHaveLength(64);
  });

  it("antwortet ohne KI-Anbieter ehrlich und speichert die Nachrichten beim richtigen Betrieb", async () => {
    const { conversation, token } = await start(a);
    const res = await messagesRoute.POST(req("POST", "/api/widget/messages", { token, body: { business: a.publicId, conversation, content: "Was kostet eine Wallbox?" } }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.reply).toContain("Assistent ist gerade nicht verfügbar");
    const { data: msgs } = await adminClient().from("messages").select("role, business_id").eq("conversation_id", conversation);
    expect(msgs?.map((m) => m.role)).toEqual(expect.arrayContaining(["assistant", "customer"]));
    expect(msgs?.every((m) => m.business_id === a.businessId)).toBe(true);
  });

  it("erkennt Notfälle und benachrichtigt das Team", async () => {
    const { conversation, token } = await start(a);
    const res = await messagesRoute.POST(req("POST", "/api/widget/messages", { token, body: { business: a.publicId, conversation, content: "Aus dem Sicherungskasten kommt Rauch!" } }));
    const data = await res.json();
    expect(data.reply).toContain("112");
    const { data: notes } = await adminClient().from("notifications").select("type").eq("business_id", a.businessId).eq("type", "human_handoff");
    expect(notes?.length).toBeGreaterThan(0);
  });

  it("verweigert Zugriff ohne oder mit falschem Token", async () => {
    const { conversation } = await start(a);
    const body = { business: a.publicId, conversation, content: "Hallo" };
    expect((await messagesRoute.POST(req("POST", "/api/widget/messages", { body }))).status).toBe(401);
    expect((await messagesRoute.POST(req("POST", "/api/widget/messages", { body, token: "falsch" }))).status).toBe(401);
  });

  it("Betrieb B kann über seine ID nicht auf Unterhaltungen von A zugreifen – selbst mit gültigem Token", async () => {
    const { conversation, token } = await start(a);
    const res = await messagesRoute.GET(req("GET", `/api/widget/messages?business=${b.publicId}&conversation=${conversation}`, { token }));
    expect(res.status).toBe(401);
    const post = await messagesRoute.POST(req("POST", "/api/widget/messages", { token, body: { business: b.publicId, conversation, content: "x" } }));
    expect(post.status).toBe(401);
  });

  it("liefert Mitarbeiterantworten über Polling aus", async () => {
    const { conversation, token } = await start(a);
    await adminClient().from("conversations").update({ status: "human_takeover" }).eq("id", conversation);
    await adminClient().from("messages").insert({ business_id: a.businessId, conversation_id: conversation, role: "staff", content: "Hier ist das Team." });
    const res = await messagesRoute.GET(req("GET", `/api/widget/messages?business=${a.publicId}&conversation=${conversation}`, { token }));
    const data = await res.json();
    expect(data.status).toBe("human_takeover");
    expect(data.messages.some((m: { role: string; content: string }) => m.role === "staff" && m.content === "Hier ist das Team.")).toBe(true);
    // Nach Übernahme antwortet die KI nicht mehr
    const post = await messagesRoute.POST(req("POST", "/api/widget/messages", { token, body: { business: a.publicId, conversation, content: "Danke" } }));
    expect((await post.json()).reply).toBeNull();
  });
});

describe("Anfragen und Termine", () => {
  it("validiert Kontaktdaten und legt Kunde + Anfrage beim richtigen Betrieb an", async () => {
    const { conversation, token } = await start(a);
    const bad = await contactRoute.POST(req("POST", "/api/widget/contact", { token, body: { business: a.publicId, conversation, name: "Max", concern: "Wallbox" } }));
    expect(bad.status).toBe(400);

    const res = await contactRoute.POST(
      req("POST", "/api/widget/contact", { token, body: { business: a.publicId, conversation, name: "Max Kunde", phone: "0151 2345678", email: "max@example.test", concern: "Wallbox in Garage" } }),
    );
    expect(res.status).toBe(201);
    const { lead } = await res.json();
    const { data } = await adminClient().from("leads").select("business_id, source, status, customer_id, conversation_id").eq("id", lead).single();
    expect(data).toMatchObject({ business_id: a.businessId, source: "widget", status: "new", conversation_id: conversation });
    expect(data?.customer_id).not.toBeNull();

    // Für Betrieb B unsichtbar
    const { data: seenByB } = await b.client.from("leads").select("id").eq("id", lead);
    expect(seenByB).toEqual([]);
  });

  it("speichert die freiwillige Einwilligung in Bewertungsanfragen nur mit E-Mail und nur für diese Adresse", async () => {
    const contact = async (body: Record<string, unknown>) => {
      const c = await start(a);
      const res = await contactRoute.POST(req("POST", "/api/widget/contact", { token: c.token, body: { business: a.publicId, conversation: c.conversation, concern: "Bewertung", ...body } }));
      expect(res.status).toBe(201);
      const { lead } = await res.json();
      const { data } = await adminClient().from("leads").select("customer_id").eq("id", lead).single();
      const { data: customer } = await adminClient()
        .from("customers")
        .select("email, feedback_consent_at, feedback_consent_source")
        .eq("id", data!.customer_id!)
        .single();
      return customer!;
    };

    // Mit Häkchen und E-Mail: Einwilligung mit Quelle "widget"
    const yes = await contact({ name: "Ja Kunde", email: "ja@example.test", feedback_consent: true });
    expect(yes.feedback_consent_source).toBe("widget");
    expect(yes.feedback_consent_at).not.toBeNull();

    // Ohne Häkchen: keine Einwilligung
    const no = await contact({ name: "Nein Kunde", email: "nein@example.test" });
    expect(no.feedback_consent_at).toBeNull();

    // Häkchen ohne E-Mail: keine Einwilligung
    const noMail = await contact({ name: "Ohne Mail", phone: "0151 1111111", feedback_consent: true });
    expect(noMail.feedback_consent_at).toBeNull();

    // Kunde über Telefon gefunden, aber mit anderer gespeicherter Adresse: Einwilligung gilt nicht für die alte Adresse
    await adminClient().from("customers").insert({ business_id: a.businessId, name: "Alt Kunde", phone: "0151 2222222", email: "alt@example.test" });
    const other = await contact({ name: "Alt Kunde", phone: "0151 2222222", email: "neu@example.test", feedback_consent: true });
    expect(other.email).toBe("alt@example.test");
    expect(other.feedback_consent_at).toBeNull();

    // Bestehende Einwilligung bleibt unverändert, ein späteres Nein nimmt sie nicht zurück
    const again = await contact({ name: "Ja Kunde", email: "JA@example.test" });
    expect(again.feedback_consent_at).toBe(yes.feedback_consent_at);
    const twice = await contact({ name: "Ja Kunde", email: "ja@example.test", feedback_consent: true });
    expect(twice.feedback_consent_at).toBe(yes.feedback_consent_at);

    // Betrieb B sieht die Kunden von A nicht
    const { data: seenByB } = await b.client.from("customers").select("id").eq("email", "ja@example.test");
    expect(seenByB).toEqual([]);
  });

  it("bucht Termine nur in freien Slots und verhindert Doppelbuchungen", async () => {
    const c1 = await start(a);
    const c2 = await start(a);
    for (const c of [c1, c2]) {
      await contactRoute.POST(req("POST", "/api/widget/contact", { token: c.token, body: { business: a.publicId, conversation: c.conversation, name: "Kunde Termin", phone: "030 99999999", concern: "Termin bitte" } }));
    }
    const slotsRes = await slotsRoute.GET(req("GET", `/api/widget/slots?business=${a.publicId}&conversation=${c1.conversation}`, { token: c1.token }));
    expect(slotsRes.status).toBe(200);
    const { slots } = await slotsRes.json();
    expect(slots.length).toBeGreaterThan(0);

    const first = await appointmentsRoute.POST(req("POST", "/api/widget/appointments", { token: c1.token, body: { business: a.publicId, conversation: c1.conversation, start: slots[0].start } }));
    expect(first.status).toBe(201);
    expect((await first.json()).status).toBe("requested");

    const second = await appointmentsRoute.POST(req("POST", "/api/widget/appointments", { token: c2.token, body: { business: a.publicId, conversation: c2.conversation, start: slots[0].start } }));
    expect(second.status).toBe(409);

    // Zeitpunkt außerhalb der Arbeitszeiten wird abgelehnt
    const night = new Date(slots[0].start);
    night.setUTCHours(1, 0, 0, 0);
    night.setUTCDate(night.getUTCDate() + 1);
    const third = await appointmentsRoute.POST(req("POST", "/api/widget/appointments", { token: c2.token, body: { business: a.publicId, conversation: c2.conversation, start: night.toISOString() } }));
    expect(third.status).toBe(409);
  });

  it("verlangt Kontaktdaten vor einer Terminanfrage", async () => {
    const c = await start(a);
    const res = await appointmentsRoute.POST(req("POST", "/api/widget/appointments", { token: c.token, body: { business: a.publicId, conversation: c.conversation, start: new Date(Date.now() + 86400_000).toISOString() } }));
    expect(res.status).toBe(400);
  });

  it("sperrt Termine, wenn der Tarif sie nicht enthält", async () => {
    await adminClient().from("subscriptions").update({ plan_id: "basic" }).eq("business_id", b.businessId);
    const c = await start(b);
    const res = await slotsRoute.GET(req("GET", `/api/widget/slots?business=${b.publicId}&conversation=${c.conversation}`, { token: c.token }));
    expect(res.status).toBe(403);
    await adminClient().from("subscriptions").update({ plan_id: "pro" }).eq("business_id", b.businessId);
  });
});

describe("Missbrauchsschutz", () => {
  it("begrenzt neue Unterhaltungen pro IP", async () => {
    const ip = `198.51.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const res = await conversationsRoute.POST(req("POST", "/api/widget/conversations", { ip, body: { business: a.publicId, consent: true } }));
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
  });

  it("lehnt übergroße Nachrichten ab", async () => {
    const { conversation, token } = await start(a);
    const res = await messagesRoute.POST(req("POST", "/api/widget/messages", { token, body: { business: a.publicId, conversation, content: "x".repeat(2001) } }));
    expect(res.status).toBe(400);
  });
});
