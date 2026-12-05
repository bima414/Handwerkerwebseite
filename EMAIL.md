# E-Mail-Versand

HandwerkAI verschickt E-Mails über Scaleway Transactional Email (TEM). Scaleway ist ein französischer Anbieter, der Dienst läuft ausschließlich in der Region `fr-par` (Paris).

## Was verschickt wird

Benachrichtigungen an den Betrieb: Jede interne Benachrichtigung (neue Anfrage, Rückrufwunsch, Terminanfrage, Übergabe an das Team, negative Bewertung, Zahlungsproblem) landet zusätzlich als E-Mail bei der Adresse aus den Betriebsdaten. Der Betrieb kann das unter Einstellungen > E-Mail-Benachrichtigungen abschalten. Ein Datenbank-Trigger legt dafür einen Eintrag in `email_outbox` an. Versendet wird direkt nach der Anfrage (`after()`), vorübergehende Fehler (HTTP 429, 5xx, Netzwerk) werden bis zu fünfmal wiederholt (nach 1, 5, 30 und 120 Minuten). Die Wiederholungen übernimmt `/api/cron/email`; auf Vercel Hobby sind Crons nur einmal täglich möglich, deshalb ruft auch `/api/cron/cleanup` den Versand auf. Für zeitnahe Wiederholungen `/api/cron/email` von einem externen Cron-Dienst alle 5 Minuten mit `Authorization: Bearer $CRON_SECRET` aufrufen.

Bewertungsbitten an Kunden: Nur wenn in der Kundenakte eine Einwilligung hinterlegt ist (BGH, Urteil vom 10.07.2018, VI ZR 225/17). Dann zeigt die Anfrage nach Abschluss den Knopf „Per E-Mail an … senden“. Absendername ist der Name des Betriebs, Antworten gehen per Reply-To an die Adresse des Betriebs. Der Einmal-Link wird nicht gespeichert; `email_outbox` protokolliert nur, ob der Versand geklappt hat. Schlägt er fehl, bekommt der Betrieb den Link zum Kopieren und einen mailto-Link für sein eigenes Mailprogramm.

`email_outbox` ist nur mit der Service-Role erreichbar. Eingeloggte Nutzer sehen die Tabelle nicht, auch nicht für den eigenen Betrieb (Test: `tests/api/email-outbox.test.ts`).

Ohne Konfiguration (`EMAIL_PROVIDER=disabled`) geht nichts raus. Benachrichtigungen bleiben im Dashboard, Einträge in der Warteschlange bleiben auf `pending` und werden nach dem Einschalten verschickt.

## Einrichtung bei Scaleway

1. Konto unter console.scaleway.com anlegen, Projekt wählen.
2. Transactional Email > Domain hinzufügen, z. B. `mail.ihre-domain.de`. Eine eigene Subdomain hält die Reputation der Hauptdomain getrennt.
3. Die angezeigten DNS-Einträge beim Domain-Anbieter setzen: SPF (TXT), DKIM (TXT) und einen DMARC-Eintrag (`_dmarc`, TXT, z. B. `v=DMARC1; p=none; rua=mailto:dmarc@ihre-domain.de`). Warten, bis Scaleway die Domain als geprüft anzeigt.
4. IAM > Applications: eine Anwendung „handwerkai-mail“ anlegen, eine Policy mit Rechten für Transactional Email nur in diesem Projekt zuweisen und einen API-Schlüssel erzeugen.
5. Umgebungsvariablen setzen (Vercel > Settings > Environment Variables bzw. `.env.local`):

```
EMAIL_PROVIDER=scaleway
SCW_SECRET_KEY=<Secret Key aus Schritt 4>
SCW_PROJECT_ID=<Projekt-ID>
SCW_REGION=fr-par
EMAIL_FROM=noreply@mail.ihre-domain.de
EMAIL_FROM_NAME=HandwerkAI
```

6. Den Auftragsverarbeitungsvertrag von Scaleway abschließen bzw. dokumentieren und Scaleway in der Datenschutzerklärung als Empfänger nennen.

Neue Konten haben bei Scaleway anfangs engere Versandgrenzen. Kosten im Tarif „Essential“: 300 E-Mails pro Monat inklusive, danach 0,25 € je 1.000 E-Mails (Stand Dezember 2026, Preisseite: https://scaleway.com/en/transactional-email-tem).

## Auth-E-Mails (Supabase)

Bestätigungs- und Passwort-Mails verschickt Supabase selbst. Im Supabase-Dashboard unter Authentication > SMTP Settings eintragen:

- Host: `smtp.tem.scaleway.com`
- Port: `587` (STARTTLS) oder `465` (TLS)
- Benutzername: Projekt-ID
- Passwort: Secret Key aus Schritt 4
- Absender: dieselbe Adresse wie `EMAIL_FROM`

## Lokal testen

`npm test` prüft Inhalte und die Scaleway-Anbindung mit nachgebildetem `fetch`. `npm run test:db` startet einen kleinen HTTP-Server, der die Scaleway-API nachbildet (`SCW_TEM_API_URL`), und prüft Warteschlange, Wiederholung und Mandantentrennung. Ein echter Versand braucht eine verifizierte Domain.
