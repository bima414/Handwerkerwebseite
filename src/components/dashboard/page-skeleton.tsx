/**
 * Platzhalter, solange eine Menüseite auf dem Server geladen wird.
 * Liegt als loading.tsx in den Routengruppen (start) und (seite): So umschließt die Ladegrenze nur die
 * Menüseiten selbst, nicht die Detailseiten ([id]). Dort bleibt notFound() eine echte 404-Antwort
 * (Mandantentrennungs-Test), weil vor der Prüfung nichts gestreamt wird.
 */
export function PageSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6" aria-busy="true">
      <span className="sr-only" role="status">
        Wird geladen …
      </span>
      <div className="grid gap-2">
        <div className="h-7 w-56 max-w-full animate-pulse rounded-md bg-foreground/10" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded-md bg-foreground/5" />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border bg-card" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-xl border bg-card" />
    </div>
  );
}
