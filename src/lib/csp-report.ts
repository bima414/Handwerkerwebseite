/** Auswertung von CSP-Verstoßberichten ohne personenbezogene Daten (genutzt von /api/csp-report). */

export const MAX_REPORT_BYTES = 16_000;
const MAX_REPORTS = 20;

type Violation = { directive: string; blocked: string; document: string; source: string; line: number | null; disposition: string };

/** Nur Herkunft und Pfad behalten; Query-Strings und lange Token (z. B. Feedback-Links) entfernen. */
export function redactUrl(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  if (["inline", "eval", "self", "data", "blob", "wasm-eval", "trusted-types-policy"].includes(value)) return value;
  try {
    const u = new URL(value);
    const path = u.pathname.replace(/[A-Za-z0-9_-]{20,}/g, ":token");
    return `${u.origin}${path}`.slice(0, 300);
  } catch {
    return value.slice(0, 50).replace(/[A-Za-z0-9_-]{20,}/g, ":token");
  }
}

function pick(r: Record<string, unknown>): Violation {
  const str = (...keys: string[]) => keys.map((k) => r[k]).find((v) => typeof v === "string") as string | undefined;
  const line = r["line-number"] ?? r.lineNumber;
  return {
    directive: (str("effective-directive", "effectiveDirective", "violated-directive", "violatedDirective") ?? "").slice(0, 60),
    blocked: redactUrl(str("blocked-uri", "blockedURL")),
    document: redactUrl(str("document-uri", "documentURL")),
    source: redactUrl(str("source-file", "sourceFile")),
    line: typeof line === "number" ? line : null,
    disposition: (str("disposition") ?? "report").slice(0, 10),
  };
}

export function parseReports(body: unknown): Violation[] {
  if (Array.isArray(body)) {
    return body
      .filter((e) => e && typeof e === "object" && (e as { type?: string }).type === "csp-violation")
      .slice(0, MAX_REPORTS)
      .map((e) => {
        const b = (e as { body?: unknown }).body;
        return pick((b && typeof b === "object" ? b : {}) as Record<string, unknown>);
      });
  }
  if (body && typeof body === "object" && "csp-report" in body) {
    const report = (body as Record<string, unknown>)["csp-report"];
    return report && typeof report === "object" && !Array.isArray(report) ? [pick(report as Record<string, unknown>)] : [];
  }
  return [];
}

