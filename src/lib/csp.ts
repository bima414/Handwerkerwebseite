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

/**
 * frameable: Seiten, die Betriebe einbetten dürfen (Feedback-Link), bekommen kein frame-ancestors 'none'.
 * Muss zu next.config.ts passen, wo X-Frame-Options für dieselben Pfade ausgenommen ist.
 */
export function isFrameablePath(pathname: string): boolean {
  return pathname === "/feedback" || pathname.startsWith("/feedback/");
}

export function buildCsp(nonce: string, options: { frameable?: boolean } = {}): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    // Service Worker nur für Push-Benachrichtigungen (public/sw.js) und das Web-App-Manifest.
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    ...(options.frameable ? [] : ["frame-ancestors 'none'"]),
    // Ohne JavaScript leitet eine Server Action per 303 zu Stripe weiter; form-action gilt auch für Weiterleitungen.
    "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
    `report-uri ${CSP_REPORT_PATH}`,
    "report-to csp",
  ].join("; ");
}
