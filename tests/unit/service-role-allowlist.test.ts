/**
 * Der Service-Role-Client umgeht Row Level Security. Er darf nur in diesen Dateien verwendet werden;
 * jede neue Verwendung muss hier bewusst eingetragen und begründet werden (Review-Pflicht).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SRC = path.join(ROOT, "src");

const ALLOWED: Record<string, string> = {
  "src/lib/supabase/service.ts": "Definition des Clients",
  "src/lib/security.ts": "Rate Limit (rate_limit_hit nur für service_role)",
  "src/lib/audit.ts": "System- und Fehlerprotokoll",
  "src/lib/auth/recovery-codes.ts": "MFA-Wiederherstellungscodes (nur Service-Role) und Entfernen von Faktoren",
  "src/lib/widget/service.ts": "Öffentliches Widget, nur über die Datenbankfunktionen widget_* (siehe Test unten)",
  "src/lib/channels/service.ts": "Telefon und WhatsApp, nur über die Datenbankfunktionen widget_* und channel_* (siehe Test unten)",
  "src/app/feedback/[token]/page.tsx": "Öffentlicher Feedback-Link, Zugriff über Token-Hash",
  "src/app/feedback/[token]/actions.ts": "Öffentlicher Feedback-Link, Zugriff über Token-Hash",
  "src/app/api/stripe/webhook/route.ts": "Signierte Stripe-Events",
  "src/lib/billing/sync.ts": "Abo-Abgleich aus Stripe-Events",
  "src/lib/billing/stripe.ts": "Tarif- und Preis-Zuordnung",
  "src/app/dashboard/abonnement/actions.ts": "Stripe-Kunden-ID für den eigenen Betrieb speichern",
  "src/app/testphase-starten/actions.ts": "Stripe-Kunden-ID für den eigenen Betrieb speichern (Karte für die Testphase)",
  "src/app/dashboard/ki-mitarbeiter/actions.ts": "ai_usage-Protokoll für den eigenen Betrieb",
  "src/app/dashboard/vorfuehrung/actions.ts": "Vorführmodus: demo_mode und Beispieldaten, nur eigener Betrieb mit is_demo",
  "src/app/api/cron/cleanup/route.ts": "Cron, geschützt per CRON_SECRET",
  "src/lib/email/outbox.ts": "E-Mail-Warteschlange email_outbox (nur Service-Role, für Nutzer unsichtbar) und automatische Bewertungsbitten",
  "src/lib/push/send.ts": "Push-Versand an die Geräte aller Mitglieder eines Betriebs (claim_push_notifications nur für service_role)",
  "src/app/(marketing)/kontakt/actions.ts": "Kontaktformular der Website (contact_requests)",
  "src/app/admin/actions.ts": "Plattform-Admin nach requireAdmin()",
  "src/app/admin/page.tsx": "Plattform-Admin nach requireAdmin()",
  "src/app/admin/betriebe/page.tsx": "Plattform-Admin nach requireAdmin()",
  "src/app/admin/betriebe/[id]/page.tsx": "Plattform-Admin nach requireAdmin()",
  "src/app/admin/support/page.tsx": "Plattform-Admin nach requireAdmin()",
  "src/app/admin/tarife/page.tsx": "Plattform-Admin nach requireAdmin()",
  "src/app/admin/fehler/page.tsx": "Plattform-Admin nach requireAdmin()",
  "src/lib/integrations/google-calendar.ts": "Verschlüsselte Google-Zugänge (integration_secrets nur für service_role), immer mit business_id-Filter",
  "src/lib/mailbox/service.ts": "Postfach: verschlüsselte Zugangsdaten (integration_secrets) und Schreibzugriffe nur über den Server, immer mit business_id-Filter nach Rollenprüfung",
  "src/app/admin/einrichtung.ts": "Plattform-Admin nach requireAdmin(): Betrieb für Kunden einrichten, Einladungslink",
  "src/app/admin/betriebe/[id]/einrichten/page.tsx": "Plattform-Admin nach requireAdmin()",
  "src/app/(auth)/einladung/[token]/actions.ts": "Einladungslink des Inhabers, Zugriff über Token-Hash (redeem_owner_invite)",
};

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : /\.(ts|tsx|js|mjs)$/.test(name) ? [full] : [];
  });
}

const PATTERN = /supabase\/service|createServiceClient|SUPABASE_SERVICE_ROLE_KEY|serviceRoleKey/;

describe("Service-Role-Client", () => {
  const users = walk(SRC)
    .filter((f) => PATTERN.test(readFileSync(f, "utf8")))
    .map((f) => path.relative(ROOT, f).split(path.sep).join("/"))
    .filter((f) => f !== "src/lib/env.ts")
    .sort();

  it("wird nur in freigegebenen Dateien verwendet", () => {
    expect(users.filter((f) => !(f in ALLOWED))).toEqual([]);
  });

  it("die Freigabeliste enthält keine veralteten Einträge", () => {
    expect(Object.keys(ALLOWED).filter((f) => !users.includes(f))).toEqual([]);
  });

  it("ist nie in Client-Komponenten importiert", () => {
    const clientFiles = walk(SRC).filter((f) => /^\s*["']use client["']/.test(readFileSync(f, "utf8")));
    const leaking = clientFiles.filter((f) => PATTERN.test(readFileSync(f, "utf8")));
    expect(leaking).toEqual([]);
  });
});

describe("Widget-Serverlogik", () => {
  const source = readFileSync(path.join(SRC, "lib/widget/service.ts"), "utf8");

  it("greift nie direkt auf Tabellen zu", () => {
    expect(source.match(/\.from\(\s*["'`]/g) ?? []).toEqual([]);
  });

  it("ruft nur Datenbankfunktionen mit Präfix widget_ auf", () => {
    const literalRpc = source.match(/\.rpc\(\s*["'`][^"'`]*/g) ?? [];
    expect(literalRpc.filter((c) => !/["'`]widget_/.test(c))).toEqual([]);
    // Der einzige rpc-Aufruf ist typisiert auf widget_*-Funktionen beschränkt.
    expect(source).toMatch(/type WidgetFn = Extract<keyof Functions, `widget_\$\{string\}`>/);
  });
});

describe("Serverlogik für Telefon und WhatsApp", () => {
  const source = readFileSync(path.join(SRC, "lib/channels/service.ts"), "utf8");

  it("greift nie direkt auf Tabellen zu", () => {
    expect(source.match(/\.from\(\s*["'`]/g) ?? []).toEqual([]);
  });

  it("ruft nur Datenbankfunktionen mit Präfix widget_ oder channel_ auf", () => {
    const literalRpc = source.match(/\.rpc\(\s*["'`][^"'`]*/g) ?? [];
    expect(literalRpc.filter((c) => !/["'`](widget|channel)_/.test(c))).toEqual([]);
    expect(source).toMatch(/type ChannelFn = Extract<keyof Functions, `widget_\$\{string\}` \| `channel_\$\{string\}`>/);
  });

  it("die übrigen Kanal-Dateien nutzen den Service-Role-Client nicht selbst", () => {
    for (const f of ["lib/channels/whatsapp.ts", "lib/channels/config.ts", "lib/channels/meta.ts", "lib/channels/twilio.ts", "app/api/telefon/twilio/route.ts", "app/api/whatsapp/meta/route.ts"]) {
      expect(PATTERN.test(readFileSync(path.join(SRC, f), "utf8")), f).toBe(false);
    }
  });
});
