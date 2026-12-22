# HandwerkAI

**Dein digitaler Mitarbeiter. Rund um die Uhr für deinen Handwerksbetrieb.**

HandwerkAI ist eine mandantenfähige SaaS-Plattform für Handwerksbetriebe, mit Elektrobetrieben als erstem Segment. Sie besteht aus folgenden Teilen:

* **KI-Mitarbeiter mit Chatwidget:** Er beantwortet Fragen auf der Website des Betriebs, erfasst Anfragen, nimmt Terminwünsche auf und übergibt an einen Menschen.
* **Dashboard:** Kundenanfragen (CRM), Kunden, Termine, Nachrichten mit Übernahme, Feedback, Angebote und Rechnungen, Einstellungen und Abonnement.
* **Plattform-Admin:** Betriebe, Abonnements, Nutzung, KI-Nutzung, Fehlerprotokoll, Tarife und Support.

Die Oberfläche ist vollständig deutsch. Beträge werden in EUR angezeigt, Daten im deutschen Format, und als Zeitzone gilt `Europe/Berlin`.

> Weitere Dokumente:
> * [ARCHITECTURE.md](./ARCHITECTURE.md): Aufbau, Sicherheitsmodell und Entscheidungen.
> * [ROADMAP.md](./ROADMAP.md): Status je Phase und offene Punkte vor dem Livegang.

---

## Technik

| Bereich | Wahl |
| --- | --- |
| Frontend/Backend | Next.js 16 (App Router, Server Actions, `proxy.ts`), React 19, TypeScript |
| UI | Tailwind CSS v4, Komponenten im shadcn/ui-Stil, lucide-Icons |
| Datenbank/Auth | Supabase (Postgres mit Row Level Security, Supabase Auth) |
| KI | austauschbarer Provider (`src/lib/ai/provider.ts`); Standard ist Anthropic Claude |
| Zahlungen | Stripe Checkout, Kundenportal und signierte Webhooks |
| Hosting | Vercel (Region `fra1`), Supabase EU-Region |
| Tests | Vitest (Unit, DB/RLS, API) und Playwright (E2E, Desktop und Mobil) |

## Lokale Entwicklung

### Voraussetzungen

* Node.js 22 oder neuer
* Docker (für die lokale Supabase-Instanz)

### 1. Abhängigkeiten installieren

```bash
npm install
```

### 2. Supabase lokal starten

```bash
npx supabase start
```

Beim ersten Start werden alle Migrationen aus `supabase/migrations` eingespielt. Die Ausgabe enthält `API_URL`, `ANON_KEY` und `SERVICE_ROLE_KEY`. Die Werte lassen sich jederzeit mit `npx supabase status` erneut anzeigen.

Der lokale Mailserver (Mailpit) läuft unter <http://127.0.0.1:54324>. Dort landen alle Auth-E-Mails, zum Beispiel „Passwort vergessen“.

> Falls der Abruf der Docker-Images aus der Standard-Registry blockiert ist, hilft `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io npx supabase start`.

### 3. Umgebungsvariablen

```bash
cp .env.example .env.local
```

Trage die Werte aus `npx supabase status` ein. Zusätzlich brauchst du `RATE_LIMIT_SALT` und `CRON_SECRET`, die du so erzeugen kannst:

```bash
openssl rand -hex 32
```

Optionale Dienste:

* **KI:** Mit `AI_PROVIDER=disabled` antwortet der Assistent ohne KI. Er erkennt dann weiterhin Notfälle und Beschwerden und nimmt Kontaktdaten auf. Für echte KI-Antworten setzt du `AI_PROVIDER=anthropic` und `ANTHROPIC_API_KEY`. Der Anbieter ist kostenpflichtig.
* **Stripe:** Ohne `STRIPE_SECRET_KEY` und `STRIPE_WEBHOOK_SECRET` zeigt das Dashboard „Zahlungsabwicklung nicht eingerichtet“. Die Testphase läuft trotzdem.

Lege niemals echte Schlüssel im Code oder in `.env.example` ab. `.env.local` ist per `.gitignore` ausgeschlossen.

### 4. Starten

```bash
npm run dev
```

Die Anwendung läuft dann unter <http://localhost:3000>. Registriere dich unter `/registrieren`. Lokal ist die E-Mail-Bestätigung abgeschaltet, deshalb geht es direkt ins Onboarding.

### 5. Ersten Plattform-Admin anlegen

Admins werden nur per SQL angelegt. Es gibt dafür keine Oberfläche, damit sich niemand selbst zum Admin machen kann.

```bash
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
  -c "insert into public.platform_admins (user_id) select id from auth.users where email = 'admin@example.com';"
```

In Produktion führst du denselben Befehl im SQL-Editor des Supabase-Projekts aus. Der Admin-Bereich liegt unter `/admin`.

### 6. Widget testen

Unter **Dashboard → KI-Mitarbeiter → Website-Chat** steht der Einbettungscode:

```html
<script src="http://localhost:3000/widget.js" data-business-id="hw_…" async></script>
```

Die `data-business-id` ist öffentlich und kein Geheimnis. Welcher Betrieb dahintersteht, entscheidet ausschließlich der Server.

## Tests

| Befehl | Inhalt |
| --- | --- |
| `npm test` | Unit-Tests: Verfügbarkeiten, Feiertage, Guardrails, Prompt, Summen |
| `npm run test:db` | Gegen die lokale Supabase: RLS und Mandantentrennung (alle Tabellen, Katalogprüfung; DB-Verbindung über `SUPABASE_DB_URL`, Standard lokal Port 54322), Rollen, Doppelbuchung, Feedback-Integrität, Angebots-/Rechnungsfreigabe, Widget-API, Stripe-Webhooks, Cron |
| `npm run test:e2e` | Playwright gegen den Produktionsbuild (vorher `npm run build`): Registrierung → Onboarding → Dashboard, Login/Logout, Passwort vergessen, Anfragen, Mandantentrennung in der Oberfläche, Admin-Schutz, Widget auf fremder Website, Mobilansicht |
| `npm run test:all` | Alles inklusive Typecheck, Lint und Build |

Die Datenbank- und E2E-Tests legen eigene Test-Betriebe an und räumen sie anschließend wieder auf.

## Projektstruktur (Kurzfassung)

```
src/app/(marketing)    Öffentliche Website und Rechtstexte (Entwürfe)
src/app/(auth)         Login, Registrierung, Passwort vergessen/neu
src/app/onboarding     Einrichtung des KI-Mitarbeiters
src/app/dashboard      Dashboard (12 Bereiche, im Vorführmodus 4, siehe VORFUEHRMODUS.md)
src/app/admin          Plattform-Admin (separat geprüft)
src/app/api            Widget-API, Stripe-Webhook, Cron
src/lib                Auth-DAL, KI, Termine, Billing, Widget, Sicherheit
public/widget.js       Einbettbares Chatwidget (Vanilla JS, Shadow DOM)
supabase/migrations    Schema, RLS, Trigger
tests/                 unit · db · api · e2e
```

## Deployment (erst nach Freigabe)

Ein produktives Deployment, kostenpflichtige Dienste und das Anlegen von Stripe-Produkten erfolgen erst nach ausdrücklicher Freigabe. Die Checkliste dafür steht in [ROADMAP.md](./ROADMAP.md#vor-dem-produktiven-livegang-checkliste).

Schutz vor ungewollten Deployments: In `vercel.json` steht `"git": { "deploymentEnabled": { "main": false } }`. Ein Push oder Merge auf `main` löst damit kein automatisches Production-Deployment aus, auch wenn das Repository mit Vercel verbunden ist. Preview-Deployments anderer Branches bleiben möglich. Achtung: Der Import-Assistent von Vercel schließt mit einem Deployment ab, unabhängig von dieser Einstellung. Erst importieren, wenn Umgebungsvariablen und Freigabe vorliegen. Für den Livegang die Zeile entfernen oder Deployments gezielt von Hand auslösen.

Kurzfassung der Schritte:

1. Supabase-Projekt in der EU anlegen und `npx supabase db push` ausführen.
2. Auth-E-Mail-Bestätigung und SMTP einrichten, E-Mail-Versand über Scaleway konfigurieren (siehe [EMAIL.md](./EMAIL.md)).
3. Das Vercel-Projekt anlegen (Region `fra1`) und die Umgebungsvariablen aus `.env.example` setzen.
4. Den Cron aus `vercel.json` aktivieren (`/api/cron/cleanup`, Bearer `CRON_SECRET`).
5. In Stripe Produkte und Preise anlegen und die Preis-IDs unter `/admin/tarife` eintragen. Dann den Webhook auf `/api/stripe/webhook` setzen, mit diesen Events:
   * `checkout.session.completed`
   * `customer.subscription.*`
6. Impressum, Datenschutzerklärung und AGB anwaltlich prüfen lassen. Sie sind im Code als **Entwurf** gekennzeichnet.
