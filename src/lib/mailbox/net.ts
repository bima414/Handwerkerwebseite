import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Schutz vor Missbrauch der Server-Verbindung (SSRF): Der Betrieb gibt Mailserver selbst ein. Ohne Prüfung
 * könnte jemand "localhost" oder eine interne Adresse eintragen und so vom Server aus fremde Dienste
 * ansprechen. Deshalb: nur öffentliche Adressen, nur die üblichen Mail-Ports (Datenbank-Check), und die
 * Verbindung geht an die hier geprüfte IP (kein zweiter DNS-Abruf, der etwas anderes liefern könnte).
 */

export class UnsafeHostError extends Error {}

function ipv4Private(ip: string) {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224
  );
}

function ipv6Private(ip: string) {
  const v = ip.toLowerCase();
  if (v === "::" || v === "::1") return true;
  if (v.startsWith("::ffff:")) return ipv4Private(v.slice(7));
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v);
}

export function isPrivateAddress(ip: string) {
  return isIP(ip) === 6 ? ipv6Private(ip) : ipv4Private(ip);
}

/** Nur für lokale Tests (Mailserver im Docker-Container). Auf Vercel (Staging und Produktion) nie wirksam. */
function allowPrivate() {
  return process.env.MAILBOX_ALLOW_PRIVATE_HOSTS === "true" && !process.env.VERCEL_ENV && !process.env.VERCEL;
}

export const HOSTNAME_RE = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

/** Formal gültiger Servername (lokal in Tests zusätzlich "localhost"). */
export function validHostname(host: string) {
  const h = host.trim().toLowerCase();
  return HOSTNAME_RE.test(h) || (allowPrivate() && h === "localhost");
}

/** Löst den Hostnamen auf und liefert eine öffentliche IP, mit der verbunden wird. */
export async function resolvePublicHost(host: string): Promise<string> {
  const h = host.trim().toLowerCase();
  if (allowPrivate() && (h === "localhost" || isIP(h))) return h === "localhost" ? "127.0.0.1" : h;
  if (isIP(h) || !HOSTNAME_RE.test(h)) throw new UnsafeHostError("Bitte einen gültigen Servernamen eintragen (zum Beispiel imap.ionos.de).");
  let addresses: { address: string }[];
  try {
    addresses = await lookup(h, { all: true, verbatim: true });
  } catch {
    throw new UnsafeHostError(`Der Server ${h} wurde nicht gefunden.`);
  }
  if (!addresses.length) throw new UnsafeHostError(`Der Server ${h} wurde nicht gefunden.`);
  if (!allowPrivate() && addresses.some((a) => isPrivateAddress(a.address))) {
    throw new UnsafeHostError(`Der Server ${h} zeigt auf eine interne Adresse und ist nicht erlaubt.`);
  }
  return addresses[0].address;
}
