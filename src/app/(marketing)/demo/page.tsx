import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, Inbox, MessageSquareText, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChatPreview } from "@/components/marketing/chat-preview";
import { PageHero, Section } from "@/components/marketing/sections";

export const metadata: Metadata = { title: "Demo", description: "So arbeitet HandwerkAI – vom Chat auf Ihrer Website bis zur Anfrage im Dashboard." };

const FLOW = [
  { icon: MessageSquareText, t: "1. Kunde schreibt auf Ihrer Website", d: "Nach kurzer Einwilligung stellt der Kunde seine Frage – rund um die Uhr." },
  { icon: Inbox, t: "2. Anfrage landet im Dashboard", d: "Mit Name, Kontakt, Anliegen und dem gesamten Gesprächsverlauf. Status „Neu“." },
  { icon: CalendarCheck, t: "3. Terminwunsch zur Freigabe", d: "Die KI bietet nur freie Zeiten an. Sie bestätigen – oder lassen automatisch bestätigen." },
  { icon: UserCheck, t: "4. Sie übernehmen, wann Sie wollen", d: "Mitlesen, selbst antworten, zurückgeben. Bei Notfällen und Beschwerden werden Sie sofort benachrichtigt." },
];

export default function DemoPage() {
  return (
    <>
      <PageHero eyebrow="Demo" title="So arbeitet Ihr digitaler Mitarbeiter.">
        Der beste Eindruck entsteht mit Ihren eigenen Daten: Registrieren Sie sich kostenlos und testen Sie den Assistenten direkt im Dashboard – mit Ihren Leistungen und Ihren Arbeitszeiten.
      </PageHero>
      <Section>
        <div className="grid items-start gap-12 lg:grid-cols-2">
          <ol className="space-y-5">
            {FLOW.map((f) => (
              <li key={f.t} className="flex gap-4">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-secondary">
                  <f.icon className="size-5 text-primary" />
                </div>
                <div>
                  <p className="font-semibold">{f.t}</p>
                  <p className="text-muted-foreground">{f.d}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="rounded-3xl bg-navy-950 p-6 sm:p-10">
            <ChatPreview />
            <p className="mt-4 text-center text-xs text-white/60">Beispielhafter Gesprächsverlauf zur Veranschaulichung.</p>
          </div>
        </div>
        <div className="mt-12 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href="/registrieren">Jetzt kostenlos testen</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/kontakt?betreff=demo">Persönliche Vorführung anfragen</Link>
          </Button>
        </div>
      </Section>
    </>
  );
}
