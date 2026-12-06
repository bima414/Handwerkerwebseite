import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { TOTP } from "otpauth";
import type { Database } from "../../src/types/database";
import { adminClient, ANON_KEY, SUPABASE_URL } from "./supabase";

export type TestAdmin = { userId: string; email: string; password: string; factorId?: string; secret?: string };

const lastUsed = new Map<string, string>();

/** Aktueller TOTP-Code; wartet auf das nächste 30-s-Fenster, falls der Code schon einmal verwendet wurde. */
export async function freshCode(secret: string): Promise<string> {
  const totp = new TOTP({ secret, digits: 6, period: 30 });
  let code = totp.generate();
  while (lastUsed.get(secret) === code) {
    await new Promise((r) => setTimeout(r, 1000));
    code = totp.generate();
  }
  lastUsed.set(secret, code);
  return code;
}

/** Plattform-Admin anlegen, optional mit eingerichtetem TOTP-Faktor. */
export async function createPlatformAdmin(opts: { withFactor: boolean; label?: string }): Promise<TestAdmin> {
  const admin = adminClient();
  const email = `admin-${opts.label ?? "x"}-${randomUUID().slice(0, 8)}@example.test`;
  const password = `Admin-${randomUUID()}-1`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const { error: paError } = await admin.from("platform_admins").insert({ user_id: data.user.id });
  if (paError) throw paError;
  const result: TestAdmin = { userId: data.user.id, email, password };
  if (opts.withFactor) {
    const c = createClient<Database>(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    await c.auth.signInWithPassword({ email, password });
    const { data: enr, error: enrError } = await c.auth.mfa.enroll({ factorType: "totp" });
    if (enrError || !enr) throw enrError ?? new Error("enroll failed");
    const { error: vError } = await c.auth.mfa.challengeAndVerify({ factorId: enr.id, code: await freshCode(enr.totp.secret) });
    if (vError) throw vError;
    result.factorId = enr.id;
    result.secret = enr.totp.secret;
  }
  return result;
}

export async function deleteUser(u: { userId: string } | undefined) {
  if (u) await adminClient().auth.admin.deleteUser(u.userId);
}

export type CookieJar = { name: string; value: string }[];

/** Meldet sich wie die App über @supabase/ssr an und liefert die Sitzungs-Cookies (optional nach zweitem Faktor). */
export async function sessionCookies(u: TestAdmin, opts: { aal2?: boolean } = {}): Promise<{ jar: CookieJar; client: SupabaseClient<Database> }> {
  const store = new Map<string, string>();
  const client = createServerClient<Database>(SUPABASE_URL, ANON_KEY, {
    cookies: {
      getAll: () => [...store].map(([name, value]) => ({ name, value })),
      setAll: (cs) => cs.forEach(({ name, value }) => (value ? store.set(name, value) : store.delete(name))),
    },
  });
  const { error } = await client.auth.signInWithPassword({ email: u.email, password: u.password });
  if (error) throw error;
  if (opts.aal2) {
    const { error: vError } = await client.auth.mfa.challengeAndVerify({ factorId: u.factorId!, code: await freshCode(u.secret!) });
    if (vError) throw vError;
  }
  return { jar: [...store].map(([name, value]) => ({ name, value })), client };
}

export const cookieHeader = (jar: CookieJar) => jar.map((c) => `${c.name}=${c.value}`).join("; ");
