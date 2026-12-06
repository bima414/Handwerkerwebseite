/**
 * Nur relative Pfade innerhalb der App zulassen (Open-Redirect-Schutz).
 * Browser entfernen Tabs und Zeilenumbrüche aus URLs und lesen "\" wie "/". Deshalb werden Steuerzeichen,
 * Leerraum und Backslashes ganz abgelehnt, und der Pfad muss beim Auflösen auf demselben Host bleiben.
 */
export function safeNext(next: string | null | undefined, fallback = "/dashboard") {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return fallback;
  if (/[\u0000-\u001f\u007f\s\\]/.test(next)) return fallback;
  try {
    const base = "https://app.invalid";
    const url = new URL(next, base);
    if (url.origin !== base) return fallback;
  } catch {
    return fallback;
  }
  return next;
}
