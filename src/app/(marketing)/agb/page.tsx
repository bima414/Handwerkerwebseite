import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";

export const metadata: Metadata = { title: "AGB" };

export default function AgbPage() {
  return (
    <LegalPage title="Allgemeine Geschäftsbedingungen">
      <h2>§ 1 Geltungsbereich</h2>
      <p>
        Diese AGB gelten für die Nutzung der Software HandwerkAI durch Unternehmer im Sinne des § 14 BGB. Das Angebot richtet sich nicht an Verbraucher. Anbieter ist [Firmenname, Anschrift].
      </p>
      <h2>§ 2 Leistungen</h2>
      <p>
        HandwerkAI stellt eine webbasierte Software bereit, u. a. einen KI-gestützten Chatassistenten, Anfragen- und Kundenverwaltung sowie je nach Tarif Terminplanung, Feedback- und
        Angebotsfunktionen. Der Umfang ergibt sich aus der jeweils aktuellen Tarifbeschreibung.
      </p>
      <h2>§ 3 KI-generierte Inhalte</h2>
      <p>
        Antworten des KI-Assistenten werden automatisiert erzeugt und können fehlerhaft sein. Verbindliche Zusagen (Preise, Termine, Leistungsumfang) entstehen erst durch Bestätigung des Kunden
        (Betriebs). Angebots- und Rechnungsentwürfe sind Arbeitshilfen; die Prüfung auf inhaltliche, steuerliche und rechtliche Richtigkeit obliegt dem Kunden.
      </p>
      <h2>§ 4 Testphase, Vertragslaufzeit, Kündigung</h2>
      <p>
        Die Testphase beträgt 14 Tage und endet automatisch ohne Kosten. Kostenpflichtige Tarife laufen monatlich und sind zum Ende des jeweiligen Abrechnungszeitraums kündbar. [Prüfen/ergänzen]
      </p>
      <h2>§ 5 Preise und Zahlung</h2>
      <p>Es gelten die Preise zum Zeitpunkt der Buchung zzgl. gesetzlicher Umsatzsteuer. Die Zahlung erfolgt über Stripe. [Ergänzen: Verzug, Sperrung bei Nichtzahlung]</p>
      <h2>§ 6 Pflichten des Kunden</h2>
      <ul>
        <li>Wahrheitsgemäße Hinterlegung von Leistungen, Preisinformationen und Betriebsdaten.</li>
        <li>Einbindung einer eigenen Datenschutzerklärung auf der Website, auf der das Chatwidget eingesetzt wird.</li>
        <li>Keine rechtswidrige Nutzung, kein Versuch, Schutzmechanismen zu umgehen.</li>
      </ul>
      <h2>§ 7 Datenschutz und Auftragsverarbeitung</h2>
      <p>Soweit HandwerkAI personenbezogene Daten im Auftrag verarbeitet, schließen die Parteien einen Auftragsverarbeitungsvertrag. [AVV verlinken]</p>
      <h2>§ 8 Verfügbarkeit, Haftung</h2>
      <p>[Verfügbarkeitszusage, Haftungsbeschränkungen – anwaltlich formulieren lassen.]</p>
      <h2>§ 9 Schlussbestimmungen</h2>
      <p>Es gilt deutsches Recht. Gerichtsstand ist [Ort], soweit gesetzlich zulässig.</p>
      <p className="text-sm text-muted-foreground">Stand: [Datum]</p>
    </LegalPage>
  );
}
