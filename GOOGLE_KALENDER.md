# Google Kalender einrichten

Mit dieser Anbindung sieht HandwerkAI, wann ein Betrieb in seinem Google Kalender schon verplant ist, und bietet
im Website-Chat zu diesen Zeiten keine Termine an. Bestätigt der Betrieb einen Termin im Dashboard, trägt
HandwerkAI ihn als "Kundentermin (HandwerkAI)" in den Google Kalender ein und löscht ihn bei einer Absage.

Was HandwerkAI dabei sieht und schickt:

* Lesen: nur "belegt von bis" im Hauptkalender (Berechtigung `calendar.freebusy`). Titel, Orte und Teilnehmer
  der privaten Termine sieht HandwerkAI nicht.
* Schreiben: nur eigene Einträge (Berechtigung `calendar.events.owned`). Der Eintrag enthält keinen Kundennamen,
  keine Telefonnummer und keine Adresse, nur die Zeit und einen Link ins Dashboard.
* Der Zugang (Refresh-Token) liegt verschlüsselt in der Tabelle `integration_secrets`. Der Schlüssel steht nur
  in der Umgebungsvariable `INTEGRATION_ENCRYPTION_KEY`, nicht in der Datenbank. Eingeloggte Nutzer kommen an
  die Tabelle gar nicht heran, auch nicht an die Zeile des eigenen Betriebs.
* Die KI nennt weiterhin keine Uhrzeiten selbst. Freie Zeitfenster zeigt das System, verbindlich wird ein Termin
  erst, wenn der Betrieb ihn bestätigt (außer der Betrieb schaltet "automatisch bestätigen" in den Terminregeln ein).
* Ist Google nicht erreichbar oder der Zugriff widerrufen, bietet der Chat keine Termine an und bittet um
  Kontaktdaten. Lieber kein Vorschlag als ein Vorschlag in einer belegten Zeit.

## Kosten

Die Google Calendar API ist kostenlos. Ein Google-Cloud-Projekt kostet nichts, solange keine kostenpflichtigen
Dienste aktiviert werden. Ein Rechnungskonto ist für diese Anbindung nicht nötig.

## Schritte in der Google Cloud Console

1. https://console.cloud.google.com öffnen, mit dem Google-Konto anmelden, das HandwerkAI betreiben soll
   (später das Firmenkonto).
2. Oben "Projekt auswählen", dann "Neues Projekt", Name zum Beispiel `handwerkai`.
3. Menü "APIs und Dienste", dann "Bibliothek": "Google Calendar API" suchen und aktivieren.
4. Menü "Google Auth Platform" (früher "OAuth-Zustimmungsbildschirm"):
   * Branding: App-Name `HandwerkAI`, Support-E-Mail, Link zur Startseite und zur Datenschutzerklärung.
   * Zielgruppe: "Extern". Status zunächst "Testen" lassen und unter "Testnutzer" die Google-Konten eintragen,
     die verbinden dürfen (zuerst das eigene).
   * Datenzugriff: die beiden Berechtigungen hinzufügen:
     `https://www.googleapis.com/auth/calendar.freebusy` und
     `https://www.googleapis.com/auth/calendar.events.owned`.
5. "Clients", dann "Client erstellen", Typ "Webanwendung". Unter "Autorisierte Weiterleitungs-URIs" eintragen:
   * lokal: `http://localhost:3000/api/integrations/google/callback`
   * Staging: `https://<staging-adresse>/api/integrations/google/callback`
6. Client-ID und Clientschlüssel kopieren.

## Umgebungsvariablen (Vercel oder `.env.local`)

| Variable | Wert |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Client-ID aus Schritt 6 |
| `GOOGLE_CLIENT_SECRET` | Clientschlüssel aus Schritt 6 (geheim) |
| `INTEGRATION_ENCRYPTION_KEY` | neu erzeugen: `openssl rand -base64 32` (geheim, nie wieder ändern, solange Betriebe verbunden sind) |

Ohne diese drei Werte zeigt das Dashboard "auf dem Server noch nicht eingerichtet", und der Chat arbeitet wie bisher
nur mit dem HandwerkAI-Kalender.

## Datenbank

Die Migration `supabase/migrations/20261211000300_google_calendar.sql` muss auf der jeweiligen Datenbank laufen
(Supabase SQL-Editor). Sie legt `integration_secrets` an und ergänzt `appointments.external_calendar`.

## Grenzen im Teststatus und vor dem Livegang

* Im Status "Testen" können nur die eingetragenen Testnutzer verbinden, Google zeigt einen Warnhinweis, und die
  Verbindung läuft nach einigen Tagen ab (dann im Dashboard "Neu verbinden"). Für Piloten reicht das.
* Für echte Kunden muss die App bei Google verifiziert werden, weil beide Berechtigungen als sensibel gelten:
  verifizierte Domain (Google Search Console), Datenschutzerklärung auf derselben Domain mit Beschreibung des
  Kalenderzugriffs, ein kurzes Demovideo des Ablaufs auf Englisch, Begründung je Berechtigung. Google nennt bis zu
  zehn Tage Prüfdauer.
* Die Datenschutzerklärung und der AVV mit den Betrieben müssen Google als Empfänger der Terminzeiten nennen
  (Teil der anwaltlichen Prüfung).
