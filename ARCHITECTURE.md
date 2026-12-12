# HandwerkAI – Architektur

Stand: Phasen 1–4 umgesetzt, Phase 5 teilweise (siehe ROADMAP). Dieses Dokument beschreibt Aufbau, Sicherheitsmodell und die
getroffenen technischen Entscheidungen (ADRs am Ende).

## 1. Überblick

```
                    ┌──────────────────────────── Vercel ─────────────────────────────┐
 Browser (Betrieb)  │  Next.js 16 (App Router, React 19, TypeScript)                  │
 ─────────────────► │   • Marketing-Seiten (statisch)                                  │
                    │   • /login, /registrieren, /onboarding                           │
                    │   • /dashboard/*      Server Components + Server Actions         │──► Supabase (EU)
                    │   • /admin/*          Plattform-Admin (separat geprüft)          │     • Postgres + RLS
 Website des        │   • /api/widget/*     öffentliche Widget-API (Rate Limit)        │     • Auth (GoTrue)
 Handwerkers ─────► │   • /widget.js        einbettbares Script (Shadow DOM)           │
 (widget.js)        │   • /api/stripe/webhook  signierte Stripe-Events                 │──► Stripe
                    │   • src/lib/ai/*      austauschbarer LLM-Provider                │──► LLM-API (Anthropic)
                    └──────────────────────────────────────────────────────────────────┘
```

## 2. Verzeichnisstruktur

| Pfad | Inhalt |
| --- | --- |
| `src/app/(marketing)` | Öffentliche Website (Start, Funktionen, Preise, Elektriker, Über uns, Kontakt, Rechtliches) |
| `src/app/(auth)` | Login, Registrierung, Passwort vergessen / neu setzen |
| `src/app/onboarding` | Einrichtung des KI-Mitarbeiters nach der Registrierung |
| `src/app/dashboard` | Handwerker-Dashboard (11 Bereiche) |
| `src/app/admin` | Plattform-Administration |
| `src/app/api` | Route Handler: Widget, Stripe-Webhook, Cron |
| `src/components/ui` | Basis-Komponenten im shadcn/ui-Stil (Radix + CVA + Tailwind) |
| `src/lib/supabase` | Supabase-Clients (Server, Browser, Service-Role) |
| `src/lib/auth` | Data Access Layer: Sitzung, Betrieb, Rollen, Admin-Prüfung |
| `src/lib/ai` | KI-Provider-Abstraktion, Prompt-Aufbau, Guardrails |
| `src/lib/scheduling` | Verfügbarkeiten, Feiertage, Zeitzonen-Logik |
| `src/lib/billing` | Tarife, Feature-Gating, Stripe |
| `src/lib/widget` | Serverlogik des Chatwidgets |
| `supabase/migrations` | SQL-Migrationen inkl. RLS |
| `tests/unit` · `tests/db` · `tests/api` · `tests/e2e` | Unit-, Datenbank-, API- und End-to-End-Tests |

## 3. Mandantenfähigkeit (Multi-Tenant)

* **Shared Database, Shared Schema**: Alle Betriebe in einer Datenbank; jede fachliche Tabelle trägt
  `business_id`. Das skaliert für tausende Betriebe und hält Betrieb/Migrationen einfach.
* **Row Level Security** auf jeder Tabelle in `public`. Zugriffe prüfen
  `private.is_active_member(business_id)` bzw. `private.has_role(business_id, roles)`.
  Die Hilfsfunktionen liegen im Schema `private`, das PostgREST nicht exponiert.
* **Zusammengesetzte Fremdschlüssel** `(business_id, id)`: Eine Anfrage kann nicht auf einen Kunden
  eines anderen Betriebs zeigen – selbst wenn die UUID bekannt ist.
* **Trigger `prevent_business_change`**: `business_id` ist nach dem Anlegen unveränderlich.
* **Gesperrte Betriebe** (`businesses.status = 'suspended'`) verlieren sofort jeden Datenzugriff;
  den eigenen Betriebsdatensatz sehen sie weiter, um einen Sperrhinweis anzuzeigen.
* **Freischaltung**: Neue Betriebe starten mit `businesses.status = 'pending'` und sehen bis zur Freigabe im
  Admin-Bereich (RPC `approve_business`, nur Service-Role) nur einen Wartehinweis (`/freischaltung`). RLS
  behandelt sie wie gesperrte Betriebe, das Widget antwortet nicht. Die 14-tägige Testphase beginnt mit der Freigabe.
* **Schutz der Testphase**: Webseite ist Pflicht, daraus entsteht `businesses.website_domain` (vom Betrieb nicht
  änderbar). Die Testphase startet erst, wenn bei Stripe eine Karte hinterlegt ist (Checkout im Modus `setup`, keine
  Abbuchung). Der Webhook ruft `start_trial` auf: je Karten-Fingerprint (nur SHA-256) und je Domain eine Testphase,
  Sperrliste `private.trial_claims` bleibt auch nach Löschung eines Betriebs. `business_duplicates` zeigt dem Admin
  gleiche Webseite, Telefonnummer, E-Mail, Adresse, Firmenname oder Karte.
* **Registrierung** über die RPC `create_business` (SECURITY DEFINER, atomar): Betrieb, Inhaber-
  Mitgliedschaft, Einstellungen und 14-tägige Testphase entstehen in einer Transaktion.
* **Rollen**: `owner`, `admin`, `staff`. Konfiguration (Leistungen, Wissensbasis, Einstellungen)
  dürfen nur `owner`/`admin` ändern; CRM-Daten bearbeiten alle Mitglieder; Löschen nur `owner`/`admin`.
* **Mitgliedschaften** entstehen nur über `create_business`. Clients dürfen keine Zeilen in
  `business_members` anlegen (sonst könnte ein Inhaber fremde Nutzer eintragen und deren Profil lesen);
  Einladungen mit Zustimmung des Eingeladenen folgen.
* **Härtung**: FORCE RLS auf allen Tabellen; `anon`/`authenticated` haben kein TRUNCATE, TRIGGER oder
  REFERENCES (TRUNCATE ignoriert RLS).
* **Unveränderliche Daten**: Abonnements, Integrationsstatus und Kundenbewertungen können vom Betrieb
  nicht verändert werden (nur Server/Service-Role).

Die Mandantentrennung ist gegen eine echte Datenbank mit echten JWTs abgesichert:
`tests/db/tenant-isolation.test.ts` (Fachfälle), `tests/db/tenant-matrix.test.ts` (Lesen, Ändern, Löschen, Anlegen
für jede Tabelle mit `business_id`) und `tests/db/rls-catalog.test.ts` (Katalog: RLS/FORCE RLS überall, Rechte von
`anon`/`authenticated`, SECURITY-DEFINER-Funktionen, Vollständigkeit der Tabellenliste). Wo der Service-Role-Client
(umgeht RLS) verwendet werden darf, legt `tests/unit/service-role-allowlist.test.ts` fest.

Nutzer-Verweise in Mandantentabellen (`assigned_to`, `created_by`, `approved_by`, `author_id`, `taken_over_by`,
`notifications.user_id`) prüft der Trigger `private.enforce_member_refs`: Eingetragen werden darf nur ein Mitglied
desselben Betriebs. Ohne ihn verriet der Fremdschlüssel, ob eine beliebige Nutzer-UUID existiert. Ein Katalogtest
schlägt fehl, wenn eine neue Spalte auf `public.users` zeigt, ohne vom Trigger abgedeckt zu sein.

### Zugriffswege

| Weg | Client | Schutz |
| --- | --- | --- |
| Dashboard | Supabase-Client mit Nutzer-JWT (Cookies via `@supabase/ssr`) | RLS |
| Widget (öffentlich) | Service-Role, aber nur Aufrufe der Datenbankfunktionen `widget_*` (keine direkten Tabellenzugriffe, per Test erzwungen) | Jede Funktion löst den Betrieb selbst über `public_id` auf und prüft Unterhaltung und Token-Hash selbst; Funktionen nur für `service_role` ausführbar; dazu Rate Limit, Zod-Validierung |
| Feedback-Link (öffentlich) | Service-Role, nur im Feedback-Handler | Explizite Filterung über den Token-Hash, Rate Limit, Zod-Validierung |
| Stripe-Webhook | Service-Role | Signaturprüfung, Idempotenz über `stripe_events` |
| Admin-Bereich | Service-Role nach Prüfung `platform_admins` | Separate Prüfung bei jeder Anfrage, Audit-Log |

Der Service-Role-Client ist in `src/lib/supabase/service.ts` mit `import "server-only"` gekapselt und kann
nicht in Client-Bundles gelangen.

## 4. Authentifizierung & Sitzungen

* Supabase Auth (E-Mail + Passwort, Mindestlänge 10, Buchstaben+Ziffern).
* Sitzung in HttpOnly-Cookies (`@supabase/ssr`); `src/proxy.ts` (Next.js 16 „Proxy“, ehem. Middleware)
  erneuert Tokens und leitet unangemeldete Nutzer von `/dashboard`, `/onboarding`, `/admin` um.
* Autorisierung findet im Data Access Layer (`src/lib/auth`) mit `supabase.auth.getUser()` (serverseitig
  validiertes JWT) und zusätzlich in RLS statt. Einzige Ausnahme ist der Admin-Bereich (siehe unten), den der
  Proxy zusätzlich mit 403 abweist.
* Plattform-Admins: Eintrag in `platform_admins` (nur per SQL/Service-Role setzbar).

### Zwei-Faktor-Pflicht für Plattform-Admins

* Supabase-Auth-MFA mit TOTP (Authenticator-App). Erst nach dem zweiten Faktor trägt das JWT `aal = aal2`.
* `src/lib/auth/admin-access.ts` prüft Admin-Eintrag und `aal2` (`getClaims()`). Der Proxy antwortet auf jede
  Anfrage unter `/admin` (auch Server Actions) mit **403**, wenn eins davon fehlt; `requireAdmin()` prüft
  dasselbe in jedem Layout, jeder Seite und jeder Action noch einmal.
* `/mfa`: Einrichtung (QR-Code), Bestätigung bei der Anmeldung, Wiederherstellungscodes. Admins werden nach dem
  Passwort direkt dorthin geleitet.
* Supabase Auth selbst verweigert mit nur `aal1`: weiteren Faktor einrichten, Faktor entfernen, Passwort oder
  E-Mail ändern. Die Sitzung aus dem Passwort-Zurücksetzen-Link ist `aal1`; `/passwort-neu` verlangt deshalb
  zuerst den Code. Der Reset umgeht den zweiten Faktor nicht (getestet).
* Wiederherstellungscodes: 10 Stück à 50 Bit, nur als scrypt-Hash in `mfa_recovery_codes` (nur Service-Role),
  einmal einlösbar (atomares Update). Einlösen entfernt alle Faktoren; danach muss sofort ein neuer eingerichtet
  werden, bis dahin bleibt der Admin-Bereich gesperrt.
* Fehlversuche: Supabase begrenzt die MFA-Prüfung gehostet nur pro IP (15/min). Der MFA-Verification-Hook
  `public.hook_mfa_verification_attempt` lehnt nach 5 Fehlversuchen pro Nutzer in 15 Minuten jeden weiteren
  Versuch ab (auch mit richtigem Code) und meldet alle Sitzungen ab. **Gehostet erst ab Supabase Teams
  aktivierbar** (Authentication → Hooks); lokal immer aktiv. Ein zusätzliches App-Limit (5/15 min pro Nutzer)
  greift nur für Anfragen über die App.

## 5. KI-Mitarbeiter

```
Kundennachricht ─► Guardrails (deterministisch) ─► Prompt-Aufbau (nur freigegebenes Wissen des Betriebs)
                     │  Notfall → 112-Hinweis + dringende Meldung   │
                     │  Beschwerde → Übergabe an Menschen            ▼
                     ▼                                  LLM-Provider (austauschbar)
              feste, geprüfte Antwort                      │ strukturierte JSON-Antwort
                                                           ▼
                               Validierung (Zod) ─► Nachricht speichern, Anfrage/Termin anlegen
```

* **Provider-Abstraktion** (`src/lib/ai/provider.ts`): `AI_PROVIDER=anthropic|disabled`; Modell über
  `AI_MODEL`. Neue Anbieter implementieren ein schmales Interface.
* **Strukturierte Ausgabe**: Antwort + erkannte Absicht + gesammelte Kontaktdaten + `needs_human`.
  Ungültige Ausgaben werden verworfen und durch eine sichere Standardantwort ersetzt.
* **Wissensbasis pro Betrieb**: Leistungen, Preisangaben (nur wenn hinterlegt), FAQs, Öffnungszeiten,
  Einsatzgebiet, Ausschlüsse. Nur `is_published = true`-Dokumente des jeweiligen Betriebs.
* **Keine erfundenen Fakten**: Der Prompt verbietet Preise/Verfügbarkeiten außerhalb der Wissensbasis;
  verbindliche Zusagen sind ausgeschlossen. Terminvorschläge kommen ausschließlich aus der
  Verfügbarkeitsberechnung des Servers, nie vom Modell.
* **Menschliche Übergabe**: Status `human_takeover` stoppt die KI für die Unterhaltung sofort.
* **Ohne konfigurierten Anbieter** antwortet das Widget nicht „KI-artig“, sondern nimmt Kontaktdaten auf
  und kennzeichnet, dass sich das Team meldet.
* **Datenschutz**: An den LLM-Anbieter gehen nur Nachrichtenverlauf der Unterhaltung und das Wissen des
  Betriebs. Kontaktdaten werden aus dem Verlauf nicht zusätzlich übermittelt. Jede Anfrage wird in
  `ai_usage` (Tokens, Modell, Ergebnis) ohne Inhalte protokolliert.

### Telefon und WhatsApp

Derselbe KI-Mitarbeiter arbeitet auch am Telefon (Twilio, `/api/telefon/twilio`) und per WhatsApp (Meta Cloud API,
`/api/whatsapp/meta`). Beide sind über `PHONE_PROVIDER` und `WHATSAPP_PROVIDER` standardmäßig aus. Die Nummer bestimmt
den Betrieb (`channel_numbers`, nur vom Plattform-Admin gepflegt). Webhooks werden per Signatur geprüft; die Serverlogik
(`src/lib/channels/service.ts`) nutzt nur die Datenbankfunktionen `channel_*` und `widget_*`. Eine Telefon- oder
WhatsApp-Unterhaltung trägt als `access_token_hash` einen HMAC mit Server-Geheimnis und ist über die Widget-API nicht
erreichbar. Der Prompt bekommt Kanalregeln (kurz und vorlesbar am Telefon, keine Frage nach der bekannten Nummer).
Ohne KI läuft ein fester Aufnahme-Ablauf. Details, Kosten und offene Rechtsfragen: `TELEFON-WHATSAPP.md`.

## 6. Chatwidget

* `public/widget.js`: Vanilla-JS, kein Framework, rendert in **Shadow DOM** (keine CSS-Konflikte mit
  WordPress-Themes), lädt Konfiguration über `GET /api/widget/config?business=PUBLIC_ID`.
* Das Widget antwortet nur auf Origins der Betriebsdomain (inkl. Subdomains). Hinweis: Das schützt vor dem Einbau
  auf fremden Webseiten, nicht vor Skripten, die einen Origin-Header fälschen (dafür Rate Limit und Tarifprüfung).
* `public_id` (`hw_…`) ist **kein Geheimnis**; serverseitig wird daraus die `business_id` aufgelöst.
* Pro Unterhaltung erzeugt der Server ein zufälliges 256-Bit-Token; gespeichert wird nur der SHA-256-Hash.
  Nachrichten ohne passendes Token werden abgelehnt → kein Zugriff auf fremde Unterhaltungen.
* **Einwilligung**: Vor der ersten Nachricht muss der Besucher dem Datenschutzhinweis zustimmen;
  Zeitpunkt wird in `conversations.consent_given_at` gespeichert.
* **Spam-Schutz**: Rate Limit pro (gehashter) IP und Betrieb in Postgres (funktioniert über
  Serverless-Instanzen hinweg), Honeypot-Feld, Längenbegrenzungen, optionale Origin-Allowlist pro Betrieb.
* CORS: Widget-API antwortet mit `Access-Control-Allow-Origin: *` **ohne** Cookies/Credentials – der
  Zugriff hängt allein an `public_id` + Unterhaltungstoken. Ist pro Betrieb eine Origin-Allowlist
  gepflegt, lehnt der Server Anfragen fremder Origins ab (403).

## 7. Termine

* Arbeitszeiten (`business_settings.opening_hours`), Abwesenheiten/Urlaub (`time_off`), gesetzliche
  Feiertage (bundesweit + Bundesland, berechnet in `src/lib/scheduling/holidays.ts`), Pufferzeiten,
  Mindestvorlauf, Buchungshorizont, Termindauer pro Leistung.
* Alle Berechnungen in `Europe/Berlin` (inkl. Sommer-/Winterzeit), Speicherung als `timestamptz` (UTC).
* **Doppelbuchungsschutz doppelt**: Verfügbarkeitsberechnung + Exclusion-Constraint
  `appointments_no_overlap` (GiST) über den belegten Zeitraum inkl. Puffer.
* Bestätigung automatisch oder zur Freigabe (`appointment_auto_confirm`).
* Google Calendar (siehe GOOGLE_KALENDER.md): OAuth mit PKCE und signiertem State-Cookie
  (`/api/integrations/google/start` und `/callback`, nur Inhaber/Admin mit Terminassistent). Refresh-Token
  AES-256-GCM-verschlüsselt in `integration_secrets` (nur service_role; Betriebs-ID als AAD), Schlüssel nur in
  `INTEGRATION_ENCRYPTION_KEY`. Widget-Slots ziehen Google-freeBusy als zusätzliche Belegung ab; ist Google nicht
  lesbar, liefert `/api/widget/slots` 503 statt womöglich belegter Zeiten. Bestätigte Termine werden ohne
  Kundendaten eingetragen (`external_event_id`), Absagen löschen den Eintrag. Status „verbunden“ setzt nur der Server.

## 8. Abonnements & Feature-Gating

* Tarife in Tabelle `plans` (Preis, Stripe-Preis-ID, Feature-Liste) – im Admin-Bereich editierbar.
* `subscriptions` wird ausschließlich vom Stripe-Webhook bzw. bei der Registrierung (Testphase) geschrieben.
* Feature-Prüfung zweifach: serverseitig (`src/lib/billing/features.ts`) **und** in RLS
  (`private.has_feature`) für Termine, Feedback, Angebote und Rechnungen.
* **Stripe**: Checkout (Abo-Modus, Restlaufzeit der Testphase wird übernommen), Kundenportal für
  Tarifwechsel/Kündigung/Rechnungen, Webhook `/api/stripe/webhook` mit Signaturprüfung und Idempotenz
  (`stripe_events`; bei Verarbeitungsfehler wird der Eintrag entfernt, damit Stripe erneut zustellt).
  Zuordnung zum Betrieb nur über gespeicherte `stripe_customer_id` bzw. serverseitig gesetzte
  `metadata.business_id` – ein fremder Stripe-Kunde kann keinen verknüpften Betrieb übernehmen (getestet).
* Ohne Stripe-Schlüssel ist die Zahlungsabwicklung sichtbar deaktiviert; es wird nichts simuliert.
* Testphase: 14 Tage Pro-Umfang ohne Zahlungsdaten.

## 8a. Angebote & Rechnungen

* Entwürfe mit Positionen (Arbeit/Material/Sonstiges), Summen in Cent, MwSt. 19/7/0 %.
* **Menschliche Freigabe ist in der Datenbank erzwungen** (`private.enforce_document_approval`):
  neue Dokumente nur als Entwurf; Freigabe nur durch `owner`/`admin` mit `approved_by = auth.uid()`;
  nach Freigabe sind Beträge, Nummer und Positionen unveränderlich, Löschen ist gesperrt (Storno statt
  Löschung). Nummernkreis `A-JJJJ-0001` / `R-JJJJ-0001` bei Freigabe.
* Kein Versand, keine E-Rechnung (XRechnung/ZUGFeRD), keine GoBD-Zusicherung – im UI klar gekennzeichnet.

## 8b. Plattform-Admin

* `/admin` nur für Einträge in `platform_admins` (Prüfung in jedem Layout/jeder Action).
* Übersicht (Betriebe, MRR-Schätzung, KI-Nutzung, Fehler), Betriebsdetails mit Nutzungszahlen, Sperren/
  Entsperren mit Begründung, manuelle Abo-Anpassung (z. B. Premium, Testverlängerung), Tarifverwaltung,
  Supporttickets + Kontaktanfragen der Website, Fehlerprotokoll.
* Admins sehen **keine** Chat- oder Kundeninhalte der Betriebe; jede Admin-Aktion wird mit
  `actor_type = 'admin'` protokolliert.

## 8c. Hintergrundjobs

* `/api/cron/cleanup` (täglich, `vercel.json`): löscht Chatverläufe nach `data_retention_days`
  (Anfragen bleiben erhalten, Verknüpfung wird entfernt) und alte Rate-Limit-Zähler. Geschützt per
  `Authorization: Bearer CRON_SECRET` (zeitkonstanter Vergleich). Verschickt außerdem fällige automatische
  Bewertungsbitten (siehe 8e).

## 8e. Benachrichtigungen und E-Mails an Endkunden

* **Push aufs Handy** (Web Push mit VAPID, keine laufenden Kosten): Jedes Gerät meldet sich in den Einstellungen selbst an
  (`push_subscriptions`, RLS: nur eigene Geräte, Nutzer-Verweis per `enforce_member_refs`). Erlaubt sind nur Endpunkte der
  Push-Dienste von Google, Apple, Mozilla und Microsoft (Check-Constraint und Zod), damit der Server keine beliebigen Adressen
  aufruft. Nach jeder neuen Benachrichtigung reserviert `claim_push_notifications` (nur Service-Role) sie einmalig über
  `notifications.pushed_at` und verschickt sie an die Geräte der Mitglieder. Der Text nennt nur die Art des Ereignisses,
  keine Kundendaten (Sperrbildschirm). Abgemeldete Geräte (HTTP 404/410) werden gelöscht. Auf iPhone/iPad nur, wenn das
  Dashboard über „Zum Home-Bildschirm“ geöffnet wird (Manifest `src/app/manifest.ts`, Service Worker `public/sw.js`,
  Geltungsbereich `/dashboard/`, kein Offline-Cache).
* **Eingangsbestätigung**: Trigger auf `leads` stellt für Widget-Anfragen mit E-Mail eine Mail in `email_outbox`
  (`kind = lead_confirmation`). Sie enthält keine Eingaben des Absenders, höchstens eine je Adresse und Betrieb in 24 Stunden,
  abschaltbar (`business_settings.lead_confirmation_email`).
* **Automatische Bewertungsbitte** (Standard aus, `business_settings.auto_feedback_request`): Der tägliche Cron wählt über
  `due_auto_feedback` (nur Service-Role) abgeschlossene Aufträge (`leads.completed_at`, per Trigger gesetzt) zwischen 20 Stunden
  und 14 Tagen alt, Kunde mit E-Mail und Einwilligung, Tarif mit Feedbackmanagement, noch keine Anfrage für diesen Auftrag und
  keine für diesen Kunden in 90 Tagen. Scheitert der Versand, wird die Feedbackanfrage gelöscht und am nächsten Tag erneut versucht.

## 8d. Erfolgsmessung und Google-Bewertungen

* **Anfrage → Auftrag → Umsatz**: RPC `public.lead_funnel(business_id, von, bis)` (security invoker, RLS greift).
  Zählt Anfragen eines Zeitraums je Quelle. Auftrag: Status „Abgeschlossen“, angenommenes Angebot, freigegebene
  Rechnung oder eingetragener Auftragswert (`leads.won_value_cents`). Umsatz: freigegebene, nicht stornierte
  Rechnungen netto (direkt über `invoices.lead_id` oder über das Angebot), sonst der Auftragswert.
  Das Dashboard zeigt das Chatwidget getrennt von den übrigen Quellen (30/90/365 Tage).
* **Google-Bewertungslink** in `business_settings.google_review_url`, per Check-Constraint nur `https` auf
  Google-Domains (keine offene Weiterleitung). Jeder Kunde sieht den Knopf „Auf Google bewerten“, vor und nach
  dem Feedback, unabhängig von der Sternezahl (kein Review-Gating, Google-Richtlinien, § 5 UWG).
  Der erste Klick wird in `feedback.google_redirect_at` erfasst (nur serverseitig schreibbar).
* **Einwilligung** in Bewertungsanfragen per E-Mail: `customers.feedback_consent_at/_source`. Ohne Einwilligung
  gibt es keine E-Mail-Vorlage, nur den Link zur persönlichen Weitergabe (BGH, 10.07.2018, VI ZR 225/17).
  Im Chatwidget kann der Kunde beim Kontaktformular freiwillig ein Häkchen setzen (Quelle `widget`). Gespeichert wird
  es nur mit E-Mail-Adresse und nur, wenn die gespeicherte Adresse des Kunden die eingegebene ist; eine bestehende
  Einwilligung wird nicht überschrieben, ein fehlendes Häkchen nimmt keine zurück (Widerruf im Kundenformular).

## 9. Sicherheit & Datenschutz (DSGVO)

| Thema | Umsetzung |
| --- | --- |
| SQL-Injection | Nur parametrisierte Abfragen über Supabase/PostgREST; keine String-SQL im App-Code |
| XSS | React-Escaping; Widget setzt Text ausschließlich über `textContent` |
| Clickjacking | `X-Frame-Options: DENY` + CSP `frame-ancestors 'none'` für alle App-Seiten |
| Content Security Policy | Derzeit **Report-Only** (siehe 9a) |
| CSRF | Server Actions (Origin-Prüfung durch Next.js); Widget-API ohne Cookies |
| Rate Limiting | `public.rate_limit_hit` (Postgres), Login über Supabase-Auth-Limits |
| Sitzungen | HttpOnly-Cookies, Token-Rotation, serverseitige Validierung mit `getUser()` |
| Protokollierung | `activity_logs` (sicherheitsrelevante Aktionen, Admin-Aktionen), `error_logs` |
| Datenminimierung | Widget erfragt nur Name, Kontaktweg, Anliegen; IPs nur gehasht für Rate Limit |
| Löschkonzept | `data_retention_days` pro Betrieb, `purge_expired_conversations()` per Cron |
| Auskunft/Export | Export aller Betriebsdaten als JSON (Einstellungen → Datenexport, nur Inhaber); Token-Hashes werden nicht exportiert |
| Löschung | Einzelne Kunden inkl. Anfragen löschbar (Kundenansicht); Kontolöschung über Support-Ticket (Self-Service geplant) |
| Verschlüsselung | TLS (Vercel/Supabase), Verschlüsselung at rest durch Supabase |
| Hosting | Supabase-Projekt in EU-Region (Frankfurt) anlegen; AV-Verträge mit Supabase, Vercel, Stripe, LLM-Anbieter abschließen |

### 9a. Content Security Policy

* `src/proxy.ts` erzeugt pro Antwort eine Nonce (128 Bit) und setzt `Content-Security-Policy-Report-Only`
  (`src/lib/csp.ts`): `script-src 'self' 'nonce-…' 'strict-dynamic'`, `style-src 'self' 'nonce-…'`,
  `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`; kein `'unsafe-inline'`/`'unsafe-eval'`.
  Next.js liest die Nonce aus dem Request-Header und setzt sie an alle eigenen Skripte und Stylesheets.
* Damit jede Antwort eine eigene Nonce bekommt, rendert das Root-Layout jede Seite dynamisch (`connection()`);
  HTML wird nicht mehr statisch vorgerendert oder im CDN gecacht.
* Verstöße gehen an `/api/csp-report` (report-uri und Reporting API), werden ohne Query-Strings und Token im
  Fehlerprotokoll (`error_logs`, source `csp`) abgelegt und sind im Admin-Bereich unter „Fehlerprotokoll“ sichtbar.
* Zod läuft `jitless` (`src/lib/zod.ts`), weil Zod 4 sonst per `new Function` prüft, ob eval erlaubt ist.
* Umstellung auf die erzwungene CSP erst nach Auswertung der Berichte und nach Freigabe.
* `HSTS`, `X-Content-Type-Options: nosniff` und `Referrer-Policy` gelten für jede Antwort (`next.config.ts`).

Rechtstexte (Impressum, Datenschutz, AGB) sind **Entwürfe** und als solche gekennzeichnet; sie müssen
vor dem Livegang anwaltlich geprüft werden.

## 10. Architekturentscheidungen (ADR)

1. **Next.js 16 ohne `cacheComponents`** – Das Dashboard ist vollständig nutzerabhängig. Wir verzichten
   bewusst auf serverseitiges Caching von Mandantendaten (Risiko von Cache-Leaks zwischen Betrieben ist
   inakzeptabel) und rendern dynamisch. Marketing-Seiten sind statisch.
2. **Supabase statt eigenem Backend** – Postgres + RLS bietet Mandantentrennung auf Datenbankebene,
   unabhängig von Fehlern im Anwendungscode.
3. **shadcn/ui-Komponenten handgeschrieben** – Die shadcn-Registry war in der Entwicklungsumgebung nicht
   erreichbar; Komponenten folgen 1:1 dem shadcn-Muster (Radix-Primitives, `cva`, `cn`) und können später
   mit der CLI ersetzt werden.
4. **Rate Limiting in Postgres** – keine zusätzliche Infrastruktur (Redis) im MVP; austauschbar.
5. **LLM: Anthropic Claude als Standardanbieter**, Modell per `AI_MODEL` konfigurierbar, Provider-Interface
   für weitere Anbieter (z. B. EU-gehostete Modelle) vorbereitet.
6. **Ein Betrieb pro Konto im MVP** – Mehrere Mitarbeiter pro Betrieb sind im Datenmodell vorgesehen
   (`business_members`); Einladungen folgen.
7. **Testphase = 14 Tage Pro** – Produktannahme, in `create_business` anpassbar.
8. **Formular-Werte bei Fehlern erhalten** – React 19 setzt `<form action>` nach jeder Server Action
   zurück. `useKeepFormValues` stellt die abgeschickten Werte bei Validierungsfehlern wieder her
   (gefunden durch E2E-Tests).
9. **Freigaberegeln als DB-Trigger statt nur im UI** – Angebote/Rechnungen sind rechtlich sensibel; die
   Regeln gelten auch bei direktem API-Zugriff mit gültigem Nutzer-JWT.
10. **Kontaktanfragen der Website in eigener Tabelle** (`contact_requests`, nur Service-Role) – kein
    E-Mail-Versand nötig, solange kein Mailanbieter freigegeben ist; Bearbeitung im Admin-Bereich.
