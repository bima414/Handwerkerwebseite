import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Verschlüsselung von Zugangsdaten externer Dienste (z. B. Google-Refresh-Token) mit AES-256-GCM.
 *
 * Der Schlüssel liegt nur in der Umgebungsvariable INTEGRATION_ENCRYPTION_KEY (32 Byte, Base64), nie in der
 * Datenbank. Wer nur die Datenbank sieht (Backup, SQL-Editor), kann die Token nicht verwenden.
 * Die Betriebs-ID und der Dienst gehen als "additional authenticated data" ein: Ein Chiffrat lässt sich
 * nur für genau den Betrieb entschlüsseln, für den es erzeugt wurde.
 */

const VERSION = "v1";

export function encryptionKeyFrom(value: string | undefined): Buffer | null {
  if (!value) return null;
  const key = Buffer.from(value, "base64");
  return key.length === 32 ? key : null;
}

function key(): Buffer {
  const k = encryptionKeyFrom(process.env.INTEGRATION_ENCRYPTION_KEY);
  if (!k) throw new Error("INTEGRATION_ENCRYPTION_KEY fehlt oder ist keine 32 Byte (Base64).");
  return k;
}

const aad = (businessId: string, provider: string) => Buffer.from(`${businessId}:${provider}`, "utf8");

export function encryptSecret(plaintext: string, businessId: string, provider: string, k: Buffer = key()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  cipher.setAAD(aad(businessId, provider));
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptSecret(ciphertext: string, businessId: string, provider: string, k: Buffer = key()): string {
  const [version, iv, tag, data] = ciphertext.split(".");
  if (version !== VERSION || !iv || !tag || !data) throw new Error("Unbekanntes Format des verschlüsselten Werts.");
  const decipher = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64url"));
  decipher.setAAD(aad(businessId, provider));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}
