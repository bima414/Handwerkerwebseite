/**
 * CSP: Policy-Aufbau und Reporting-Endpunkt (Formate, Schwärzung von Token, Größenlimit, Rate Limit).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/csp-report/route";
import { buildCsp, createNonce } from "@/lib/csp";
import { parseReports, redactUrl } from "@/lib/csp-report";
import { adminClient } from "../helpers/supabase";

const post = (body: string, ip: string, type = "application/csp-report") =>
  POST(new NextRequest("http://localhost:3000/api/csp-report", { method: "POST", headers: { "content-type": type, "x-forwarded-for": ip }, body }));

describe("Policy", () => {
  it("script-src nur mit Nonce und strict-dynamic, ohne unsafe-inline und unsafe-eval", () => {
    const csp = buildCsp("abc123==");
    const scriptSrc = csp.split("; ").find((d) => d.startsWith("script-src"));
    expect(scriptSrc).toBe("script-src 'self' 'nonce-abc123==' 'strict-dynamic'");
    expect(csp).not.toMatch(/unsafe-(inline|eval)/);
    for (const d of ["object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "report-uri /api/csp-report", "report-to csp"]) {
      expect(csp).toContain(d);
    }
  });

  it("Feedback-Seiten bleiben einbettbar (wie in next.config.ts), alle anderen nicht", async () => {
    const { isFrameablePath } = await import("@/lib/csp");
    expect(buildCsp("n", { frameable: true })).not.toContain("frame-ancestors");
    expect(isFrameablePath("/feedback/abc")).toBe(true);
    expect(isFrameablePath("/dashboard")).toBe(false);
    expect(isFrameablePath("/feedbackx")).toBe(false);
  });

  it("jede Nonce ist neu und hat 128 Bit", () => {
    const nonces = new Set(Array.from({ length: 100 }, createNonce));
    expect(nonces.size).toBe(100);
    expect(Buffer.from([...nonces][0], "base64")).toHaveLength(16);
  });
});

describe("Berichte", () => {
  it("liest beide Formate und schwärzt Token und Query-Strings", () => {
    const legacy = parseReports({
      "csp-report": {
        "document-uri": "https://app.example/feedback/AbCdEfGhIjKlMnOpQrStUvWxYz0123?x=geheim",
        "effective-directive": "script-src-elem",
        "blocked-uri": "https://evil.example/x.js?token=1",
        "line-number": 3,
      },
    });
    expect(legacy).toEqual([
      { directive: "script-src-elem", blocked: "https://evil.example/x.js", document: "https://app.example/feedback/:token", source: "", line: 3, disposition: "report" },
    ]);
    const modern = parseReports([{ type: "csp-violation", body: { documentURL: "https://app.example/", effectiveDirective: "style-src-attr", blockedURL: "inline", disposition: "report" } }, { type: "deprecation", body: {} }]);
    expect(modern).toHaveLength(1);
    expect(modern[0]).toMatchObject({ directive: "style-src-attr", blocked: "inline" });
    expect(redactUrl("eval")).toBe("eval");
  });

  it("fehlerhafte Berichte führen nicht zu einem 500er", async () => {
    expect(parseReports({ "csp-report": null })).toEqual([]);
    expect(parseReports([{ type: "csp-violation", body: null }])).toHaveLength(1);
    for (const body of ['{"csp-report":null}', '{"csp-report":"x"}', '[{"type":"csp-violation","body":null}]']) {
      const res = await post(body, `10.9.1.${body.length}`);
      expect(res.status, body).toBe(204);
    }
  });

  it("lehnt zu große Berichte schon anhand von Content-Length ab", async () => {
    const res = await POST(
      new NextRequest("http://localhost:3000/api/csp-report", {
        method: "POST",
        headers: { "content-type": "application/csp-report", "content-length": "999999", "x-forwarded-for": "10.9.2.1" },
        body: "{}",
      }),
    );
    expect(res.status).toBe(413);
  });

  it("speichert Berichte im Fehlerprotokoll und antwortet 204", async () => {
    const marker = `https://app.example/t/${Date.now() % 1_000_000}`;
    const res = await post(JSON.stringify({ "csp-report": { "document-uri": marker, "effective-directive": "script-src-elem", "blocked-uri": "inline" } }), "10.9.0.1");
    expect(res.status).toBe(204);
    const { data } = await adminClient().from("error_logs").select("source, context").eq("source", "csp").order("created_at", { ascending: false }).limit(5);
    expect(data?.some((r) => (r.context as { document?: string }).document === marker)).toBe(true);
  });

  it("lehnt übergroße und ungültige Berichte ab", async () => {
    expect((await post("x".repeat(20_000), "10.9.0.2")).status).toBe(413);
    expect((await post("{kaputt", "10.9.0.3")).status).toBe(400);
  });

  it("begrenzt Berichte pro IP (danach still 204 ohne Speichern)", async () => {
    const ip = `10.9.1.${Math.floor(Math.random() * 250)}`;
    const body = JSON.stringify({ "csp-report": { "document-uri": "https://app.example/limit", "effective-directive": "img-src" } });
    for (let i = 0; i < 60; i++) await post(body, ip);
    const before = await adminClient().from("error_logs").select("id", { count: "exact", head: true }).eq("source", "csp");
    expect((await post(body, ip)).status).toBe(204);
    const after = await adminClient().from("error_logs").select("id", { count: "exact", head: true }).eq("source", "csp");
    expect(after.count).toBe(before.count);
  });
});
