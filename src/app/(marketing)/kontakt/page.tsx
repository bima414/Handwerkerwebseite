import type { Metadata } from "next";
import { PageHero, Section } from "@/components/marketing/sections";
import { ContactForm } from "./contact-form";

export const metadata: Metadata = { title: "Kontakt", description: "Fragen zu HandwerkAI, Demo-Termin oder individuelles Premium-Angebot anfragen." };

export default async function KontaktPage({ searchParams }: { searchParams: Promise<{ betreff?: string }> }) {
  const { betreff } = await searchParams;
  return (
    <>
      <PageHero eyebrow="Kontakt" title="Sprechen Sie mit uns.">
        Fragen zum Produkt, Wunsch nach einer persönlichen Vorführung oder ein individuelles Angebot für Premium – schreiben Sie uns.
      </PageHero>
      <Section>
        <div className="mx-auto max-w-2xl">
          <ContactForm topic={betreff} />
        </div>
      </Section>
    </>
  );
}
