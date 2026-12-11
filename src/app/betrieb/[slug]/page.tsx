import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Clock, Mail, MapPin, MessageSquareText, Phone, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { loadPublicPage, type PublicPage } from "@/lib/business-page-public";
import { pagePath, telHref } from "@/lib/business-page";
import { WEEKDAYS, WEEKDAY_LABEL } from "@/lib/scheduling/opening-hours";
import { INDUSTRIES } from "@/lib/validation/common";
import { serverEnv } from "@/lib/env";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await loadPublicPage((await params).slug);
  if (!data) return { title: "Seite nicht gefunden", robots: { index: false } };
  const { business, page } = data;
  const place = business.city ? ` in ${business.city}` : "";
  const description = (page.headline || `${INDUSTRIES[business.industry as keyof typeof INDUSTRIES] ?? "Handwerksbetrieb"}${place}`).slice(0, 160);
  return {
    title: { absolute: `${business.name}${place}` },
    description,
    alternates: { canonical: pagePath(page.slug) },
    openGraph: { title: business.name, description, type: "website" },
  };
}

/** schema.org-Typ je Branche, damit Google die Seite als lokalen Handwerksbetrieb erkennt. */
const SCHEMA_TYPE: Record<string, string> = {
  elektro: "Electrician",
  sanitaer_heizung: "Plumber",
  maler: "HousePainter",
  dachdecker: "RoofingContractor",
  tischler: "HomeAndConstructionBusiness",
  sonstiges: "HomeAndConstructionBusiness",
};
const SCHEMA_DAY: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

function structuredData(data: PublicPage) {
  const { business, page, settings, services } = data;
  const phone = settings.display_phone || business.phone;
  return {
    "@context": "https://schema.org",
    "@type": SCHEMA_TYPE[business.industry] ?? "HomeAndConstructionBusiness",
    name: business.name,
    url: `${serverEnv.appUrl}${pagePath(page.slug)}`,
    ...(phone ? { telephone: phone } : {}),
    ...(business.email ? { email: business.email } : {}),
    address: {
      "@type": "PostalAddress",
      streetAddress: business.street ?? undefined,
      postalCode: business.postal_code ?? undefined,
      addressLocality: business.city ?? undefined,
      addressCountry: "DE",
    },
    ...(settings.service_area ? { areaServed: settings.service_area } : {}),
    ...(page.show_opening_hours
      ? {
          openingHoursSpecification: WEEKDAYS.flatMap((d) =>
            settings.opening_hours[d].map((i) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: SCHEMA_DAY[d], opens: i.start, closes: i.end })),
          ),
        }
      : {}),
    ...(services.length ? { makesOffer: services.map((s) => ({ "@type": "Offer", itemOffered: { "@type": "Service", name: s.name } })) } : {}),
    ...(page.google_profile_url ? { sameAs: [page.google_profile_url] } : {}),
  };
}

/** JSON in <script> sicher einbetten: "<" maskieren, damit kein </script> aus Nutzertext entsteht. */
const jsonForScript = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

export default async function BusinessPage({ params }: Props) {
  const data = await loadPublicPage((await params).slug);
  if (!data) notFound();
  const { business, page, settings, services, chatAvailable } = data;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const phone = settings.display_phone || business.phone;
  const industry = INDUSTRIES[business.industry as keyof typeof INDUSTRIES];
  const hasHours = page.show_opening_hours && WEEKDAYS.some((d) => settings.opening_hours[d].length);

  return (
    <>
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: jsonForScript(structuredData(data)) }} />

      <section className="border-b bg-muted/30">
        <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
          {industry && <p className="bp-brand-text text-sm font-semibold uppercase tracking-wide">{industry}{business.city ? ` · ${business.city}` : ""}</p>}
          <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">{page.headline || business.name}</h1>
          {page.about && <p className="mt-4 max-w-3xl whitespace-pre-line text-lg text-muted-foreground">{page.about}</p>}
          <div className="mt-8 flex flex-wrap gap-3">
            {chatAvailable && (
              <Button size="lg" data-handwerkai-open asChild>
                <a href="#chat">
                  <MessageSquareText /> Anfrage stellen
                </a>
              </Button>
            )}
            {phone && (
              <Button size="lg" variant="outline" asChild>
                <a href={telHref(phone)}>
                  <Phone /> {phone}
                </a>
              </Button>
            )}
          </div>
          {chatAvailable && (
            <p className="mt-3 text-sm text-muted-foreground">Auch abends und am Wochenende: Schreiben Sie uns, wir melden uns zurück.</p>
          )}
        </div>
      </section>

      <div className="mx-auto grid max-w-5xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-3">
        <div className="space-y-10 lg:col-span-2">
          {services.length > 0 && (
            <section aria-labelledby="leistungen">
              <h2 id="leistungen" className="text-2xl font-semibold">Leistungen</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {services.map((s) => (
                  <li key={s.name} className="rounded-xl border p-4">
                    <p className="font-medium">{s.name}</p>
                    {s.description && <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>}
                    {s.price_info && <p className="mt-2 text-sm">{s.price_info}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {settings.service_area && (
            <section aria-labelledby="einzugsgebiet">
              <h2 id="einzugsgebiet" className="text-2xl font-semibold">Einzugsgebiet</h2>
              <p className="mt-3 whitespace-pre-line text-muted-foreground">{settings.service_area}</p>
            </section>
          )}
        </div>

        <aside className="space-y-8" id="kontakt">
          <section className="rounded-xl border p-5" aria-labelledby="kontakt-titel">
            <h2 id="kontakt-titel" className="text-lg font-semibold">Kontakt</h2>
            <ul className="mt-3 space-y-3 text-sm">
              {phone && (
                <li className="flex gap-2">
                  <Phone className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <a href={telHref(phone)} className="hover:underline">{phone}</a>
                </li>
              )}
              {business.email && (
                <li className="flex gap-2">
                  <Mail className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <a href={`mailto:${business.email}`} className="break-all hover:underline">{business.email}</a>
                </li>
              )}
              {(business.street || business.city) && (
                <li className="flex gap-2">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span>
                    {business.street}
                    <br />
                    {business.postal_code} {business.city}
                  </span>
                </li>
              )}
            </ul>
            {page.google_profile_url && (
              <a
                href={page.google_profile_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center gap-2 text-sm font-medium hover:underline"
              >
                <Star className="size-4" aria-hidden /> Bewertungen auf Google ansehen
              </a>
            )}
          </section>

          {hasHours && (
            <section className="rounded-xl border p-5" aria-labelledby="zeiten">
              <h2 id="zeiten" className="flex items-center gap-2 text-lg font-semibold">
                <Clock className="size-4" aria-hidden /> Erreichbarkeit
              </h2>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                {WEEKDAYS.map((d) => (
                  <div key={d} className="contents">
                    <dt className="text-muted-foreground">{WEEKDAY_LABEL[d]}</dt>
                    <dd>{settings.opening_hours[d].length ? settings.opening_hours[d].map((i) => `${i.start}–${i.end}`).join(", ") : "geschlossen"}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
