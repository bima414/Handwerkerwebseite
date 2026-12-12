import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { escapeHtml, headerSafe, isValidEmail, notificationEmailContent, textToHtml } from "@/lib/email/content";
import { emailConfig, scalewayPayload, sendEmail } from "@/lib/email/send";
import { feedbackEmailContent } from "@/lib/reviews";

const ENV = { EMAIL_PROVIDER: "scaleway", SCW_SECRET_KEY: "scw-secret", SCW_PROJECT_ID: "proj-1", EMAIL_FROM: "noreply@mail.example.de" };

function withEnv(env: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v as string);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("E-Mail-Inhalte", () => {
  it("entfernt Zeilenumbrüche aus Kopfzeilen (keine Header-Injection)", () => {
    expect(headerSafe("Elektro Meier\r\nBcc: opfer@example.de")).toBe("Elektro Meier Bcc: opfer@example.de");
  });
  it("escaped HTML und macht nur http(s)-Links klickbar", () => {
    expect(escapeHtml(`<script>"x"&'y'</script>`)).toBe("&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;");
    const html = textToHtml("Hallo <b>Welt</b>\nhttps://app.example.de/feedback/abc\n\njavascript:alert(1)");
    expect(html).toContain("Hallo &lt;b&gt;Welt&lt;/b&gt;<br><a href=\"https://app.example.de/feedback/abc\">");
    expect(html).not.toContain('href="javascript');
  });
  it("prüft Adressen", () => {
    expect(isValidEmail("info@elektro-meier.de")).toBe(true);
    for (const bad of ["", "ohne-at", "a@b", "a b@c.de", "<a@b.de>", null, undefined]) expect(isValidEmail(bad)).toBe(false);
  });
  it("baut Benachrichtigungen mit absolutem Dashboard-Link und Abmeldehinweis", () => {
    const c = notificationEmailContent({ title: "Neue Anfrage von Max", body: "Wallbox", link: "/dashboard/anfragen/1", appUrl: "https://app.example.de" });
    expect(c.subject).toBe("HandwerkAI: Neue Anfrage von Max");
    expect(c.text).toContain("https://app.example.de/dashboard/anfragen/1");
    expect(c.text).toContain("https://app.example.de/dashboard/einstellungen");
  });
  it("übernimmt keine fremden absoluten Links aus Benachrichtigungen", () => {
    const c = notificationEmailContent({ title: "T", body: "", link: "https://evil.example/x", appUrl: "https://app.example.de" });
    expect(c.text).not.toContain("evil.example");
  });
  it("Bewertungsbitte: gleicher Text für alle, mit Link und Widerspruchshinweis", () => {
    const c = feedbackEmailContent({ businessName: "Elektro Meier", link: "https://app.example.de/feedback/tok" });
    expect(c.subject).toBe("Ihre Meinung zu unserem Auftrag (Elektro Meier)");
    expect(c.text).toContain("https://app.example.de/feedback/tok");
    expect(c.text).toContain("jederzeit widersprechen");
  });
});

describe("Scaleway-Anbindung", () => {
  it("ist ohne vollständige Konfiguration abgeschaltet", () => {
    withEnv({ ...ENV, EMAIL_PROVIDER: "disabled" });
    expect(emailConfig()).toBeNull();
    withEnv({ ...ENV, SCW_SECRET_KEY: "" });
    expect(emailConfig()).toBeNull();
    withEnv({ ...ENV, EMAIL_FROM: "kein-absender" });
    expect(emailConfig()).toBeNull();
  });
  it("nutzt standardmäßig die Region Paris", () => {
    withEnv(ENV);
    expect(emailConfig()?.apiUrl).toBe("https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails");
  });
  it("baut den Request mit Absendername des Betriebs und Reply-To", () => {
    const p = scalewayPayload(
      { projectId: "proj-1", fromEmail: "noreply@mail.example.de", fromName: "HandwerkAI" },
      { to: { email: "kunde@example.de" }, fromName: "Elektro\nMeier", replyTo: "info@meier.de", subject: "Betreff", text: "Hallo" },
    );
    expect(p).toMatchObject({
      project_id: "proj-1",
      from: { email: "noreply@mail.example.de", name: "Elektro Meier" },
      to: [{ email: "kunde@example.de" }],
      subject: "Betreff",
      text: "Hallo",
      additional_headers: [{ key: "Reply-To", value: "info@meier.de" }],
    });
  });
  it("sendet mit X-Auth-Token und liest die Nachrichten-ID", async () => {
    withEnv(ENV);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ emails: [{ id: "em-1", status: "new" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await sendEmail({ to: { email: "kunde@example.de" }, subject: "S", text: "T" });
    expect(r).toEqual({ ok: true, messageId: "em-1" });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["X-Auth-Token"]).toBe("scw-secret");
  });
  it("unterscheidet vorübergehende und dauerhafte Fehler", async () => {
    withEnv(ENV);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("busy", { status: 503 })));
    expect(await sendEmail({ to: { email: "kunde@example.de" }, subject: "S", text: "T" })).toMatchObject({ ok: false, retryable: true });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("domain not checked", { status: 400 })));
    expect(await sendEmail({ to: { email: "kunde@example.de" }, subject: "S", text: "T" })).toMatchObject({ ok: false, retryable: false });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("ECONNRESET"))));
    expect(await sendEmail({ to: { email: "kunde@example.de" }, subject: "S", text: "T" })).toMatchObject({ ok: false, retryable: true });
  });
  it("verschickt nichts an ungültige Adressen", async () => {
    withEnv(ENV);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await sendEmail({ to: { email: "kaputt" }, subject: "S", text: "T" })).toMatchObject({ ok: false, retryable: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
