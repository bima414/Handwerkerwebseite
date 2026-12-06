import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { clientIp } = await import("@/lib/security");

const h = (init: Record<string, string>) => new Headers(init);

describe("clientIp auf Vercel", () => {
  it("nimmt x-vercel-forwarded-for, nicht das vom Client gesetzte x-forwarded-for", () => {
    const headers = h({ "x-forwarded-for": "6.6.6.6", "x-vercel-forwarded-for": "203.0.113.7", "x-real-ip": "203.0.113.7" });
    expect(clientIp(headers, true)).toBe("203.0.113.7");
  });

  it("fällt auf x-real-ip zurück", () => {
    expect(clientIp(h({ "x-forwarded-for": "6.6.6.6", "x-real-ip": "203.0.113.8" }), true)).toBe("203.0.113.8");
  });

  it("ignoriert x-forwarded-for vollständig", () => {
    expect(clientIp(h({ "x-forwarded-for": "6.6.6.6" }), true)).toBe("unknown");
  });

  it("nimmt bei Listen den ersten Eintrag", () => {
    expect(clientIp(h({ "x-vercel-forwarded-for": "203.0.113.9, 10.0.0.1" }), true)).toBe("203.0.113.9");
  });
});

describe("clientIp außerhalb von Vercel (lokal, Tests)", () => {
  it("nimmt den ersten Eintrag aus x-forwarded-for", () => {
    expect(clientIp(h({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }), false)).toBe("198.51.100.1");
  });

  it("ohne Header: unknown", () => {
    expect(clientIp(h({}), false)).toBe("unknown");
  });
});
