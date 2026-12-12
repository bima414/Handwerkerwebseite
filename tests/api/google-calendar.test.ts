/**
 * Google Kalender im Widget: belegte Google-Zeiten werden nicht angeboten, ein nicht lesbarer Kalender führt zu
 * "keine Termine" statt "alles frei", und die Verbindung eines Betriebs wirkt nie bei einem anderen Betrieb.
 * Google selbst wird hier simuliert; Supabase ist die lokale Instanz.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";

vi.mock("server-only", () => ({}));

process.env.INTEGRATION_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";

import { NextRequest } from "next/server";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import { encryptSecret } from "@/lib/integrations/crypto";
import * as conversationsRoute from "@/app/api/widget/conversations/route";
import * as contactRoute from "@/app/api/widget/contact/route";
import * as slotsRoute from "@/app/api/widget/slots/route";
import * as appointmentsRoute from "@/app/api/widget/appointments/route";
import * as callbackRoute from "@/app/api/integrations/google/callback/route";

let a: TestTenant;
let b: TestTenant;
let ip = 0;
const SITE = "https://elektro-kalendertest.de";
const ORIGIN = "https://www.elektro-kalendertest.de";
const realFetch = globalThis.fetch;
const googleCalls: { url: string; body: string }[] = [];
let googleMode: "busy-all-day" | "down" | "revoked" = "busy-all-day";

function req(method: string, path: string, opts: { body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-forwarded-for": `10.9.0.${++ip % 250}` };
  if (opts.token) headers["x-widget-token"] = opts.token;
  // Das Widget antwortet nur auf der Webseite des Betriebs.
  headers.origin = ORIGIN;
  return new NextRequest(`http://localhost:3000${path}`, { method, headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
}

/** Simuliertes Google: Der erste Tag mit Slots ist in Google komplett belegt. */
let blockedDay = "";
function fakeGoogle(url: string, init?: RequestInit) {
  googleCalls.push({ url, body: String(init?.body ?? "") });
  if (url.startsWith("https://oauth2.googleapis.com/token")) {
    if (googleMode === "revoked") return Response.json({ error: "invalid_grant" }, { status: 400 });
    return Response.json({ access_token: "ya29.test", expires_in: 3600 });
  }
  if (url.startsWith("https://www.googleapis.com/calendar/v3/freeBusy")) {
    if (googleMode === "down") return new Response("unavailable", { status: 503 });
    return Response.json({
      calendars: { primary: { busy: [{ start: `${blockedDay}T00:00:00Z`, end: `${blockedDay}T23:59:59Z` }] } },
    });
  }
  return new Response("unexpected", { status: 500 });
}

async function onboard(t: TestTenant) {
  const admin = adminClient();
  await admin.from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
  const day = [{ start: "08:00", end: "18:00" }];
  await admin
    .from("business_settings")
    .update({ opening_hours: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day }, min_notice_hours: 0, holiday_state: "HH", booking_horizon_days: 30 })
    .eq("business_id", t.businessId);
}

async function connectGoogle(t: TestTenant) {
  const admin = adminClient();
  await admin.from("integration_secrets").upsert({
    business_id: t.businessId,
    provider: "google_calendar",
    ciphertext: encryptSecret("1//refresh-" + t.businessId, t.businessId, "google_calendar"),
  });
  await admin.from("integrations").upsert(
    { business_id: t.businessId, provider: "google_calendar", status: "connected", connected_at: new Date().toISOString(), metadata: { can_write: true } },
    { onConflict: "business_id,provider" },
  );
}

async function conversationWithContact(t: TestTenant) {
  const res = await conversationsRoute.POST(req("POST", "/api/widget/conversations", { body: { business: t.publicId, consent: true } }));
  const c = (await res.json()) as { conversation: string; token: string };
  await contactRoute.POST(req("POST", "/api/widget/contact", { token: c.token, body: { business: t.publicId, conversation: c.conversation, name: "Kunde Kalender", phone: "030 1234567", concern: "Termin" } }));
  return c;
}

async function slotsFor(t: TestTenant, c: { conversation: string; token: string }) {
  return slotsRoute.GET(req("GET", `/api/widget/slots?business=${t.publicId}&conversation=${c.conversation}`, { token: c.token }));
}

beforeAll(async () => {
  a = await createTenant("ga", { website: SITE });
  b = await createTenant("gb", { website: SITE });
  await onboard(a);
  await onboard(b);
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    return url.includes("googleapis.com") ? Promise.resolve(fakeGoogle(url, init)) : realFetch(input, init);
  });
});

afterEach(() => {
  googleMode = "busy-all-day";
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await deleteTenant(a);
  await deleteTenant(b);
});

describe("Google Kalender im Website-Chat", () => {
  it("ohne Verbindung fragt das Widget Google nicht", async () => {
    const c = await conversationWithContact(a);
    const res = await slotsFor(a, c);
    expect(res.status).toBe(200);
    expect(googleCalls).toEqual([]);
    const { slots } = await res.json();
    blockedDay = slots[0].start.slice(0, 10);
  });

  it("bietet keine Zeiten an, die in Google belegt sind, und lehnt eine Buchung dort ab", async () => {
    await connectGoogle(a);
    const c = await conversationWithContact(a);
    const res = await slotsFor(a, c);
    expect(res.status).toBe(200);
    const { slots } = (await res.json()) as { slots: { start: string }[] };
    expect(slots.length).toBeGreaterThan(0);
    expect(slots.every((s) => !s.start.startsWith(blockedDay))).toBe(true);
    // Nur Zeitraum und "primary" gehen an Google, keine Kundendaten
    const fb = googleCalls.find((g) => g.url.includes("freeBusy"))!;
    expect(JSON.parse(fb.body)).toMatchObject({ items: [{ id: "primary" }] });
    expect(fb.body).not.toContain("Kunde");

    const blocked = await appointmentsRoute.POST(
      req("POST", "/api/widget/appointments", { token: c.token, body: { business: a.publicId, conversation: c.conversation, start: `${blockedDay}T10:00:00.000Z` } }),
    );
    expect(blocked.status).toBe(409);
  });

  it("die Google-Verbindung von A wirkt nicht bei B", async () => {
    googleCalls.length = 0;
    const c = await conversationWithContact(b);
    const res = await slotsFor(b, c);
    expect(res.status).toBe(200);
    expect(googleCalls).toEqual([]);
  });

  it("ist Google nicht erreichbar, bietet das Widget keine Zeiten an (statt womöglich belegte)", async () => {
    googleMode = "down";
    const c = await conversationWithContact(a);
    const res = await slotsFor(a, c);
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("calendar_unavailable");
  });

  it("widerruft der Betrieb den Zugriff bei Google, wird die Verbindung als Fehler markiert", async () => {
    googleMode = "revoked";
    // Zwischengespeicherten Zugriffstoken umgehen: neuer Betrieb mit eigener Verbindung
    const t = await createTenant("gc", { website: SITE });
    try {
      await onboard(t);
      await connectGoogle(t);
      const c = await conversationWithContact(t);
      expect((await slotsFor(t, c)).status).toBe(503);
      const { data } = await adminClient().from("integrations").select("status, last_error").eq("business_id", t.businessId).eq("provider", "google_calendar").single();
      expect(data?.status).toBe("error");
      expect(data?.last_error).toContain("neu verbinden");
    } finally {
      await deleteTenant(t);
    }
  });
});

describe("OAuth-Rückkehr", () => {
  it("lehnt eine Rückkehr ohne passenden Zustand ab (Schutz gegen untergeschobene Links)", async () => {
    const res = await callbackRoute.GET(new NextRequest("http://localhost:3000/api/integrations/google/callback?code=angreifer&state=x"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain("google=abgelaufen");
    expect(googleCalls.some((g) => g.body.includes("angreifer"))).toBe(false);
  });
});
