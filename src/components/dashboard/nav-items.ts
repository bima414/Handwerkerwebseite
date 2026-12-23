import type { Feature } from "@/lib/billing/features";

export type NavItem = { href: string; label: string; icon: string; feature?: Feature };

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Übersicht", icon: "layout" },
  { href: "/dashboard/bericht", label: "Monatsbericht", icon: "chart" },
  { href: "/dashboard/ki-mitarbeiter", label: "KI-Mitarbeiter", icon: "bot" },
  { href: "/dashboard/anfragen", label: "Kundenanfragen", icon: "inbox" },
  { href: "/dashboard/kunden", label: "Kunden", icon: "users" },
  { href: "/dashboard/termine", label: "Termine", icon: "calendar", feature: "appointments" },
  { href: "/dashboard/nachrichten", label: "Nachrichten", icon: "messages" },
  { href: "/dashboard/postfach", label: "Postfach", icon: "mail", feature: "mailbox" },
  { href: "/dashboard/feedback", label: "Feedback", icon: "star", feature: "feedback" },
  { href: "/dashboard/angebote", label: "Angebote", icon: "file", feature: "offers" },
  { href: "/dashboard/rechnungen", label: "Rechnungen", icon: "receipt", feature: "invoices" },
  { href: "/dashboard/einstellungen", label: "Einstellungen", icon: "settings" },
  { href: "/dashboard/abonnement", label: "Abonnement", icon: "card" },
];

/** Vorführmodus: vier Bereiche, jeder beantwortet eine Frage des Betriebs. */
export const DEMO_NAV_ITEMS: NavItem[] = [
  { href: "/dashboard/anfragen", label: "Anfragen", icon: "inbox" },
  { href: "/dashboard/termine", label: "Termine", icon: "calendar" },
  { href: "/dashboard/handy", label: "Aufs Handy", icon: "phone" },
  { href: "/dashboard/bericht", label: "Monatsbericht", icon: "chart" },
];
