import Link from "next/link";
import { BellRing, Bot, CalendarCheck, Clock, Hand, Inbox, Lock, MessageSquareText, PhoneOff, ShieldCheck, Star, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChatPreview } from "@/components/marketing/chat-preview";
import { CtaBand, Section, SectionHeading } from "@/components/marketing/sections";

const PROBLEMS = [
  { icon: PhoneOff, title: "Auf der Baustelle nicht erreichbar", text: "Wer gerade im Verteiler steht, kann nicht ans Telefon. Der Kunde sucht auf Ihrer Website nach Antworten, findet dort niemanden und fragt beim Nächsten an." },
  { icon: Clock, title: "Anfragen kommen abends", text: "Viele Kunden melden sich nach Feierabend. Bis zum nächsten Morgen ist die Anfrage oft kalt." },
  { icon: Inbox, title: "Zettelwirtschaft im Büro", text: "Rückrufbitten, Terminwünsche und Rückfragen verteilen sich auf Notizblock, Mailbox und WhatsApp." },
];

const FEATURES = [
  { icon: MessageSquareText, title: "Beantwortet Fragen", text: "Auf Basis Ihrer Leistungen, Ihres Einsatzgebiets und Ihrer FAQ – nicht aus dem Internet." },
  { icon: Inbox, title: "Erfasst Anfragen", text: "Name, Kontakt, Anliegen und Dringlichkeit landen strukturiert in Ihrem Dashboard." },
  { icon: CalendarCheck, title: "Nimmt Terminwünsche auf", text: "Schlägt nur freie Zeiten vor – mit Arbeitszeiten, Urlaub, Feiertagen und Pufferzeiten." },
  { icon: BellRing, title: "Meldet Dringendes", text: "Notfälle und Beschwerden gehen sofort an Ihr Team – die KI verweist bei Gefahr auf den Notruf." },
  { icon: Hand, title: "Sie übernehmen jederzeit", text: "Ein Klick, und Sie schreiben selbst weiter. Die KI pausiert in diesem Gespräch." },
  { icon: Star, title: "Holt Feedback ein", text: "Nach dem Auftrag eine Bewertungsanfrage – ehrlich, ohne Filter und ohne Manipulation." },
];

const STEPS = [
  { n: "1", title: "Registrieren", text: "Betriebsdaten eingeben. 14 Tage kostenlos, keine Abbuchung in der Testphase." },
  { n: "2", title: "KI-Mitarbeiter einrichten", text: "Leistungen, Einsatzgebiet, Arbeitszeiten und häufige Fragen hinterlegen." },
  { n: "3", title: "Auf der Website einbinden", text: "Eine Zeile Code – oder Ihr Webdesigner erledigt das in wenigen Minuten." },
];

const FAQ = [
  { q: "Nennt die KI meinen Kunden Preise?", a: "Nur Preisangaben, die Sie selbst hinterlegt haben – und immer als unverbindliche Orientierung. Ist nichts hinterlegt, sagt die KI das offen und bietet einen Rückruf oder Vor-Ort-Termin an." },
  { q: "Was passiert bei einem Notfall?", a: "Erkennt der Assistent eine mögliche Gefahr (z. B. Brandgeruch, Stromschlag), verweist er sofort auf den Notruf 112 und markiert das Gespräch als dringend für Ihr Team." },
  { q: "Wo werden die Daten gespeichert?", a: "Die Anwendung ist für den Betrieb in EU-Rechenzentren ausgelegt. Chatverläufe werden nach einer von Ihnen festgelegten Frist automatisch gelöscht." },
  { q: "Brauche ich eine eigene Website?", a: "Für das Chatfenster ja. Funktionen für WhatsApp und Telefon sind in Planung, aber noch nicht verfügbar." },
  { q: "Kann ich jederzeit kündigen?", a: "Ja, monatlich zum Ende des Abrechnungszeitraums – direkt im Kundenportal." },
];

export default function HomePage() {
  return (
    <>
      <section className="relative overflow-hidden bg-navy-950 px-4 pt-16 pb-20 text-white sm:px-6 sm:pt-24 sm:pb-28">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(245,165,36,0.18),transparent_55%)]" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium">
              <Zap className="size-3.5 text-highlight" /> Für Elektrobetriebe entwickelt
            </p>
            <h1 className="text-4xl leading-tight font-semibold text-white sm:text-6xl">
              Ihr digitaler Mitarbeiter. <span className="text-highlight">Rund um die Uhr</span> für Ihren Handwerksbetrieb.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-white/75">
              HandwerkAI beantwortet Kundenanfragen auf Ihrer Website, nimmt Terminwünsche auf und sortiert alles übersichtlich für Ihr Team – auch abends und am Wochenende.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="bg-highlight text-navy-950 hover:bg-highlight/90">
                <Link href="/registrieren">Jetzt kostenlos testen</Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white">
                <Link href="/demo">Demo ansehen</Link>
              </Button>
              <Button asChild size="lg" variant="ghost" className="text-white hover:bg-white/10 hover:text-white">
                <Link href="/funktionen">Funktionen entdecken</Link>
              </Button>
            </div>
            <p className="mt-4 text-sm text-white/60">14 Tage kostenlos · keine Abbuchung in der Testphase · monatlich kündbar</p>
          </div>
          <ChatPreview />
        </div>
      </section>

      <Section>
        <SectionHeading eyebrow="Kennen Sie das?" title="Gute Aufträge gehen verloren, weil niemand Zeit hat, ranzugehen." />
        <div className="grid gap-6 md:grid-cols-3">
          {PROBLEMS.map((p) => (
            <div key={p.title} className="rounded-2xl border p-6">
              <p.icon className="size-6 text-accent-foreground" />
              <h3 className="mt-4 text-lg font-semibold">{p.title}</h3>
              <p className="mt-2 text-muted-foreground">{p.text}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section className="bg-muted">
        <SectionHeading eyebrow="Was HandwerkAI übernimmt" title="Ein Kollege, der nie Feierabend hat – und weiß, wo seine Grenzen sind.">
          Ihr KI-Mitarbeiter arbeitet mit Ihren Angaben und gibt ab, wenn ein Mensch gefragt ist.
        </SectionHeading>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl bg-background p-6 shadow-sm">
              <div className="flex size-11 items-center justify-center rounded-xl bg-secondary">
                <f.icon className="size-5 text-primary" />
              </div>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-8">
          <Button asChild variant="outline">
            <Link href="/funktionen">Alle Funktionen</Link>
          </Button>
        </div>
      </Section>

      <Section>
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading eyebrow="Sicherheit zuerst" title="Keine erfundenen Preise. Keine falschen Zusagen." />
            <ul className="space-y-4">
              {[
                { icon: ShieldCheck, t: "Antwortet nur mit Ihren Informationen", d: "Was nicht hinterlegt ist, wird nicht behauptet – stattdessen bietet die KI einen Rückruf an." },
                { icon: Bot, t: "Feste Regeln zusätzlich zur KI", d: "Notfälle, Beschwerden und verbindliche Zusagen werden durch feste Prüfungen abgefangen – unabhängig vom Sprachmodell." },
                { icon: Lock, t: "Datenschutz eingebaut", d: "Einwilligung vor dem Chat, strikte Trennung der Betriebe, automatische Löschfristen, Datenexport auf Knopfdruck." },
              ].map((x) => (
                <li key={x.t} className="flex gap-4">
                  <x.icon className="mt-0.5 size-6 shrink-0 text-success" />
                  <div>
                    <p className="font-medium">{x.t}</p>
                    <p className="text-sm text-muted-foreground">{x.d}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <SectionHeading eyebrow="So einfach geht’s" title="In drei Schritten startklar" />
            <ol className="space-y-4">
              {STEPS.map((s) => (
                <li key={s.n} className="flex gap-4 rounded-2xl border p-5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground">{s.n}</span>
                  <div>
                    <p className="font-medium">{s.title}</p>
                    <p className="text-sm text-muted-foreground">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </Section>

      <Section className="bg-muted">
        <SectionHeading eyebrow="Häufige Fragen" title="Gut zu wissen" center />
        <div className="mx-auto max-w-3xl divide-y rounded-2xl border bg-background">
          {FAQ.map((f) => (
            <details key={f.q} className="group p-5">
              <summary className="cursor-pointer list-none font-medium [&::-webkit-details-marker]:hidden">
                <span className="flex items-center justify-between gap-4">
                  {f.q}
                  <span className="text-muted-foreground transition-transform group-open:rotate-45">+</span>
                </span>
              </summary>
              <p className="mt-3 text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </Section>

      <CtaBand />
    </>
  );
}
