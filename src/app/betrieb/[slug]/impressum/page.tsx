import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadPublicPage } from "@/lib/business-page-public";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await loadPublicPage((await params).slug);
  return { title: { absolute: data ? `Impressum · ${data.business.name}` : "Impressum" }, robots: { index: false } };
}

/**
 * Impressum des Betriebs (§ 5 DDG) aus den Angaben, die der Betrieb im Dashboard selbst einträgt.
 * Optionale Angaben (Register, USt-IdNr., Kammer, Berufsbezeichnung) erscheinen nur, wenn ausgefüllt.
 */
export default async function ImpressumPage({ params }: Props) {
  const data = await loadPublicPage((await params).slug);
  if (!data) notFound();
  const { page, business, settings } = data;
  const phone = settings.display_phone || business.phone;
  return (
    <article className="mx-auto max-w-3xl space-y-6 px-4 py-12 leading-relaxed sm:px-6 [&_h2]:text-lg [&_h2]:font-semibold">
      <h1 className="text-3xl font-semibold">Impressum</h1>
      <section>
        <h2>Angaben gemäß § 5 DDG</h2>
        <p>
          {page.legal_name}
          <br />
          {business.street}
          <br />
          {business.postal_code} {business.city}
        </p>
        {page.legal_representative && <p>Vertreten durch: {page.legal_representative}</p>}
      </section>
      <section>
        <h2>Kontakt</h2>
        <p>
          {phone && (
            <>
              Telefon: {phone}
              <br />
            </>
          )}
          E-Mail: {business.email}
        </p>
      </section>
      {page.register_entry && (
        <section>
          <h2>Registereintrag</h2>
          <p>{page.register_entry}</p>
        </section>
      )}
      {page.vat_id && (
        <section>
          <h2>Umsatzsteuer-Identifikationsnummer</h2>
          <p>gemäß § 27a Umsatzsteuergesetz: {page.vat_id}</p>
        </section>
      )}
      {(page.chamber || page.professional_title) && (
        <section>
          <h2>Berufsrechtliche Angaben</h2>
          {page.professional_title && <p>Berufsbezeichnung: {page.professional_title}</p>}
          {page.chamber && <p>Zuständige Kammer: {page.chamber}</p>}
          <p>Es gilt die Handwerksordnung (HwO), abrufbar unter www.gesetze-im-internet.de/hwo.</p>
        </section>
      )}
    </article>
  );
}
