import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";

export const metadata: Metadata = { title: "Impressum", robots: { index: false } };

export default function ImpressumPage() {
  return (
    <LegalPage title="Impressum">
      <h2>Angaben gemäß § 5 DDG</h2>
      <p>
        [Firmenname, Rechtsform]
        <br />
        [Straße Hausnummer]
        <br />
        [PLZ Ort]
      </p>
      <p>
        Vertreten durch: [Geschäftsführung]
        <br />
        Registergericht: [Amtsgericht] · Registernummer: [HRB …]
      </p>
      <h2>Kontakt</h2>
      <p>
        Telefon: [Telefonnummer]
        <br />
        E-Mail: [E-Mail-Adresse]
      </p>
      <h2>Umsatzsteuer-ID</h2>
      <p>Umsatzsteuer-Identifikationsnummer gemäß § 27a UStG: [DE…]</p>
      <h2>Verantwortlich für den Inhalt</h2>
      <p>[Name, Anschrift]</p>
      <h2>Verbraucherstreitbeilegung</h2>
      <p>[Angabe zur Teilnahme an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle – anwaltlich prüfen.]</p>
    </LegalPage>
  );
}
