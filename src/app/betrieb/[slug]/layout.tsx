import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { loadPublicPage } from "@/lib/business-page-public";
import { pagePath, safeLogoUrl, telHref } from "@/lib/business-page";

/**
 * Rahmen der Betriebsseite: Kopf mit Name und Telefon, Fuß mit Impressum und Datenschutz, Chatfenster.
 * Die Seite gehört dem Betrieb (er ist Anbieter im Sinne des DDG); HandwerkAI stellt sie technisch bereit.
 */
export default async function BusinessPageLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await loadPublicPage(slug);
  if (!data) notFound();
  const { business, settings } = data;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const phone = settings.display_phone || business.phone;
  const logo = safeLogoUrl(business.logo_url);
  const base = pagePath(data.page.slug);
  // Markenfarbe ist per Datenbank-Check auf #rrggbb beschränkt; trotzdem hier noch einmal prüfen.
  const brand = /^#[0-9a-fA-F]{6}$/.test(business.brand_color) ? business.brand_color : "#1e3a8a";

  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <style nonce={nonce}>{`.bp-brand{background-color:${brand}}.bp-brand-text{color:${brand}}`}</style>
      <header className="bp-brand text-white">
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-4 sm:px-6">
          <Link href={base} className="flex min-w-0 flex-1 items-center gap-3">
            {logo && (
              // Externes Logo des Betriebs; next/image bräuchte eine feste Domainliste.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="size-10 rounded-md bg-white object-contain p-1" />
            )}
            <span className="truncate text-lg font-semibold">{business.name}</span>
          </Link>
          {phone && (
            <a href={telHref(phone)} className="inline-flex items-center gap-2 rounded-md bg-white/15 px-3 py-2 text-sm font-medium hover:bg-white/25">
              <Phone className="size-4" aria-hidden />
              <span className="hidden sm:inline">{phone}</span>
              <span className="sm:hidden">Anrufen</span>
            </a>
          )}
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t bg-muted/40">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted-foreground sm:px-6">
          <span>© {new Date().getFullYear()} {data.page.legal_name || business.name}</span>
          <Link href={`${base}/impressum`} className="hover:text-foreground">Impressum</Link>
          <Link href={`${base}/datenschutz`} className="hover:text-foreground">Datenschutz</Link>
          <span className="sm:ml-auto">Seite bereitgestellt mit HandwerkAI</span>
        </div>
      </footer>

      {data.chatAvailable && (
        <script src="/widget.js" data-business-id={business.public_id} nonce={nonce} async />
      )}
    </div>
  );
}
