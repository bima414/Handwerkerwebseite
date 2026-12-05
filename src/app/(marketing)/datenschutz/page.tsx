import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";

export const metadata: Metadata = { title: "Datenschutzerklärung" };

export default function DatenschutzPage() {
  return (
    <LegalPage title="Datenschutzerklärung">
      <h2>1. Verantwortlicher</h2>
      <p>[Firmenname, Anschrift, E-Mail]. Datenschutzbeauftragte/r (falls benannt): [Kontakt].</p>

      <h2>2. Überblick</h2>
      <p>
        HandwerkAI ist eine Software für Handwerksbetriebe. Wir verarbeiten Daten (a) von Besucherinnen und Besuchern dieser Website, (b) von registrierten Betrieben und deren Nutzern und (c) als
        Auftragsverarbeiter im Auftrag der Betriebe – etwa Chatnachrichten von deren Kunden über das Chatwidget.
      </p>

      <h2>3. Website und Kontaktformular</h2>
      <ul>
        <li>Server-Logdaten (IP-Adresse, Zeitpunkt, abgerufene Seite) zur Sicherstellung des Betriebs; Rechtsgrundlage Art. 6 Abs. 1 lit. f DSGVO. [Speicherdauer beim Hoster ergänzen]</li>
        <li>Kontaktformular: Name, Betrieb, E-Mail, optional Telefon und Ihre Nachricht zur Bearbeitung der Anfrage; Rechtsgrundlage Art. 6 Abs. 1 lit. b bzw. f DSGVO.</li>
        <li>Zur Missbrauchsabwehr (Ratenbegrenzung) wird aus der IP-Adresse ein gesalzener Hashwert gebildet; die IP-Adresse selbst wird nicht gespeichert, der Hashwert nach spätestens zwei Tagen gelöscht.</li>
        <li>Schriftarten werden von unserem Server ausgeliefert; es erfolgt keine Verbindung zu Google Fonts.</li>
        <li>Es werden nur technisch notwendige Cookies (Anmeldesitzung) gesetzt. Es findet kein Tracking und keine Werbung statt.</li>
      </ul>

      <h2>4. Kundenkonto (Betriebe)</h2>
      <p>
        Bei der Registrierung verarbeiten wir Firmenname, Ansprechpartner, E-Mail, Telefon, Adresse, Branche und optional die Website sowie die im Dashboard eingegebenen Daten zur
        Vertragserfüllung (Art. 6 Abs. 1 lit. b DSGVO). Zahlungen werden über Stripe abgewickelt; wir speichern keine Kartendaten.
      </p>

      <h2>5. Chatwidget und KI-Verarbeitung (Auftragsverarbeitung)</h2>
      <ul>
        <li>Verantwortlich für Chats auf der Website eines Betriebs ist der jeweilige Betrieb; HandwerkAI handelt als Auftragsverarbeiter (Art. 28 DSGVO).</li>
        <li>Vor Beginn des Chats wird eine Einwilligung eingeholt; deren Zeitpunkt wird gespeichert.</li>
        <li>Nachrichten werden zur Beantwortung an einen KI-Anbieter übermittelt: [Anbieter, Sitz, Garantien für Drittlandübermittlung – ergänzen]. Die Inhalte werden nicht für das Training von Modellen verwendet, soweit der Anbieter dies vertraglich zusichert [prüfen].</li>
        <li>Chatverläufe werden nach der vom Betrieb festgelegten Frist (Standard 180 Tage) automatisch gelöscht.</li>
      </ul>

      <h2>6. Empfänger / Auftragsverarbeiter</h2>
      <ul>
        <li>Hosting: [z. B. Vercel Inc. – Region, AVV, SCC]</li>
        <li>Datenbank und Authentifizierung: [z. B. Supabase – EU-Region, AVV]</li>
        <li>Zahlungsabwicklung: Stripe Payments Europe Ltd. [prüfen]</li>
        <li>KI-Anbieter: [ergänzen]</li>
        <li>E-Mail-Versand: Scaleway SAS, Paris (Transactional Email, Rechenzentrum Paris) [AVV prüfen]</li>
      </ul>

      <h2>7. Speicherdauer</h2>
      <p>Wir speichern Daten nur so lange, wie es für die genannten Zwecke erforderlich ist oder gesetzliche Aufbewahrungspflichten bestehen. [Konkretisieren]</p>

      <h2>8. Ihre Rechte</h2>
      <p>
        Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch sowie das Recht, eine erteilte Einwilligung jederzeit für die
        Zukunft zu widerrufen. Sie können sich bei einer Datenschutz-Aufsichtsbehörde beschweren. [Zuständige Behörde ergänzen]
      </p>

      <p className="text-sm text-muted-foreground">Stand: [Datum]</p>
    </LegalPage>
  );
}
