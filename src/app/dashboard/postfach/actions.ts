"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod";
import { requireBusiness, type BusinessContext } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { logActivity, logError } from "@/lib/audit";
import { rateLimit } from "@/lib/security";
import { fieldErrorsFrom, type FormState } from "@/lib/validation/common";
import { presetById } from "@/lib/mailbox/presets";
import { validHostname } from "@/lib/mailbox/net";
import {
  connectAccount, disconnectAccount, MailboxError, regenerateDraft, rejectDraft, sendReply, setMessageStatus, syncMailbox,
} from "@/lib/mailbox/service";

/**
 * Postfach: nur Inhaber und Admins, nur mit Tarif-Funktion "mailbox". Jede Aktion prüft das selbst
 * (Server Actions sind von außen direkt aufrufbar, die Oberfläche allein schützt nicht).
 */
async function requireMailboxManager(): Promise<BusinessContext> {
  const ctx = await requireBusiness();
  if (!ctx.can("mailbox")) throw new MailboxError("Das Postfach ist in Ihrem Tarif nicht enthalten.");
  if (ctx.role !== "owner" && ctx.role !== "admin") throw new MailboxError("Nur Inhaber und Admins können das Postfach nutzen.");
  return ctx;
}

function errorText(e: unknown) {
  return e instanceof MailboxError ? e.message : "Das hat nicht geklappt. Bitte später erneut versuchen.";
}

const host = z.string().trim().toLowerCase().refine(validHostname, "Bitte einen gültigen Servernamen eintragen.");

const connectSchema = z
  .object({
    preset: z.string().trim(),
    email: z.string().trim().toLowerCase().email("Bitte eine gültige E-Mail-Adresse angeben.").max(254),
    username: z.string().trim().max(254).optional(),
    password: z.string().min(1, "Bitte das Passwort eingeben.").max(500),
    display_name: z.string().trim().max(120).optional(),
    imap_host: z.string().trim().optional(),
    imap_port: z.coerce.number().optional(),
    smtp_host: z.string().trim().optional(),
    smtp_port: z.coerce.number().optional(),
  })
  .transform((v, ctx) => {
    const preset = presetById(v.preset);
    const imapHost = preset?.imapHost ?? host.safeParse(v.imap_host).data;
    const smtpHost = preset?.smtpHost ?? host.safeParse(v.smtp_host).data;
    const imapPort = preset?.imapPort ?? v.imap_port;
    const smtpPort = preset?.smtpPort ?? v.smtp_port;
    if (!imapHost) ctx.addIssue({ code: "custom", path: ["imap_host"], message: "Bitte den Posteingangsserver (IMAP) eintragen." });
    if (!smtpHost) ctx.addIssue({ code: "custom", path: ["smtp_host"], message: "Bitte den Postausgangsserver (SMTP) eintragen." });
    if (imapPort !== 993 && imapPort !== 143) ctx.addIssue({ code: "custom", path: ["imap_port"], message: "IMAP-Port 993 oder 143." });
    if (smtpPort !== 465 && smtpPort !== 587) ctx.addIssue({ code: "custom", path: ["smtp_port"], message: "SMTP-Port 465 oder 587." });
    return {
      emailAddress: v.email,
      username: v.username || v.email,
      password: v.password,
      displayName: v.display_name || null,
      imapHost: imapHost ?? "",
      imapPort: imapPort ?? 993,
      smtpHost: smtpHost ?? "",
      smtpPort: smtpPort ?? 465,
    };
  });

export async function connectMailbox(_prev: FormState, formData: FormData): Promise<FormState> {
  let ctx: BusinessContext;
  try {
    ctx = await requireMailboxManager();
  } catch (e) {
    return { error: errorText(e) };
  }
  const parsed = connectSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Bitte die markierten Felder prüfen.", fieldErrors: fieldErrorsFrom(parsed.error) };
  // Jeder Versuch ist eine Anmeldung beim Mailserver: begrenzen, damit niemand hierüber Passwörter durchprobiert.
  if (!(await rateLimit(`mailbox-connect:${ctx.business.id}`, 5, 3600))) {
    return { error: "Zu viele Verbindungsversuche. Bitte in einer Stunde erneut versuchen." };
  }
  try {
    await connectAccount(ctx.business.id, parsed.data);
  } catch (e) {
    if (!(e instanceof MailboxError)) await logError("mailbox.connect", e, {}, ctx.business.id);
    return { error: errorText(e) };
  }
  const supabase = await createClient();
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "mailbox.connected", metadata: { email: parsed.data.emailAddress } });
  await syncMailbox(ctx.business.id).catch(() => undefined);
  revalidatePath("/dashboard/postfach");
  return { ok: true };
}

export async function disconnectMailbox() {
  const ctx = await requireMailboxManager();
  await disconnectAccount(ctx.business.id);
  const supabase = await createClient();
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "mailbox.disconnected" });
  revalidatePath("/dashboard/postfach");
  redirect("/dashboard/postfach");
}

export type SyncState = { ok?: boolean; error?: string; fetched?: number };

/** Neue Mails abrufen. Begrenzt auf 20 Abrufe pro Betrieb und Stunde. */
export async function syncNow(): Promise<SyncState> {
  let ctx: BusinessContext;
  try {
    ctx = await requireMailboxManager();
  } catch (e) {
    return { error: errorText(e) };
  }
  if (!(await rateLimit(`mailbox-sync:${ctx.business.id}`, 20, 3600))) return { error: "Bitte etwas warten, bevor Sie erneut abrufen." };
  const result = await syncMailbox(ctx.business.id);
  revalidatePath("/dashboard/postfach");
  return result.error ? { error: result.error } : { ok: true, fetched: result.fetched };
}

const idSchema = z.string().uuid();

export async function sendMailReply(_prev: FormState, formData: FormData): Promise<FormState> {
  let ctx: BusinessContext;
  try {
    ctx = await requireMailboxManager();
  } catch (e) {
    return { error: errorText(e) };
  }
  const id = idSchema.safeParse(formData.get("id"));
  const body = z.string().max(20_000).safeParse(formData.get("body"));
  if (!id.success || !body.success) return { error: "Ungültige Eingabe." };
  if (!(await rateLimit(`mailbox-send:${ctx.business.id}`, 60, 3600))) return { error: "Zu viele Mails in kurzer Zeit. Bitte später erneut versuchen." };
  try {
    const r = await sendReply(ctx.business.id, id.data, body.data, ctx.userId);
    const supabase = await createClient();
    await logActivity(supabase, {
      businessId: ctx.business.id,
      actorId: ctx.userId,
      action: r.kiApproved ? "mailbox.ki_draft_approved" : "mailbox.reply_sent",
      entityType: "mail_message",
      entityId: id.data,
    });
  } catch (e) {
    if (!(e instanceof MailboxError)) await logError("mailbox.send", e, {}, ctx.business.id);
    return { error: errorText(e) };
  }
  revalidatePath(`/dashboard/postfach/${id.data}`);
  revalidatePath("/dashboard/postfach");
  return { ok: true, message: "Antwort gesendet." };
}

export async function rejectMailDraft(formData: FormData) {
  const ctx = await requireMailboxManager();
  const id = idSchema.parse(formData.get("id"));
  await rejectDraft(ctx.business.id, id);
  const supabase = await createClient();
  await logActivity(supabase, { businessId: ctx.business.id, actorId: ctx.userId, action: "mailbox.ki_draft_rejected", entityType: "mail_message", entityId: id });
  revalidatePath(`/dashboard/postfach/${id}`);
}

export async function newMailDraft(_prev: FormState, formData: FormData): Promise<FormState> {
  let ctx: BusinessContext;
  try {
    ctx = await requireMailboxManager();
  } catch (e) {
    return { error: errorText(e) };
  }
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: "Ungültige Eingabe." };
  try {
    await regenerateDraft(ctx.business.id, id.data);
  } catch (e) {
    if (!(e instanceof MailboxError)) await logError("mailbox.draft", e, {}, ctx.business.id);
    return { error: errorText(e) };
  }
  revalidatePath(`/dashboard/postfach/${id.data}`);
  return { ok: true };
}

export async function setMailStatus(formData: FormData) {
  const ctx = await requireMailboxManager();
  const id = idSchema.parse(formData.get("id"));
  const status = z.enum(["neu", "erledigt"]).parse(formData.get("status"));
  await setMessageStatus(ctx.business.id, id, status);
  revalidatePath(`/dashboard/postfach/${id}`);
  revalidatePath("/dashboard/postfach");
}
