import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import { serverEnv } from "@/lib/env";
import { decryptSecret, encryptSecret, encryptionKeyFrom } from "./crypto";

/**
 * Google-Kalender-Anbindung eines Betriebs.
 *
 * Was HandwerkAI darf (bewusst eng gewählt):
 *  - calendar.freebusy: nur "belegt von/bis" im Hauptkalender lesen. Titel, Orte und Teilnehmer privater
 *    Termine sieht HandwerkAI nicht.
 *  - calendar.events.owned: Termine, die der Betrieb in HandwerkAI bestätigt, in seinen Kalender eintragen
 *    und bei Absage wieder löschen. Optional: Lehnt der Betrieb diese Berechtigung ab, wird nur gelesen.
 *
 * Die KI schlägt weiterhin nur freie Zeitfenster vor; ein Termin gilt erst, wenn das Team ihn bestätigt.
 * Kundendaten gehen nicht an Google: Der Kalendereintrag enthält nur einen neutralen Titel und einen Link
 * ins Dashboard.
 */

export const PROVIDER = "google_calendar";
export const SCOPE_FREEBUSY = "https://www.googleapis.com/auth/calendar.freebusy";
export const SCOPE_EVENTS = "https://www.googleapis.com/auth/calendar.events.owned";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const API = "https://www.googleapis.com/calendar/v3";
const TIMEOUT_MS = 8_000;

export class GoogleCalendarError extends Error {
  constructor(message: string, readonly reauth = false) {
    super(message);
  }
}

export function googleCalendarConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && encryptionKeyFrom(process.env.INTEGRATION_ENCRYPTION_KEY),
  );
}

function config() {
  if (!googleCalendarConfigured()) throw new GoogleCalendarError("Google Kalender ist auf dem Server nicht eingerichtet.");
  return {
    clientId: process.env.GOOGLE_CLIENT_ID!,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    redirectUri: `${serverEnv.appUrl}/api/integrations/google/callback`,
  };
}

// ---------------------------------------------------------------------------
// OAuth-Start und -Rückkehr
// ---------------------------------------------------------------------------

/** Signierter Zustand für den OAuth-Ablauf (liegt im httpOnly-Cookie, nie in der URL außer der Zufalls-ID). */
export type OAuthState = { state: string; verifier: string; businessId: string; userId: string; exp: number };

function hmac(payload: string) {
  return createHmac("sha256", encryptionKeyFrom(process.env.INTEGRATION_ENCRYPTION_KEY)!).update(payload).digest("base64url");
}

export function sealState(s: OAuthState): string {
  const payload = Buffer.from(JSON.stringify(s)).toString("base64url");
  return `${payload}.${hmac(payload)}`;
}

export function openState(cookie: string | undefined, now = Date.now()): OAuthState | null {
  if (!cookie) return null;
  const [payload, sig] = cookie.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(hmac(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as OAuthState;
    return s.exp > now ? s : null;
  } catch {
    return null;
  }
}

export function newOAuthState(businessId: string, userId: string): OAuthState {
  return {
    state: randomBytes(24).toString("base64url"),
    verifier: randomBytes(48).toString("base64url"),
    businessId,
    userId,
    exp: Date.now() + 10 * 60_000,
  };
}

export function authorizationUrl(s: OAuthState): string {
  const c = config();
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: c.redirectUri,
    response_type: "code",
    scope: `${SCOPE_FREEBUSY} ${SCOPE_EVENTS}`,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
    state: s.state,
    code_challenge: createHash("sha256").update(s.verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

async function post(url: string, body: Record<string, string>) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, json };
}

/** Tauscht den Code gegen Token, speichert den Refresh-Token verschlüsselt und markiert die Verbindung. */
export async function completeConnection(businessId: string, code: string, verifier: string) {
  const c = config();
  const { ok, json } = await post(TOKEN_URL, {
    code,
    client_id: c.clientId,
    client_secret: c.clientSecret,
    redirect_uri: c.redirectUri,
    grant_type: "authorization_code",
    code_verifier: verifier,
  });
  if (!ok || typeof json.refresh_token !== "string") {
    throw new GoogleCalendarError(`Token-Austausch fehlgeschlagen (${String(json.error ?? "kein Refresh-Token")}).`);
  }
  const scopes = String(json.scope ?? "").split(" ");
  if (!scopes.includes(SCOPE_FREEBUSY)) {
    await revoke(json.refresh_token).catch(() => undefined);
    throw new GoogleCalendarError("Ohne die Berechtigung, freie Zeiten zu sehen, kann HandwerkAI den Kalender nicht nutzen.");
  }
  const canWrite = scopes.includes(SCOPE_EVENTS);
  const db = createServiceClient();
  const { error: secretError } = await db.from("integration_secrets").upsert({
    business_id: businessId,
    provider: PROVIDER,
    ciphertext: encryptSecret(json.refresh_token, businessId, PROVIDER),
  });
  if (secretError) throw new Error(`integration_secrets: ${secretError.message}`);
  const { error } = await db.from("integrations").upsert(
    {
      business_id: businessId,
      provider: PROVIDER,
      status: "connected",
      connected_at: new Date().toISOString(),
      last_error: null,
      metadata: { can_write: canWrite },
    },
    { onConflict: "business_id,provider" },
  );
  if (error) throw new Error(`integrations: ${error.message}`);
  accessTokens.delete(businessId);
  return { canWrite };
}

async function revoke(token: string) {
  await fetch(`${REVOKE_URL}?token=${encodeURIComponent(token)}`, { method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS) });
}

/** Trennt die Verbindung: Token bei Google widerrufen, verschlüsselten Token löschen, Status zurücksetzen. */
export async function disconnect(businessId: string) {
  const db = createServiceClient();
  const { data } = await db.from("integration_secrets").select("ciphertext").eq("business_id", businessId).eq("provider", PROVIDER).maybeSingle();
  if (data) {
    try {
      await revoke(decryptSecret(data.ciphertext, businessId, PROVIDER));
    } catch {
      // Widerruf ist Kür: Der Token wird hier ohnehin gelöscht und ist damit für HandwerkAI unbrauchbar.
    }
  }
  await db.from("integration_secrets").delete().eq("business_id", businessId).eq("provider", PROVIDER);
  await db
    .from("integrations")
    .update({ status: "not_connected", connected_at: null, last_error: null, metadata: {} })
    .eq("business_id", businessId)
    .eq("provider", PROVIDER);
  accessTokens.delete(businessId);
}

// ---------------------------------------------------------------------------
// Zugriff mit gespeichertem Token
// ---------------------------------------------------------------------------

const accessTokens = new Map<string, { token: string; exp: number }>();

type Connection = { canWrite: boolean };

/** Liefert die Verbindung des Betriebs oder null, wenn kein Google Kalender verbunden ist. */
async function connection(businessId: string): Promise<Connection | null> {
  const { data } = await createServiceClient()
    .from("integrations")
    .select("status, metadata")
    .eq("business_id", businessId)
    .eq("provider", PROVIDER)
    .maybeSingle();
  if (!data || data.status === "not_connected") return null;
  const meta = (data.metadata ?? {}) as { can_write?: boolean };
  return { canWrite: meta.can_write === true };
}

async function markError(businessId: string, message: string) {
  await createServiceClient()
    .from("integrations")
    .update({ status: "error", last_error: message.slice(0, 500) })
    .eq("business_id", businessId)
    .eq("provider", PROVIDER);
}

async function accessToken(businessId: string): Promise<string> {
  const cached = accessTokens.get(businessId);
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const c = config();
  const { data } = await createServiceClient()
    .from("integration_secrets")
    .select("ciphertext")
    .eq("business_id", businessId)
    .eq("provider", PROVIDER)
    .maybeSingle();
  if (!data) throw new GoogleCalendarError("Kein gespeicherter Zugang. Bitte Google Kalender neu verbinden.", true);
  const { ok, json } = await post(TOKEN_URL, {
    client_id: c.clientId,
    client_secret: c.clientSecret,
    refresh_token: decryptSecret(data.ciphertext, businessId, PROVIDER),
    grant_type: "refresh_token",
  });
  if (!ok || typeof json.access_token !== "string") {
    // invalid_grant = Zugriff in Google widerrufen, Passwort geändert oder Testphase der OAuth-App abgelaufen.
    const reauth = json.error === "invalid_grant";
    const message = reauth ? "Google hat den Zugriff beendet. Bitte Google Kalender neu verbinden." : "Google ist gerade nicht erreichbar.";
    if (reauth) await markError(businessId, message);
    throw new GoogleCalendarError(message, reauth);
  }
  const expiresIn = typeof json.expires_in === "number" ? json.expires_in : 3000;
  accessTokens.set(businessId, { token: json.access_token, exp: Date.now() + expiresIn * 1000 });
  return json.access_token;
}

async function api(businessId: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${await accessToken(businessId)}`, "content-type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (res.status === 401) accessTokens.delete(businessId);
  return res;
}

export type BusyInterval = { start: Date; end: Date };

/**
 * Belegte Zeiten aus dem Google-Hauptkalender. Gibt [] zurück, wenn kein Kalender verbunden ist.
 * Ist ein Kalender verbunden, aber nicht lesbar, wird ein Fehler geworfen: Dann bietet das Widget lieber
 * keine Zeiten an als womöglich belegte.
 */
export async function googleBusy(businessId: string, from: Date, until: Date): Promise<BusyInterval[]> {
  if (!googleCalendarConfigured()) return [];
  const conn = await connection(businessId);
  if (!conn) return [];
  const res = await api(businessId, "/freeBusy", {
    method: "POST",
    body: JSON.stringify({ timeMin: from.toISOString(), timeMax: until.toISOString(), items: [{ id: "primary" }] }),
  });
  if (!res.ok) throw new GoogleCalendarError(`freeBusy ${res.status}`);
  return parseFreeBusy(await res.json());
}

export function parseFreeBusy(body: unknown): BusyInterval[] {
  const primary = (body as { calendars?: Record<string, { busy?: { start: string; end: string }[]; errors?: unknown[] }> })?.calendars?.primary;
  if (!primary || (primary.errors && primary.errors.length > 0)) throw new GoogleCalendarError("freeBusy ohne Ergebnis für den Hauptkalender.");
  return (primary.busy ?? []).map((b) => ({ start: new Date(b.start), end: new Date(b.end) }));
}

/** Kalendereintrag ohne Kundendaten: neutraler Titel, Zeit, Link ins Dashboard. */
export function eventBody(appointment: { id: string; starts_at: string; ends_at: string }) {
  return {
    summary: "Kundentermin (HandwerkAI)",
    description: `Details im Dashboard: ${serverEnv.appUrl}/dashboard/termine`,
    start: { dateTime: appointment.starts_at },
    end: { dateTime: appointment.ends_at },
    // Eindeutige ID verhindert doppelte Einträge, wenn derselbe Termin zweimal bestätigt wird.
    id: `hk${appointment.id.replace(/-/g, "")}`, // Google erlaubt nur 0-9 und a-v
    transparency: "opaque",
    reminders: { useDefault: true },
  };
}

/** Trägt einen bestätigten Termin ein. Gibt die Event-ID zurück oder null, wenn nicht verbunden/keine Schreibrechte. */
export async function addAppointmentEvent(businessId: string, appointment: { id: string; starts_at: string; ends_at: string }) {
  if (!googleCalendarConfigured()) return null;
  const conn = await connection(businessId);
  if (!conn?.canWrite) return null;
  const body = eventBody(appointment);
  const res = await api(businessId, "/calendars/primary/events", { method: "POST", body: JSON.stringify(body) });
  if (res.status === 409) return body.id; // existiert bereits
  if (!res.ok) throw new GoogleCalendarError(`events.insert ${res.status}`);
  return body.id;
}

/** Löscht den Eintrag eines abgesagten Termins. Fehlt er in Google schon, ist das kein Fehler. */
export async function removeAppointmentEvent(businessId: string, eventId: string) {
  if (!googleCalendarConfigured()) return;
  const conn = await connection(businessId);
  if (!conn?.canWrite) return;
  const res = await api(businessId, `/calendars/primary/events/${encodeURIComponent(eventId)}`, { method: "DELETE" });
  if (!res.ok && res.status !== 404 && res.status !== 410) throw new GoogleCalendarError(`events.delete ${res.status}`);
}

/**
 * Legt den Google-Eintrag eines verschobenen Termins auf die neue Zeit. Fehlt der Eintrag in Google
 * (vom Betrieb gelöscht), wird er neu angelegt. Gibt die Event-ID zurück oder null ohne Schreibrechte.
 */
export async function moveAppointmentEvent(businessId: string, eventId: string, appointment: { id: string; starts_at: string; ends_at: string }) {
  if (!googleCalendarConfigured()) return null;
  const conn = await connection(businessId);
  if (!conn?.canWrite) return null;
  const res = await api(businessId, `/calendars/primary/events/${encodeURIComponent(eventId)}`, {
    method: "PATCH",
    body: JSON.stringify({ start: { dateTime: appointment.starts_at }, end: { dateTime: appointment.ends_at }, status: "confirmed" }),
  });
  if (res.status === 404 || res.status === 410) return addAppointmentEvent(businessId, appointment);
  if (!res.ok) throw new GoogleCalendarError(`events.patch ${res.status}`);
  return eventId;
}
