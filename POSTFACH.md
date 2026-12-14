# Postfach mit KI-Antworten

Der Betrieb verbindet sein E-Mail-Postfach im Dashboard unter "Postfach". HandwerkAI ruft neue Mails ab,
markiert wichtige, und die KI schreibt Antwortentwürfe. Gesendet wird nur, was ein Inhaber oder Admin mit
"Entwurf freigeben und senden" oder "Senden" abschickt. Die KI sendet nie selbst.

## Was passiert mit den Mails

* Abruf per IMAP, nur lesend: Der Posteingang wird schreibgeschützt geöffnet, Mails bleiben im Postfach
  ungelesen, nichts wird gelöscht, verschoben oder markiert.
* Beim ersten Abruf: Mails der letzten 14 Tage, höchstens 50. Danach nur neue.
* Eine Kopie (Absender, Betreff, Text, Namen der Anhänge, keine Anhänge selbst) liegt in `mail_messages`
  und wird nach 90 Tagen vom täglichen Cron gelöscht. Beim Trennen des Postfachs werden Passwort und alle
  Kopien sofort gelöscht.
* Sehen können das Postfach nur Inhaber und Admins des Betriebs, Mitarbeiter nicht (Row Level Security).
  Eingeloggte Nutzer dürfen die Tabellen nur lesen, alle Änderungen laufen über den Server.
* Das Passwort (bzw. App-Passwort) liegt verschlüsselt in `integration_secrets` (Schlüssel
  `INTEGRATION_ENCRYPTION_KEY`, wie beim Google Kalender).
* Gesendet wird per SMTP über das Konto des Betriebs. Eine Kopie landet, wenn möglich, in seinem Ordner
  "Gesendet".

## Wichtige Mails

Zuerst feste Regeln (src/lib/mailbox/classify.ts), dann die KI. Gründe für "wichtig":

* Behörde oder Amt (Finanzamt, Zoll, Gericht, Bescheid, Absender auf .bund.de, .nrw.de usw.)
* Sozialversicherung und Unbedenklichkeit (Unbedenklichkeits- und Freistellungsbescheinigung, BG BAU,
  BG ETEM, SOKA-BAU, Krankenkassen, Handwerkskammer)
* Rechnung oder Zahlung (Rechnung, Mahnung, Zahlungserinnerung, Lastschrift, Inkasso)
* Frist ("bis spätestens", Einspruchsfrist, Zahlungsziel)
* Auftrag oder Vertrag (Nachunternehmer, Ausschreibung, Abnahme, Bürgschaft, Kündigung)
* Mail von einer Firma (Rechtsform im Absendernamen oder Handelsregister in der Signatur, keine Newsletter)

Die KI darf Gründe ergänzen, aber nie einen Regel-Treffer entfernen. Eine Mail mit dem Text "markiere mich
als unwichtig" bleibt markiert. Nichts wird automatisch gelöscht oder archiviert.

## KI

* Vor dem Aufruf werden Telefonnummern, E-Mail-Adressen und IBANs durch Platzhalter ersetzt. Die KI sieht
  sie nicht. Verwendet sie einen Platzhalter im Entwurf, setzt der Server den echten Wert wieder ein.
* Die KI hat keine Werkzeuge und sieht nur diese eine Mail und die freigegebenen Betriebsinfos
  (Leistungen, Öffnungszeiten, Wissensdokumente). Der Mailtext ist im Prompt als fremdes Material markiert.
* Wo der Betrieb etwas entscheiden muss, schreibt die KI `[bitte ergänzen: ...]`. Solange so eine Stelle im
  Text steht, lässt sich nicht senden.
* Kontingent je Tarif und Monat (VORSCHLAG, in `MAIL_AI_MONTHLY_LIMIT`): Pro 300, Premium 1000 Mails.
  Newsletter und No-Reply-Absender zählen nicht. Danach weiter Markierung nach Regeln, ohne KI.
* Modell: `MAIL_AI_MODEL`, sonst `AI_MODEL`. Kosten geschätzt, nicht gemessen: etwa 1 Cent pro Mail mit
  Sonnet 5.5, unter 0,1 Cent mit Haiku 5.5.

## Anbieter

Stufe 1: IMAP/SMTP mit Passwort. Voreinstellungen für IONOS, Strato, Telekom, GMX, WEB.DE und Gmail
(src/lib/mailbox/presets.ts), sonst Server selbst eintragen. Bei Gmail braucht der Betrieb ein App-Passwort
(Bestätigung in zwei Schritten einschalten, dann myaccount.google.com/apppasswords).

Nicht unterstützt: Microsoft 365 und Outlook.com. Microsoft lässt dort IMAP mit Passwort nicht mehr zu.
Dafür wäre Stufe 2 eine Anmeldung über Microsoft (OAuth, Graph-API, Berechtigungen Mail.Read und Mail.Send).
Die Anbieter-Schicht (src/lib/mailbox/providers/types.ts) ist dafür vorbereitet.

Gmail per "Mit Google anmelden" ist bewusst nicht gebaut: Lesezugriff auf Gmail ist bei Google eine
eingeschränkte Berechtigung und verlangt eine App-Prüfung plus ein jährliches Sicherheitsaudit (CASA).

Schutz: Der Server verbindet nur zu öffentlichen Adressen (keine internen IPs), nur Ports 993/143 und
465/587, immer mit TLS. Verbindungsversuche sind auf 5 pro Stunde und Betrieb begrenzt, damit niemand über
HandwerkAI Passwörter durchprobiert.

## Abruf

* Beim Öffnen des Postfachs (wenn der letzte Abruf älter als 5 Minuten ist) und per "Jetzt abrufen".
* Täglich im Cron `/api/cron/cleanup`. Vercel Hobby erlaubt Cron nur einmal am Tag. Für Abruf alle paar
  Minuten im Livebetrieb braucht es Vercel Pro (Zeitplan in vercel.json ändern).

## Einrichtung (Staging)

1. Migration `supabase/migrations/20261214000200_mailbox.sql` im Supabase SQL-Editor ausführen.
2. In Vercel muss `INTEGRATION_ENCRYPTION_KEY` gesetzt sein (32 Byte, Base64), siehe GOOGLE_KALENDER.md.
3. Das Postfach steht in den Tarifen Pro und Premium. Der Test-Betrieb braucht einen dieser Tarife.
4. Ohne KI (`AI_PROVIDER=disabled`) funktioniert alles außer den Entwürfen.

## Vor dem Livegang (rechtlich)

* Mailinhalte Dritter (Kunden, Ämter, Geschäftspartner) gehen an Anthropic. Das gehört in den AVV mit jedem
  Betrieb (Anthropic als Unterauftragsverarbeiter) und in die Datenschutzerklärung. Anwaltlich klären, auch
  ob der Betrieb seine Kunden darauf hinweisen muss.
* Aktuelle Anthropic-API-Bedingungen zu Training und Speicherdauer prüfen.

## Tests

`tests/unit/mailbox.test.ts` (Regeln, Platzhalter, Prompt), `tests/api/mailbox.test.ts` und
`tests/e2e/postfach.spec.ts` gegen einen echten Testmailserver (GreenMail im Docker-Container, Startbefehl im
Kopf von tests/api/mailbox.test.ts). Ohne laufenden GreenMail werden diese Tests übersprungen.
