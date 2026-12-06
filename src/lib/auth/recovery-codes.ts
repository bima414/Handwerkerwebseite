import "server-only";
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Einmalige Wiederherstellungscodes für den zweiten Faktor.
 * Gespeichert wird nur ein scrypt-Hash (node:crypto) mit eigenem Salt pro Code; der Klartext wird genau einmal angezeigt.
 */

export const RECOVERY_CODE_COUNT = 10;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 Zeichen, ohne 0/O und 1/I
const PARAMS = { N: 16384, r: 8, p: 1 } as const;
const KEYLEN = 32;

function derive(code: string, salt: Buffer, params: ScryptOptions = PARAMS): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(code, salt, KEYLEN, { ...params, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

/** 10 Zeichen aus 32 Symbolen = 50 Bit Zufall; Anzeige als XXXXX-XXXXX. */
export function generateRecoveryCode(): string {
  const bytes = randomBytes(10);
  const chars = Array.from(bytes, (b) => ALPHABET[b & 31]).join("");
  return `${chars.slice(0, 5)}-${chars.slice(5)}`;
}

export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export async function hashRecoveryCode(code: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(normalizeRecoveryCode(code), salt);
  return `scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyRecoveryCode(code: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await derive(normalizeRecoveryCode(code), Buffer.from(salt, "base64"), { N: Number(n), r: Number(r), p: Number(p) });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Ersetzt alle Codes eines Nutzers und gibt die neuen Klartext-Codes zurück (nur zur einmaligen Anzeige).
 * Reihenfolge: erst die neuen speichern, dann die alten löschen. Scheitert das Speichern, bleiben die alten Codes
 * gültig; der Nutzer steht nie ohne Codes da. Scheitert das Löschen, gibt es einen Fehler und keine Anzeige.
 */
export async function replaceRecoveryCodes(userId: string): Promise<string[]> {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode);
  const rows = await Promise.all(codes.map(async (c) => ({ user_id: userId, code_hash: await hashRecoveryCode(c) })));
  const db = createServiceClient();
  const { data: inserted, error } = await db.from("mfa_recovery_codes").insert(rows).select("id");
  if (error || !inserted) throw new Error(`recovery codes insert failed: ${error?.message}`);
  const { error: delError } = await db
    .from("mfa_recovery_codes")
    .delete()
    .eq("user_id", userId)
    .not("id", "in", `(${inserted.map((r) => r.id).join(",")})`);
  if (delError) throw new Error(`recovery codes delete failed: ${delError.message}`);
  return codes;
}

/** Löst einen Code genau einmal ein. Atomar: nur das Update mit used_at IS NULL zählt. */
export async function consumeRecoveryCode(userId: string, code: string): Promise<boolean> {
  if (normalizeRecoveryCode(code).length !== 10) return false;
  const db = createServiceClient();
  const { data } = await db.from("mfa_recovery_codes").select("id, code_hash").eq("user_id", userId).is("used_at", null);
  for (const row of data ?? []) {
    if (await verifyRecoveryCode(code, row.code_hash)) {
      const { data: used } = await db
        .from("mfa_recovery_codes")
        .update({ used_at: new Date().toISOString() })
        .eq("id", row.id)
        .is("used_at", null)
        .select("id");
      return (used?.length ?? 0) === 1;
    }
  }
  return false;
}

/** Entfernt alle Faktoren des Nutzers (nach eingelöstem Wiederherstellungscode muss ein neuer eingerichtet werden). */
export async function deleteAllFactors(userId: string) {
  const db = createServiceClient();
  const { data, error } = await db.auth.admin.mfa.listFactors({ userId });
  if (error) throw new Error(`listFactors failed: ${error.message}`);
  for (const f of data?.factors ?? []) {
    const { error: delError } = await db.auth.admin.mfa.deleteFactor({ userId, id: f.id });
    if (delError) throw new Error(`deleteFactor failed: ${delError.message}`);
  }
}

export async function remainingRecoveryCodes(userId: string): Promise<number> {
  const { count } = await createServiceClient()
    .from("mfa_recovery_codes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("used_at", null);
  return count ?? 0;
}
