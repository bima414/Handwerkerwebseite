/**
 * Termin verschieben: Der alte Zeitpunkt verschwindet (kein zweiter Termin), der Kunde bekommt eine E-Mail
 * und einen Hinweis im Website-Chat, Google wird nachgezogen. Ohne eingerichteten Mailversand darf nichts
 * abstürzen. Ein anderer Betrieb kann fremde Termine weder verschieben noch die Warteschlange lesen.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { randomBytes } from "node:crypto";

vi.mock("server-only", () => ({}));

process.env.INTEGRATION_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";

import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import { encryptSecret } from "@/lib/integrations/crypto";
import { moveAppointment } from "@/lib/scheduling/reschedule";
import { processEmailOutbox } from "@/lib/email/outbox";

const MAIL_ENV = ["EMAIL_PROVIDER", "SCW_SECRET_KEY", "SCW_PROJECT_ID", "SCW_TEM_API_URL", "EMAIL_FROM"];
let server: Server;
let mailEnv: Record<string, string>;
let captured: Record<string, unknown>[] = [];
let a: TestTenant;
let b: TestTenant;
let dayOffset = 3;

const realFetch = globalThis.fetch;
const googleCalls: { method: string; url: string; body: string }[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      captured.push(JSON.parse(raw || "{}"));
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ emails: [{ id: `em-${captured.length}` }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  mailEnv = {
    EMAIL_PROVIDER: "scaleway",
    SCW_SECRET_KEY: "scw-test-secret",
    SCW_PROJECT_ID: "proj-test",
    SCW_TEM_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    EMAIL_FROM: "noreply@mail.example.de",
  };
  a = await createTenant("verschieben-a");
  b = await createTenant("verschieben-b");
  await adminClient().from("subscriptions").update({ plan_id: "premium", status: "active" }).in("business_id", [a.businessId, b.businessId]);

  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("https://oauth2.googleapis.com/token")) return Response.json({ access_token: "ya29.test", expires_in: 3600 });
    if (url.startsWith("https://www.googleapis.com/calendar/v3/")) {
      googleCalls.push({ method: init?.method ?? "GET", url, body: String(init?.body ?? "") });
      return Response.json({ id: "ok" });
    }
    return realFetch(input, init);
  });
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await deleteTenant(a);
  await deleteTenant(b);
  await new Promise((r) => server.close(r));
  for (const k of MAIL_ENV) delete process.env[k];
});

beforeEach(() => {
  captured = [];
  googleCalls.length = 0;
  Object.assign(process.env, mailEnv);
});

/** Zeitpunkt in einigen Tagen, Stunde in UTC (Winter: Berlin = UTC + 1). */
function at(days: number, hourUtc: number, minute = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hourUtc, minute, 0, 0);
  return d;
}

/** Chat-Anfrage mit E-Mail-Adresse und bestätigtem Termin, wie sie aus dem Widget entsteht. */
async function chatBooking(t: TestTenant, opts: { email?: string | null } = {}) {
  const admin = adminClient();
  const day = dayOffset++;
  const { data: conv } = await admin.from("conversations").insert({ business_id: t.businessId, channel: "widget" }).select("id").single();
  const { data: lead } = await admin
    .from("leads")
    .insert({
      business_id: t.businessId,
      customer_name: "tung tung",
      concern: "Licht flackert",
      email: opts.email === undefined ? `tung-${day}@example.test` : opts.email,
      phone: "0151 000000",
      source: "manual",
      conversation_id: conv!.id,
    })
    .select("id")
    .single();
  const start = at(day, 9, 30);
  const { data: appt, error } = await admin
    .from("appointments")
    .insert({
      business_id: t.businessId,
      lead_id: lead!.id,
      title: "tung tung: Licht flackert",
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 3600_000).toISOString(),
      status: "confirmed",
      source: "widget",
    })
    .select("id")
    .single();
  if (error) throw error;
  return { conversationId: conv!.id, leadId: lead!.id, appointmentId: appt!.id, day, start, email: `tung-${day}@example.test` };
}

const move = (t: TestTenant, id: string, start: Date, extra: Partial<Parameters<typeof moveAppointment>[1]> = {}) =>
  moveAppointment(t.client, {
    businessId: t.businessId,
    businessName: `Elektro ${t === a ? "verschieben-a" : "verschieben-b"}`,
    userId: t.userId,
    id,
    start,
    end: new Date(start.getTime() + 3600_000),
    ...extra,
  });

async function movedMails(appointmentId: string) {
  const { data } = await adminClient().from("email_outbox").select("*").eq("appointment_id", appointmentId).order("created_at");
  return data ?? [];
}

describe("Termin verschieben", () => {
  it("ersetzt den alten Termin, statt einen zweiten anzulegen, und gibt die alte Zeit frei", async () => {
    const bk = await chatBooking(a);
    const next = at(bk.day + 1, 12);
    const result = await move(a, bk.appointmentId, next);
    expect(result).toMatchObject({ ok: true, moved: true, customerHasEmail: true, chatPosted: true });

    const { data: active } = await adminClient().from("appointments").select("id, starts_at, status").eq("business_id", a.businessId).eq("lead_id", bk.leadId);
    expect(active).toHaveLength(1);
    expect(new Date(active![0].starts_at).getTime()).toBe(next.getTime());

    // Der alte Zeitpunkt ist wieder frei.
    const { error } = await a.client.from("appointments").insert({
      business_id: a.businessId,
      title: "Anderer Kunde",
      starts_at: bk.start.toISOString(),
      ends_at: new Date(bk.start.getTime() + 3600_000).toISOString(),
      status: "confirmed",
    });
    expect(error).toBeNull();
  });

  it("informiert den Kunden per E-Mail mit alter und neuer Zeit und im Website-Chat", async () => {
    const bk = await chatBooking(a);
    const next = at(bk.day + 1, 12);
    await move(a, bk.appointmentId, next);

    const queued = await movedMails(bk.appointmentId);
    expect(queued).toHaveLength(1);
    expect(new Date(queued[0].previous_starts_at!).getTime()).toBe(bk.start.getTime());

    await processEmailOutbox();
    const mail = captured.find((m) => (m.to as { email: string }[])[0].email === bk.email)!;
    expect(mail.subject).toBe("Ihr Termin bei Elektro verschieben-a wurde verschoben");
    expect(String(mail.text)).toContain("um 10:30 Uhr"); // alte Zeit in Berlin
    expect(String(mail.text)).toContain("um 13:00 Uhr"); // neue Zeit in Berlin
    expect(String(mail.text)).not.toContain("flackert"); // keine Freitexte aus der Anfrage
    expect((await movedMails(bk.appointmentId))[0].status).toBe("sent");

    const { data: msgs } = await adminClient().from("messages").select("role, content").eq("conversation_id", bk.conversationId);
    expect(msgs).toHaveLength(1);
    expect(msgs![0].role).toBe("staff");
    expect(msgs![0].content).toMatch(/wurde verschoben: von .* um 10:30 Uhr auf .* um 13:00 Uhr\./);
  });

  it("ohne eingerichteten Mailversand stürzt nichts ab, die Mail bleibt liegen", async () => {
    for (const k of MAIL_ENV) delete process.env[k];
    const bk = await chatBooking(a);
    const result = await move(a, bk.appointmentId, at(bk.day + 1, 12));
    expect(result.ok).toBe(true);
    expect(await processEmailOutbox()).toMatchObject({ skipped: true });
    expect((await movedMails(bk.appointmentId))[0].status).toBe("pending");
  });

  it("verschickt liegengebliebene Hinweise nach mehr als 2 Tagen nicht mehr", async () => {
    const bk = await chatBooking(a);
    await move(a, bk.appointmentId, at(bk.day + 1, 12));
    const [row] = await movedMails(bk.appointmentId);
    await adminClient().from("email_outbox").update({ created_at: new Date(Date.now() - 3 * 86400_000).toISOString() }).eq("id", row.id);
    await processEmailOutbox();
    expect(captured.filter((m) => (m.to as { email: string }[])[0].email === bk.email)).toHaveLength(0);
    expect((await movedMails(bk.appointmentId))[0].status).toBe("failed");
  });

  it("ohne E-Mail-Adresse keine Mail, aber trotzdem der Chat-Hinweis", async () => {
    const bk = await chatBooking(a, { email: null });
    const result = await move(a, bk.appointmentId, at(bk.day + 1, 12));
    expect(result).toMatchObject({ ok: true, customerHasEmail: false, chatPosted: true });
    expect(await movedMails(bk.appointmentId)).toHaveLength(0);
  });

  it("gleiche Uhrzeit: keine Benachrichtigung", async () => {
    const bk = await chatBooking(a);
    const result = await move(a, bk.appointmentId, bk.start, { title: "Neuer Titel" });
    expect(result).toMatchObject({ ok: true, moved: false, chatPosted: false });
    expect(await movedMails(bk.appointmentId)).toHaveLength(0);
  });

  it("lehnt Überschneidungen und Zeiten in der Vergangenheit ab", async () => {
    const one = await chatBooking(a);
    const two = await chatBooking(a);
    expect(await move(a, one.appointmentId, two.start)).toMatchObject({ ok: false, error: expect.stringContaining("überschneidet") });
    expect(await move(a, one.appointmentId, new Date(Date.now() - 3600_000))).toMatchObject({ ok: false });
    expect(await movedMails(one.appointmentId)).toHaveLength(0);
  });

  it("ein anderer Betrieb kann den Termin nicht verschieben und sieht keine Warteschlange", async () => {
    const bk = await chatBooking(a);
    const result = await moveAppointment(b.client, {
      businessId: a.businessId,
      businessName: "Fremd",
      userId: b.userId,
      id: bk.appointmentId,
      start: at(bk.day + 1, 12),
      end: at(bk.day + 1, 13),
    });
    expect(result.ok).toBe(false);
    const { data } = await adminClient().from("appointments").select("starts_at").eq("id", bk.appointmentId).single();
    expect(new Date(data!.starts_at).getTime()).toBe(bk.start.getTime());

    await move(a, bk.appointmentId, at(bk.day + 1, 12));
    const { data: seenByB } = await b.client.from("email_outbox").select("id").eq("appointment_id", bk.appointmentId);
    const { data: seenByA } = await a.client.from("email_outbox").select("id").eq("appointment_id", bk.appointmentId);
    expect(seenByB ?? []).toHaveLength(0);
    expect(seenByA ?? []).toHaveLength(0); // nur Service-Role
  });

  it("zieht den Google-Eintrag auf die neue Zeit nach, wenn Google verbunden ist", async () => {
    const admin = adminClient();
    await admin.from("integration_secrets").upsert({
      business_id: a.businessId,
      provider: "google_calendar",
      ciphertext: encryptSecret("1//refresh-a", a.businessId, "google_calendar"),
    });
    await admin.from("integrations").upsert(
      { business_id: a.businessId, provider: "google_calendar", status: "connected", connected_at: new Date().toISOString(), metadata: { can_write: true } },
      { onConflict: "business_id,provider" },
    );
    const bk = await chatBooking(a);
    await admin.from("appointments").update({ external_event_id: "hkevent1", external_calendar: "google" }).eq("id", bk.appointmentId);
    const next = at(bk.day + 1, 12);
    await move(a, bk.appointmentId, next);

    const patch = googleCalls.find((c) => c.method === "PATCH")!;
    expect(patch.url).toContain("/calendars/primary/events/hkevent1");
    expect(new Date(JSON.parse(patch.body).start.dateTime).getTime()).toBe(next.getTime());
    expect(googleCalls.some((c) => c.method === "POST" && c.url.includes("/events"))).toBe(false);
    await admin.from("integrations").update({ status: "not_connected", metadata: {} }).eq("business_id", a.businessId);
  });
});
