# Vorführmodus

Für Gespräche mit Betrieben: ein Musterbetrieb mit erfundenen Daten, dessen Dashboard nur vier Bereiche zeigt (Anfragen, Termine, Aufs Handy, Monatsbericht). Alles andere ist ausgeblendet, der Code bleibt. Eine eingeschaltete KI ist nicht nötig.

## Einmalig einrichten

1. Migration `supabase/migrations/20261222000100_demo_mode.sql` im SQL-Editor von Supabase ausführen. Ohne sie läuft das Dashboard wie bisher, nur der Musterbetrieb lässt sich nicht anlegen.
2. Im Admin-Bereich unter Betriebe auf „Musterbetrieb anlegen“ gehen und eine E-Mail-Adresse eintragen, mit der noch kein Konto besteht. Ein Konto gehört immer zu genau einem Betrieb.
3. Auf der nächsten Seite den Einladungslink erstellen, öffnen und ein Passwort festlegen.

## Vor jeder Vorführung

1. Als Musterbetrieb anmelden.
2. Unten im Menü „Beispieldaten auffrischen“ wählen. Die Zeitpunkte passen dann wieder zu heute, Änderungen aus der letzten Vorführung sind weg.
3. „Vorführmodus starten“ wählen. Zurück geht es an derselben Stelle.
4. Optional unter „Aufs Handy“ das eigene Handy anmelden. „Beispielanfrage auslösen“ lässt dort eine Mitteilung ankommen. Dafür müssen die VAPID-Schlüssel gesetzt sein.

## Schutz echter Daten

`businesses.is_demo` steht nach dem Anlegen fest: Ein echter Betrieb kann nicht zum Musterbetrieb werden. Beispieldaten schreibt nur `reset_demo_business`, und diese Funktion bricht bei jedem anderen Betrieb ab. Beide Schalter sind für eingeloggte Nutzer nicht direkt änderbar. Die Telefonnummern stammen aus dem Bereich, den die Bundesnetzagentur für Medienproduktionen freihält, E-Mail-Adressen gibt es keine.

Der Modus blendet aus, er sperrt nicht: Wer die Adresse eines ausgeblendeten Bereichs direkt eintippt, sieht ihn.
