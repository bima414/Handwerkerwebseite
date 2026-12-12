import { describe, expect, it } from "vitest";
import { canEmailFeedbackRequest, euroInputToCents, feedbackMailto, googleReviewUrlSchema } from "@/lib/reviews";

describe("Google-Bewertungslink", () => {
  it("akzeptiert Links aus dem Google-Unternehmensprofil", () => {
    for (const url of [
      "https://g.page/r/CabcDEF123/review",
      "https://search.google.com/local/writereview?placeid=ChIJ123",
      "https://maps.app.goo.gl/AbC123",
      "https://www.google.de/maps/place/Elektro",
    ]) {
      expect(googleReviewUrlSchema.parse(url)).toBe(url);
    }
  });
  it("lehnt fremde Domains, http und Tricks mit Subdomains ab", () => {
    for (const url of ["http://g.page/r/x/review", "https://evil.example/review", "https://g.page.evil.example/x", "https://google.evil.example/x", "https://google.ev.il/x", "javascript:alert(1)"]) {
      expect(googleReviewUrlSchema.safeParse(url).success, url).toBe(false);
    }
  });
  it("leer bedeutet: kein Link hinterlegt", () => {
    expect(googleReviewUrlSchema.parse("")).toBeNull();
    expect(googleReviewUrlSchema.parse(undefined)).toBeNull();
  });
});

describe("Bewertungsanfrage per E-Mail", () => {
  it("nur mit E-Mail-Adresse und dokumentierter Einwilligung", () => {
    expect(canEmailFeedbackRequest({ email: "k@example.test", feedback_consent_at: "2026-12-01T10:00:00Z" })).toBe(true);
    expect(canEmailFeedbackRequest({ email: "k@example.test", feedback_consent_at: null })).toBe(false);
    expect(canEmailFeedbackRequest({ email: null, feedback_consent_at: "2026-12-01T10:00:00Z" })).toBe(false);
    expect(canEmailFeedbackRequest(null)).toBe(false);
  });
  it("die E-Mail enthält Link und Widerspruchshinweis, aber keinen Anreiz und keine Vorfilterung", () => {
    const href = feedbackMailto({ to: "k@example.test", businessName: "Elektro Muster", link: "https://app.example/feedback/abc" });
    const body = decodeURIComponent(href.split("body=")[1]);
    expect(href.startsWith("mailto:k%40example.test?")).toBe(true);
    expect(body).toContain("https://app.example/feedback/abc");
    expect(body).toContain("widersprechen");
    expect(body).not.toMatch(/gutschein|rabatt|5 sterne|zufrieden\?/i);
  });
});

describe("Auftragswert", () => {
  it("versteht deutsche Schreibweise", () => {
    expect(euroInputToCents.parse("1.290,50")).toBe(129050);
    expect(euroInputToCents.parse("1290.50")).toBe(129050);
    expect(euroInputToCents.parse("850")).toBe(85000);
    expect(euroInputToCents.parse("12.000")).toBe(1200000);
    expect(euroInputToCents.parse("")).toBeNull();
  });
  it("lehnt Unsinn und negative Beträge ab", () => {
    expect(euroInputToCents.safeParse("abc").success).toBe(false);
    expect(euroInputToCents.safeParse("-5").success).toBe(false);
  });
});
