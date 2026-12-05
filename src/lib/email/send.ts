import "server-only";
import { headerSafe, isValidEmail, textToHtml, type EmailMessage } from "./content";

/**
 * Versand über Scaleway Transactional Email (Rechenzentrum Paris, fr-par).
 * Doku: https://www.scaleway.com/en/developers/api/transactional-email/
 * Ohne vollständige Konfiguration ist der Versand abgeschaltet; die Anwendung läuft trotzdem.
 */

export type SendResult = { ok: true; messageId: string | null } | { ok: false; error: string; retryable: boolean };

type ScalewayConfig = {
  apiUrl: string;
  secretKey: string;
  projectId: string;
  fromEmail: string;
  fromName: string;
};

export function emailConfig(): ScalewayConfig | null {
  if (process.env.EMAIL_PROVIDER !== "scaleway") return null;
  const secretKey = process.env.SCW_SECRET_KEY;
  const projectId = process.env.SCW_PROJECT_ID;
  const fromEmail = process.env.EMAIL_FROM;
  if (!secretKey || !projectId || !isValidEmail(fromEmail)) return null;
  const region = process.env.SCW_REGION || "fr-par";
  const base = (process.env.SCW_TEM_API_URL || "https://api.scaleway.com").replace(/\/$/, "");
  return {
    apiUrl: `${base}/transactional-email/v1alpha1/regions/${encodeURIComponent(region)}/emails`,
    secretKey,
    projectId,
    fromEmail,
    fromName: headerSafe(process.env.EMAIL_FROM_NAME || "HandwerkAI", 100),
  };
}

export const emailConfigured = () => emailConfig() !== null;

export function scalewayPayload(config: Pick<ScalewayConfig, "projectId" | "fromEmail" | "fromName">, message: EmailMessage) {
  const additional_headers: { key: string; value: string }[] = [];
  if (message.replyTo && isValidEmail(message.replyTo)) additional_headers.push({ key: "Reply-To", value: message.replyTo });
  return {
    project_id: config.projectId,
    from: { email: config.fromEmail, name: message.fromName ? headerSafe(message.fromName, 100) : config.fromName },
    to: [{ email: message.to.email, ...(message.to.name ? { name: headerSafe(message.to.name, 100) } : {}) }],
    subject: headerSafe(message.subject),
    text: message.text,
    html: textToHtml(message.text),
    ...(additional_headers.length ? { additional_headers } : {}),
  };
}

export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  const config = emailConfig();
  if (!config) return { ok: false, error: "E-Mail-Versand ist nicht eingerichtet.", retryable: false };
  if (!isValidEmail(message.to.email)) return { ok: false, error: "Ungültige Empfängeradresse.", retryable: false };

  let res: Response;
  try {
    res = await fetch(config.apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Auth-Token": config.secretKey },
      body: JSON.stringify(scalewayPayload(config, message)),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    return { ok: false, error: `Netzwerkfehler: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500), retryable: true };
  }
  const raw = await res.text().catch(() => "");
  if (!res.ok) {
    // 429 und 5xx sind vorübergehend; 4xx (falsche Domain, ungültige Adresse, fehlende Rechte) nicht.
    const retryable = res.status === 429 || res.status >= 500;
    return { ok: false, error: `Scaleway ${res.status}: ${raw}`.slice(0, 500), retryable };
  }
  let messageId: string | null = null;
  try {
    const parsed = JSON.parse(raw) as { emails?: { id?: unknown }[] };
    const id = parsed.emails?.[0]?.id;
    if (typeof id === "string") messageId = id.slice(0, 200);
  } catch {
    // Antwort ohne JSON: Versand gilt trotzdem als angenommen.
  }
  return { ok: true, messageId };
}
