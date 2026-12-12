# KI-Mitarbeiter am Telefon und per WhatsApp

Stand: 11.12.2026. Beides ist fertig gebaut und getestet, aber ausgeschaltet. Solange die Schalter unten nicht gesetzt sind, antworten die Webhooks mit 404, es entstehen keine Kosten und es wird nichts gespeichert.

## Was der Kunde erlebt

Telefon: Der Betrieb behält seine Nummer. Er stellt an seinem Telefon eine Rufumleitung bei Nichtannahme auf die KI-Nummer ein. Geht niemand ran, meldet sich der Assistent, sagt, dass er eine KI ist und dass die Angaben gespeichert werden, und fragt nach dem Anliegen. Danach fragt er nach Name und Ort. Die Rufnummer des Anrufers ist bekannt, er fragt nur nach einer Nummer, wenn sie unterdrückt ist. Am Ende verabschiedet er sich. Im Dashboard steht sofort eine Anfrage mit Status "Rückruf nötig", auch wenn der Anrufer nach dem ersten Satz auflegt.

WhatsApp: Der Kunde schreibt an die WhatsApp-Nummer des Betriebs. Beim ersten Kontakt kommt eine Begrüßung mit KI-Hinweis und, falls hinterlegt, dem Link zur Datenschutzerklärung. Danach antwortet derselbe KI-Mitarbeiter wie im Website-Chat. Die Anfrage landet mit WhatsApp-Nummer und Profilname im Dashboard.

In beiden Kanälen gelten dieselben Schutzregeln wie im Widget: Notfälle (Brand, Gas, Wasser an Elektrik usw.) bekommen ohne Sprachmodell den 112-Hinweis und eine dringende Benachrichtigung, Beschwerden gehen an einen Menschen, erfundene Preise und verbindliche Zusagen werden verworfen. Termine werden über diese Kanäle nicht gebucht, das Team ruft zurück.

Ohne KI (AI_PROVIDER=disabled, wie derzeit auf Staging) oder wenn die KI zu lange braucht, läuft ein fester Ablauf: Anliegen, Name, bei unterdrückter Nummer die Rückrufnummer. Die Ansage sagt dann "automatischer Assistent" statt "künstliche Intelligenz".

## Technik in Kürze

- Telefon über Twilio Programmable Voice. Jede Gesprächsrunde ist ein normaler HTTP-Aufruf (`<Gather input="speech">`): Twilio wandelt die Sprache in Text, unser Server antwortet mit Text, Twilio liest ihn vor. Kein dauerhaft laufender Server, passt zu Vercel. Webhook: `/api/telefon/twilio`.
- WhatsApp über die Cloud API von Meta direkt, ohne Zwischenhändler. Webhook: `/api/whatsapp/meta`. Meta bekommt sofort ein 200, die Antwort wird danach erzeugt und gesendet.
- Jeder Aufruf wird geprüft: Twilio-Signatur (HMAC-SHA1 mit dem Auth Token), Meta-Signatur (HMAC-SHA256 mit dem App-Secret). Doppelt zugestellte WhatsApp-Nachrichten werden nur einmal beantwortet.
- Welche Nummer zu welchem Betrieb gehört, steht in `channel_numbers`. Nur der Plattform-Admin trägt Nummern ein (Admin-Bereich, Seite des Betriebs, Karte "Telefon und WhatsApp"). Der Betrieb sieht seine Nummern und die Anleitung zur Rufumleitung unter KI-Mitarbeiter.
- Unterhaltungen, Nachrichten, Kunden und Anfragen liegen in denselben Tabellen wie beim Widget, mit Herkunft "Telefon" bzw. "WhatsApp". Zugriff nur über geprüfte Datenbankfunktionen (`channel_*`, `widget_*`), Mandantentrennung per RLS und Tests.
- Telefonnummern gehen nicht an die KI. In Hilfstabellen (Rate Limits, Duplikatprüfung) stehen nur Hashes.
- Kostenschutz: pro Betrieb höchstens 500 Gesprächsrunden am Telefon und 3.000 WhatsApp-Nachrichten am Tag, pro Anrufer 40 Runden und pro WhatsApp-Absender 30 Nachrichten in der Stunde, höchstens 8 Runden pro Anruf.
- Freigabe pro Tarif: Funktionen "KI-Telefonassistent" und "WhatsApp-Assistent" (Admin, Tarife). Sie sind noch in keinem Tarif enthalten.

## Kosten (Listenpreise, nicht gemessen)

Twilio, Stand der Preisseite Oktober 2026 (https://www.twilio.com/en-us/voice/pricing/de): deutsche Ortsnummer 1,35 US-Dollar im Monat, eingehende Anrufe 0,01 US-Dollar pro Minute. Die Spracherkennung kostet laut Twilio 0,02 US-Dollar pro Gesprächsrunde, die Sprachausgabe mit Neural-Stimmen 0,0032 US-Dollar pro 100 Zeichen. Dazu kommt die KI.

Grobe Rechnung für einen Anruf von 2 Minuten mit 4 Runden: 2 Cent Minuten, 8 Cent Spracherkennung, 2 Cent Sprachausgabe, rund 9 Cent KI (Schätzung aus ki-und-preise, Sonnet). Zusammen etwa 20 US-Cent. Bei 50 Anrufen im Monat sind das rund 10 Dollar plus 1,35 Dollar für die Nummer, pro Betrieb. Diese Zahlen müssen in die Tarife einfließen und sind vor dem Verkauf mit echten Anrufen zu messen.

WhatsApp (https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing): Meta berechnet seit Juli 2025 pro Vorlagen-Nachricht. Antworten innerhalb von 24 Stunden nach einer Kundennachricht sind kostenlos. Die Plattform schreibt Kunden nie von sich aus an, deshalb fallen bei Meta keine Kosten an, nur die KI.

## Einschalten (nur mit Matans Okay)

Voraussetzung für eine deutsche Ortsnummer bei Twilio: Gewerbeanmeldung oder Handelsregisterauszug und eine Adresse im Ortsnetz der Nummer, keine Privatpersonen (https://www.twilio.com/en-us/guidelines/de/regulatory). Vorher Twilio-Konto, Meta-Unternehmensverifizierung und AVVs klären (siehe unten).

Umgebungsvariablen in Vercel (Scope erst Preview, später Production):

| Variable | Wert |
| --- | --- |
| `CHANNEL_SECRET` | Zufallswert, mindestens 32 Zeichen (`openssl rand -hex 32`). Nie ändern, sonst laufen offene WhatsApp-Gespräche neu an. |
| `PHONE_PROVIDER` | `twilio` (sonst aus) |
| `TWILIO_AUTH_TOKEN` | Auth Token aus der Twilio Console |
| `TWILIO_VOICE` | optional, Standard `Polly.Vicki-Neural` |
| `WHATSAPP_PROVIDER` | `meta` (sonst aus) |
| `WHATSAPP_APP_SECRET` | App-Secret der Meta-App |
| `WHATSAPP_VERIFY_TOKEN` | selbst gewählter Zufallswert, mindestens 16 Zeichen |
| `WHATSAPP_ACCESS_TOKEN` | dauerhafter Token eines System-Nutzers mit Berechtigung whatsapp_business_messaging |
| `WHATSAPP_GRAPH_VERSION` | optional, Standard `v23.0`; vor dem Einschalten mit der aktuellen Version bei Meta abgleichen |

`NEXT_PUBLIC_APP_URL` muss genau die Adresse sein, die bei Twilio als Webhook eingetragen ist, sonst schlägt die Signaturprüfung fehl.

Twilio: Phone Numbers, Manage, Active numbers, Nummer öffnen, Voice Configuration, "A call comes in": Webhook `https://<domain>/api/telefon/twilio`, HTTP POST. Auf Staging mit Vercel Authentication den Bypass-Parameter für Automatisierung an die URL hängen.

Meta: In der Meta-App unter WhatsApp, Configuration, Webhook: Callback-URL `https://<domain>/api/whatsapp/meta`, Verify Token = `WHATSAPP_VERIFY_TOKEN`, Feld `messages` abonnieren.

Dann im Admin-Bereich beim Betrieb die Nummer zuordnen (Telefon: Twilio-Nummer im Format +49..., WhatsApp: Phone-Number-ID) und im Tarif die Funktion freischalten. Zum Schluss stellt der Betrieb die Rufumleitung ein (Anleitung steht in seinem Dashboard).

## Bekannte Grenzen

- Vor dem Pilottest offen (braucht echte Konten): Testanruf mit Twilio, Wartezeit aus duration_ms auswerten, deutsche Spracherkennung und Stimme anhören, WhatsApp für mehrere Betriebe (nächster Punkt) mit Meta klären.
- Mehrere Betriebe bei WhatsApp: Der Code nutzt einen einzigen Zugangstoken der Plattform. Das passt, solange die Nummern der Betriebe in Konten liegen, auf die dieser Token Zugriff hat. Nach meinem Stand sieht Meta für Plattformen wie diese das Modell "Tech Provider" mit "Embedded Signup" vor: Jeder Betrieb behält sein eigenes WhatsApp-Business-Konto und gibt der Plattform Zugriff. Das ist noch nicht gebaut und vor dem ersten WhatsApp-Kunden mit Meta zu klären.
- Mit eingeschalteter KI sagt der Assistent nach jedem Satz des Anrufers sofort "Einen Moment bitte" und holt die Antwort in einem zweiten Aufruf. Die Wartezeit danach ist nicht gemessen. Jede Antwort speichert sie in den Nachrichtendaten als duration_ms, damit sie im Pilottest ausgewertet werden kann.
- Antworten aus dem Dashboard gehen per WhatsApp an den Kunden, aber nur bis 24 Stunden nach seiner letzten Nachricht (Regel von Meta) und nur, wenn für den Betrieb genau eine WhatsApp-Nummer aktiv ist. Wer antwortet, übernimmt das Gespräch, die KI pausiert. Neue Kundennachrichten melden sich dann als Benachrichtigung.
- Nicht gegen echte Twilio- und Meta-Konten getestet (es gibt noch keine). Getestet sind Signaturen, Abläufe, Datenbank und Mandantentrennung mit nachgebauten Anfragen.
- Ein Betrieb, der WhatsApp schon in der WhatsApp-Business-App nutzt, kann dieselbe Nummer nur mit Metas Parallelbetrieb ("Coexistence") an die Cloud API anschließen. Vor dem ersten Kunden prüfen.

## Für den Anwalt

1. KI-Kennzeichnung: Reicht die Ansage "Ich bin eine künstliche Intelligenz" am Gesprächsbeginn (Telefon) bzw. in der ersten Nachricht (WhatsApp) für die Transparenzpflicht nach Art. 50 KI-Verordnung? Genauer Wortlaut steht in `src/lib/channels/script.ts`.
2. Datenschutz-Information am Telefon (Art. 13 DSGVO): Die Ansage nennt nur die Speicherung. Reicht ein Verweis auf die Datenschutzerklärung des Betriebs, oder muss mehr vorgelesen werden?
3. Aufzeichnung: Es wird kein Ton gespeichert. Twilio wandelt die Sprache in Text, gespeichert wird nur der Text. Ist das mit § 201 StGB und der Information an den Anrufer vereinbar? Speichert Twilio selbst Ton oder Text, und wie lange?
4. Auftragsverarbeitung: Twilio (USA) und Meta als weitere Unterauftragsverarbeiter in den AVV mit jedem Betrieb aufnehmen. Drittlandübermittlung prüfen (Data Privacy Framework, Standardvertragsklauseln), dazu die von Twilio eingesetzten Spracherkennungs-Anbieter.
5. Rufnummer: Auf wen läuft die Twilio-Ortsnummer, auf Matans Firma oder auf den Betrieb? Twilio verlangt Unterlagen des Nutzers mit Adresse im Ortsnetz. Klären, wer gegenüber Twilio und der Bundesnetzagentur Nutzer der Nummer ist.
6. WhatsApp: Metas Geschäfts- und Messaging-Richtlinien (KI-Kundenservice eines Betriebs ist erlaubt, allgemeine KI-Assistenten sind seit 15.01.2026 eingeschränkt). Bestätigen, dass der Einsatz als Kundenservice eines Handwerksbetriebs darunter fällt.
7. Notfälle: Haftung, wenn die KI einen Notfall nicht erkennt. Der feste 112-Hinweis greift nur bei erkannten Stichworten.
8. Datenschutzerklärung der Betriebe und der Plattform um Telefon und WhatsApp ergänzen, Löschfristen wie beim Chat.
