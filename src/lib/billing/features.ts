/**
 * Tarif- und Feature-Logik (reine Funktionen, spiegelt private.has_feature in der Datenbank).
 */
export const FEATURES = {
  ai_chat: "KI-Chat",
  leads: "Kundenanfragen",
  customers: "Kundenverwaltung",
  dashboard: "Dashboard",
  widget: "Website-Chatwidget",
  appointments: "Terminassistent",
  phone_assistant: "KI-Telefonassistent",
  whatsapp: "WhatsApp-Assistent",
  feedback: "Feedbackmanagement",
  advanced_ai: "Erweiterte KI-Konfiguration",
  offers: "Angebote",
  invoices: "Rechnungen",
  integrations: "Individuelle Integrationen",
  priority_support: "Persönlicher Support",
} as const;

export type Feature = keyof typeof FEATURES;

/**
 * Funktionen, die vorerst nicht beworben und nicht im Menü gezeigt werden (Entscheidung 2026-12-11).
 * Angebote und Rechnungen bleiben im Code und unter ihrer Adresse erreichbar, bis klar ist,
 * ob sie ausgebaut (E-Rechnung) oder an bestehende Handwerkersoftware angebunden werden.
 */
export const HIDDEN_FEATURES: readonly Feature[] = ["offers", "invoices"];

export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "incomplete"
  | "incomplete_expired"
  | "unpaid"
  | "paused";

export type SubscriptionLike = {
  status: string;
  trial_ends_at: string | null;
  card_verified_at: string | null;
  stripe_subscription_id: string | null;
  plan: { features: string[] } | null;
};

type UsableInput = Pick<SubscriptionLike, "status" | "trial_ends_at" | "card_verified_at" | "stripe_subscription_id">;

/**
 * Wartet die Testphase noch auf eine hinterlegte Zahlungskarte?
 * Spiegelt private.has_feature: Testphase nur mit Karte (oder laufendem Stripe-Abo).
 */
export function needsCardForTrial(sub: UsableInput | null) {
  return Boolean(sub && sub.status === "trialing" && !sub.card_verified_at && !sub.stripe_subscription_id);
}

/** Darf das Abonnement aktuell genutzt werden? (past_due = Kulanzzeit bis Stripe final kündigt) */
export function isSubscriptionUsable(sub: UsableInput | null, now = new Date()) {
  if (!sub) return false;
  if (sub.status === "active" || sub.status === "past_due") return true;
  if (sub.status === "trialing") return !needsCardForTrial(sub) && Boolean(sub.trial_ends_at) && new Date(sub.trial_ends_at!) > now;
  return false;
}

export function hasFeature(sub: SubscriptionLike | null, feature: Feature, now = new Date()) {
  return isSubscriptionUsable(sub, now) && Boolean(sub?.plan?.features.includes(feature));
}

export function trialDaysLeft(sub: Pick<SubscriptionLike, "status" | "trial_ends_at"> | null, now = new Date()) {
  if (!sub || sub.status !== "trialing" || !sub.trial_ends_at) return null;
  const ms = new Date(sub.trial_ends_at).getTime() - now.getTime();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

export const SUBSCRIPTION_STATUS_LABEL: Record<string, string> = {
  trialing: "Testphase",
  active: "Aktiv",
  past_due: "Zahlung überfällig",
  canceled: "Gekündigt",
  incomplete: "Zahlung unvollständig",
  incomplete_expired: "Abgelaufen",
  unpaid: "Unbezahlt",
  paused: "Pausiert",
};
