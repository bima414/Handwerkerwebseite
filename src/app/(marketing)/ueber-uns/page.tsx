import type { Metadata } from "next";
import { CtaBand, PageHero, Section, SectionHeading } from "@/components/marketing/sections";

export const metadata: Metadata = { title: "Über uns" };

const PRINCIPLES = [
  { t: "Ehrlich statt beeindruckend", d: "Unsere KI sagt lieber „Das klärt der Meister persönlich“ als etwas Falsches. Keine erfundenen Preise, keine erfundenen Termine." },
  { t: "Der Mensch entscheidet", d: "Angebote, Rechnungen und verbindliche Zusagen gibt immer ein Mensch frei. Die KI bereitet vor, Sie entscheiden." },
  { t: "Datenschutz von Anfang an", d: "Strikte Trennung der Betriebe, Einwilligung vor dem Chat, Löschfristen und Datenexport sind fester Bestandteil – nicht nachträglich angeflanscht." },
  { t: "Gemacht für den Alltag im Handwerk", d: "Bedienbar auf dem Smartphone zwischen zwei Baustellen, verständlich ohne IT-Abteilung." },
];

export default function UeberUnsPage() {
  return (
    <>
      <PageHero eyebrow="Über uns" title="Wir bauen Software, die im Handwerk wirklich hilft.">
        Handwerksbetriebe haben volle Auftragsbücher und zu wenig Zeit fürs Büro. HandwerkAI soll genau dort entlasten – ohne Versprechen, die eine KI nicht halten kann.
      </PageHero>
      <Section>
        <SectionHeading title="Woran wir uns halten" />
        <div className="grid gap-6 md:grid-cols-2">
          {PRINCIPLES.map((p) => (
            <div key={p.t} className="rounded-2xl border p-6">
              <h3 className="font-semibold">{p.t}</h3>
              <p className="mt-2 text-muted-foreground">{p.d}</p>
            </div>
          ))}
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
