/**
 * Telefon und WhatsApp: Signaturprüfung, TwiML, Webhook-Auswertung, fester Ablauf ohne KI, Kanalregeln im Prompt.
 */
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { escapeXml, speakable, twilioSignature, twimlAsk, twimlHangup, verifyTwilioSignature } from "@/lib/channels/twilio";
import { parseWhatsappWebhook, sendWhatsappText, verifyMetaSignature, whatsappText } from "@/lib/channels/meta";
import { extractName, extractPhone, greeting, scriptedStep } from "@/lib/channels/script";
import { channelTokenHash, phoneConfig, whatsappConfig } from "@/lib/channels/config";
import { buildSystemPrompt } from "@/lib/ai/prompt";
import { generateAssistantReply } from "@/lib/ai/assistant";
import type { LLMProvider } from "@/lib/ai/provider";
import type { BusinessKnowledge } from "@/lib/ai/schema";

const knowledge: BusinessKnowledge = {
  businessName: "Elektro Muster",
  industry: "elektro",
  assistantName: "Lena",
  phone: "030 123456",
  serviceArea: "Berlin",
  openingHours: "Montag: 08:00–17:00 Uhr",
  services: [],
  excludedServices: "",
  escalationRules: "",
  emergencyInfo: "",
  documents: [],
  appointmentsEnabled: false,
};

afterEach(() => vi.unstubAllEnvs());

describe("Twilio-Signatur", () => {
  const token = "test-auth-token";
  const url = "https://app.example.test/api/telefon/twilio?schritt=antwort";
  const params = { CallSid: "CA" + "a".repeat(32), From: "+4917612345678", To: "+4930123456", SpeechResult: "Mein Herd geht nicht" };

  it("entspricht dem dokumentierten Verfahren (URL + sortierte Parameter, HMAC-SHA1, Base64)", () => {
    const data = url + "CallSid" + params.CallSid + "From" + params.From + "SpeechResult" + params.SpeechResult + "To" + params.To;
    expect(twilioSignature(token, url, params)).toBe(createHmac("sha1", token).update(data).digest("base64"));
  });

  it("akzeptiert nur die passende Signatur", () => {
    const sig = twilioSignature(token, url, params);
    expect(verifyTwilioSignature(token, url, params, sig)).toBe(true);
    expect(verifyTwilioSignature(token, url, { ...params, From: "+4917600000000" }, sig)).toBe(false);
    expect(verifyTwilioSignature(token, url.replace("antwort", "x"), params, sig)).toBe(false);
    expect(verifyTwilioSignature("anderes-token", url, params, sig)).toBe(false);
    expect(verifyTwilioSignature(token, url, params, null)).toBe(false);
    expect(verifyTwilioSignature(token, url, params, "kurz")).toBe(false);
  });
});

describe("TwiML", () => {
  it("maskiert Text und URL", () => {
    expect(escapeXml(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&apos;");
    const xml = twimlAsk("Preis <b>& Co</b>", "https://x.test/a?b=1&c=2", { voice: "Polly.Vicki-Neural" });
    expect(xml).toContain('action="https://x.test/a?b=1&amp;c=2"');
    expect(xml).toContain("Preis &lt;b&amp; Co&lt;/b");
    expect(xml).not.toContain("<b");
    expect(xml).toContain('input="speech" language="de-DE"');
    expect(xml).not.toContain("<Hangup/>");
  });

  it("legt nach der Verabschiedung auf", () => {
    expect(twimlHangup("Auf Wiederhören.", { voice: "v" })).toMatch(/<Say[^>]*>Auf Wiederhören\.<\/Say><Hangup\/><\/Response>$/);
  });

  it("macht Text vorlesbar: keine Links, kein Markdown, keine Gedankenstriche", () => {
    expect(speakable("Siehe **hier** https://x.test/y – danke")).toBe("Siehe hier , danke");
    const long = "Satz eins ist hier. ".repeat(60);
    expect(speakable(long).length).toBeLessThanOrEqual(600);
    expect(speakable(long).endsWith(".")).toBe(true);
  });
});

describe("WhatsApp-Webhook", () => {
  const secret = "app-secret";
  const payload = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "WABA",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "4930123456", phone_number_id: "1234567890" },
              contacts: [{ wa_id: "4917612345678", profile: { name: "Max Muster" } }],
              messages: [
                { from: "4917612345678", id: "wamid.A", timestamp: "1", type: "text", text: { body: "  Steckdose defekt  " } },
                { from: "4917612345678", id: "wamid.B", timestamp: "2", type: "audio", audio: { id: "x" } },
              ],
            },
          },
          { field: "messages", value: { metadata: { phone_number_id: "1234567890" }, statuses: [{ id: "wamid.A", status: "read" }] } },
        ],
      },
    ],
  };

  it("prüft die Signatur über den rohen Body", () => {
    const raw = JSON.stringify(payload);
    const sig = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
    expect(verifyMetaSignature(secret, raw, sig)).toBe(true);
    expect(verifyMetaSignature(secret, raw + " ", sig)).toBe(false);
    expect(verifyMetaSignature("falsch", raw, sig)).toBe(false);
    expect(verifyMetaSignature(secret, raw, null)).toBe(false);
    expect(verifyMetaSignature(secret, raw, sig.replace("sha256=", "sha1="))).toBe(false);
  });

  it("liest Text- und andere Nachrichten, ignoriert Statusmeldungen", () => {
    expect(parseWhatsappWebhook(payload)).toEqual([
      { phoneNumberId: "1234567890", from: "4917612345678", messageId: "wamid.A", type: "text", text: "Steckdose defekt", profileName: "Max Muster" },
      { phoneNumberId: "1234567890", from: "4917612345678", messageId: "wamid.B", type: "audio", text: null, profileName: "Max Muster" },
    ]);
  });

  it("verwirft fremde oder kaputte Payloads", () => {
    expect(parseWhatsappWebhook({ object: "page", entry: [] })).toEqual([]);
    expect(parseWhatsappWebhook(null)).toEqual([]);
    expect(
      parseWhatsappWebhook({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "1" }, messages: [{ from: "abc", id: "x", type: "text" }] } }] }] }),
    ).toEqual([]);
  });

  it("sendet eine Textnachricht an die Graph-API ohne Markdown-Zeichen", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    const res = await sendWhatsappText({ accessToken: "tok", graphVersion: "v23.0" }, "1234567890", "4917612345678", "*Hallo* _du_", fetchMock as unknown as typeof fetch);
    expect(res.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v23.0/1234567890/messages");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body as string)).toMatchObject({ messaging_product: "whatsapp", to: "4917612345678", type: "text", text: { body: "Hallo du" } });
    expect(whatsappText("x".repeat(5000))).toHaveLength(4000);
  });
});

describe("Fester Ablauf ohne KI", () => {
  it("Telefon mit bekannter Nummer: Anliegen, Name, Verabschiedung", () => {
    expect(scriptedStep("phone", 1, true)).toEqual({ reply: "Vielen Dank. Wie ist Ihr Name?", end: false });
    expect(scriptedStep("phone", 2, true).end).toBe(true);
    expect(scriptedStep("phone", 2, true).reply).toContain("von der Sie anrufen");
  });

  it("Telefon mit unterdrückter Nummer fragt nach der Rückrufnummer", () => {
    expect(scriptedStep("phone", 2, false)).toEqual({ reply: "Danke. Unter welcher Telefonnummer können wir Sie zurückrufen?", end: false });
    expect(scriptedStep("phone", 3, false).end).toBe(true);
  });

  it("WhatsApp: Name und Ort, dann Bestätigung", () => {
    expect(scriptedStep("whatsapp", 1, true).reply).toContain("Wie ist Ihr Name");
    expect(scriptedStep("whatsapp", 2, true).end).toBe(true);
    expect(scriptedStep("whatsapp", 5, true).end).toBe(true);
  });

  it("erkennt Namen und Nummern aus Antworten", () => {
    expect(extractName("Mein Name ist Max Müller.")).toBe("Max Müller");
    expect(extractName("Ich heiße Erika Mustermann")).toBe("Erika Mustermann");
    expect(extractName("Müller")).toBe("Müller");
    expect(extractName("Das weiß ich gerade nicht so genau, ehrlich gesagt")).toBeNull();
    expect(extractPhone("null eins sieben sechs")).toBeNull();
    expect(extractPhone("0176 123 45 67")).toBe("01761234567");
  });

  it("Begrüßung kennzeichnet die KI und nennt die Speicherung", () => {
    const phone = greeting({ channel: "phone", businessName: "Elektro Muster", assistantName: "Lena", aiActive: true, privacyUrl: null });
    expect(phone).toContain("künstliche Intelligenz");
    expect(phone).toContain("gespeichert");
    const off = greeting({ channel: "phone", businessName: "Elektro Muster", assistantName: "Lena", aiActive: false, privacyUrl: null });
    expect(off).not.toContain("künstliche Intelligenz");
    expect(off).toContain("automatische Assistent");
    const wa = greeting({ channel: "whatsapp", businessName: "Elektro Muster", assistantName: "Lena", aiActive: true, privacyUrl: "https://muster.test/datenschutz" });
    expect(wa).toContain("https://muster.test/datenschutz");
  });
});

describe("Kanalregeln im Prompt", () => {
  it("Widget bleibt unverändert, Telefon und WhatsApp bekommen eigene Regeln", () => {
    const widget = buildSystemPrompt(knowledge);
    expect(widget).toContain("Website-Besuchern");
    expect(widget).not.toContain("KANAL");
    const phone = buildSystemPrompt(knowledge, "phone", true);
    expect(phone).toContain("KANAL TELEFON");
    expect(phone).toContain("Frage nicht nach der Telefonnummer");
    expect(buildSystemPrompt(knowledge, "phone", false)).toContain("Rückrufnummer");
    expect(buildSystemPrompt(knowledge, "whatsapp")).toContain("KANAL WHATSAPP");
  });

  it("Notfälle greifen am Telefon vor dem Sprachmodell", async () => {
    const provider: LLMProvider = { name: "fake", model: "fake", generate: vi.fn() };
    const r = await generateAssistantReply({ knowledge, history: [{ role: "customer", content: "Bei mir brennt die Steckdose" }], provider, channel: "phone" });
    expect(r.intent).toBe("emergency");
    expect(r.reply).toContain("112");
    expect(provider.generate).not.toHaveBeenCalled();
  });

  it("übergibt den Kanal an das Sprachmodell", async () => {
    const generate = vi.fn(async () => ({
      output: { reply: "Gern.", intent: "question" as const, needs_human: false, customer_name: "", customer_phone: "", customer_email: "", concern_summary: "", wants_appointment: false },
      usage: { inputTokens: 1, outputTokens: 1 },
    }));
    await generateAssistantReply({ knowledge, history: [{ role: "customer", content: "Hallo" }], provider: { name: "f", model: "f", generate }, channel: "whatsapp" });
    expect((generate.mock.calls[0] as unknown as [string])[0]).toContain("KANAL WHATSAPP");
  });
});

describe("Schalter", () => {
  it("ohne Umgebungsvariablen ist alles aus", () => {
    vi.stubEnv("PHONE_PROVIDER", "");
    vi.stubEnv("WHATSAPP_PROVIDER", "");
    expect(phoneConfig()).toBeNull();
    expect(whatsappConfig()).toBeNull();
  });

  it("ohne ausreichend langes CHANNEL_SECRET bleibt der Kanal aus", () => {
    vi.stubEnv("PHONE_PROVIDER", "twilio");
    vi.stubEnv("TWILIO_AUTH_TOKEN", "tok");
    vi.stubEnv("CHANNEL_SECRET", "zu-kurz");
    expect(phoneConfig()).toBeNull();
    vi.stubEnv("CHANNEL_SECRET", "x".repeat(32));
    expect(phoneConfig()).toMatchObject({ provider: "twilio", voice: "Polly.Vicki-Neural" });
  });

  it("der Unterhaltungs-Hash hängt vom Geheimnis ab und ist kein einfacher Hash der Nummer", () => {
    vi.stubEnv("CHANNEL_SECRET", "a".repeat(32));
    const h1 = channelTokenHash(["whatsapp", "meta", "1", "4917612345678"]);
    vi.stubEnv("CHANNEL_SECRET", "b".repeat(32));
    const h2 = channelTokenHash(["whatsapp", "meta", "1", "4917612345678"]);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).not.toBe(h2);
  });
});
