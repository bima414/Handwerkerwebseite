# Staging-Umgebung

Staging ist eine vollständige Kopie der Plattform mit Testdaten: eigenes Supabase-Projekt in der EU, Vercel-Deployment in `fra1` und Stripe im Testmodus. Echte Kundendaten und Live-Zahlungen gehören nicht hierher.

## Aufbau

| Dienst | Staging | Produktion (später) |
| --- | --- | --- |
| Supabase | eigenes Projekt `handwerkai-staging`, Region Frankfurt (eu-central-1) | eigenes Projekt, ebenfalls Frankfurt |
| Vercel | Preview-Deployments, Umgebung „Preview“ | Umgebung „Production“ |
| Stripe | Testmodus (`sk_test_…`) | Live-Modus |
| KI | `AI_PROVIDER=disabled` oder eigener API-Schlüssel mit Ausgabelimit | eigener Schlüssel |

Staging und Produktion teilen sich keine Datenbank und keine Schlüssel. So kann ein Fehler in Staging keine echten Daten treffen.

## 1. Supabase

1. Im Supabase-Dashboard ein neues Projekt anlegen, Region „Central EU (Frankfurt)“. Das Datenbankpasswort im Passwortmanager ablegen.
2. Migrationen ausrollen:
   ```
   npx supabase login
   npx supabase link --project-ref <projekt-ref>
   npx supabase db push
   ```
3. Unter Authentication → URL Configuration:
   * Site URL: die Staging-Adresse von Vercel
   * Redirect URLs: `https://<staging-adresse>/**` und für Preview-Deployments `https://*-<vercel-team>.vercel.app/**`
4. E-Mail-Bestätigung: Der eingebaute Supabase-Mailversand stellt nur an Mitglieder der Supabase-Organisation zu und ist stark gedrosselt. Für Staging reicht das, wenn alle Tester Mitglied sind. Sonst einen SMTP-Anbieter eintragen (offener Punkt in ROADMAP.md).
5. E-Mail-Vorlagen unter Authentication → Emails auf das token_hash-Verfahren umstellen, damit der Link auch funktioniert, wenn die Mail-App ihn in einem anderen Browser öffnet:
   * „Confirm signup“: Link auf `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding`
   * „Reset password“: Link auf `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/passwort-neu`
6. Aus Settings → API die Projekt-URL, den anon key und den service_role key für Vercel kopieren.

Hinweis: Projekte im Free-Tarif werden nach einer Woche ohne Aktivität pausiert und lassen sich im Dashboard wieder starten.

## 2. Stripe (Testmodus)

Das Skript legt die Tarife Basic (49 €) und Pro (99 €) als Monatspreise an und registriert den Webhook. Es bricht mit einem Live-Schlüssel ab und kann gefahrlos mehrfach laufen.

```
npm ci
STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup-test.mjs https://<staging-adresse>
```

Die Ausgabe enthält `STRIPE_PRICE_BASIC`, `STRIPE_PRICE_PRO` und beim ersten Lauf `STRIPE_WEBHOOK_SECRET`. Premium hat keinen festen Preis und bekommt kein Stripe-Produkt.

Ohne feste Staging-Adresse das Skript zuerst ohne URL laufen lassen und den Webhook nach Schritt 3 mit URL nachholen.

## 3. Vercel

1. Projekt aus dem GitHub-Repository importieren. Framework: Next.js, Region kommt aus `vercel.json` (`fra1`).
2. Umgebungsvariablen für die Umgebung „Preview“ setzen. Auch die geheimen Schlüssel brauchen den Haken bei Preview, sonst fehlen sie auf Staging (Fehler „This page couldn't load“ bei Passwort vergessen):

   | Variable | Wert |
   | --- | --- |
   | `NEXT_PUBLIC_APP_URL` | Staging-Adresse ohne Slash am Ende |
   | `NEXT_PUBLIC_SUPABASE_URL` | aus Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | aus Supabase |
   | `SUPABASE_SERVICE_ROLE_KEY` | aus Supabase (geheim) |
   | `STRIPE_SECRET_KEY` | `sk_test_…` |
   | `STRIPE_WEBHOOK_SECRET` | aus dem Skript |
   | `STRIPE_PRICE_BASIC`, `STRIPE_PRICE_PRO` | aus dem Skript |
   | `RATE_LIMIT_SALT`, `CRON_SECRET` | je `openssl rand -hex 32` |
   | `AI_PROVIDER` | `disabled` (oder `anthropic` mit `ANTHROPIC_API_KEY`) |

3. Eine feste Staging-Adresse bekommt man über eine Domain (z. B. `staging.<domain>`), die einem Branch zugeordnet ist. Ohne Domain wechselt die Preview-URL mit jedem Deployment, dann muss der Stripe-Webhook nachgezogen werden.
4. Deployment Protection: Ist der Schutz für Previews aktiv, erreicht Stripe den Webhook nicht und das Chatwidget lädt auf fremden Seiten nicht. Entweder „Protection Bypass for Automation“ nutzen oder den Schutz für die Staging-Domain abschalten.
5. Vercel-Cron läuft nur auf Production-Deployments. In Staging den Endpunkt bei Bedarf von Hand aufrufen:
   `curl -H "Authorization: Bearer $CRON_SECRET" https://<staging-adresse>/api/cron/cleanup`

Der Vercel-Hobby-Tarif ist laut Vercel-Fair-Use-Richtlinie nur für nicht kommerzielle Nutzung gedacht. Für eine SaaS-Plattform ist der Pro-Tarif der sichere Weg.

## 4. Abnahme in Staging

1. Registrieren, E-Mail bestätigen, Onboarding abschließen.
2. Ersten Plattform-Admin im SQL-Editor anlegen (siehe README, Abschnitt 5) und `/admin` öffnen.
3. Widget-Einbettungscode auf einer Testseite einbinden, Anfrage senden, im Dashboard prüfen.
4. Checkout mit der Stripe-Testkarte `4242 4242 4242 4242` durchführen, danach im Dashboard Tarif und Status prüfen und im Stripe-Dashboard die Webhook-Zustellungen ansehen.
5. Kundenportal öffnen, Tarif wechseln, kündigen.
