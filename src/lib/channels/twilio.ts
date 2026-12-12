import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Twilio Programmable Voice ohne SDK: Signaturprüfung der Webhooks und TwiML-Antworten.
 * Der Anruf läuft Runde für Runde über normale HTTP-Webhooks (<Gather input="speech">), deshalb braucht es
 * keinen dauerhaft laufenden Server und keine WebSockets; das passt zu Vercel.
 */

/**
 * Prüft X-Twilio-Signature: Base64(HMAC-SHA1(AuthToken, URL + alle POST-Parameter alphabetisch als Name+Wert)).
 * url muss exakt die URL sein, die bei Twilio hinterlegt ist (inklusive Query-String).
 */
export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], url);
  return createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}

export function verifyTwilioSignature(authToken: string, url: string, params: Record<string, string>, signature: string | null): boolean {
  if (!signature) return false;
  const expected = Buffer.from(twilioSignature(authToken, url, params));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Entfernt, was beim Vorlesen stört (Markdown, Links, Gedankenstriche), und kürzt auf eine vorlesbare Länge. */
export function speakable(text: string, max = 600): string {
  const cleaned = text
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_#`>]/g, "")
    .replace(/\s[–—]\s/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= max) return cleaned;
  const cut = cleaned.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return end > 40 ? cut.slice(0, end + 1) : cut;
}

type Voice = { voice: string };

function say(text: string, v: Voice) {
  return `<Say voice="${escapeXml(v.voice)}" language="de-DE">${escapeXml(speakable(text))}</Say>`;
}

/** Spricht den Text und wartet auf die gesprochene Antwort des Anrufers. Twilio ruft danach actionUrl auf. */
export function twimlAsk(text: string, actionUrl: string, v: Voice): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<Gather input="speech" language="de-DE" speechTimeout="auto" timeout="6" actionOnEmptyResult="true" method="POST" action="${escapeXml(actionUrl)}">` +
    say(text, v) +
    `</Gather></Response>`
  );
}

/** Spricht den Text und legt auf. */
export function twimlHangup(text: string, v: Voice): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${say(text, v)}<Hangup/></Response>`;
}

/** Leere Antwort mit Auflegen (z. B. ungültige Signatur, unbekannte Nummer ohne Ansage). */
export function twimlReject(): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Reject/></Response>`;
}

/** Kurze Zwischenansage, dann ruft Twilio sofort redirectUrl auf (dort entsteht die Antwort der KI). */
export function twimlHold(text: string, redirectUrl: string, v: Voice): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${say(text, v)}<Redirect method="POST">${escapeXml(redirectUrl)}</Redirect></Response>`;
}
