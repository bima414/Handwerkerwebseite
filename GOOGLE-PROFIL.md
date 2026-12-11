# Google-Unternehmensprofil

Stand: Dezember 2026. Es ist kein Google-Konto, kein Cloud-Projekt und kein API-Schlüssel angelegt.

## Was heute ohne Google-API funktioniert

Der Betrieb verknüpft sein Profil selbst, die Anleitung steht im Dashboard unter "Betriebsseite":

1. Website-Feld im Profil: Adresse der Betriebsseite, z. B. `https://<app>/betrieb/elektro-berger-rosenheim` (nur für Betriebe ohne eigene Website).
2. Terminlink ("Profil bearbeiten", Buchungen, "Link hinzufügen"): `https://<app>/betrieb/<adresse>#chat`. Der Link öffnet die Seite mit offenem Chatfenster.
3. Link zum eigenen Google-Eintrag im Dashboard eintragen: Die Betriebsseite zeigt dann "Bewertungen auf Google ansehen" und nennt den Eintrag in den strukturierten Daten (`sameAs`).

Die Betriebsseite liefert strukturierte Daten nach schema.org (`Electrician`, `Plumber`, `HousePainter`, `RoofingContractor`, sonst `HomeAndConstructionBusiness`) mit Adresse, Telefon, Arbeitszeiten, Einzugsgebiet und Leistungen.

Quelle zu den Links im Profil: https://support.google.com/business/answer/6218037?hl=de

## Was eine API-Anbindung zusätzlich könnte

- Website- und Terminlink für den Betrieb automatisch setzen, statt ihn abtippen zu lassen.
- Neue Google-Bewertungen ins Dashboard holen und Antworten dort schreiben (mit Freigabe durch den Betrieb).

Einschränkung laut Google: Links für lokale Aktionen (z. B. "Termin vereinbaren") lassen sich nicht über die Business Profile API setzen. Das bleibt also ein Handgriff des Betriebs.

## Voraussetzungen für den API-Zugang (vor dem Bau prüfen)

Laut https://developers.google.com/my-business/content/prereqs:

- Google-Konto und Projekt in der Google Cloud Console, dazu ein Organisationskonto.
- Ein Unternehmensprofil, das seit mindestens 60 Tagen bestätigt und aktiv ist, mit eingetragener Website.
- Antrag über das "GBP API contact form" ("Application for Basic API Access") mit der Projektnummer, gestellt von einer E-Mail-Adresse, die Inhaber oder Verwalter des Profils ist.
- Bis zur Freigabe steht das Kontingent auf 0 Anfragen pro Minute, nach Freigabe auf 300.

Folgen für HandwerkAI: Den Antrag stellt der Plattformbetreiber erst nach der Gründung (Organisationskonto, eigene Domain). Jeder Betrieb müsste den Zugriff per OAuth erlauben; dafür braucht es eine geprüfte OAuth-Zustimmungsseite, einen Eintrag in `integrations` (Tabelle existiert, Schreibzugriff nur serverseitig) und eine Ergänzung der Datenschutzerklärung und des AVV um Google als Empfänger.

## Offene Entscheidungen

- Lohnt sich der Antrag? Erst entscheiden, wenn Pilotbetriebe zeigen, dass Bewertungen im Dashboard gewünscht sind.
- Wer antwortet auf Bewertungen: Betrieb selbst oder KI-Entwurf mit Freigabe?
