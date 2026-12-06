/** Nur relative Pfade innerhalb der App zulassen (Open-Redirect-Schutz). */
export function safeNext(next: string | null | undefined, fallback = "/dashboard") {
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")) return next;
  return fallback;
}
