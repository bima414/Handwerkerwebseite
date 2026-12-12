/**
 * Push-Benachrichtigungen: Geräteanmeldung per RLS (nur eigene Geräte), erlaubte Push-Dienste,
 * einmaliger Versand je Benachrichtigung ohne Kundendaten, Aufräumen abgemeldeter Geräte.
 * web-push wird nachgebildet: Es geht nichts ins Netz.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sent = vi.hoisted(() => ({ calls: [] as { endpoint: string; payload: string; urgency?: string }[], fail: new Map<string, number>() }));
vi.mock("web-push", () => {
  class WebPushError extends Error {
    constructor(public statusCode: number) {
      super(`HTTP ${statusCode}`);
    }
  }
  return {
    WebPushError,
    sendNotification: vi.fn(async (sub: { endpoint: string }, payload: string, options: { urgency?: string }) => {
      const status = sent.fail.get(sub.endpoint);
      if (status) throw new WebPushError(status);
      sent.calls.push({ endpoint: sub.endpoint, payload, urgency: options?.urgency });
      return { statusCode: 201, body: "", headers: {} };
    }),
  };
});

import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import { processPushNotifications } from "@/lib/push/send";

let a: TestTenant;
let b: TestTenant;
const KEYS = { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" };
const endpoint = (label: string) => `https://fcm.googleapis.com/fcm/send/${label}-${Math.random().toString(36).slice(2)}`;

beforeAll(async () => {
  process.env.VAPID_PUBLIC_KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
  process.env.VAPID_PRIVATE_KEY = "UUxI4O8-FbRouAevSmBQ6o18hgE4nSG3qwvJTfKc-ls";
  a = await createTenant("push-a");
  b = await createTenant("push-b");
});

afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
});

beforeEach(async () => {
  sent.calls = [];
  sent.fail.clear();
  // Ältere offene Benachrichtigungen anderer Tests nicht mitversenden.
  await adminClient().from("notifications").update({ pushed_at: new Date().toISOString() }).is("pushed_at", null);
});

async function subscribe(t: TestTenant, ep = endpoint(t.businessId)) {
  const { error } = await t.client.from("push_subscriptions").insert({ business_id: t.businessId, user_id: t.userId, endpoint: ep, ...KEYS });
  if (error) throw error;
  return ep;
}

async function notify(t: TestTenant, extra: Record<string, unknown> = {}) {
  const { data, error } = await adminClient()
    .from("notifications")
    .insert({ business_id: t.businessId, type: "new_lead", title: "Neue Anfrage von Max Mustermann", body: "Wallbox in der Garage", link: "/dashboard/anfragen/abc", ...extra })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

describe("Geräteanmeldung", () => {
  it("ein Mitglied sieht nur die eigenen Geräte, fremde Betriebe gar nichts", async () => {
    const ep = await subscribe(a);
    const own = await a.client.from("push_subscriptions").select("endpoint").eq("endpoint", ep);
    expect(own.data).toEqual([{ endpoint: ep }]);
    const foreign = await b.client.from("push_subscriptions").select("id").eq("business_id", a.businessId);
    expect(foreign.data).toEqual([]);
    const { data: deleted } = await b.client.from("push_subscriptions").delete().eq("endpoint", ep).select("id");
    expect(deleted ?? []).toEqual([]);
  });

  it("kein Eintrag für fremde Nutzer oder fremde Betriebe", async () => {
    const asOther = await a.client.from("push_subscriptions").insert({ business_id: a.businessId, user_id: b.userId, endpoint: endpoint("x"), ...KEYS });
    expect(asOther.error?.code).toBe("42501");
    const intoB = await a.client.from("push_subscriptions").insert({ business_id: b.businessId, user_id: a.userId, endpoint: endpoint("y"), ...KEYS });
    expect(intoB.error?.code).toBe("42501");
  });

  it("nur Adressen der Push-Dienste von Google, Apple, Mozilla und Microsoft", async () => {
    for (const bad of ["https://evil.example/push", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.example/x", "https://169.254.169.254/latest"]) {
      const { error } = await a.client.from("push_subscriptions").insert({ business_id: a.businessId, user_id: a.userId, endpoint: bad, ...KEYS });
      expect(error?.code, bad).toBe("23514");
    }
    for (const good of ["https://web.push.apple.com/abc", "https://updates.push.services.mozilla.com/wpush/v2/abc", "https://wns2-par02p.notify.windows.com/w/?token=abc"]) {
      const { error } = await a.client.from("push_subscriptions").insert({ business_id: a.businessId, user_id: a.userId, endpoint: good, ...KEYS });
      expect(error, good).toBeNull();
    }
    await adminClient().from("push_subscriptions").delete().eq("business_id", a.businessId).not("endpoint", "like", "https://fcm.googleapis.com/%");
  });

  it("die Versand-Reservierung ist nur für die Service-Role", async () => {
    const { error } = await a.client.rpc("claim_push_notifications", { p_limit: 5 });
    expect(error).not.toBeNull();
  });
});

describe("Versand", () => {
  it("schickt jede neue Benachrichtigung genau einmal an die Geräte des Betriebs, ohne Kundendaten", async () => {
    const { data: subsA } = await adminClient().from("push_subscriptions").select("endpoint").eq("business_id", a.businessId);
    const epB = await subscribe(b);
    await notify(a);

    const run = await processPushNotifications();
    expect(run.notifications).toBe(1);
    expect(sent.calls.map((c) => c.endpoint).sort()).toEqual((subsA ?? []).map((s) => s.endpoint).sort());
    expect(sent.calls.some((c) => c.endpoint === epB)).toBe(false);
    const payload = JSON.parse(sent.calls[0].payload);
    expect(payload).toMatchObject({ title: "Neue Anfrage", url: "/dashboard/anfragen/abc" });
    expect(sent.calls[0].payload).not.toContain("Max");
    expect(sent.calls[0].payload).not.toContain("Wallbox");
    expect(sent.calls[0].urgency).toBe("high");

    sent.calls = [];
    expect((await processPushNotifications()).notifications).toBe(0);
    expect(sent.calls).toEqual([]);
  });

  it("schickt keine alten Benachrichtigungen nach und keine an gesperrte Betriebe", async () => {
    const old = await notify(a);
    await adminClient().from("notifications").update({ created_at: new Date(Date.now() - 3600_000).toISOString() }).eq("id", old);
    await adminClient().from("businesses").update({ status: "suspended" }).eq("id", b.businessId);
    await notify(b);
    await processPushNotifications();
    expect(sent.calls).toEqual([]);
    await adminClient().from("businesses").update({ status: "active" }).eq("id", b.businessId);
  });

  it("löscht Geräte, die sich beim Push-Dienst abgemeldet haben, und zählt sonstige Fehler", async () => {
    const gone = await subscribe(b);
    const flaky = await subscribe(b);
    sent.fail.set(gone, 410);
    sent.fail.set(flaky, 500);
    await notify(b);
    await processPushNotifications();
    const { data } = await adminClient().from("push_subscriptions").select("endpoint, failures").in("endpoint", [gone, flaky]);
    expect(data).toEqual([{ endpoint: flaky, failures: 1 }]);
  });

  it("eine Benachrichtigung an einen bestimmten Nutzer geht nur an dessen Geräte", async () => {
    await notify(b, { user_id: b.userId });
    await processPushNotifications();
    const { data: subsB } = await adminClient().from("push_subscriptions").select("endpoint").eq("user_id", b.userId);
    expect(sent.calls.length).toBeGreaterThan(0);
    expect(sent.calls.every((c) => (subsB ?? []).some((s) => s.endpoint === c.endpoint))).toBe(true);
  });
});
