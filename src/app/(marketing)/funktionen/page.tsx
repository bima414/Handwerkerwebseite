import type { Metadata } from "next";
import { Bot, CalendarCheck, Code2, FileText, Hand, Inbox, LayoutDashboard, MessageCircle, Phone, ShieldCheck, Star, Users } from "lucide-react";
import { CtaBand, PageHero, Section } from "@/components/marketing/sections";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Funktionen", description: "Alle Funktionen von HandwerkAI: KI-Chat, Anfragenverwaltung, Terminassistent, Feedback, Angebote." };

const GROUPS: { icon: typeof Bot; title: string; status: "verfügbar" | "in Planung"; plan?: string; points: string[] }[] = [
  {
    icon: Bot,
    title: "KI-Mitarbeiter für Ihre Website",
    status: "verfügbar",
    plan: "ab Basic",
    points: ["Antwortet auf Basis Ihrer Leistungen, FAQ und Einsatzgebiet", "Eigener Name und eigene Begrüßung", "Erkennt Notfälle und Beschwerden und übergibt an Ihr Team", "Keine verbindlichen Preis- oder Terminzusagen ohne Freigabe"],
  },
  {
    icon: Code2,
    title: "Chatwidget",
    status: "verfügbar",
    plan: "ab Basic",
    points: ["Einbindung mit einer Zeile Code", "Einwilligungsabfrage vor dem Chat", "Optimiert für Smartphones", "Schutz vor Spam und Missbrauch"],
  },
  {
    icon: Inbox,
    title: "Kundenanfragen",
    status: "verfügbar",
    plan: "ab Basic",
    points: ["Status: Neu, In Bearbeitung, Rückruf erforderlich, Termin angefragt/bestätigt, Abgeschlossen, Abgelehnt", "Suche und Filter", "Notizen, Zuweisung und vollständiger Gesprächsverlauf"],
  },
  { icon: Users, title: "Kundenverwaltung", status: "verfügbar", plan: "ab Basic", points: ["Kundenkartei mit Anfragen-Historie", "Löschung auf Wunsch (DSGVO)", "Datenexport"] },
  { icon: Hand, title: "Menschliche Übernahme", status: "verfügbar", plan: "ab Basic", points: ["Laufende Chats live mitlesen", "Gespräch mit einem Klick übernehmen", "Zurück an die KI geben"] },
  {
    icon: CalendarCheck,
    title: "Terminassistent",
    status: "verfügbar",
    plan: "ab Pro",
    points: ["Freie Zeiten aus Arbeitszeiten, Urlaub, gesetzlichen Feiertagen je Bundesland", "Pufferzeiten und Mindestvorlauf", "Doppelbuchungen technisch ausgeschlossen", "Bestätigung durch Sie oder automatisch"],
  },
  { icon: Star, title: "Feedbackmanagement", status: "verfügbar", plan: "ab Pro", points: ["Bewertungslink nach Auftragsabschluss", "Benachrichtigung bei kritischer Bewertung", "Keine Filterung oder Manipulation von Bewertungen"] },
  { icon: FileText, title: "Angebote & Rechnungen", status: "verfügbar", plan: "Premium", points: ["Entwürfe mit Positionen, Netto/MwSt./Brutto", "Freigabe immer durch Sie – danach unveränderlich", "Druck/PDF über den Browser; keine E-Rechnung (XRechnung/ZUGFeRD)"] },
  { icon: LayoutDashboard, title: "Dashboard", status: "verfügbar", plan: "ab Basic", points: ["Neue Anfragen, offene Rückrufe, Termine und Bewertungen auf einen Blick", "Aktivitätsprotokoll"] },
  { icon: CalendarCheck, title: "Google-Kalender-Abgleich", status: "in Planung", points: ["Termine automatisch mit Google Kalender abgleichen"] },
  { icon: MessageCircle, title: "WhatsApp", status: "in Planung", points: ["Anfragen über WhatsApp Business beantworten"] },
  { icon: Phone, title: "Telefonassistent", status: "in Planung", points: ["Anrufe annehmen, wenn niemand rangehen kann"] },
];

export default function FunktionenPage() {
  return (
    <>
      <PageHero eyebrow="Funktionen" title="Alles, was Ihr Büro entlastet – und nichts, was Sie nicht kontrollieren.">
        Hier sehen Sie ehrlich, was heute verfügbar ist und was noch in Planung ist.
      </PageHero>
      <Section>
        <div className="grid gap-6 md:grid-cols-2">
          {GROUPS.map((g) => (
            <div key={g.title} className="rounded-2xl border p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex size-10 items-center justify-center rounded-xl bg-secondary">
                    <g.icon className="size-5 text-primary" />
                  </div>
                  <h2 className="text-lg font-semibold">{g.title}</h2>
                </div>
                <Badge variant={g.status === "verfügbar" ? "success" : "outline"}>{g.status === "verfügbar" ? g.plan : "In Planung"}</Badge>
              </div>
              <ul className="mt-4 space-y-1.5 text-sm text-muted-foreground">
                {g.points.map((p) => (
                  <li key={p} className="flex gap-2">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>
      <CtaBand />
    </>
  );
}
