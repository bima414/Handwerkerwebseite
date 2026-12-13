import { describe, expect, it, vi, beforeAll } from "vitest";
import { randomBytes } from "node:crypto";

vi.mock("server-only", () => ({}));

const KEY = randomBytes(32).toString("base64");
beforeAll(() => {
  process.env.INTEGRATION_ENCRYPTION_KEY = KEY;
  process.env.GOOGLE_CLIENT_ID = "client-id.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "geheim-darf-nie-in-die-url";
  process.env.NEXT_PUBLIC_APP_URL = "https://app.example.test";
});

const { decryptSecret, encryptSecret, encryptionKeyFrom } = await import("@/lib/integrations/crypto");
const gc = await import("@/lib/integrations/google-calendar");

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("Verschlüsselung der Google-Zugänge", () => {
  const key = randomBytes(32);

  it("entschlüsselt den eigenen Token", () => {
    const c = encryptSecret("1//refresh-token", A, "google_calendar", key);
    expect(c).not.toContain("refresh");
    expect(decryptSecret(c, A, "google_calendar", key)).toBe("1//refresh-token");
  });

  it("ein in einen anderen Betrieb kopiertes Chiffrat lässt sich nicht entschlüsseln", () => {
    const c = encryptSecret("1//refresh-token", A, "google_calendar", key);
    expect(() => decryptSecret(c, B, "google_calendar", key)).toThrow();
  });

  it("veränderte Daten oder falscher Schlüssel fallen auf", () => {
    const c = encryptSecret("1//refresh-token", A, "google_calendar", key);
    const parts = c.split(".");
    parts[3] = Buffer.from("anders").toString("base64url");
    expect(() => decryptSecret(parts.join("."), A, "google_calendar", key)).toThrow();
    expect(() => decryptSecret(c, A, "google_calendar", randomBytes(32))).toThrow();
  });

  it("gleicher Klartext ergibt jedes Mal ein anderes Chiffrat (zufälliger IV)", () => {
    expect(encryptSecret("x", A, "google_calendar", key)).not.toBe(encryptSecret("x", A, "google_calendar", key));
  });

  it("akzeptiert nur Schlüssel mit genau 32 Byte", () => {
    expect(encryptionKeyFrom(randomBytes(16).toString("base64"))).toBeNull();
    expect(encryptionKeyFrom(undefined)).toBeNull();
    expect(encryptionKeyFrom(KEY)?.length).toBe(32);
  });
});

describe("OAuth-Ablauf", () => {
  it("fragt nur freie/belegte Zeiten und eigene Termine ab, mit PKCE und ohne Client-Secret in der URL", () => {
    const url = new URL(gc.authorizationUrl(gc.newOAuthState(A, "user")));
    const scopes = url.searchParams.get("scope")!.split(" ");
    expect(scopes.sort()).toEqual([gc.SCOPE_EVENTS, gc.SCOPE_FREEBUSY].sort());
    expect(scopes).not.toContain("https://www.googleapis.com/auth/calendar");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe("https://app.example.test/api/integrations/google/callback");
    expect(url.toString()).not.toContain("geheim");
  });

  it("der Zustand im Cookie ist signiert und läuft ab", () => {
    const s = gc.newOAuthState(A, "user");
    const sealed = gc.sealState(s);
    expect(gc.openState(sealed)).toEqual(s);
    // Betrieb im Cookie austauschen: Signatur passt nicht mehr
    const [payload, sig] = sealed.split(".");
    const forged = Buffer.from(JSON.stringify({ ...s, businessId: B })).toString("base64url");
    expect(gc.openState(`${forged}.${sig}`)).toBeNull();
    expect(gc.openState(`${payload}.x${sig.slice(1)}`)).toBeNull();
    expect(gc.openState(sealed, s.exp + 1)).toBeNull();
    expect(gc.openState(undefined)).toBeNull();
  });
});

describe("Kalenderdaten", () => {
  it("liest belegte Zeiten aus der freeBusy-Antwort", () => {
    const busy = gc.parseFreeBusy({
      calendars: { primary: { busy: [{ start: "2031-01-06T08:00:00Z", end: "2031-01-06T10:00:00Z" }] } },
    });
    expect(busy).toEqual([{ start: new Date("2031-01-06T08:00:00Z"), end: new Date("2031-01-06T10:00:00Z") }]);
  });

  it("ein Fehler beim Hauptkalender führt nicht zu 'alles frei'", () => {
    expect(() => gc.parseFreeBusy({ calendars: { primary: { errors: [{ reason: "notFound" }] } } })).toThrow();
    expect(() => gc.parseFreeBusy({})).toThrow();
  });

  it("der Kalendereintrag enthält keine Kundendaten und eine gültige Google-ID", () => {
    const body = gc.eventBody({ id: "0f9e8d7c-6b5a-4321-8fed-cba987654321", starts_at: "2031-01-06T08:00:00Z", ends_at: "2031-01-06T09:00:00Z" });
    expect(body.summary).toBe("Kundentermin (HandwerkAI)");
    expect(Object.keys(body)).not.toContain("location");
    expect(Object.keys(body)).not.toContain("attendees");
    expect(body.id).toMatch(/^[a-v0-9]{5,1024}$/);
  });
});
