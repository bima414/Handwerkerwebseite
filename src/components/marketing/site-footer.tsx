import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export function SiteFooter() {
  return (
    <footer className="border-t bg-navy-950 text-white/70">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <div>
          <Logo inverted />
          <p className="mt-3 text-sm">Dein digitaler Mitarbeiter. Rund um die Uhr für deinen Handwerksbetrieb.</p>
        </div>
        <div>
          <p className="mb-3 text-sm font-semibold text-white">Produkt</p>
          <ul className="space-y-2 text-sm">
            <li><Link href="/funktionen" className="hover:text-white">Funktionen</Link></li>
            <li><Link href="/fuer-elektriker" className="hover:text-white">Für Elektriker</Link></li>
            <li><Link href="/preise" className="hover:text-white">Preise</Link></li>
            <li><Link href="/demo" className="hover:text-white">Demo</Link></li>
          </ul>
        </div>
        <div>
          <p className="mb-3 text-sm font-semibold text-white">Unternehmen</p>
          <ul className="space-y-2 text-sm">
            <li><Link href="/ueber-uns" className="hover:text-white">Über uns</Link></li>
            <li><Link href="/kontakt" className="hover:text-white">Kontakt</Link></li>
            <li><Link href="/login" className="hover:text-white">Anmelden</Link></li>
          </ul>
        </div>
        <div>
          <p className="mb-3 text-sm font-semibold text-white">Rechtliches</p>
          <ul className="space-y-2 text-sm">
            <li><Link href="/impressum" className="hover:text-white">Impressum</Link></li>
            <li><Link href="/datenschutz" className="hover:text-white">Datenschutz</Link></li>
            <li><Link href="/agb" className="hover:text-white">AGB</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs">© {new Date().getFullYear()} HandwerkAI</div>
    </footer>
  );
}
