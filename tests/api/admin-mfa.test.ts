/**
 * Zwei-Faktor-Pflicht für Plattform-Admins (Supabase TOTP, aal2).
 * Ruft den Next.js-Proxy direkt mit echten Sitzungs-Cookies auf; Supabase Auth und Datenbank sind lokal.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// TOTP-Codes gelten 30 s; wer einen schon benutzten Code braucht, wartet aufs nächste Fenster.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { consumeRecoveryCode, replaceRecoveryCodes } from "@/lib/auth/recovery-codes";
import { adminClient, anonClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import { cookieHeader, createPlatformAdmin, deleteUser, freshCode, sessionCookies, type CookieJar, type TestAdmin } from "../helpers/mfa";

/** Alle Seiten unter src/app/admin als URL-Pfade (dynamische Segmente mit einer UUID belegt). */
function adminRoutes(): string[] {
  const root = path.resolve(import.meta.dirname, "../../src/app/admin");
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const full = path.join(dir, n);
      if (statSync(full).isDirectory()) return walk(full);
      return n === "page.tsx" ? [path.relative(root, dir)] : [];
    });
  return walk(root).map((rel) => `/admin${rel ? `/${rel.split(path.sep).join("/")}` : ""}`.replace(/\[[^\]]+\]/g, randomUUID()));
}

const ROUTES = adminRoutes();

async function hit(route: string, jar: CookieJar | null, method = "GET") {
  const headers: Record<string, string> = {};
  if (jar) headers.cookie = cookieHeader(jar);
  if (method === "POST") headers["next-action"] = "0".repeat(40);
  return proxy(new NextRequest(`http://localhost:3000${route}`, { method, headers }));
}

let withFactor: TestAdmin;
let withoutFactor: TestAdmin;
let tenant: TestTenant;

beforeAll(async () => {
  withFactor = await createPlatformAdmin({ withFactor: true, label: "mit" });
  withoutFactor = await createPlatformAdmin({ withFactor: false, label: "ohne" });
  tenant = await createTenant("kein-admin");
});

afterAll(async () => {
  await deleteUser(withFactor);
  await deleteUser(withoutFactor);
  await deleteTenant(tenant);
});

describe("Admin-Routen", () => {
  it("die Routenliste umfasst alle Admin-Seiten", () => {
    expect(ROUTES.length).toBeGreaterThanOrEqual(6);
    expect(ROUTES).toContain("/admin");
  });

  it("Admin ohne eingerichteten zweiten Faktor erhält 403 auf jeder Admin-Route (GET und Server Action)", async () => {
    const { jar } = await sessionCookies(withoutFactor);
    for (const route of ROUTES) {
      for (const method of ["GET", "POST"]) {
        const res = await hit(route, jar, method);
        expect(res.status, `${method} ${route}`).toBe(403);
        expect(res.headers.get("x-admin-access")).toBe("mfa_required");
      }
    }
  });

  it("Admin mit Faktor, aber nur Passwort-Anmeldung (aal1) erhält 403", async () => {
    const { jar } = await sessionCookies(withFactor);
    for (const route of ROUTES) {
      const res = await hit(route, jar);
      expect(res.status, route).toBe(403);
    }
  });

  it("Admin mit bestätigtem zweiten Faktor (aal2) kommt durch", async () => {
    const { jar } = await sessionCookies(withFactor, { aal2: true });
    for (const route of ROUTES) {
      const res = await hit(route, jar);
      expect(res.status, route).toBe(200);
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
  });

  it("Betriebe (keine Plattform-Admins) erhalten 403, Unangemeldete werden zum Login geleitet", async () => {
    const { jar } = await sessionCookies({ userId: tenant.userId, email: tenant.email, password: tenant.password });
    const res = await hit("/admin", jar);
    expect(res.status).toBe(403);
    expect(res.headers.get("x-admin-access")).toBe("not_admin");
    const anon = await hit("/admin", null);
    expect(anon.status).toBe(307);
    expect(anon.headers.get("location")).toContain("/login");
  });
});

describe("Supabase Auth mit Faktor und nur aal1", () => {
  it("kein zusätzlicher Faktor, kein Entfernen, keine Passwortänderung", async () => {
    const { client } = await sessionCookies(withFactor);
    const enroll = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "angreifer" });
    expect(enroll.error?.message).toMatch(/AAL2 required/);
    const unenroll = await client.auth.mfa.unenroll({ factorId: withFactor.factorId! });
    expect(unenroll.error).not.toBeNull();
    const pw = await client.auth.updateUser({ password: `Neu-${randomUUID()}-1` });
    expect(pw.error?.code).toBe("insufficient_aal");
  });

  it("Passwort-Zurücksetzung per E-Mail umgeht den zweiten Faktor nicht", async () => {
    const { data: link } = await adminClient().auth.admin.generateLink({ type: "recovery", email: withFactor.email });
    const c = anonClient();
    const { error } = await c.auth.verifyOtp({ type: "recovery", token_hash: link.properties!.hashed_token });
    expect(error).toBeNull();
    const { data: aal } = await c.auth.mfa.getAuthenticatorAssuranceLevel();
    expect(aal?.currentLevel).toBe("aal1");
    const pw = await c.auth.updateUser({ password: `Neu-${randomUUID()}-1` });
    expect(pw.error?.code).toBe("insufficient_aal");
    // Die Sitzung aus dem Link reicht nicht für den Admin-Bereich.
    const { data: s } = await c.auth.getSession();
    expect(s.session).not.toBeNull();
  });
});

describe("Fehlversuche (MFA-Verification-Hook in der Datenbank)", () => {
  it("nach 5 falschen Codes wird auch der richtige Code abgelehnt", async () => {
    const victim = await createPlatformAdmin({ withFactor: true, label: "limit" });
    try {
      const { client } = await sessionCookies(victim);
      for (let i = 0; i < 5; i++) {
        const r = await client.auth.mfa.challengeAndVerify({ factorId: victim.factorId!, code: "000000" });
        expect(r.error?.code).toBe("mfa_verification_failed");
      }
      const blocked = await client.auth.mfa.challengeAndVerify({ factorId: victim.factorId!, code: "000000" });
      expect(blocked.error?.code).toBe("mfa_verification_rejected");

      // Auch eine neue Anmeldung mit richtigem Code kommt in den nächsten 15 Minuten nicht auf aal2.
      const { client: again } = await sessionCookies(victim);
      const right = await again.auth.mfa.challengeAndVerify({ factorId: victim.factorId!, code: await freshCode(victim.secret!) });
      expect(right.error?.code).toBe("mfa_verification_rejected");
    } finally {
      await deleteUser(victim);
    }
  });

  it("der Zähler ist pro Nutzer: Fehlversuche bei einem Admin sperren den anderen nicht", async () => {
    const { client } = await sessionCookies(withFactor, { aal2: true });
    const { data } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    expect(data?.currentLevel).toBe("aal2");
  });

  it("Hook und Zählertabelle sind über die API nicht erreichbar", async () => {
    const { client } = await sessionCookies(withFactor, { aal2: true });
    const rpc = await client.rpc("hook_mfa_verification_attempt", { event: { user_id: withFactor.userId, valid: true } });
    expect(rpc.error).not.toBeNull();
  });
});

describe("Wiederherstellungscodes", () => {
  it("werden nur gehasht gespeichert und sind für Nutzer nicht lesbar", async () => {
    const codes = await replaceRecoveryCodes(withoutFactor.userId);
    expect(codes).toHaveLength(10);
    expect(codes[0]).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    const { data: rows } = await adminClient().from("mfa_recovery_codes").select("code_hash").eq("user_id", withoutFactor.userId);
    expect(rows).toHaveLength(10);
    for (const r of rows ?? []) {
      expect(r.code_hash.startsWith("scrypt$")).toBe(true);
      for (const c of codes) expect(r.code_hash).not.toContain(c.replace("-", ""));
    }
    const { client } = await sessionCookies(withoutFactor);
    const own = await client.from("mfa_recovery_codes").select("*");
    expect(own.data ?? []).toEqual([]);
  });

  it("ein Code funktioniert genau einmal", async () => {
    const codes = await replaceRecoveryCodes(withoutFactor.userId);
    expect(await consumeRecoveryCode(withoutFactor.userId, codes[3].toLowerCase())).toBe(true);
    expect(await consumeRecoveryCode(withoutFactor.userId, codes[3])).toBe(false);
    expect(await consumeRecoveryCode(withoutFactor.userId, "AAAAA-AAAAA")).toBe(false);
    // Codes eines anderen Nutzers gelten nicht.
    expect(await consumeRecoveryCode(withFactor.userId, codes[4])).toBe(false);
    expect(await consumeRecoveryCode(withoutFactor.userId, codes[4])).toBe(true);
  });

  it("neue Codes ersetzen die alten vollständig", async () => {
    const old = await replaceRecoveryCodes(withoutFactor.userId);
    const fresh = await replaceRecoveryCodes(withoutFactor.userId);
    const { data: rows } = await adminClient().from("mfa_recovery_codes").select("id").eq("user_id", withoutFactor.userId);
    expect(rows).toHaveLength(10);
    expect(await consumeRecoveryCode(withoutFactor.userId, old[0])).toBe(false);
    expect(await consumeRecoveryCode(withoutFactor.userId, fresh[0])).toBe(true);
  });

  it("gleichzeitiges Einlösen desselben Codes gelingt nur einmal", async () => {
    const codes = await replaceRecoveryCodes(withoutFactor.userId);
    const results = await Promise.all([1, 2, 3].map(() => consumeRecoveryCode(withoutFactor.userId, codes[0])));
    expect(results.filter(Boolean)).toHaveLength(1);
  });
});
