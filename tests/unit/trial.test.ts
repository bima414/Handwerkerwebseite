import { describe, expect, it } from "vitest";
import { isSubscriptionUsable, needsCardForTrial } from "@/lib/billing/features";

const future = new Date(Date.now() + 5 * 86400_000).toISOString();
const base = { status: "trialing", trial_ends_at: future, card_verified_at: null, stripe_subscription_id: null };

describe("Testphase nur mit Karte", () => {
  it("ohne Karte wartet die Testphase und ist nicht nutzbar", () => {
    expect(needsCardForTrial(base)).toBe(true);
    expect(isSubscriptionUsable(base)).toBe(false);
  });
  it("mit bestätigter Karte oder Stripe-Abo nutzbar", () => {
    expect(isSubscriptionUsable({ ...base, card_verified_at: new Date().toISOString() })).toBe(true);
    expect(isSubscriptionUsable({ ...base, stripe_subscription_id: "sub_1" })).toBe(true);
  });
  it("Testphase ohne Enddatum gilt nicht als unbegrenzt", () => {
    expect(isSubscriptionUsable({ ...base, card_verified_at: new Date().toISOString(), trial_ends_at: null })).toBe(false);
  });
  it("bezahlte Abos brauchen keine gesonderte Kartenprüfung", () => {
    expect(needsCardForTrial({ ...base, status: "active" })).toBe(false);
    expect(isSubscriptionUsable({ ...base, status: "active" })).toBe(true);
  });
});
