/**
 * Testphase gegen Mehrfachanmeldungen: Pflicht-Webseite, Kartenprüfung, Sperrliste je Karte und Domain,
 * Hinweise auf Doppelanmeldungen. Prüft auch, dass Betriebe nichts davon selbst auslösen oder einsehen.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { adminClient, anonClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";

const tenants: TestTenant[] = [];
async function tenant(label: string, website?: string) {
  const t = await createTenant(label, { trial: false, website });
  tenants.push(t);
  return t;
}
const card = () => `card-${randomUUID()}`;
const sub = async (t: TestTenant) => (await adminClient().from("subscriptions").select("*").eq("business_id", t.businessId).single()).data!;

afterAll(async () => {
  for (const t of tenants) await deleteTenant(t);
});

describe("Pflichtangabe Webseite", () => {
  it("Registrierung ohne Webseite schlägt fehl", async () => {
    const t = await tenant("site-ok");
    const { error } = await t.client.rpc("create_business", {
      p_name: "Ohne Webseite", p_contact_name: "X", p_industry: "elektro", p_phone: "0301", p_email: "x@example.test",
      p_street: "Weg 1", p_postal_code: "10115", p_city: "Berlin",
    });
    expect(error).not.toBeNull();
  });

  it("Domain wird normalisiert und ist für den Betrieb nicht änderbar", async () => {
    const t = await tenant("site-norm", `https://WWW.Elektro-Norm-${randomUUID().slice(0, 6)}.de/kontakt?x=1`);
    const { data } = await adminClient().from("businesses").select("website_domain").eq("id", t.businessId).single();
    expect(data!.website_domain).toMatch(/^elektro-norm-[0-9a-f]{6}\.de$/);
    const { error } = await t.client.from("businesses").update({ website: "https://andere-domain.de" } as never).eq("id", t.businessId);
    expect(error).not.toBeNull();
  });
});

describe("Testphase nur mit Karte, je Karte und Domain einmal", () => {
  let first: TestTenant;
  let firstCard: string;
  beforeAll(async () => {
    first = await tenant("trial-first");
    firstCard = card();
  });

  it("ohne Karte sind Tariffunktionen gesperrt", async () => {
    const { error } = await first.client.from("feedback").insert({ business_id: first.businessId, token_hash: `h-${randomUUID()}` });
    expect(error).not.toBeNull();
  });

  it("Betriebe können die Testphase nicht selbst starten", async () => {
    const { error } = await first.client.rpc("start_trial", { p_business_id: first.businessId, p_card_hash: firstCard });
    expect(error).not.toBeNull();
    const anon = await anonClient().rpc("start_trial", { p_business_id: first.businessId, p_card_hash: firstCard });
    expect(anon.error).not.toBeNull();
    expect((await sub(first)).card_verified_at).toBeNull();
  });

  it("mit Karte startet die Testphase (14 Tage)", async () => {
    const { data } = await adminClient().rpc("start_trial", { p_business_id: first.businessId, p_card_hash: firstCard });
    expect(data).toBe("started");
    const s = await sub(first);
    expect(s.card_verified_at).not.toBeNull();
    expect((new Date(s.trial_ends_at!).getTime() - Date.now()) / 86400_000).toBeGreaterThan(13.9);
    const { error } = await first.client.from("feedback").insert({ business_id: first.businessId, token_hash: `h-${randomUUID()}` });
    expect(error).toBeNull();
    const again = await adminClient().rpc("start_trial", { p_business_id: first.businessId, p_card_hash: card() });
    expect(again.data).toBe("already");
  });

  it("dieselbe Karte bei neuer E-Mail-Adresse bekommt keine zweite Testphase", async () => {
    const second = await tenant("trial-same-card");
    const { data } = await adminClient().rpc("start_trial", { p_business_id: second.businessId, p_card_hash: firstCard });
    expect(data).toBe("denied_card");
    const s = await sub(second);
    expect(s.trial_denied_reason).toBe("card");
    expect(new Date(s.trial_ends_at!).getTime()).toBeLessThanOrEqual(Date.now());
    const { error } = await second.client.from("feedback").insert({ business_id: second.businessId, token_hash: `h-${randomUUID()}` });
    expect(error).not.toBeNull();
  });

  it("dieselbe Webseite mit neuer Karte bekommt keine zweite Testphase", async () => {
    const { data: b } = await adminClient().from("businesses").select("website").eq("id", first.businessId).single();
    const third = await tenant("trial-same-site", b!.website!.replace("https://", "https://www."));
    const { data } = await adminClient().rpc("start_trial", { p_business_id: third.businessId, p_card_hash: card() });
    expect(data).toBe("denied_domain");
  });

  it("Löschen und Neuanmelden gibt keine neue Testphase", async () => {
    const t = await createTenant("trial-delete", { trial: false });
    const c = card();
    await adminClient().rpc("start_trial", { p_business_id: t.businessId, p_card_hash: c });
    await deleteTenant(t);
    const again = await tenant("trial-after-delete");
    const { data } = await adminClient().rpc("start_trial", { p_business_id: again.businessId, p_card_hash: c });
    expect(data).toBe("denied_card");
  });
});

describe("Hinweise auf Doppelanmeldungen", () => {
  it("erkennt gleiche Telefonnummer trotz anderer Schreibweise, nur für den Plattformbetreiber", async () => {
    const a = await tenant("dupe-a");
    const b = await tenant("dupe-b");
    const phone = `0151 ${Math.floor(Math.random() * 1e7)}`;
    await adminClient().from("businesses").update({ phone }).eq("id", a.businessId);
    await adminClient().from("businesses").update({ phone: phone.replace(/^0/, "+49 ").replace(" ", "-") }).eq("id", b.businessId);
    const { data } = await adminClient().rpc("business_duplicates", { p_business_id: b.businessId });
    const hit = data!.find((d) => d.id === a.businessId);
    expect(hit?.reasons).toContain("Gleiche Telefonnummer");
    const { error } = await b.client.rpc("business_duplicates", { p_business_id: b.businessId });
    expect(error).not.toBeNull();
  });
});
