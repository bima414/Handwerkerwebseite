import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { encryptSecret, decryptSecret, encryptionKeyFrom } from "@/lib/integrations/crypto";
import { logError } from "@/lib/audit";
import { formatOpeningHours, parseOpeningHours } from "@/lib/scheduling/opening-hours";
import type { BusinessKnowledge } from "@/lib/ai/schema";
import { hasFeature } from "@/lib/billing/features";
import type { Tables } from "@/types/database";
import { classifyByRules, mergeClassification, wantsDraft, type MailCategory } from "./classify";
import { analyzeMail, FILL_IN_RE, getMailAi, type MailAi } from "./ai";
import { ImapProvider, type ImapSettings } from "./providers/imap";
import { MailAuthError, MailConnectionError, type MailProvider } from "./providers/types";

/**
 * Serverlogik des Postfachs. Nutzt den Service-Role-Client, weil Zugangsdaten (integration_secrets) und
 * Schreibzugriffe auf die Postfach-Tabellen nur über den Server laufen dürfen. JEDE Abfrage filtert fest
 * auf die business_id, die der Aufrufer vorher per requireBusiness() und Rollenprüfung ermittelt hat.
 */

export const SECRET_PROVIDER = "mail_imap";
/** Beim ersten Abruf: Mails der letzten 14 Tage, höchstens 50. */
const FIRST_SYNC_DAYS = 14;
const SYNC_LIMIT = 50;
/** KI-Auswertungen pro Abruf (Laufzeit der Serverfunktion begrenzen). Der Rest folgt beim nächsten Abruf. */
const AI_PER_SYNC = 8;
/** Kopien im Postfach-Bereich werden nach so vielen Tagen gelöscht (im Postfach des Betriebs bleibt alles). */
export const RETENTION_DAYS = 90;

/**
 * KI-Auswertungen pro Monat je Tarif. VORSCHLAG, von Matan noch nicht bestätigt. Geschätzt ca. 1 Cent je
 * Mail mit Sonnet 5.5, deutlich weniger mit Haiku 5.5 (nicht gemessen).
 */
export const MAIL_AI_MONTHLY_LIMIT: Record<string, number> = { pro: 300, premium: 1000 };

export class MailboxError extends Error {}

export type MailAccount = Tables<"mail_accounts">;

export function mailboxConfigured() {
  return Boolean(encryptionKeyFrom(process.env.INTEGRATION_ENCRYPTION_KEY));
}

function db() {
  return createServiceClient();
}

// ---------------------------------------------------------------------------
// Konto verbinden und trennen
// ---------------------------------------------------------------------------

export type ConnectInput = Omit<ImapSettings, "password"> & { password: string; displayName: string | null };

/** Für Tests austauschbar (z. B. Mailserver im Docker-Container). */
export type ProviderFactory = (s: ImapSettings) => MailProvider;
const defaultFactory: ProviderFactory = (s) => new ImapProvider(s);

export async function connectAccount(businessId: string, input: ConnectInput, factory: ProviderFactory = defaultFactory) {
  if (!mailboxConfigured()) throw new MailboxError("Das Postfach ist auf dem Server noch nicht eingerichtet (INTEGRATION_ENCRYPTION_KEY fehlt).");
  const provider = factory(input);
  try {
    await provider.verify();
  } catch (e) {
    if (e instanceof MailAuthError || e instanceof MailConnectionError) throw new MailboxError(e.message);
    throw new MailboxError(e instanceof Error ? e.message : "Verbindung fehlgeschlagen.");
  }
  const client = db();
  const { data: existing } = await client.from("mail_accounts").select("id, imap_host, username").eq("business_id", businessId).maybeSingle();
  // Anderes Postfach als vorher: alte Kopien und den Abruf-Stand verwerfen.
  if (existing && (existing.imap_host !== input.imapHost || existing.username !== input.username)) {
    await client.from("mail_accounts").delete().eq("business_id", businessId).eq("id", existing.id);
  }
  const { error: secretError } = await client.from("integration_secrets").upsert({
    business_id: businessId,
    provider: SECRET_PROVIDER,
    ciphertext: encryptSecret(input.password, businessId, SECRET_PROVIDER),
  });
  if (secretError) throw new Error(`integration_secrets: ${secretError.message}`);
  const { error } = await client.from("mail_accounts").upsert(
    {
      business_id: businessId,
      provider: "imap",
      email_address: input.emailAddress,
      display_name: input.displayName,
      imap_host: input.imapHost,
      imap_port: input.imapPort,
      smtp_host: input.smtpHost,
      smtp_port: input.smtpPort,
      username: input.username,
      status: "connected",
      last_error: null,
    },
    { onConflict: "business_id" },
  );
  if (error) throw new Error(`mail_accounts: ${error.message}`);
}

/** Trennt das Postfach: Passwort und alle Kopien in HandwerkAI werden gelöscht. Im Postfach selbst ändert sich nichts. */
export async function disconnectAccount(businessId: string) {
  const client = db();
  await client.from("integration_secrets").delete().eq("business_id", businessId).eq("provider", SECRET_PROVIDER);
  await client.from("mail_accounts").delete().eq("business_id", businessId);
}

async function providerFor(account: MailAccount, factory: ProviderFactory): Promise<MailProvider> {
  const { data } = await db()
    .from("integration_secrets")
    .select("ciphertext")
    .eq("business_id", account.business_id)
    .eq("provider", SECRET_PROVIDER)
    .maybeSingle();
  if (!data) throw new MailboxError("Das Passwort fehlt. Bitte das Postfach neu verbinden.");
  const password = decryptSecret(data.ciphertext, account.business_id, SECRET_PROVIDER);
  return factory({
    emailAddress: account.email_address,
    username: account.username,
    password,
    imapHost: account.imap_host,
    imapPort: account.imap_port,
    smtpHost: account.smtp_host,
    smtpPort: account.smtp_port,
  });
}

// ---------------------------------------------------------------------------
// Betriebsinfos für die KI
// ---------------------------------------------------------------------------

async function loadKnowledge(businessId: string): Promise<{ knowledge: BusinessKnowledge; signature: string; planId: string | null }> {
  const client = db();
  const [{ data: biz }, { data: settings }, { data: services }, { data: docs }, { data: sub }] = await Promise.all([
    client.from("businesses").select("name, industry, phone").eq("id", businessId).single(),
    client.from("business_settings").select("*").eq("business_id", businessId).maybeSingle(),
    client.from("services").select("name, description, price_info, duration_minutes").eq("business_id", businessId).eq("is_active", true).order("name").limit(100),
    client.from("knowledge_documents").select("kind, title, content").eq("business_id", businessId).eq("is_published", true).order("created_at").limit(50),
    client.from("subscriptions").select("plan_id").eq("business_id", businessId).maybeSingle(),
  ]);
  const name = biz?.name ?? "Ihr Handwerksbetrieb";
  const phone = settings?.display_phone ?? biz?.phone ?? null;
  return {
    knowledge: {
      businessName: name,
      industry: biz?.industry ?? "",
      assistantName: settings?.assistant_name ?? "Assistent",
      phone,
      serviceArea: settings?.service_area ?? "",
      openingHours: formatOpeningHours(parseOpeningHours(settings?.opening_hours)),
      services: (services ?? []).map((s) => ({ ...s, description: s.description ?? "" })),
      excludedServices: settings?.excluded_services ?? "",
      escalationRules: settings?.escalation_rules ?? "",
      emergencyInfo: settings?.emergency_info ?? "",
      documents: docs ?? [],
      appointmentsEnabled: false,
    },
    signature: ["Mit freundlichen Grüßen", name, phone ? `Tel. ${phone}` : ""].filter(Boolean).join("\n"),
    planId: sub?.plan_id ?? null,
  };
}

// ---------------------------------------------------------------------------
// KI-Kontingent
// ---------------------------------------------------------------------------

function monthStart(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

export async function aiQuota(businessId: string, planId: string | null) {
  const limit = planId ? (MAIL_AI_MONTHLY_LIMIT[planId] ?? 0) : 0;
  const { count } = await db()
    .from("mail_messages")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .gte("ai_checked_at", monthStart());
  const used = count ?? 0;
  return { limit, used, left: Math.max(0, limit - used) };
}

// ---------------------------------------------------------------------------
// Abrufen, einordnen, Entwürfe
// ---------------------------------------------------------------------------

export type SyncResult = { fetched: number; analyzed: number; error?: string };

/** Darf der Betrieb das Postfach nutzen (aktives Abo mit Tarif-Funktion "mailbox")? */
export async function mailboxAllowed(businessId: string) {
  const { data } = await db().from("subscriptions").select("*, plan:plans(features)").eq("business_id", businessId).maybeSingle();
  return hasFeature(data ? { ...data, plan: data.plan ? { features: data.plan.features } : null } : null, "mailbox");
}

export async function syncMailbox(
  businessId: string,
  opts: { factory?: ProviderFactory; ai?: MailAi | null } = {},
): Promise<SyncResult> {
  const client = db();
  if (!(await mailboxAllowed(businessId))) return { fetched: 0, analyzed: 0, error: "Das Postfach ist in Ihrem Tarif nicht enthalten oder das Abo ist nicht aktiv." };
  const { data: account } = await client.from("mail_accounts").select("*").eq("business_id", businessId).maybeSingle();
  if (!account) return { fetched: 0, analyzed: 0, error: "Kein Postfach verbunden." };

  let fetched = 0;
  try {
    const provider = await providerFor(account, opts.factory ?? defaultFactory);
    const { mails, cursor } = await provider.fetchNew(
      { uidValidity: account.uid_validity, lastUid: account.last_uid },
      { limit: SYNC_LIMIT, firstSyncDays: FIRST_SYNC_DAYS },
    );
    if (mails.length) {
      const addresses = [...new Set(mails.map((m) => m.fromAddress))];
      const { data: known } = await client.from("customers").select("email").eq("business_id", businessId).in("email", addresses);
      const customerEmails = new Set((known ?? []).map((c) => (c.email ?? "").toLowerCase()));
      const rows = mails.map((m) => {
        const rules = classifyByRules({ ...m, body: m.bodyText });
        const category: MailCategory = customerEmails.has(m.fromAddress) && !rules.reasons.length ? "kunde" : rules.category;
        return {
          business_id: businessId,
          account_id: account.id,
          uid_validity: m.uidValidity,
          uid: m.uid,
          message_id: m.messageId,
          references_header: m.references,
          from_name: m.fromName || null,
          from_address: m.fromAddress,
          reply_to: m.replyTo,
          subject: m.subject,
          received_at: m.receivedAt.toISOString(),
          body_text: m.bodyText,
          attachment_names: m.attachmentNames,
          is_bulk: m.isBulk,
          category,
          important: rules.reasons.length > 0,
          important_reasons: rules.reasons,
          rule_reasons: rules.reasons,
        };
      });
      const { error } = await client.from("mail_messages").upsert(rows, { onConflict: "account_id,uid_validity,uid", ignoreDuplicates: true });
      if (error) throw new Error(`mail_messages: ${error.message}`);
      fetched = rows.length;
    }
    await client
      .from("mail_accounts")
      .update({ uid_validity: cursor.uidValidity, last_uid: cursor.lastUid, last_sync_at: new Date().toISOString(), status: "connected", last_error: null })
      .eq("business_id", businessId)
      .eq("id", account.id);
  } catch (e) {
    const message = e instanceof MailboxError || e instanceof MailAuthError || e instanceof MailConnectionError ? e.message : "Abruf fehlgeschlagen.";
    if (!(e instanceof MailAuthError || e instanceof MailConnectionError || e instanceof MailboxError)) await logError("mailbox.sync", e, {}, businessId);
    await client.from("mail_accounts").update({ status: "error", last_error: message.slice(0, 500), last_sync_at: new Date().toISOString() }).eq("business_id", businessId).eq("id", account.id);
    return { fetched, analyzed: 0, error: message };
  }

  const analyzed = await analyzePending(businessId, opts.ai === undefined ? getMailAi() : opts.ai);
  return { fetched, analyzed };
}

/** Wertet noch nicht geprüfte Mails mit der KI aus (im Rahmen des Kontingents). */
async function analyzePending(businessId: string, ai: MailAi | null): Promise<number> {
  if (!ai) return 0;
  const client = db();
  const { knowledge, signature, planId } = await loadKnowledge(businessId);
  const quota = await aiQuota(businessId, planId);
  if (quota.left <= 0) return 0;
  const { data: pending } = await client
    .from("mail_messages")
    .select("*")
    .eq("business_id", businessId)
    .eq("ai_state", "offen")
    .eq("status", "neu")
    .order("received_at", { ascending: false })
    .limit(Math.min(AI_PER_SYNC, quota.left));
  let done = 0;
  for (const m of pending ?? []) {
    await analyzeOne(businessId, m, ai, knowledge, signature);
    done++;
  }
  return done;
}

async function analyzeOne(businessId: string, m: Tables<"mail_messages">, ai: MailAi, knowledge: BusinessKnowledge, signature: string, force = false) {
  const client = db();
  const rules = { category: m.category as MailCategory, reasons: m.rule_reasons as never[] };
  const useAi = force || wantsDraft({ fromAddress: m.from_address, isBulk: m.is_bulk }, rules.category) || rules.reasons.length > 0;
  if (!useAi) {
    // Newsletter und No-Reply: kein KI-Aufruf nötig, als geprüft markieren (zählt nicht ins Kontingent).
    await client.from("mail_messages").update({ ai_state: "uebersprungen" }).eq("business_id", businessId).eq("id", m.id);
    return;
  }
  const result = await analyzeMail(ai, knowledge, signature, {
    fromName: m.from_name ?? "",
    subject: m.subject,
    body: m.body_text,
    attachmentNames: m.attachment_names,
    category: rules.category,
  });
  await client.from("ai_usage").insert({
    business_id: businessId,
    provider: "anthropic",
    model: result.model,
    input_tokens: result.usage.inputTokens,
    output_tokens: result.usage.outputTokens,
    outcome: result.analysis ? "ok" : "error",
  });
  const a = result.analysis;
  const merged = mergeClassification(rules, a ? { category: a.category, important: a.important, reasons: a.reasons } : null);
  const draft = a && a.reply_needed && a.draft && wantsDraft({ fromAddress: m.from_address, isBulk: m.is_bulk }, merged.category) ? a.draft : null;
  if (draft) {
    await client.from("mail_drafts").update({ status: "abgelehnt" }).eq("business_id", businessId).eq("message_id", m.id).eq("status", "offen").eq("source", "ki");
    const { error } = await client.from("mail_drafts").insert({ business_id: businessId, message_id: m.id, source: "ki", body: draft });
    if (error && error.code !== "23505") await logError("mailbox.draft", error.message, {}, businessId);
  }
  await client
    .from("mail_messages")
    .update({
      category: merged.category,
      important: merged.important,
      important_reasons: merged.reasons,
      ai_summary: a?.summary || null,
      ai_state: "geprueft" as const,
      ai_checked_at: new Date().toISOString(),
      ...(draft && m.status === "neu" ? { status: "entwurf" as const } : {}),
    })
    .eq("business_id", businessId)
    .eq("id", m.id);
}

/** Neuer KI-Entwurf auf Knopfdruck (auch für Mails, die automatisch keinen bekommen haben). */
export async function regenerateDraft(businessId: string, messageId: string, ai: MailAi | null = getMailAi()) {
  if (!ai) throw new MailboxError("Die KI ist auf dieser Installation ausgeschaltet. Bitte schreiben Sie die Antwort selbst.");
  const client = db();
  const { data: m } = await client.from("mail_messages").select("*").eq("business_id", businessId).eq("id", messageId).maybeSingle();
  if (!m) throw new MailboxError("Mail nicht gefunden.");
  const { knowledge, signature, planId } = await loadKnowledge(businessId);
  const quota = await aiQuota(businessId, planId);
  if (quota.left <= 0) throw new MailboxError(`Das KI-Kontingent für diesen Monat (${quota.limit} Mails) ist aufgebraucht.`);
  await analyzeOne(businessId, { ...m, status: m.status === "beantwortet" ? m.status : "neu" }, ai, knowledge, signature, true);
}

// ---------------------------------------------------------------------------
// Freigeben, ablehnen, senden
// ---------------------------------------------------------------------------

export async function rejectDraft(businessId: string, messageId: string) {
  await db().from("mail_drafts").update({ status: "abgelehnt" }).eq("business_id", businessId).eq("message_id", messageId).eq("status", "offen");
}

export async function setMessageStatus(businessId: string, messageId: string, status: "neu" | "erledigt") {
  await db().from("mail_messages").update({ status }).eq("business_id", businessId).eq("id", messageId);
}

function replySubject(subject: string) {
  return /^\s*(re|aw|antw)\s*:/i.test(subject) ? subject : `Re: ${subject}`.slice(0, 998);
}

/**
 * Sendet die Antwort über das Postfach des Betriebs. Nur nach ausdrücklichem Klick eines Inhabers oder
 * Admins (Server Action). War ein KI-Entwurf offen und der Text unverändert, gilt er als freigegeben;
 * wurde er geändert, wird der KI-Entwurf als abgelehnt und die gesendete Fassung als eigene gespeichert.
 */
export async function sendReply(businessId: string, messageId: string, body: string, userId: string, factory: ProviderFactory = defaultFactory) {
  // Browser senden Zeilenumbrüche aus Textfeldern als \r\n: vereinheitlichen, sonst gilt ein unveränderter Entwurf als geändert.
  const text = body.replace(/\r\n?/g, "\n").trim();
  if (!text) throw new MailboxError("Bitte eine Antwort eingeben.");
  if (FILL_IN_RE.test(text)) throw new MailboxError("Im Text steht noch eine Stelle [bitte ergänzen ...]. Bitte ausfüllen oder löschen.");
  const client = db();
  const [{ data: m }, { data: account }] = await Promise.all([
    client.from("mail_messages").select("*").eq("business_id", businessId).eq("id", messageId).maybeSingle(),
    client.from("mail_accounts").select("*").eq("business_id", businessId).maybeSingle(),
  ]);
  if (!m) throw new MailboxError("Mail nicht gefunden.");
  if (!account) throw new MailboxError("Kein Postfach verbunden.");
  if (m.status === "beantwortet") throw new MailboxError("Diese Mail wurde schon beantwortet.");
  const to = m.reply_to ?? m.from_address;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new MailboxError("Der Absender hat keine gültige Antwortadresse.");

  const { data: open } = await client.from("mail_drafts").select("id, body, source").eq("business_id", businessId).eq("message_id", messageId).eq("status", "offen").maybeSingle();

  const provider = await providerFor(account, factory);
  const references = [m.references_header, m.message_id].filter(Boolean).join(" ") || null;
  try {
    await provider.send({
      fromAddress: account.email_address,
      fromName: account.display_name ?? "",
      to,
      subject: replySubject(m.subject),
      body: text,
      inReplyTo: m.message_id,
      references,
    });
  } catch (e) {
    if (e instanceof MailAuthError || e instanceof MailConnectionError) throw new MailboxError(e.message);
    throw e;
  }
  const now = new Date().toISOString();
  if (open && open.body.trim() === text) {
    await client.from("mail_drafts").update({ status: "gesendet", sent_at: now, sent_by: userId }).eq("business_id", businessId).eq("id", open.id);
  } else {
    if (open) await client.from("mail_drafts").update({ status: "abgelehnt" }).eq("business_id", businessId).eq("id", open.id);
    await client.from("mail_drafts").insert({ business_id: businessId, message_id: messageId, source: "betrieb", body: text, status: "gesendet", sent_at: now, sent_by: userId, created_by: userId });
  }
  await client.from("mail_messages").update({ status: "beantwortet" }).eq("business_id", businessId).eq("id", messageId);
  return { kiApproved: Boolean(open && open.source === "ki" && open.body.trim() === text) };
}

// ---------------------------------------------------------------------------
// Cron
// ---------------------------------------------------------------------------

/** Täglich: alle verbundenen Postfächer abrufen und alte Kopien löschen. */
export async function cronMailbox(maxAccounts = 50) {
  const client = db();
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000).toISOString();
  const { count: purged } = await client.from("mail_messages").delete({ count: "exact" }).lt("received_at", cutoff);
  const { data: accounts } = await client.from("mail_accounts").select("business_id").order("last_sync_at", { ascending: true, nullsFirst: true }).limit(maxAccounts);
  let synced = 0;
  for (const a of accounts ?? []) {
    const r = await syncMailbox(a.business_id).catch(() => null);
    if (r && !r.error) synced++;
  }
  return { purged: purged ?? 0, synced };
}
