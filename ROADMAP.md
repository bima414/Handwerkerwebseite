# HandwerkAI – Roadmap

Legende: ✅ umgesetzt & getestet · 🟡 Basis umgesetzt, Ausbau geplant · ⬜ offen

## Phase 1 – Grundlage

| Punkt | Status |
| --- | --- |
| Projektstruktur (Next.js 16, TypeScript, Tailwind v4, shadcn/ui-Stil) | ✅ |
| Designsystem (Farben, Typografie, Basis-Komponenten) | ✅ |
| Datenbankschema (alle Kerntabellen, Indizes, zusammengesetzte FKs) | ✅ |
| Row Level Security + Mandantentrennungstests | ✅ |
| Authentifizierung (Registrierung, Login, Logout, Sitzungserneuerung) | ✅ |

## Phase 2 – MVP

| Punkt | Status |
| --- | --- |
| Marketing-Website (alle Seiten, Rechtstexte als Entwurf) | ✅ |
| Registrierung mit Betriebsdaten | ✅ |
| Onboarding des KI-Mitarbeiters | ✅ |
| Dashboard-Übersicht mit echten Kennzahlen | ✅ |
| Kundenanfragen (Status, Suche, Filter, Verlauf, Zuweisung) | ✅ |
| Kundenverwaltung | ✅ |
| Wissensbasis & Leistungen | ✅ |
| KI-Assistent mit Guardrails und menschlicher Übergabe | ✅ |
| Chatwidget (Einbettungscode, Einwilligung, Rate Limit) | ✅ |

## Phase 3 – Automatisierung

| Punkt | Status |
| --- | --- |
| Verfügbarkeitsberechnung (Arbeitszeiten, Urlaub, Feiertage, Puffer, Zeitzone) | ✅ |
| Terminanfragen über das Widget, Bestätigung/Freigabe | ✅ |
| Kalenderansicht im Dashboard | 🟡 Listenansicht nach Tagen; Wochenraster geplant |
| Feedbackanfragen mit Einmal-Link, Benachrichtigung bei negativer Bewertung | ✅ |
| Interne Benachrichtigungen | ✅ |
| E-Mail-Versand (Feedbacklinks, Benachrichtigungen) | ⬜ Anbieter (z. B. Postmark/Brevo, EU) wählen – **Freigabe nötig** |
| Google-Calendar-Synchronisation | ⬜ OAuth-App erforderlich – **Freigabe nötig** |

## Phase 4 – Monetarisierung

| Punkt | Status |
| --- | --- |
| Tarifmodell & Feature-Gating (Server + RLS) | ✅ |
| Stripe Checkout, Kundenportal (Tarifwechsel, Kündigung, Rechnungen) | 🟡 implementiert, aktiv sobald Stripe-Schlüssel hinterlegt |
| Stripe-Webhooks (signiert, idempotent) | ✅ |
| Tarifverwaltung im Admin-Bereich | ✅ |

## Phase 5 – Erweiterung

| Punkt | Status |
| --- | --- |
| Angebote: Datenmodell inkl. Positionen, Freigabepflicht | 🟡 Entwürfe anlegen/freigeben; PDF & Nummernkreis offen |
| Rechnungen: Datenmodell, Freigabepflicht | 🟡 Datenmodell; Erstellung aus Angeboten, GoBD/E-Rechnung (XRechnung/ZUGFeRD) offen – fachliche Prüfung nötig |
| WhatsApp Business Platform | ⬜ Meta-Business-Konto + Zugangsdaten nötig |
| KI-Telefonassistent | ⬜ Telefonie-Anbieter nötig |
| Weitere Branchen (SHK, Maler, Tischler …) | 🟡 Branchenfeld vorhanden; Branchentexte/Vorlagen offen |
| Mitarbeiter einladen (mehrere Nutzer je Betrieb) | ⬜ Datenmodell vorhanden |
| MFA (TOTP) für Plattform-Admins erzwingen | ⬜ |

## Vor dem produktiven Livegang (Checkliste)

- [ ] Supabase-Projekt in der EU-Region anlegen, Migrationen ausrollen, E-Mail-Bestätigung aktivieren
- [ ] SMTP-Anbieter für Auth-E-Mails konfigurieren
- [ ] AV-Verträge: Supabase, Vercel, Stripe, LLM-Anbieter, E-Mail-Anbieter
- [ ] Impressum, Datenschutzerklärung, AGB anwaltlich prüfen lassen
- [ ] Stripe-Produkte/Preise anlegen, Webhook-Endpunkt registrieren
- [ ] Cron für `/api/cron/cleanup` einrichten (Vercel Cron)
- [ ] Ersten Plattform-Admin per SQL anlegen (siehe README)
- [ ] Penetrationstest / Security-Review
