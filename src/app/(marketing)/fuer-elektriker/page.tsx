import type { Metadata } from "next";
import { AlertTriangle, BatteryCharging, Cable, Check, Lightbulb, PlugZap, Sun } from "lucide-react";
import { CtaBand, PageHero, Section, SectionHeading } from "@/components/marketing/sections";

export const metadata: Metadata = { title: "Für Elektriker", description: "HandwerkAI für Elektrobetriebe: Wallbox-, PV- und Störungsanfragen strukturiert erfassen." };

const TOPICS = [
  { icon: BatteryCharging, t: "Wallbox & E-Mobilität", d: "Fragt Hausanschluss, Stellplatz, gewünschte Leistung und Förderwunsch ab – bevor Sie zurückrufen." },
  { icon: Sun, t: "Photovoltaik & Speicher", d: "Nimmt Dachfläche, Verbrauch und Zeitplan auf und vereinbart einen Beratungstermin." },
  { icon: PlugZap, t: "Störungen & Reparaturen", d: "Fragt Symptome ab, erkennt gefährliche Situationen und verweist dann sofort auf den Notruf." },
  { icon: Cable, t: "Elektroinstallation & Sanierung", d: "Erfasst Objekt, Umfang und Wunschtermin für Altbausanierung, Neubau oder Erweiterung." },
  { icon: Lightbulb, t: "Smart Home & Beleuchtung", d: "Beantwortet Fragen zu Ihrem Leistungsangebot und sammelt Projektdetails." },
  { icon: Check, t: "E-Check & Prüfungen", d: "Nimmt Prüfaufträge für Gewerbe und Vermieter mit Anzahl der Anlagen auf." },
];

export default function ElektrikerPage() {
  return (
    <>
      <PageHero eyebrow="Für Elektrobetriebe" title="Mehr Zeit im Verteiler. Weniger Zeit am Telefon.">
        HandwerkAI ist für die typischen Anfragen eines Elektrobetriebs vorbereitet – von der Wallbox bis zur Störung am Freitagabend.
      </PageHero>
      <Section>
        <SectionHeading title="Typische Anfragen – sauber vorsortiert" />
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {TOPICS.map((x) => (
            <div key={x.t} className="rounded-2xl border p-6">
              <x.icon className="size-6 text-accent-foreground" />
              <h3 className="mt-3 font-semibold">{x.t}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{x.d}</p>
            </div>
          ))}
        </div>
      </Section>
      <Section className="bg-muted">
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <SectionHeading eyebrow="Sicherheit" title="Bei Gefahr zählt jede Minute.">
            Begriffe wie Brandgeruch, Stromschlag, Rauch oder Funkenbildung erkennt HandwerkAI über feste Regeln – unabhängig von der KI. Der Kunde erhält sofort den Hinweis auf den Notruf 112 und Ihr Team eine dringende Benachrichtigung.
          </SectionHeading>
          <div className="rounded-2xl border border-destructive/20 bg-danger-soft p-6 text-sm">
            <p className="flex items-center gap-2 font-semibold text-destructive">
              <AlertTriangle className="size-5" /> Beispielantwort bei Gefahr
            </p>
            <p className="mt-3 text-foreground">
              „Bitte bringen Sie sich und andere zuerst in Sicherheit. Bei Gefahr für Leib und Leben, Brand oder Rauch rufen Sie sofort den Notruf 112. Wenn möglich und gefahrlos erreichbar: Schalten Sie die betroffene Sicherung bzw. den Hauptschalter aus und berühren Sie keine beschädigten Teile. …“
            </p>
          </div>
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
