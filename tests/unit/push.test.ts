import { describe, expect, it } from "vitest";
import { PUSH_ENDPOINT_RE, pushPayload, pushSubscriptionSchema } from "@/lib/push/content";
import { leadConfirmationEmailContent } from "@/lib/email/content";

describe("Push-Inhalte", () => {
  it("enthalten nur die Art des Ereignisses und interne Links", () => {
    const { payload, urgency } = pushPayload("new_lead", "/dashboard/anfragen/1");
    expect(JSON.parse(payload)).toEqual({ title: "Neue Anfrage", body: "Details im Dashboard ansehen.", url: "/dashboard/anfragen/1", tag: "new_lead" });
    expect(urgency).toBe("high");
    expect(JSON.parse(pushPayload("negative_feedback", "https://evil.example").payload).url).toBe("/dashboard/nachrichten?tab=notifications");
    expect(JSON.parse(pushPayload("system", "//evil.example").payload).url).toBe("/dashboard/nachrichten?tab=notifications");
    expect(pushPayload("negative_feedback", null).urgency).toBe("normal");
    expect(JSON.parse(pushPayload("unbekannt", null).payload).title).toBe("Neue Systemnachricht");
  });

  it("akzeptieren nur Endpunkte der Push-Dienste", () => {
    expect(PUSH_ENDPOINT_RE.test("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(PUSH_ENDPOINT_RE.test("https://web.push.apple.com/abc")).toBe(true);
    expect(PUSH_ENDPOINT_RE.test("https://fcm.googleapis.com.evil.example/abc")).toBe(false);
    expect(PUSH_ENDPOINT_RE.test("https://evilpush.apple.com.example/abc")).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "a b", auth: "c" } }).success).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "BNc-_", auth: "tBH" } }).success).toBe(true);
  });
});

describe("Eingangsbestätigung", () => {
  it("nennt Betrieb und Telefon, aber keine Eingaben des Absenders", () => {
    const mail = leadConfirmationEmailContent({ businessName: "Elektro Muster\nBcc: x", phone: "030 123", website: "https://elektro-muster.de", privacyUrl: null });
    expect(mail.subject).toBe("Ihre Anfrage bei Elektro Muster Bcc: x ist eingegangen");
    expect(mail.text).toContain("030 123");
    expect(mail.text).toContain("https://elektro-muster.de");
  });
});
