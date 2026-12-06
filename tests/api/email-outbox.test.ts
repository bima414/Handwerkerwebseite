/**
 * E-Mail-Warteschlange: Benachrichtigung -> Eintrag -> Versand über eine nachgebildete Scaleway-API.
 * Prüft außerdem, dass die Warteschlange für eingeloggte Nutzer unsichtbar ist (auch nicht für den eigenen Betrieb).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

vi.mock("server-only", () => ({}));
vi.hoisted(() => {
  process.env.CRON_SECRET = "test-cron-secret-0123456789";
});

import { NextRequest } from "next/server";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import { processEmailOutbox } from "@/lib/email/outbox";
import { GET as cronEmail } from "@/app/api/cron/email/route";

type Captured = { url: string; token: string | undefined; body: Record<string, unknown> };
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
      captured.push({ url: req.url ?? "", token: req.headers["x-auth-token"] as string | undefined, body: JSON.parse(raw || "{}") });
      res.statusCode = nextStatus;
      res.setHeader("content-type", "application/json");
      res.end(nextStatus === 200 ? JSON.stringify({ emails: [{ id: `em-${captured.length}`, status: "new" }] }) : JSON.stringify({ message: "fail" }));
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
  a = await createTenant("mail-a");
  b = await createTenant("mail-b");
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
  // Andere Testdateien können Benachrichtigungen hinterlassen haben: nur die eigenen Betriebe betrachten.
  await adminClient().from("email_outbox").delete().not("business_id", "in", `(${a.businessId},${b.businessId})`);
});

async function notify(t: TestTenant, title: string) {
  const { data, error } = await adminClient()
    .from("notifications")
    .insert({ business_id: t.businessId, type: "new_lead", title, body: "Wallbox installieren", link: "/dashboard/anfragen/x" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function outboxFor(notificationId: string) {
  const { data } = await adminClient().from("email_outbox").select("*").eq("notification_id", notificationId).maybeSingle();
  return data;
}

describe("E-Mail-Warteschlange", () => {
  it("legt für jede Benachrichtigung einen Eintrag an und versendet ihn an die Adresse des Betriebs", async () => {
    const id = await notify(a, "Neue Anfrage von Max");
    expect((await outboxFor(id))?.status).toBe("pending");

    const run = await processEmailOutbox();
    expect(run.sent).toBeGreaterThanOrEqual(1);
    const mail = captured.find((c) => (c.body.subject as string).includes("Neue Anfrage von Max"))!;
    expect(mail.url).toBe("/transactional-email/v1alpha1/regions/fr-par/emails");
    expect(mail.token).toBe("scw-test-secret");
    expect(mail.body.project_id).toBe("proj-test");
    expect(mail.body.to).toEqual([{ email: a.email, name: `Elektro mail-a` }]);
    expect(mail.body.text).toContain("http://localhost:3000/dashboard/anfragen/x");

    const row = await outboxFor(id);
    expect(row).toMatchObject({ status: "sent", attempts: 1 });
    expect(row?.provider_message_id).toMatch(/^em-/);
  });

  it("verschickt nichts, wenn der Betrieb E-Mail-Benachrichtigungen abgeschaltet hat", async () => {
    await a.client.from("business_settings").update({ email_notifications: false }).eq("business_id", a.businessId);
    const id = await notify(a, "Leise");
    expect(await outboxFor(id)).toBeNull();
    await a.client.from("business_settings").update({ email_notifications: true }).eq("business_id", a.businessId);
  });

  it("wiederholt vorübergehende Fehler später und gibt bei dauerhaften Fehlern auf", async () => {
    const tmp = await notify(b, "Vorübergehend");
    nextStatus = 503;
    await processEmailOutbox();
    const row = await outboxFor(tmp);
    expect(row).toMatchObject({ status: "pending", attempts: 1 });
    expect(new Date(row!.next_attempt_at).getTime()).toBeGreaterThan(Date.now());

    const perm = await notify(b, "Dauerhaft");
    nextStatus = 400;
    await processEmailOutbox();
    expect(await outboxFor(perm)).toMatchObject({ status: "failed", attempts: 1 });

    // Fällig machen und erneut versuchen: jetzt klappt es
    nextStatus = 200;
    await adminClient().from("email_outbox").update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() }).eq("notification_id", tmp);
    await processEmailOutbox();
    expect(await outboxFor(tmp)).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("ist für eingeloggte Nutzer weder lesbar noch beschreibbar, auch nicht für den eigenen Betrieb", async () => {
    await notify(a, "Geheim");
    const { data: rows, error } = await a.client.from("email_outbox").select("id").eq("business_id", a.businessId);
    // Lesen ist erlaubt, RLS ohne Policy liefert aber keine Zeile.
    expect(error).toBeNull();
    expect(rows).toEqual([]);
    const { error: insertError } = await b.client.from("email_outbox").insert({ business_id: a.businessId, kind: "notification", notification_id: await notify(a, "X") });
    expect(insertError).not.toBeNull();
    const { error: rpcError } = await a.client.rpc("claim_email_outbox", { p_limit: 10 });
    expect(rpcError).not.toBeNull();
  });

  it("Cron-Endpunkt verlangt das Cron-Token", async () => {
    const call = (auth?: string) => cronEmail(new NextRequest("http://localhost:3000/api/cron/email", { headers: auth ? { authorization: auth } : {} }));
    expect((await call()).status).toBe(401);
    expect((await call("Bearer falsch")).status).toBe(401);
    const res = await call("Bearer test-cron-secret-0123456789");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, skipped: false });
  });
});
