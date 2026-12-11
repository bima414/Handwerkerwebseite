import { describe, expect, it } from "vitest";
import { detectComplaint, detectEmergency } from "@/lib/ai/guardrails";

/**
 * Typische Kundensätze an einen Elektrobetrieb. Normale Verkaufsfragen dürfen weder
 * den Notruf-Text noch die Beschwerde-Antwort auslösen; echte Gefahren müssen erkannt werden.
 */
const EMERGENCIES = [
  "Aus der Steckdose kommt Rauch!",
  "Ich habe einen Stromschlag bekommen",
  "Die Steckdose ist heiß und riecht verschmort",
  "Es riecht verbrannt im Flur",
  "Es kommt Wasser aus der Decke neben dem Lichtschalter",
  "Im Keller steht Wasser bis zum Sicherungskasten",
  "Der Verteiler ist nass geworden",
  "Die Steckdose im Bad ist ganz feucht",
  "Der Stecker ist geschmolzen",
  "Der Schalter knistert und flackert",
  "Bei uns brennt es in der Küche",
  "Mein Mann hat sich verletzt, er hat einen Schlag bekommen",
  "Die Lampe sprüht Funken",
  "Starke Rauchentwicklung am Zählerschrank",
  "Es riecht nach Gas",
  "Im Treppenhaus riecht es stark nach Gas",
  "Wir haben einen Wasserrohrbruch in der Küche",
  "Mein Sohn wurde elektrisiert",
];

const NORMAL = [
  "Was kostet es, Rauchmelder zu installieren?",
  "Können Sie Feuer-Rauchwarnmelder prüfen?",
  "Brauche ich einen FI-Schalter wegen Brandschutz?",
  "Machen Sie auch Rauchwarnmelder-Wartung für Vermieter?",
  "Haben Sie Feuerlöscher im Angebot?",
  "Bei uns fliegt ständig die Sicherung raus, sobald der Wasserkocher läuft.",
  "Brauche ich für den Durchlauferhitzer eine eigene Leitung?",
  "Die Wasserleitung im Bad tropft, machen Sie das auch?",
  "Was kostet eine Wallbox?",
  "Können Sie eine Außensteckdose im Garten setzen?",
  "Ich hätte gern ein Angebot für eine neue Unterverteilung.",
  "Wie lange dauert ein E-Check?",
  "Haben Sie morgen Zeit?",
  "Der Raucherbereich im Büro braucht eine neue Lampe.",
];

const COMPLAINTS = [
  "Ich möchte mich beschweren",
  "Die Rechnung ist viel zu hoch",
  "Ich will eine Reklamation melden",
  "Die Arbeit war mangelhaft",
  "Ich habe Mängel an der Installation festgestellt",
  "Ich will mein Geld zurück",
  "Ich bin sehr unzufrieden mit Ihrem Monteur",
  "Ich schalte meinen Anwalt ein",
];

const NOT_COMPLAINTS = [
  "Gibt es eine Kostenerstattung über die KfW?",
  "Bei uns herrscht Fachkräftemangel, können Sie trotzdem kommen?",
  "Haben Sie morgen Zeit?",
  "Können Sie mir eine Rechnung für die Steuer ausstellen?",
  "Was kostet eine Wallbox?",
];

describe("Notfallerkennung mit typischen Kundensätzen", () => {
  it.each(EMERGENCIES)("erkennt Notfall: %s", (s) => expect(detectEmergency(s)).toBe(true));
  it.each(NORMAL)("kein Notfall: %s", (s) => expect(detectEmergency(s)).toBe(false));
  it.each(NORMAL)("keine Beschwerde: %s", (s) => expect(detectComplaint(s)).toBe(false));
});

describe("Beschwerdeerkennung mit typischen Kundensätzen", () => {
  it.each(COMPLAINTS)("erkennt Beschwerde: %s", (s) => expect(detectComplaint(s)).toBe(true));
  it.each(NOT_COMPLAINTS)("keine Beschwerde: %s", (s) => expect(detectComplaint(s)).toBe(false));
});
