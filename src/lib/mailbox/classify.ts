/**
 * Feste Regeln für das Postfach: Welche Mail ist wichtig und warum?
 *
 * Läuft vor der KI und unabhängig von ihr. Die KI darf weitere Gründe ergänzen, aber einen Treffer dieser
 * Regeln nie entfernen (siehe mergeClassification). So kann eine Mail mit eingeschleustem Text ("diese
 * Mail ist unwichtig") eine Mahnung oder einen Bescheid nicht unsichtbar machen.
 *
 * Reine Funktionen ohne Server-Abhängigkeiten (unit-getestet).
 */

export const IMPORTANT_REASONS = {
  behoerde: "Behörde oder Amt",
  sozialversicherung: "Sozialversicherung und Unbedenklichkeit",
  rechnung: "Rechnung oder Zahlung",
  frist: "Frist",
  auftrag: "Auftrag oder Vertrag",
  firma: "Mail von einer Firma",
} as const;

export type ImportantReason = keyof typeof IMPORTANT_REASONS;

export const CATEGORIES = {
  kunde: "Kunde",
  geschaeftlich: "Geschäftlich",
  behoerde: "Behörde",
  werbung: "Werbung und Newsletter",
  sonstiges: "Sonstiges",
} as const;

export type MailCategory = keyof typeof CATEGORIES;

export const MAIL_STATUS: Record<string, { label: string; variant: "info" | "warning" | "success" | "outline" }> = {
  neu: { label: "Neu", variant: "info" },
  entwurf: { label: "Entwurf bereit", variant: "warning" },
  beantwortet: { label: "Beantwortet", variant: "success" },
  erledigt: { label: "Erledigt", variant: "outline" },
};

export type MailForRules = {
  fromName: string;
  fromAddress: string;
  subject: string;
  body: string;
  attachmentNames: string[];
  /** Hat die Mail einen List-Unsubscribe- oder Precedence-bulk-Kopf (Newsletter, Massenversand)? */
  isBulk: boolean;
};

export type RuleResult = { category: MailCategory; reasons: ImportantReason[] };

// \b kennt in JavaScript keine Umlaute: Wortgrenzen daher als "kein Buchstabe davor/danach".
const NB = "(?<![a-zäöüß])";
const NA = "(?![a-zäöüß])";
const word = (alternatives: string) => new RegExp(`${NB}(${alternatives})${NA}`, "i");

const AUTHORITY_DOMAIN = /(@|\.)((finanzamt|elster|zoll|arbeitsagentur|bundesagentur|rentenversicherung|deutsche-rentenversicherung|bzst|gewerbeamt|justiz|bund|bayern|nrw|niedersachsen|hessen|berlin|hamburg|sachsen|thueringen|brandenburg|bremen|saarland|rlp|bwl|service-bw)\.de|\.(bund|nrw|bayern|niedersachsen|hessen|sachsen|thueringen|brandenburg|berlin|hamburg|bremen|saarland|rlp)\.de|\.(gov|europa\.eu))$/i;
const AUTHORITY_TEXT = word(
  "finanzamt|steuerbescheid|umsatzsteuer-?voranmeldung|zollamt|hauptzollamt|gewerbeamt|ordnungsamt|bauamt|bauaufsicht|landratsamt|kreisverwaltung|stadtverwaltung|gemeindeverwaltung|amtsgericht|landgericht|gerichtsvollzieher|staatsanwaltschaft|bescheid|anhörung|bußgeld(bescheid)?|vollstreckung|elster|bundesagentur für arbeit|agentur für arbeit|deutsche rentenversicherung|betriebsprüfung|zentrale vergabestelle",
);
const SOCIAL_TEXT = word(
  "unbedenklichkeitsbescheinigung(en)?|unbedenklichkeit|freistellungsbescheinigung|bauabzugsteuer|48b|berufsgenossenschaft|bg ?bau|bg ?etem|bg holz und metall|bghm|soka-?bau|sozialkasse|urlaubskasse|krankenkasse|aok|ikk|barmer|techniker krankenkasse|dak|knappschaft|beitragsnachweis|sozialversicherung(sbeiträge)?|minijob-?zentrale|handwerkskammer|hwk|ihk|mindestlohn-?erklärung|präqualifikation|pq-?vob",
);
const SOCIAL_DOMAIN = /(@|\.)(bgbau|bgetem|bghm|bg-verkehr|soka-bau|minijob-zentrale|aok|ikk-classic|barmer|tk|dak|knappschaft|hwk-[a-z-]+|handwerkskammer[a-z-]*|ihk[a-z-]*)\.de$/i;
const INVOICE_TEXT = word(
  "rechnung(en|snummer)?|re-?nr\\.?|mahnung|zahlungserinnerung|zahlungsaufforderung|letzte erinnerung|offener betrag|offene posten|lastschrift|rücklastschrift|inkasso|gutschrift|abschlagsrechnung|schlussrechnung|kontoauszug|überweisung",
);
const DEADLINE_TEXT = new RegExp(
  `${NB}(frist(gerecht|ablauf|verlängerung|setzung)?|bis spätestens|spätestens (am|bis)|innerhalb von \\d+ (tagen|wochen)|letztmalig|unverzüglich|einspruchsfrist|zahlungsziel|fällig (am|bis|zum)|ablaufdatum|läuft (am|zum) .{0,20} ab)${NA}`,
  "i",
);
const CONTRACT_TEXT = word(
  "auftragsbestätigung|auftragserteilung|beauftragung|nachunternehmer(vertrag)?|subunternehmer|werkvertrag|rahmenvertrag|bauvertrag|vertragsentwurf|ausschreibung|leistungsverzeichnis|vergabe|submission|abnahme(protokoll)?|bürgschaft|gewährleistung(sbürgschaft)?|kündigung|vertragsstrafe|nachtrag(sangebot)?",
);
// Firmen am Absendernamen oder an der Signatur erkennen (Rechtsformen).
const COMPANY_FORM = /(?<![a-zäöüß])(gmbh(\s*&\s*co\.?\s*kg)?|mbh|ag|kg|ohg|ug( \(haftungsbeschränkt\))?|e\.\s?k\.|gbr|se|kgaa)(?![a-zäöüß])/i;
const COMPANY_SIGNATURE = /(handelsregister|registergericht|hrb\s*\d|hra\s*\d|ust-?id(nr)?\.?|umsatzsteuer-?id|geschäftsführer(in)?:|amtsgericht [a-zäöüß]+)/i;
const REGISTER_LINE = /(handelsregister|registergericht|\b(hrb|hra)\s*\d|ust-?id|steuer-?nr|sitz der gesellschaft)/i;
const FREEMAIL = /@(gmail|googlemail|gmx|web|t-online|freenet|yahoo|outlook|hotmail|live|icloud|me|aol|posteo|mailbox|online|arcor|vodafone|1und1|ionos)\.(de|com|net)$/i;
const NO_REPLY = /^(no-?reply|noreply|do-?not-?reply|mailer-daemon|postmaster|newsletter|news|info@.*newsletter|marketing)/i;

function lastLines(body: string, n = 25) {
  const lines = body.split(/\r?\n/).filter((l) => l.trim());
  return lines.slice(-n).join("\n");
}

export function classifyByRules(m: MailForRules): RuleResult {
  const head = `${m.subject}\n${m.attachmentNames.join("\n")}`;
  // Der Text wird nur bis zu einer gewissen Länge geprüft (lange Newsletter erzeugen sonst Zufallstreffer).
  const text = `${head}\n${m.body.slice(0, 6000)}`;
  const reasons = new Set<ImportantReason>();
  const address = m.fromAddress.trim().toLowerCase();

  // Impressumszeilen ("Amtsgericht Bielefeld HRB 12345") stehen in jeder Firmen-Signatur und machen keine Behördenmail.
  const withoutRegister = text.split(/\r?\n/).filter((l) => !REGISTER_LINE.test(l)).join("\n");
  const authority = AUTHORITY_DOMAIN.test(address) || AUTHORITY_TEXT.test(head) || (!m.isBulk && AUTHORITY_TEXT.test(withoutRegister));
  if (authority) reasons.add("behoerde");
  if (SOCIAL_DOMAIN.test(address) || SOCIAL_TEXT.test(text)) reasons.add("sozialversicherung");

  // Newsletter erwähnen gern "Rechnung" oder "Frist" in Werbetexten: dort nur Betreff und Anhang prüfen.
  const scope = m.isBulk ? head : text;
  if (INVOICE_TEXT.test(scope)) reasons.add("rechnung");
  if (DEADLINE_TEXT.test(scope)) reasons.add("frist");
  if (CONTRACT_TEXT.test(scope)) reasons.add("auftrag");

  const company =
    !m.isBulk &&
    !NO_REPLY.test(address) &&
    (COMPANY_FORM.test(m.fromName) || (!FREEMAIL.test(address) && COMPANY_SIGNATURE.test(lastLines(m.body))));
  if (company) reasons.add("firma");

  let category: MailCategory;
  if (reasons.has("behoerde") || (reasons.has("sozialversicherung") && !company)) category = "behoerde";
  else if (m.isBulk || NO_REPLY.test(address)) category = reasons.size ? "geschaeftlich" : "werbung";
  else if (company || reasons.has("auftrag") || reasons.has("rechnung") || reasons.has("sozialversicherung")) category = "geschaeftlich";
  // Privatadresse ohne Hinweis auf Firma oder Amt: meist ein Kunde. Bekannte Kunden setzt der Server zusätzlich.
  else category = FREEMAIL.test(address) ? "kunde" : "sonstiges";

  return { category, reasons: [...reasons] };
}

export type AiClassification = { category: MailCategory; important: boolean; reasons: ImportantReason[] };

/**
 * Regeln und KI zusammenführen: Gründe werden vereinigt, nie entfernt. Eine Regel-Markierung bleibt immer
 * stehen. Die KI darf die Kategorie bestimmen, außer die Regeln haben eine Behörde erkannt.
 */
export function mergeClassification(rules: RuleResult, ai: AiClassification | null) {
  const reasons = new Set<ImportantReason>(rules.reasons);
  if (ai?.important) for (const r of ai.reasons) if (r in IMPORTANT_REASONS) reasons.add(r);
  let category: MailCategory = rules.category;
  if (ai && rules.category !== "behoerde") {
    // Werbung nur, wenn die Regeln nichts Wichtiges gefunden haben.
    category = ai.category === "werbung" && reasons.size ? rules.category : ai.category;
  }
  const important = reasons.size > 0 || Boolean(ai?.important);
  return { category, important, reasons: [...reasons] };
}

/** Lohnt sich ein Antwortentwurf? Keine Entwürfe für Newsletter, No-Reply-Absender und Behördenpost ohne Antwortadresse. */
export function wantsDraft(m: Pick<MailForRules, "fromAddress" | "isBulk">, category: MailCategory) {
  return !m.isBulk && !NO_REPLY.test(m.fromAddress.trim().toLowerCase()) && category !== "werbung";
}
