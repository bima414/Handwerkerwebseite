import Link from "next/link";
import { Menu } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

const NAV = [
  { href: "/funktionen", label: "Funktionen" },
  { href: "/fuer-elektriker", label: "Für Elektriker" },
  { href: "/preise", label: "Preise" },
  { href: "/ueber-uns", label: "Über uns" },
  { href: "/kontakt", label: "Kontakt" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-1 text-sm lg:flex" aria-label="Hauptnavigation">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-md px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <Button asChild variant="ghost">
            <Link href="/login">Anmelden</Link>
          </Button>
          <Button asChild>
            <Link href="/registrieren">Jetzt kostenlos testen</Link>
          </Button>
        </div>
        {/* Mobilmenü ohne JavaScript */}
        <details className="group relative lg:hidden">
          <summary className="flex size-10 cursor-pointer list-none items-center justify-center rounded-md hover:bg-muted [&::-webkit-details-marker]:hidden" aria-label="Menü öffnen">
            <Menu className="size-5" />
          </summary>
          <div className="absolute right-0 mt-2 w-64 rounded-xl border bg-background p-2 shadow-lg">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="block rounded-md px-3 py-2.5 text-sm hover:bg-muted">
                {n.label}
              </Link>
            ))}
            <div className="mt-2 grid gap-2 border-t pt-2">
              <Button asChild variant="outline">
                <Link href="/login">Anmelden</Link>
              </Button>
              <Button asChild>
                <Link href="/registrieren">Jetzt kostenlos testen</Link>
              </Button>
            </div>
          </div>
        </details>
      </div>
    </header>
  );
}
