# HandwerkAI – Roadmap

Legende: ✅ umgesetzt & getestet · 🟡 Basis umgesetzt, Ausbau geplant · ⬜ offen

## Phase 1 – Grundlage

| Punkt | Status |
| --- | --- |
| Projektstruktur (Next.js 16, TypeScript, Tailwind v4, shadcn/ui-Stil) | ✅ |
| Designsystem (Farben, Typografie, Basis-Komponenten) | ✅ |
| Datenbankschema (alle Kerntabellen, Indizes, zusammengesetzte FKs) | ✅ |
| Row Level Security + Mandantentrennungstests | ✅ |
| Authentifizierung (Registrierung, Login, Logout, Sitzungserneuerung, Passwort vergessen) | ✅ |
| Testabdeckung: Unit, DB/RLS, API (Vitest) und E2E Desktop + Mobil (Playwright) | ✅ |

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
| Nachrichten: Mitlesen, Übernahme durch Mitarbeiter, Rückgabe an KI | ✅ |
| Einstellungen: Betriebsdaten, Arbeitszeiten, Datenschutz/Löschfrist, Datenexport (JSON), Passwort, Support | ✅ |

## Phase 3 – Automatisierung

| Punkt | Status |
| --- | --- |
| Verfügbarkeitsberechnung (Arbeitszeiten, Urlaub, Feiertage, Puffer, Zeitzone) | ✅ |
| Terminanfragen über das Widget, Bestätigung/Freigabe | ✅ |
| Kalenderansicht im Dashboard | ✅ Wochenansicht (Termine, Anfragen, Abwesenheiten, Arbeitszeiten, Feiertage) plus Liste |
| Feedbackanfragen mit Einmal-Link, Benachrichtigung bei negativer Bewertung | ✅ |
| Weiterleitung zu Google-Bewertungen für alle Kunden, Einwilligung für E-Mail-Anfragen | ✅ |
| Dashboard: Widget-Anfragen → Aufträge → Umsatz | ✅ |
| Einwilligung in Bewertungsanfragen direkt im Chatwidget abfragen | ✅ |
| Interne Benachrichtigungen | ✅ |
| Push-Benachrichtigungen aufs Handy (Web Push, iPhone nur über Home-Bildschirm) | 🟡 umgesetzt; aktiv, sobald VAPID-Schlüssel hinterlegt sind |
| Eingangsbestätigung per E-Mail an Endkunden nach Widget-Anfrage | 🟡 umgesetzt; aktiv mit dem E-Mail-Versand |
| Automatische Bewertungsbitte am Tag nach Auftragsabschluss (nur mit Einwilligung, abschaltbar) | 🟡 umgesetzt; aktiv mit dem E-Mail-Versand |
| E-Mail-Versand (Feedbacklinks, Benachrichtigungen) | 🟡 umgesetzt mit Scaleway Transactional Email (Paris); aktiv, sobald Domain und Schlüssel hinterlegt sind (EMAIL.md) |
| Google-Calendar-Synchronisation | 🟡 implementiert (belegte Zeiten lesen, bestätigte Termine eintragen); OAuth-App in Google Cloud fehlt noch, siehe GOOGLE_KALENDER.md |

## Phase 4 – Monetarisierung

| Punkt | Status |
| --- | --- |
| Tarifmodell & Feature-Gating (Server + RLS) | ✅ |
| Stripe Checkout, Kundenportal (Tarifwechsel, Kündigung, Rechnungen) | 🟡 implementiert, aktiv sobald Stripe-Schlüssel hinterlegt |
| Stripe-Webhooks (signiert, idempotent, Zuordnungsschutz) | ✅ getestet mit lokal signierten Ereignissen |
| Admin-Bereich: Betriebe, Sperren, Abo-Anpassung, Nutzung, KI-Nutzung, Fehler, Support, Tarife | ✅ |
| Stripe-Produkte/Preise anlegen und Live-Test des Checkouts | ⬜ **Freigabe nötig** (Stripe-Konto) |

## Phase 5 – Erweiterung

| Punkt | Status |
| --- | --- |
| Angebote: Entwürfe mit Positionen, Freigabe (DB-erzwungen), Nummernkreis, Druck/PDF über Browser | 🟡 umgesetzt; KI-Entwurf aus Anfrage, PDF-Datei & E-Mail-Versand offen |
| Rechnungen: Entwürfe, Übernahme aus Angeboten, Freigabe, Storno statt Löschung | 🟡 umgesetzt als Arbeitshilfe; GoBD/E-Rechnung (XRechnung/ZUGFeRD) offen – fachliche Prüfung nötig |
| WhatsApp Business Platform (Meta Cloud API) | 🟡 gebaut und getestet, ausgeschaltet; Meta-Konto, Verifizierung und AVV nötig (TELEFON-WHATSAPP.md) |
| KI-Telefonassistent (Twilio, Rufumleitung bei Nichtannahme) | 🟡 gebaut und getestet, ausgeschaltet; Twilio-Konto, Ortsnummer (nur mit Gewerbe) und AVV nötig (TELEFON-WHATSAPP.md) |
| Weitere Branchen (SHK, Maler, Tischler …) | 🟡 Branchenfeld vorhanden; Branchentexte/Vorlagen offen |
| Mitarbeiter einladen (mehrere Nutzer je Betrieb) | ⬜ Datenmodell vorhanden |
| MFA (TOTP) für Plattform-Admins erzwingen | 🟡 umgesetzt; Fehlversuch-Hook gehostet erst ab Supabase Teams |
| Kontolöschung im Self-Service (derzeit per Supportticket) | ⬜ |
| Vollständige Content-Security-Policy mit Nonces | 🟡 als Report-Only aktiv; Umstellung auf erzwungen nach Auswertung |

## Vor dem produktiven Livegang (Checkliste)

- [ ] Supabase-Projekt in der EU-Region anlegen, Migrationen ausrollen, E-Mail-Bestätigung aktivieren
- [ ] Supabase: MFA/TOTP aktiviert lassen; MFA-Verification-Hook `hook_mfa_verification_attempt` aktivieren (ab Teams-Plan) oder das Risiko bewusst akzeptieren
- [ ] Vercel: Variable `ADMIN_MFA_REQUIRED` überall entfernen (auf Staging zeitweise `false`). In Produktion wirkt sie ohnehin nicht, der zweite Faktor bleibt dort Pflicht.
- [ ] Ersten Plattform-Admin per SQL in `platform_admins` eintragen; er richtet beim ersten Login den zweiten Faktor ein
- [ ] SMTP für Auth-E-Mails in Supabase eintragen (Scaleway TEM, smtp.tem.scaleway.com, siehe EMAIL.md)
- [ ] Scaleway-Domain verifizieren (SPF, DKIM, DMARC), `EMAIL_PROVIDER=scaleway` setzen
- [ ] VAPID-Schlüssel für Push erzeugen und in Vercel eintragen (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`); danach nicht mehr wechseln
- [ ] AV-Verträge: Supabase, Vercel, Stripe, LLM-Anbieter, E-Mail-Anbieter
- [ ] Impressum, Datenschutzerklärung, AGB anwaltlich prüfen lassen
- [ ] Stripe-Produkte/Preise anlegen, Webhook-Endpunkt registrieren
- [ ] Cron für `/api/cron/cleanup` einrichten (Vercel Cron)
- [ ] Ersten Plattform-Admin per SQL anlegen (siehe README)
- [ ] Penetrationstest / Security-Review
- [ ] `git.deploymentEnabled.main: false` aus `vercel.json` entfernen (sperrt bis dahin automatische Production-Deployments)
