import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import type { Database } from "../../src/types/database";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
export const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

export function adminClient(): SupabaseClient<Database> {
  return createClient<Database>(SUPABASE_URL, SERVICE_KEY, noSession);
}

export function anonClient(): SupabaseClient<Database> {
  return createClient<Database>(SUPABASE_URL, ANON_KEY, noSession);
}

export type TestTenant = {
  website: string;
  userId: string;
  email: string;
  password: string;
  businessId: string;
  publicId: string;
  client: SupabaseClient<Database>;
};

/**
 * Legt einen bestätigten Nutzer an, meldet ihn an und erstellt seinen Betrieb über die RPC.
 * Standard: Betrieb wird wie durch den Plattformbetreiber freigeschaltet. Mit { approve: false } bleibt er wartend.
 */
export async function createTenant(label: string, options: { approve?: boolean; trial?: boolean; website?: string } = {}): Promise<TestTenant> {
  const admin = adminClient();
  const email = `test-${label}-${randomUUID().slice(0, 8)}@example.test`;
  const password = `Test-${randomUUID()}-1`;
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Test ${label}` },
  });
  if (error || !created.user) throw error ?? new Error("createUser failed");

  const client = anonClient();
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;

  const { data: businessId, error: rpcError } = await client.rpc("create_business", {
    p_name: `Elektro ${label}`,
    p_contact_name: `Test ${label}`,
    p_industry: "elektro",
    p_phone: "0301234567",
    p_email: email,
    p_street: "Teststraße 1",
    p_postal_code: "10115",
    p_city: "Berlin",
    p_website: options.website ?? `https://${label}-${randomUUID().slice(0, 8)}.example.test`,
  });
  if (rpcError || !businessId) throw rpcError ?? new Error("create_business failed");

  if (options.approve !== false) {
    const { error: approveError } = await admin.rpc("approve_business", { p_business_id: businessId, p_admin: created.user.id });
    if (approveError) throw approveError;
    // Standard: Testphase läuft, als hätte der Betrieb eine Karte hinterlegt (ohne Sperrliste).
    if (options.trial !== false) {
      await admin
        .from("subscriptions")
        .update({ card_verified_at: new Date().toISOString(), trial_ends_at: new Date(Date.now() + 14 * 86400_000).toISOString() })
        .eq("business_id", businessId);
    }
  }

  const { data: biz } = await admin.from("businesses").select("public_id, website").eq("id", businessId).single();
  return { userId: created.user.id, email, password, businessId, publicId: biz!.public_id, client, website: biz!.website! };
}

export async function deleteTenant(t: TestTenant | undefined) {
  if (!t) return;
  const admin = adminClient();
  await admin.from("businesses").delete().eq("id", t.businessId);
  await admin.auth.admin.deleteUser(t.userId);
}
