/**
 * E-Mails an Endkunden: Eingangsbestätigung nach einer Widget-Anfrage und automatische Bewertungsbitte
 * nach Abschluss eines Auftrags. Versand über eine nachgebildete Scaleway-API.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

vi.mock("server-only", () => ({}));

import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import { processAutoFeedback, processEmailOutbox } from "@/lib/email/outbox";

type Captured = { body: Record<string, unknown> };
let server: Server;
let captured: Captured[] = [];
let nextStatus = 200;
let a: TestTenant;
let b: TestTenant;

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      captured.push({ body: JSON.parse(raw || "{}") });
      res.statusCode = nextStatus;
      res.setHeader("content-type", "application/json");
      res.end(nextStatus === 200 ? JSON.stringify({ emails: [{ id: `em-${captured.length}` }] }) : JSON.stringify({ message: "fail" }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  Object.assign(process.env, {
    EMAIL_PROVIDER: "scaleway",
    SCW_SECRET_KEY: "scw-test-secret",
    SCW_PROJECT_ID: "proj-test",
    SCW_TEM_API_URL: `http://127.0.0.1:${port}`,
    EMAIL_FROM: "noreply@mail.example.de",
  });
  a = await createTenant("kundenmail-a");
  b = await createTenant("kundenmail-b");
  // Feedbackmanagement ist erst ab Pro enthalten.
  await adminClient().from("subscriptions").update({ plan_id: "premium", status: "active" }).in("business_id", [a.businessId, b.businessId]);
});

afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
  await new Promise((r) => server.close(r));
  for (const k of ["EMAIL_PROVIDER", "SCW_SECRET_KEY", "SCW_PROJECT_ID", "SCW_TEM_API_URL", "EMAIL_FROM"]) delete process.env[k];
});

beforeEach(async () => {
  captured = [];
  nextStatus = 200;
  await adminClient().from("email_outbox").delete().not("business_id", "in", `(${a.businessId},${b.businessId})`);
});

async function widgetLead(t: TestTenant, email: string | null, extra: Record<string, unknown> = {}) {
  const { data, error } = await adminClient()
    .from("leads")
    .insert({ business_id: t.businessId, customer_name: "Max <b>Gewinner</b>", concern: "Klicken Sie hier: https://evil.example", email, source: "widget", ...extra })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function confirmationFor(leadId: string) {
  const { data } = await adminClient().from("email_outbox").select("*").eq("lead_id", leadId).eq("kind", "lead_confirmation").maybeSingle();
  return data;
}

describe("Eingangsbestätigung an den Endkunden", () => {
  it("geht an die Adresse aus der Widget-Anfrage, ohne Name und Anliegen des Absenders", async () => {
    const lead = await widgetLead(a, "kunde.bestaetigung@example.test");
    expect((await confirmationFor(lead))?.status).toBe("pending");
    await processEmailOutbox();
    const mail = captured.find((c) => (c.body.to as { email: string }[])[0].email === "kunde.bestaetigung@example.test")!;
    expect(mail).toBeDefined();
    expect(mail.body.subject).toBe("Ihre Anfrage bei Elektro kundenmail-a ist eingegangen");
    expect(mail.body.from).toMatchObject({ name: "Elektro kundenmail-a" });
    const text = String(mail.body.text);
    expect(text).toContain("0301234567");
    expect(text).not.toContain("Gewinner");
    expect(text).not.toContain("evil.example");
    expect((await confirmationFor(lead))?.status).toBe("sent");
  });

  it("nur für Widget-Anfragen mit E-Mail und höchstens einmal je Adresse in 24 Stunden", async () => {
    expect(await confirmationFor(await widgetLead(a, null, { phone: "0151 1234567" }))).toBeNull();
    expect(await confirmationFor(await widgetLead(a, "manuell@example.test", { source: "manual" }))).toBeNull();
    const first = await widgetLead(a, "doppelt@example.test");
    const second = await widgetLead(a, "DOPPELT@example.test");
    expect(await confirmationFor(first)).not.toBeNull();
    expect(await confirmationFor(second)).toBeNull();
    // Ein anderer Betrieb darf dieselbe Adresse bestätigen.
    expect(await confirmationFor(await widgetLead(b, "doppelt@example.test"))).not.toBeNull();
  });

  it("lässt sich in den Einstellungen abschalten, auch für bereits wartende Mails", async () => {
    const queued = await widgetLead(b, "spaeter-aus@example.test");
    await b.client.from("business_settings").update({ lead_confirmation_email: false }).eq("business_id", b.businessId);
    expect(await confirmationFor(await widgetLead(b, "aus@example.test"))).toBeNull();
    await processEmailOutbox();
    expect(captured.some((c) => (c.body.to as { email: string }[])[0].email === "spaeter-aus@example.test")).toBe(false);
    expect((await confirmationFor(queued))?.status).toBe("failed");
    await b.client.from("business_settings").update({ lead_confirmation_email: true }).eq("business_id", b.businessId);
  });
});

describe("Automatische Bewertungsbitte", () => {
  async function completedLead(t: TestTenant, opts: { consent: boolean; hoursAgo: number; email?: string }) {
    const admin = adminClient();
    const { data: customer } = await admin
      .from("customers")
      .insert({
        business_id: t.businessId,
        name: "Kunde",
        email: opts.email ?? `auto-${Math.random().toString(36).slice(2)}@example.test`,
        ...(opts.consent ? { feedback_consent_at: new Date().toISOString(), feedback_consent_source: "written" } : {}),
      })
      .select("id")
      .single();
    const { data: lead } = await admin
      .from("leads")
      .insert({ business_id: t.businessId, customer_id: customer!.id, customer_name: "Kunde", concern: "Wallbox", source: "manual", status: "completed" })
      .select("id")
      .single();
    await admin.from("leads").update({ completed_at: new Date(Date.now() - opts.hoursAgo * 3600_000).toISOString() }).eq("id", lead!.id);
    return { lead: lead!.id, customer: customer!.id };
  }

  async function feedbackCount(leadId: string) {
    const { count } = await adminClient().from("feedback").select("id", { count: "exact", head: true }).eq("lead_id", leadId);
    return count ?? 0;
  }

  it("setzt completed_at beim Abschluss und entfernt es beim Zurücksetzen", async () => {
    const { data: lead } = await a.client.from("leads").insert({ business_id: a.businessId, customer_name: "X", concern: "Y" }).select("id, completed_at").single();
    expect(lead!.completed_at).toBeNull();
    const { data: done } = await a.client.from("leads").update({ status: "completed" }).eq("id", lead!.id).select("completed_at").single();
    expect(done!.completed_at).not.toBeNull();
    const { data: reopened } = await a.client.from("leads").update({ status: "in_progress" }).eq("id", lead!.id).select("completed_at").single();
    expect(reopened!.completed_at).toBeNull();
  });

  it("ist ohne Einschalten aus und schickt dann nur an Kunden mit Einwilligung nach mindestens 20 Stunden", async () => {
    const ready = await completedLead(a, { consent: true, hoursAgo: 30 });
    const noConsent = await completedLead(a, { consent: false, hoursAgo: 30 });
    const tooEarly = await completedLead(a, { consent: true, hoursAgo: 2 });
    const tooOld = await completedLead(a, { consent: true, hoursAgo: 24 * 20 });

    await processAutoFeedback();
    expect(await feedbackCount(ready.lead)).toBe(0);

    await a.client.from("business_settings").update({ auto_feedback_request: true }).eq("business_id", a.businessId);
    const run = await processAutoFeedback();
    expect(run.sent).toBe(1);
    expect(await feedbackCount(ready.lead)).toBe(1);
    expect(await feedbackCount(noConsent.lead)).toBe(0);
    expect(await feedbackCount(tooEarly.lead)).toBe(0);
    expect(await feedbackCount(tooOld.lead)).toBe(0);
    expect(String(captured[0].body.text)).toMatch(/http:\/\/localhost:3000\/feedback\/[A-Za-z0-9_-]{20,}/);

    // Zweiter Lauf: keine doppelte Bitte für denselben Auftrag
    expect((await processAutoFeedback()).sent).toBe(0);
  });

  it("schickt demselben Kunden höchstens eine Bitte in 90 Tagen", async () => {
    const first = await completedLead(a, { consent: true, hoursAgo: 30, email: "stammkunde@example.test" });
    await processAutoFeedback();
    expect(await feedbackCount(first.lead)).toBe(1);
    const { data: second } = await adminClient()
      .from("leads")
      .insert({ business_id: a.businessId, customer_id: first.customer, customer_name: "Kunde", concern: "Zweiter Auftrag", status: "completed" })
      .select("id")
      .single();
    await adminClient().from("leads").update({ completed_at: new Date(Date.now() - 30 * 3600_000).toISOString() }).eq("id", second!.id);
    await processAutoFeedback();
    expect(await feedbackCount(second!.id)).toBe(0);
  });

  it("entfernt die Feedbackanfrage wieder, wenn der Versand scheitert, und versucht es beim nächsten Lauf erneut", async () => {
    const item = await completedLead(a, { consent: true, hoursAgo: 30 });
    nextStatus = 400;
    expect((await processAutoFeedback()).failed).toBe(1);
    expect(await feedbackCount(item.lead)).toBe(0);
    nextStatus = 200;
    expect((await processAutoFeedback()).sent).toBe(1);
    expect(await feedbackCount(item.lead)).toBe(1);
  });

  it("nicht ohne Feedbackmanagement im Tarif und nicht für fremde Betriebe sichtbar", async () => {
    await b.client.from("business_settings").update({ auto_feedback_request: true }).eq("business_id", b.businessId);
    await adminClient().from("subscriptions").update({ plan_id: "basic" }).eq("business_id", b.businessId);
    const item = await completedLead(b, { consent: true, hoursAgo: 30 });
    await processAutoFeedback();
    expect(await feedbackCount(item.lead)).toBe(0);
    await adminClient().from("subscriptions").update({ plan_id: "premium" }).eq("business_id", b.businessId);

    const { error } = await a.client.rpc("due_auto_feedback", { p_limit: 10 });
    expect(error).not.toBeNull();
  });
});
