import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadPublicPage } from "@/lib/business-page-public";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await loadPublicPage((await params).slug);
  return { title: { absolute: data ? `Datenschutz · ${data.business.name}` : "Datenschutz" }, robots: { index: false } };
}

/**
 * Datenschutzhinweise für die Betriebsseite und den Chat darauf.
 * VOR DEM LIVEGANG ANWALTLICH PRÜFEN LASSEN (gleiche Prüfung wie /datenschutz der Plattform).
 * Der Betrieb bestätigt beim Veröffentlichen, dass er die Texte geprüft hat und dafür verantwortlich ist.
 */
export default async function DatenschutzPage({ params }: Props) {
  const data = await loadPublicPage((await params).slug);
  if (!data) notFound();
  const { page, business, settings, chatAvailable } = data;
  return (
    <article className="mx-auto max-w-3xl space-y-6 px-4 py-12 leading-relaxed sm:px-6 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1">
      <h1 className="text-3xl font-semibold">Datenschutzhinweise</h1>
      <section>
        <h2>Verantwortlich</h2>
        <p>
          {page.legal_name}, {business.street}, {business.postal_code} {business.city}, E-Mail: {business.email}
        </p>
      </section>
      <section>
        <h2>Technischer Betrieb dieser Seite</h2>
        <p>
          Diese Seite und das Chatfenster werden von HandwerkAI in unserem Auftrag technisch bereitgestellt (Auftragsverarbeitung nach Art. 28 DSGVO). Welche Dienstleister HandwerkAI
          dafür einsetzt, steht in der <Link href="/datenschutz" className="underline">Datenschutzerklärung von HandwerkAI</Link>.
        </p>
      </section>
      <section>
        <h2>Aufruf der Seite</h2>
        <ul>
          <li>Beim Aufruf werden technisch notwendige Daten verarbeitet (IP-Adresse, Zeitpunkt, abgerufene Seite), um die Seite auszuliefern und vor Missbrauch zu schützen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO.</li>
          <li>Es werden keine Cookies zu Werbe- oder Analysezwecken gesetzt und kein Tracking eingesetzt.</li>
          <li>Schriftarten werden vom eigenen Server geladen, es besteht keine Verbindung zu Google Fonts.</li>
        </ul>
      </section>
      {chatAvailable && (
        <section>
          <h2>Chat und Anfragen</h2>
          <ul>
            <li>Wenn Sie den Chat nutzen, verarbeiten wir Ihre Nachrichten und die Kontaktdaten, die Sie angeben (Name, Telefon, E-Mail, Ort, Anliegen), um Ihre Anfrage zu beantworten und einen Termin abzustimmen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, für den Beginn des Chats Ihre Einwilligung nach Art. 6 Abs. 1 lit. a DSGVO.</li>
            <li>Antworten im Chat erstellt ein KI-Assistent. Dazu werden Ihre Nachrichten an einen KI-Dienstleister übermittelt, der sie nur zur Erstellung der Antwort verarbeitet.</li>
            <li>Chatverläufe ohne neue Nachricht werden nach {settings.data_retention_days} Tagen automatisch gelöscht. Daraus entstandene Anfragen bewahren wir auf, solange wir sie für den Auftrag und gesetzliche Pflichten brauchen.</li>
            <li>Sie können Ihre Einwilligung jederzeit für die Zukunft widerrufen, eine kurze Nachricht an die oben genannte E-Mail-Adresse genügt.</li>
          </ul>
        </section>
      )}
      {page.google_profile_url && (
        <section>
          <h2>Link zu Google</h2>
          <p>Der Link „Bewertungen auf Google ansehen“ führt zu Google. Erst wenn Sie ihn anklicken, gelten dort die Datenschutzbestimmungen von Google.</p>
        </section>
      )}
      <section>
        <h2>Ihre Rechte</h2>
        <p>
          Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch. Sie können sich bei einer
          Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel bei der Behörde Ihres Bundeslandes.
        </p>
      </section>
    </article>
  );
}
