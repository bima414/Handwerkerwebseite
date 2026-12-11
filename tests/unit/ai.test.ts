import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { generateAssistantReply, DISABLED_REPLY } from "@/lib/ai/assistant";
import { containsUnknownPrices, detectComplaint, detectEmergency, extractPrices, PRICE_FALLBACK_REPLY, SAFE_FALLBACK_REPLY } from "@/lib/ai/guardrails";
import { buildSystemPrompt } from "@/lib/ai/prompt";
import { toAnthropicMessages, type LLMProvider } from "@/lib/ai/provider";
import type { AssistantOutput, BusinessKnowledge } from "@/lib/ai/schema";

const knowledge: BusinessKnowledge = {
  businessName: "Elektro Muster",
  industry: "elektro",
  assistantName: "Assistent",
  phone: "030 123456",
  serviceArea: "Berlin",
  openingHours: "Montag: 08:00–17:00 Uhr",
  services: [
    { name: "Wallbox-Installation", description: "11-kW-Wallboxen", price_info: "ab 890 € zzgl. Material", duration_minutes: 240 },
    { name: "E-Check", description: "", price_info: null, duration_minutes: 60 },
  ],
  excludedServices: "Keine Gasinstallationen",
  escalationRules: "Rechnungsfragen",
  emergencyInfo: "",
  documents: [{ kind: "faq", title: "Anfahrt", content: "Die Anfahrtspauschale beträgt 39 €." }],
  appointmentsEnabled: true,
};

function fakeProvider(output: Partial<AssistantOutput> | null): LLMProvider & { calls: number } {
  return {
    name: "fake",
    model: "fake-1",
    calls: 0,
    async generate() {
      this.calls++;
      return {
        output: output
          ? { reply: "", intent: "question", needs_human: false, customer_name: "", customer_phone: "", customer_email: "", concern_summary: "", wants_appointment: false, ...output }
          : null,
        usage: { inputTokens: 10, outputTokens: 5 },
      };
    },
  };
}

describe("Guardrails", () => {
  it("erkennt Notfälle", () => {
    expect(detectEmergency("Aus der Steckdose kommt Rauch!")).toBe(true);
    expect(detectEmergency("Ich habe einen Stromschlag bekommen")).toBe(true);
    expect(detectEmergency("Was kostet eine Wallbox?")).toBe(false);
  });
  it("erkennt Beschwerden", () => {
    expect(detectComplaint("Ich möchte mich beschweren")).toBe(true);
    expect(detectComplaint("Die Rechnung ist viel zu hoch")).toBe(true);
    expect(detectComplaint("Haben Sie morgen Zeit?")).toBe(false);
  });
  it("findet Preise und erkennt erfundene Beträge", () => {
    expect(extractPrices("ab 890 € oder 1.200,50 EUR bzw. € 49")).toEqual(["890", "1200,50", "49"]);
    expect(containsUnknownPrices("Die Wallbox kostet ab 890 €.", "ab 890 € zzgl. Material")).toBe(false);
    expect(containsUnknownPrices("Ein E-Check kostet 120 Euro.", "ab 890 € zzgl. Material")).toBe(true);
  });
});

describe("KI-Assistent", () => {
  it("beantwortet Notfälle ohne Sprachmodell und verweist auf 112", async () => {
    const provider = fakeProvider({ reply: "egal" });
    const r = await generateAssistantReply({ knowledge, history: [{ role: "customer", content: "Es riecht verschmort und es funkt!" }], provider });
    expect(provider.calls).toBe(0);
    expect(r.reply).toContain("112");
    expect(r.needsHuman).toBe(true);
    expect(r.intent).toBe("emergency");
  });

  it("übergibt Beschwerden an Menschen", async () => {
    const provider = fakeProvider({ reply: "egal" });
    const r = await generateAssistantReply({ knowledge, history: [{ role: "customer", content: "Ich bin sehr unzufrieden mit Ihrer Arbeit" }], provider });
    expect(provider.calls).toBe(0);
    expect(r.needsHuman).toBe(true);
    expect(r.intent).toBe("complaint");
  });

  it("antwortet ohne KI-Anbieter ehrlich und nimmt Kontaktdaten auf", async () => {
    const r = await generateAssistantReply({ knowledge, history: [{ role: "customer", content: "Was kostet eine Wallbox?" }], provider: null });
    expect(r.reply).toBe(DISABLED_REPLY);
    expect(r.outcome).toBe("disabled");
  });

  it("lässt hinterlegte Preise durch", async () => {
    const r = await generateAssistantReply({
      knowledge,
      history: [{ role: "customer", content: "Was kostet eine Wallbox-Installation?" }],
      provider: fakeProvider({ reply: "Die Installation kostet unverbindlich ab 890 € zzgl. Material. Darf ich Ihre Kontaktdaten aufnehmen?" }),
    });
    expect(r.outcome).toBe("ok");
    expect(r.reply).toContain("890");
  });

  it("ersetzt erfundene Preise durch eine sichere Antwort", async () => {
    const r = await generateAssistantReply({
      knowledge,
      history: [{ role: "customer", content: "Was kostet ein E-Check?" }],
      provider: fakeProvider({ reply: "Ein E-Check kostet bei uns 149 €." }),
    });
    expect(r.reply).toBe(PRICE_FALLBACK_REPLY);
    expect(r.outcome).toBe("guardrail");
  });

  it("verhindert verbindliche Zusagen", async () => {
    const r = await generateAssistantReply({
      knowledge,
      history: [{ role: "customer", content: "Kommen Sie morgen?" }],
      provider: fakeProvider({ reply: "Ihr Termin ist bestätigt für morgen 9 Uhr." }),
    });
    expect(r.reply).toBe(SAFE_FALLBACK_REPLY);
    expect(r.needsHuman).toBe(true);
  });

  it("fällt bei fehlerhafter Modellausgabe sicher zurück", async () => {
    const r = await generateAssistantReply({ knowledge, history: [{ role: "customer", content: "Hallo" }], provider: fakeProvider(null) });
    expect(r.reply).toBe(SAFE_FALLBACK_REPLY);
    expect(r.outcome).toBe("error");
  });

  it("übernimmt nur plausible Kontaktdaten", async () => {
    const r = await generateAssistantReply({
      knowledge,
      history: [{ role: "customer", content: "Ich bin Max Muster, 0151 2345678" }],
      provider: fakeProvider({ reply: "Danke!", customer_name: "Max Muster", customer_phone: "0151 2345678", customer_email: "keine-mail" }),
    });
    expect(r.contact).toEqual({ name: "Max Muster", phone: "0151 2345678", email: null });
  });
});

describe("Prompt & Nachrichten", () => {
  it("enthält nur das Wissen des Betriebs und Preise nur, wenn hinterlegt", () => {
    const p = buildSystemPrompt(knowledge);
    expect(p).toContain("Elektro Muster");
    expect(p).toContain("ab 890 € zzgl. Material");
    expect(p).toMatch(/E-Check\n {2}Preisangabe: KEINE/);
    expect(p).toContain("112");
  });

  it("bildet den Verlauf korrekt ab (beginnt mit Kunde, Mitarbeiter als Assistent)", () => {
    const msgs = toAnthropicMessages([
      { role: "assistant", content: "Begrüßung" },
      { role: "customer", content: "Frage 1" },
      { role: "staff", content: "Antwort Team" },
      { role: "customer", content: "Frage 2" },
      { role: "customer", content: "Nachtrag" },
    ]);
    expect(msgs.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(msgs[1].content).toContain("[Antwort eines Mitarbeiters]");
    expect(msgs[2].content).toBe("Frage 2\n\nNachtrag");
  });
});
