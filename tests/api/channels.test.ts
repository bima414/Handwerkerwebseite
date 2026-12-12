/**
 * Telefon (Twilio) und WhatsApp (Meta): Webhook-Schutz, Mandantenzuordnung über die Nummer, Anfragen im Dashboard,
 * Ablauf ohne KI, Notfall, Duplikatschutz, Tarif-Prüfung. Datenbank ist die lokale Supabase-Instanz.
 */
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Steuerbarer KI-Anbieter: null = KI aus (Standard wie auf Staging), sonst ein nachgebauter Anbieter.
const ai = vi.hoisted(() => ({ provider: null as null | import("@/lib/ai/provider").LLMProvider }));
vi.mock("@/lib/ai/provider", async (orig) => ({ ...(await orig<typeof import("@/lib/ai/provider")>()), getProvider: () => ai.provider }));
vi.mock("next/server", async (orig) => {
  const mod = await orig<typeof import("next/server")>();
  // after() läuft im Test sofort (außerhalb eines Next.js-Requests gibt es keinen Kontext dafür).
  return { ...mod, after: (fn: () => unknown) => void Promise.resolve().then(fn) };
});

import { NextRequest } from "next/server";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import { twilioSignature } from "@/lib/channels/twilio";
import { whatsappConfig } from "@/lib/channels/config";
import { processWhatsappMessages } from "@/lib/channels/whatsapp";
import type { InboundWhatsapp } from "@/lib/channels/meta";
import * as phoneRoute from "@/app/api/telefon/twilio/route";
import * as waRoute from "@/app/api/whatsapp/meta/route";
import * as messagesRoute from "@/app/api/widget/messages/route";

const AUTH = "twilio-test-token";
const APP_SECRET = "meta-app-secret";
const VERIFY = "verify-token-1234567890";
const PLAN = "test_channels";

let a: TestTenant;
let b: TestTenant;
let noFeature: TestTenant;
const numA = `+4930${Math.floor(1e7 + Math.random() * 9e7)}`;
const numB = `+4940${Math.floor(1e7 + Math.random() * 9e7)}`;
const numNoFeature = `+4989${Math.floor(1e7 + Math.random() * 9e7)}`;
const waIdA = String(Math.floor(1e9 + Math.random() * 9e9));

function env() {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
  vi.stubEnv("CHANNEL_SECRET", "c".repeat(40));
  vi.stubEnv("PHONE_PROVIDER", "twilio");
  vi.stubEnv("TWILIO_AUTH_TOKEN", AUTH);
  vi.stubEnv("WHATSAPP_PROVIDER", "meta");
  vi.stubEnv("WHATSAPP_APP_SECRET", APP_SECRET);
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", VERIFY);
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "meta-access-token");
  vi.stubEnv("AI_PROVIDER", "disabled");
}

function callSid() {
  return "CA" + randomUUID().replace(/-/g, "");
}

function twilioReq(params: Record<string, string>, query = "", signature?: string) {
  const url = `http://localhost:3000/api/telefon/twilio${query}`;
  const sig = signature ?? twilioSignature(AUTH, url, params);
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": sig },
    body: new URLSearchParams(params).toString(),
  });
}

async function call(params: Record<string, string>, query = "") {
  const res = await phoneRoute.POST(twilioReq(params, query));
  return { status: res.status, xml: await res.text() };
}

async function setup(t: TestTenant, number: string, withFeature: boolean) {
  const admin = adminClient();
  await admin.from("businesses").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", t.businessId);
  await admin.from("subscriptions").update({ plan_id: withFeature ? PLAN : "basic", status: "active" }).eq("business_id", t.businessId);
  const { error } = await admin.from("channel_numbers").insert({ business_id: t.businessId, channel: "phone", provider: "twilio", external_id: number });
  if (error) throw error;
}

beforeAll(async () => {
  const admin = adminClient();
  await admin.from("plans").upsert({ id: PLAN, name: "Test Kanäle", price_cents: 0, is_active: false, sort_order: 99, features: ["ai_chat", "leads", "widget", "phone_assistant", "whatsapp"] });
  a = await createTenant("ch-a");
  b = await createTenant("ch-b");
  noFeature = await createTenant("ch-c");
  await setup(a, numA, true);
  await setup(b, numB, true);
  await setup(noFeature, numNoFeature, false);
  await admin.from("channel_numbers").insert({ business_id: a.businessId, channel: "whatsapp", provider: "meta", external_id: waIdA });
});

afterAll(async () => {
  await deleteTenant(a);
  await deleteTenant(b);
  await deleteTenant(noFeature);
  await adminClient().from("plans").delete().eq("id", PLAN);
});

beforeEach(() => {
  vi.unstubAllEnvs();
  env();
  ai.provider = null;
});

describe("Telefon: Schutz des Webhooks", () => {
  it("ist ohne Einschalten nicht erreichbar (404)", async () => {
    vi.stubEnv("PHONE_PROVIDER", "disabled");
    const res = await phoneRoute.POST(twilioReq({ To: numA, From: "+4917611111111", CallSid: callSid() }));
    expect(res.status).toBe(404);
  });

  it("lehnt Anfragen ohne gültige Twilio-Signatur ab", async () => {
    const res = await phoneRoute.POST(twilioReq({ To: numA, From: "+4917611111111", CallSid: callSid() }, "", "falsch"));
    expect(res.status).toBe(403);
    // Signatur für andere Parameter passt nicht (z. B. vertauschte Zielnummer)
    const params = { To: numA, From: "+4917611111111", CallSid: callSid() };
    const sig = twilioSignature(AUTH, "http://localhost:3000/api/telefon/twilio", { ...params, To: numB });
    expect((await phoneRoute.POST(twilioReq(params, "", sig))).status).toBe(403);
  });

  it("unbekannte Nummer und Tarif ohne Telefon-Funktion: Ansage und Auflegen, nichts gespeichert", async () => {
    const unknown = await call({ To: "+4930999999999", From: "+4917611111111", CallSid: callSid() });
    expect(unknown.xml).toContain("nicht erreichbar");
    expect(unknown.xml).toContain("<Hangup/>");
    const sid = callSid();
    const gated = await call({ To: numNoFeature, From: "+4917611111111", CallSid: sid });
    expect(gated.xml).toContain("nicht erreichbar");
    const { count } = await adminClient().from("conversations").select("id", { count: "exact", head: true }).eq("business_id", noFeature.businessId);
    expect(count).toBe(0);
  });
});

describe("Telefon: Gespräch ohne KI", () => {
  it("begrüßt, nimmt Anliegen und Namen auf und legt eine Anfrage mit Rückrufnummer an", async () => {
    const sid = callSid();
    const caller = `+49176${Math.floor(1e7 + Math.random() * 9e7)}`;
    const base = { To: numA, From: caller, CallSid: sid };

    const start = await call(base);
    expect(start.status).toBe(200);
    expect(start.xml).toContain("<Gather");
    expect(start.xml).toContain("automatische Assistent");
    expect(start.xml).toContain("schritt=antwort");

    const t1 = await call({ ...base, SpeechResult: "Bei mir ist der Herd ausgefallen" }, "?schritt=antwort");
    expect(t1.xml).toContain("Wie ist Ihr Name?");
    const admin = adminClient();
    const { data: lead1 } = await admin.from("leads").select("*").eq("business_id", a.businessId).eq("phone", caller).single();
    expect(lead1).toMatchObject({ source: "phone", status: "callback_required", customer_name: "Unbekannt", concern: "Bei mir ist der Herd ausgefallen" });

    const t2 = await call({ ...base, SpeechResult: "Mein Name ist Max Müller" }, "?schritt=antwort");
    expect(t2.xml).toContain("von der Sie anrufen");
    expect(t2.xml).toContain("<Hangup/>");

    const { data: lead } = await admin.from("leads").select("*, customer:customers(name, phone, source)").eq("id", lead1!.id).single();
    expect(lead).toMatchObject({ customer_name: "Max Müller", concern: "Bei mir ist der Herd ausgefallen", customer: { name: "Max Müller", phone: caller, source: "phone" } });
    const { data: conv } = await admin.from("conversations").select("channel, messages(role)").eq("id", lead!.conversation_id!).single();
    expect(conv!.channel).toBe("phone");
    expect(conv!.messages.map((m) => m.role).sort()).toEqual(["assistant", "assistant", "assistant", "customer", "customer"]);
    const { data: notes } = await admin.from("notifications").select("title").eq("business_id", a.businessId).like("title", "Neuer Anruf%");
    expect(notes!.length).toBeGreaterThanOrEqual(1);
  });

  it("fragt bei unterdrückter Nummer nach einer Rückrufnummer", async () => {
    const sid = callSid();
    const base = { To: numA, From: "+266696687", CallSid: sid };
    await call(base);
    await call({ ...base, SpeechResult: "Die Klingel geht nicht" }, "?schritt=antwort");
    const t2 = await call({ ...base, SpeechResult: "Erika Mustermann" }, "?schritt=antwort");
    expect(t2.xml).toContain("Unter welcher Telefonnummer");
    const t3 = await call({ ...base, SpeechResult: "0176 555 12 34" }, "?schritt=antwort");
    expect(t3.xml).toContain("<Hangup/>");
    const { data: lead } = await adminClient().from("leads").select("customer_name, phone").eq("business_id", a.businessId).eq("concern", "Die Klingel geht nicht").single();
    expect(lead).toEqual({ customer_name: "Erika Mustermann", phone: "01765551234" });
  });

  it("Stille: einmal nachfragen, dann verabschieden", async () => {
    const base = { To: numA, From: "+4917622222222", CallSid: callSid() };
    await call(base);
    const s1 = await call(base, "?schritt=antwort");
    expect(s1.xml).toContain("nicht verstanden");
    expect(s1.xml).toContain("still=1");
    const s2 = await call(base, "?schritt=antwort&amp;still=1".replace("&amp;", "&"));
    expect(s2.xml).toContain("<Hangup/>");
  });

  it("Notfall: 112-Hinweis und dringende Benachrichtigung", async () => {
    const base = { To: numA, From: "+4917633333333", CallSid: callSid() };
    await call(base);
    const t1 = await call({ ...base, SpeechResult: "Bei mir brennt der Sicherungskasten" }, "?schritt=antwort");
    expect(t1.xml).toContain("112");
    const { data } = await adminClient().from("notifications").select("title").eq("business_id", a.businessId).like("title", "Dringend%Telefon");
    expect(data!.length).toBe(1);
  });
});

describe("Telefon: Gespräch mit KI", () => {
  function fake(outputs: Array<Partial<import("@/lib/ai/schema").AssistantOutput>>) {
    const prompts: string[] = [];
    const histories: string[] = [];
    let i = 0;
    ai.provider = {
      name: "fake",
      model: "fake-1",
      async generate(system, history) {
        prompts.push(system);
        histories.push(JSON.stringify(history));
        const o = outputs[Math.min(i++, outputs.length - 1)];
        return {
          output: { reply: "", intent: "callback", needs_human: false, customer_name: "", customer_phone: "", customer_email: "", concern_summary: "", wants_appointment: false, ...o },
          usage: { inputTokens: 100, outputTokens: 20 },
        };
      },
    };
    return { prompts, histories };
  }

  it("kennzeichnet die KI, nutzt Kanalregeln, übernimmt Zusammenfassung und Namen, gibt die Nummer nicht an die KI", async () => {
    const { prompts, histories } = fake([
      { reply: "Das klingt nach einem defekten Herdanschluss. Wie ist Ihr Name?", concern_summary: "Herd ohne Strom, Rückruf gewünscht" },
      { reply: "Danke, Herr Muster. Das Team ruft Sie zurück.", customer_name: "Max Muster", concern_summary: "Herd ohne Strom, Rückruf gewünscht" },
    ]);
    const caller = `+49171${Math.floor(1e7 + Math.random() * 9e7)}`;
    const base = { To: numA, From: caller, CallSid: callSid() };
    const start = await call(base);
    expect(start.xml).toContain("künstliche Intelligenz");
    const t1 = await call({ ...base, SpeechResult: "Mein Herd hat keinen Strom mehr" }, "?schritt=antwort");
    expect(t1.xml).toContain("Wie ist Ihr Name?");
    expect(t1.xml).toContain("<Gather");
    await call({ ...base, SpeechResult: "Max Muster" }, "?schritt=antwort");

    expect(prompts[0]).toContain("KANAL TELEFON");
    expect(prompts[0]).toContain("Frage nicht nach der Telefonnummer");
    expect(histories.join(" ")).not.toContain(caller.slice(3));
    const { data: lead } = await adminClient().from("leads").select("customer_name, concern, phone, status").eq("business_id", a.businessId).eq("phone", caller).single();
    expect(lead).toEqual({ customer_name: "Max Muster", concern: "Herd ohne Strom, Rückruf gewünscht", phone: caller, status: "callback_required" });
    const { data: usage } = await adminClient().from("ai_usage").select("provider").eq("business_id", a.businessId).eq("provider", "fake");
    expect(usage!.length).toBeGreaterThanOrEqual(2);
  });

  it("beendet ein Gespräch spätestens nach 8 Runden", async () => {
    fake([{ reply: "Können Sie das genauer beschreiben?" }]);
    const base = { To: numA, From: "+4917166666666", CallSid: callSid() };
    await call(base);
    let last = "";
    for (let i = 1; i <= 8; i++) last = (await call({ ...base, SpeechResult: `Satz ${i}` }, "?schritt=antwort")).xml;
    expect(last).toContain("<Hangup/>");
    expect(last).toContain("Auf Wiederhören");
  });

  it("Notfall und Beschwerde am Telefon nennen nicht die Nummer, die der Anrufer gerade gewählt hat", async () => {
    await adminClient().from("businesses").update({ phone: "030 5551234" }).eq("id", a.businessId);
    fake([{ reply: "unbenutzt" }]);
    const base = { To: numA, From: "+4917177777777", CallSid: callSid() };
    await call(base);
    const fire = await call({ ...base, SpeechResult: "Aus der Steckdose kommt Rauch" }, "?schritt=antwort");
    expect(fire.xml).toContain("112");
    expect(fire.xml).not.toContain("555");
    const complaint = await call({ ...base, SpeechResult: "Ich möchte mich über die Rechnung beschweren" }, "?schritt=antwort");
    expect(complaint.xml).toContain("ruft Sie zurück");
    expect(complaint.xml).not.toContain("555");
  });
});

describe("Telefon: Mandantentrennung", () => {
  it("ein Anruf auf die Nummer von B landet nur bei B; A sieht weder Anfrage noch Nummer von B", async () => {
    const caller = "+4917644444444";
    const base = { To: numB, From: caller, CallSid: callSid() };
    await call(base);
    await call({ ...base, SpeechResult: "Anfrage nur für Betrieb B" }, "?schritt=antwort");
    const admin = adminClient();
    const { data: leads } = await admin.from("leads").select("business_id").eq("concern", "Anfrage nur für Betrieb B");
    expect(leads).toEqual([{ business_id: b.businessId }]);

    const fromA = await a.client.from("leads").select("id").eq("concern", "Anfrage nur für Betrieb B");
    expect(fromA.data).toEqual([]);
    const numbersA = await a.client.from("channel_numbers").select("external_id, business_id");
    expect(numbersA.data!.every((n) => n.business_id === a.businessId)).toBe(true);
    expect(numbersA.data!.map((n) => n.external_id).sort()).toEqual([numA, waIdA].sort());
  });

  it("Betriebe können Nummern nicht selbst eintragen oder umhängen", async () => {
    const ins = await a.client.from("channel_numbers").insert({ business_id: a.businessId, channel: "phone", provider: "twilio", external_id: "+4930111111111" });
    expect(ins.error?.code).toBe("42501");
    const upd = await a.client.from("channel_numbers").update({ external_id: numB }).eq("external_id", numA).select("id");
    expect(upd.data ?? []).toEqual([]);
    const { data } = await adminClient().from("channel_numbers").select("external_id").eq("business_id", a.businessId).eq("channel", "phone");
    expect(data).toEqual([{ external_id: numA }]);
  });

  it("eine Telefon-Unterhaltung ist über die Widget-API nicht erreichbar", async () => {
    const base = { To: numA, From: "+4917655555555", CallSid: callSid() };
    await call(base);
    const { data: conv } = await adminClient().from("conversations").select("id, access_token_hash").eq("business_id", a.businessId).eq("channel", "phone").order("created_at", { ascending: false }).limit(1).single();
    const url = `http://localhost:3000/api/widget/messages?business=${a.publicId}&conversation=${conv!.id}`;
    // Selbst wer den gespeicherten Hash kennt, kann ihn nicht als Token verwenden (der Server hasht das Token erneut).
    const res = await messagesRoute.GET(new NextRequest(url, { headers: { "x-widget-token": conv!.access_token_hash!, "x-forwarded-for": "10.9.9.9", origin: new URL(a.website).origin } }));
    expect(res.status).toBe(401);
  });
});

describe("WhatsApp", () => {
  function msg(text: string | null, from = "4917677777777"): InboundWhatsapp {
    return { phoneNumberId: waIdA, from, messageId: `wamid.${randomUUID()}`, type: text ? "text" : "image", text, profileName: "Max Muster" };
  }
  function fetchMock() {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    return vi.fn(async (_url: string, _init: RequestInit) => new Response("{}", { status: 200 }));
  }
  const sent = (f: ReturnType<typeof fetchMock>) => f.mock.calls.map(([, init]) => JSON.parse(init.body as string) as { to: string; text: { body: string } });

  it("begrüßt beim ersten Kontakt, antwortet und legt eine Anfrage an", async () => {
    const cfg = whatsappConfig()!;
    const f = fetchMock();
    await processWhatsappMessages(cfg, [msg("Ich brauche eine neue Steckdose im Bad")], f as unknown as typeof fetch);
    const out = sent(f);
    expect(out).toHaveLength(2);
    expect(out[0].text.body).toContain("automatische Assistent");
    expect(out[1].text.body).toContain("Wie ist Ihr Name");
    expect(out.every((m) => m.to === "4917677777777")).toBe(true);

    const { data: lead } = await adminClient().from("leads").select("source, phone, customer_name, status").eq("business_id", a.businessId).eq("concern", "Ich brauche eine neue Steckdose im Bad").single();
    expect(lead).toEqual({ source: "whatsapp", phone: "+4917677777777", customer_name: "Max Muster", status: "new" });

    const f2 = fetchMock();
    await processWhatsappMessages(cfg, [msg("Max Muster aus Berlin")], f2 as unknown as typeof fetch);
    expect(sent(f2)).toHaveLength(1);
    expect(sent(f2)[0].text.body).toContain("liegt jetzt beim Team");
    const { count } = await adminClient().from("conversations").select("id", { count: "exact", head: true }).eq("business_id", a.businessId).eq("channel", "whatsapp");
    expect(count).toBe(1);
  });

  it("verarbeitet eine doppelt zugestellte Nachricht nur einmal", async () => {
    const cfg = whatsappConfig()!;
    const m = msg("Doppelt zugestellt", "4917688888888");
    const f = fetchMock();
    await processWhatsappMessages(cfg, [m, m], f as unknown as typeof fetch);
    await processWhatsappMessages(cfg, [m], f as unknown as typeof fetch);
    expect(sent(f)).toHaveLength(2); // Begrüßung + eine Antwort
  });

  it("bittet bei Bildern oder Sprachnachrichten um Text", async () => {
    const f = fetchMock();
    await processWhatsappMessages(whatsappConfig()!, [msg(null, "4917699999999")], f as unknown as typeof fetch);
    expect(sent(f).at(-1)!.text.body).toContain("als Text");
  });

  it("unbekannte WhatsApp-Nummer: keine Antwort, nichts gespeichert", async () => {
    const f = fetchMock();
    await processWhatsappMessages(whatsappConfig()!, [{ ...msg("Hallo"), phoneNumberId: "999999999" }], f as unknown as typeof fetch);
    expect(f).not.toHaveBeenCalled();
  });

  it("Webhook: Bestätigung nur mit richtigem Verify-Token, Nachrichten nur mit gültiger Signatur", async () => {
    const ok = await waRoute.GET(new NextRequest(`http://localhost:3000/api/whatsapp/meta?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=12345`));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("12345");
    const bad = await waRoute.GET(new NextRequest(`http://localhost:3000/api/whatsapp/meta?hub.mode=subscribe&hub.verify_token=falsch&hub.challenge=12345`));
    expect(bad.status).toBe(403);

    const raw = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    const unsigned = await waRoute.POST(new NextRequest("http://localhost:3000/api/whatsapp/meta", { method: "POST", body: raw, headers: { "x-hub-signature-256": "sha256=00" } }));
    expect(unsigned.status).toBe(401);
    const sig = "sha256=" + createHmac("sha256", APP_SECRET).update(raw).digest("hex");
    const signed = await waRoute.POST(new NextRequest("http://localhost:3000/api/whatsapp/meta", { method: "POST", body: raw, headers: { "x-hub-signature-256": sig } }));
    expect(signed.status).toBe(200);

    vi.stubEnv("WHATSAPP_PROVIDER", "disabled");
    expect((await waRoute.POST(new NextRequest("http://localhost:3000/api/whatsapp/meta", { method: "POST", body: raw, headers: { "x-hub-signature-256": sig } }))).status).toBe(404);
  });
});
