/**
 * Content Security Policy (Phase 3: zunächst nur Report-Only).
 * Skripte nur mit Nonce pro Antwort plus 'strict-dynamic'; kein 'unsafe-inline', kein 'unsafe-eval'.
 * 'self' in script-src ist nur Rückfall für Browser ohne CSP Level 3 (wird bei 'strict-dynamic' ignoriert).
 */

export const CSP_REPORT_PATH = "/api/csp-report";
export const CSP_HEADER = "Content-Security-Policy-Report-Only";

export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export function buildCsp(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    // Ohne JavaScript leitet eine Server Action per 303 zu Stripe weiter; form-action gilt auch für Weiterleitungen.
    "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
    `report-uri ${CSP_REPORT_PATH}`,
    "report-to csp",
  ].join("; ");
}
