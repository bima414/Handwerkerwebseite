import { describe, expect, it } from "vitest";
import { chatLink, GOOGLE_PROFILE_URL_RE, missingForPublish, pageContentSchema, safeLogoUrl, slugify, suggestSlug, telHref } from "@/lib/business-page";

const valid = {
  slug: "elektro-mueller",
  headline: "",
  about: "",
  legal_name: "Elektro Müller GmbH",
  legal_representative: "",
  register_entry: "",
  vat_id: "",
  chamber: "",
  professional_title: "",
  google_profile_url: "",
};

describe("slugify und suggestSlug", () => {
  it("wandelt Umlaute und Sonderzeichen um", () => {
    expect(slugify("Elektro Müller & Söhne GmbH")).toBe("elektro-mueller-soehne-gmbh");
    expect(slugify("  Straßenbau -- Groß  ")).toBe("strassenbau-gross");
  });
  it("hängt den Ort an, wenn er nicht schon im Namen steht", () => {
    expect(suggestSlug("Elektro Müller", "Rosenheim")).toBe("elektro-mueller-rosenheim");
    expect(suggestSlug("Elektro Rosenheim", "Rosenheim")).toBe("elektro-rosenheim");
    expect(suggestSlug("Elektro Müller", null)).toBe("elektro-mueller");
  });
  it("liefert immer eine gültige Adresse", () => {
    expect(suggestSlug("ÄÖ", null)).toMatch(/^betrieb-[a-z0-9]+$|^aeoe$/);
    expect(pageContentSchema.shape.slug.safeParse(suggestSlug("x", null)).success).toBe(true);
  });
});

describe("pageContentSchema", () => {
  it("akzeptiert gültige Eingaben und normalisiert", () => {
    const r = pageContentSchema.parse({ ...valid, slug: " Elektro-Mueller ", vat_id: "de 123 456 789", show_opening_hours: "on" });
    expect(r.slug).toBe("elektro-mueller");
    expect(r.vat_id).toBe("DE123456789");
    expect(r.show_opening_hours).toBe(true);
    expect(r.google_profile_url).toBeNull();
  });
  it("lehnt ungültige Adressen ab", () => {
    for (const slug of ["ab", "-abc", "abc-", "a--b", "Über", "a/b", "x".repeat(61)]) {
      expect(pageContentSchema.safeParse({ ...valid, slug }).success, slug).toBe(false);
    }
  });
  it("lehnt Links außerhalb von Google ab (keine offene Weiterleitung)", () => {
    for (const url of ["https://evil.example/maps", "http://maps.app.goo.gl/x", "https://google.com.evil.example/", "javascript:alert(1)"]) {
      expect(pageContentSchema.safeParse({ ...valid, google_profile_url: url }).success, url).toBe(false);
    }
    for (const url of ["https://maps.app.goo.gl/AbC123", "https://www.google.de/maps/place/x", "https://g.page/elektro-mueller"]) {
      expect(GOOGLE_PROFILE_URL_RE.test(url), url).toBe(true);
    }
  });
  it("prüft das Format der USt-IdNr.", () => {
    expect(pageContentSchema.safeParse({ ...valid, vat_id: "DE12345" }).success).toBe(false);
  });
});

describe("missingForPublish", () => {
  const business = { name: "X", email: "a@b.de", phone: "0123 456", street: "Weg 1", postal_code: "83022", city: "Rosenheim" };
  it("ist leer, wenn alle Pflichtangaben da sind", () => {
    expect(missingForPublish({ legal_name: "X GmbH" }, business)).toEqual([]);
  });
  it("nennt fehlende Angaben", () => {
    expect(missingForPublish({ legal_name: "" }, { ...business, email: null, street: " " })).toEqual([
      "Firmierung für das Impressum",
      "Straße und Hausnummer (Einstellungen)",
      "E-Mail (Einstellungen)",
    ]);
  });
});

describe("Hilfsfunktionen", () => {
  it("chatLink öffnet die Seite mit Chat", () => {
    expect(chatLink("https://app.example", "elektro-mueller")).toBe("https://app.example/betrieb/elektro-mueller#chat");
  });
  it("telHref entfernt Formatierung", () => {
    expect(telHref("+49 (0) 8031 / 123-45")).toBe("tel:+49803112345");
  });
  it("safeLogoUrl lässt nur https zu", () => {
    expect(safeLogoUrl("http://x.de/a.png")).toBeNull();
    expect(safeLogoUrl("https://x.de/a.png")).toBe("https://x.de/a.png");
  });
});
