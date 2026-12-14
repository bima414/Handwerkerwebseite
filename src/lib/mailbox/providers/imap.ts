import "server-only";
import { ImapFlow, type ImapFlowOptions } from "imapflow";
import { simpleParser, type AddressObject } from "mailparser";
import nodemailer from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { resolvePublicHost } from "../net";
import { MailAuthError, MailConnectionError, type IncomingMail, type MailProvider, type OutgoingReply, type SyncCursor } from "./types";

/**
 * IMAP (lesen) und SMTP (senden) mit Benutzername und Passwort bzw. App-Passwort.
 *
 * Lesen ist strikt passiv: Der Posteingang wird nur lesend geöffnet (EXAMINE), Mails werden per BODY.PEEK
 * geholt und bleiben beim Betrieb ungelesen. Es wird nichts gelöscht, verschoben oder markiert.
 * Verbindungen gehen nur über TLS (Port 993 direkt, Port 143 nur mit STARTTLS-Pflicht).
 */

export type ImapSettings = {
  emailAddress: string;
  username: string;
  password: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
};

const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const MAX_BODY_CHARS = 60_000;

/** Nur für lokale Tests mit selbstsigniertem Zertifikat (Docker). Auf Vercel nie wirksam. */
function insecureTestTls() {
  return process.env.MAILBOX_ALLOW_PRIVATE_HOSTS === "true" && !process.env.VERCEL_ENV && !process.env.VERCEL;
}

function firstAddress(a: AddressObject | AddressObject[] | undefined) {
  const obj = Array.isArray(a) ? a[0] : a;
  const v = obj?.value?.[0];
  return { name: (v?.name ?? "").slice(0, 200), address: (v?.address ?? "").toLowerCase().slice(0, 254) };
}

function htmlToText(html: string) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export class ImapProvider implements MailProvider {
  constructor(private readonly s: ImapSettings) {}

  private async client() {
    const ip = await resolvePublicHost(this.s.imapHost);
    const secure = this.s.imapPort === 993;
    const options: ImapFlowOptions & { doSTARTTLS?: boolean } = {
      host: ip,
      port: this.s.imapPort,
      secure,
      doSTARTTLS: secure ? undefined : true,
      servername: this.s.imapHost,
      auth: { user: this.s.username, pass: this.s.password },
      logger: false,
      disableAutoIdle: true,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
      tls: insecureTestTls() ? { rejectUnauthorized: false } : { servername: this.s.imapHost },
    };
    const client = new ImapFlow(options);
    client.on("error", () => undefined);
    try {
      await client.connect();
    } catch (e) {
      const err = e as { authenticationFailed?: boolean; responseText?: string; code?: string };
      if (err.authenticationFailed) throw new MailAuthError("Anmeldung abgelehnt. Bitte Benutzername und Passwort (bzw. App-Passwort) prüfen.");
      throw new MailConnectionError(`Verbindung zum Posteingangsserver fehlgeschlagen (${err.code ?? "unbekannt"}).`);
    }
    return client;
  }

  async verify() {
    const client = await this.client();
    await client.logout().catch(() => undefined);
  }

  async fetchNew(cursor: SyncCursor, opts: { limit: number; firstSyncDays: number }) {
    const client = await this.client();
    try {
      const lock = await client.getMailboxLock("INBOX", { readOnly: true });
      try {
        const box = client.mailbox;
        if (!box) throw new MailConnectionError("Posteingang konnte nicht geöffnet werden.");
        const uidValidity = Number(box.uidValidity);
        const fresh = cursor.uidValidity === null || cursor.uidValidity !== uidValidity;
        let uids: number[];
        if (fresh) {
          const since = new Date(Date.now() - opts.firstSyncDays * 86_400_000);
          const found = await client.search({ since }, { uid: true });
          uids = (found || []).slice(-opts.limit);
        } else {
          const found = await client.search({ uid: `${cursor.lastUid + 1}:*` }, { uid: true });
          // "*" liefert auch die letzte vorhandene Mail, wenn es keine neuere gibt: nur echte neue UIDs.
          uids = (found || []).filter((u) => u > cursor.lastUid).sort((a, b) => a - b).slice(0, opts.limit);
        }
        const mails: IncomingMail[] = [];
        let lastUid = fresh ? Math.max(0, ...uids, 0) : cursor.lastUid;
        if (uids.length) {
          const fetched = await client.fetchAll(
            uids.join(","),
            { uid: true, internalDate: true, source: { start: 0, maxLength: MAX_SOURCE_BYTES } },
            { uid: true },
          );
          for (const msg of fetched.sort((a, b) => a.uid - b.uid)) {
            lastUid = Math.max(lastUid, msg.uid);
            if (!msg.source) continue;
            const parsed = await simpleParser(msg.source, { skipImageLinks: true, skipTextToHtml: true }).catch(() => null);
            if (!parsed) continue;
            const from = firstAddress(parsed.from);
            const replyTo = firstAddress(parsed.replyTo);
            const refs = Array.isArray(parsed.references) ? parsed.references.join(" ") : parsed.references ?? null;
            const text = (parsed.text?.trim() || (typeof parsed.html === "string" ? htmlToText(parsed.html) : "")).slice(0, MAX_BODY_CHARS);
            const headers = parsed.headers;
            const precedence = String(headers.get("precedence") ?? "").toLowerCase();
            mails.push({
              uidValidity,
              uid: msg.uid,
              messageId: parsed.messageId?.slice(0, 998) ?? null,
              references: refs ? refs.slice(0, 4000) : null,
              fromName: from.name,
              fromAddress: from.address || "unbekannt",
              replyTo: replyTo.address && replyTo.address !== from.address ? replyTo.address : null,
              subject: (parsed.subject ?? "").slice(0, 998),
              receivedAt: parsed.date ?? (msg.internalDate instanceof Date ? msg.internalDate : new Date()),
              bodyText: text,
              attachmentNames: (parsed.attachments ?? [])
                .filter((a) => a.contentDisposition !== "inline")
                .map((a) => (a.filename ?? "Anhang").slice(0, 200))
                .slice(0, 20),
              isBulk: headers.has("list") || headers.has("list-unsubscribe") || headers.has("list-id") || ["bulk", "list", "junk"].includes(precedence),
            });
          }
        }
        return { mails, cursor: { uidValidity, lastUid } };
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => undefined);
    }
  }

  async send(reply: OutgoingReply) {
    const ip = await resolvePublicHost(this.s.smtpHost);
    const secure = this.s.smtpPort === 465;
    const transport = nodemailer.createTransport({
      host: ip,
      port: this.s.smtpPort,
      secure,
      requireTLS: !secure,
      auth: { user: this.s.username, pass: this.s.password },
      tls: insecureTestTls() ? { rejectUnauthorized: false } : { servername: this.s.smtpHost },
      name: this.s.smtpHost,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    });
    const mail = {
      from: { name: reply.fromName, address: reply.fromAddress },
      to: reply.to,
      subject: reply.subject,
      text: reply.body,
      inReplyTo: reply.inReplyTo ?? undefined,
      references: reply.references ?? undefined,
    };
    const raw = await new MailComposer(mail).compile().build();
    let info: { messageId?: string };
    try {
      info = await transport.sendMail({ envelope: { from: reply.fromAddress, to: [reply.to] }, raw });
    } catch (e) {
      const err = e as { code?: string; responseCode?: number };
      if (err.code === "EAUTH") throw new MailAuthError("Der Postausgangsserver hat die Anmeldung abgelehnt.");
      throw new MailConnectionError(`Versand fehlgeschlagen (${err.code ?? err.responseCode ?? "unbekannt"}).`);
    } finally {
      transport.close();
    }
    const messageId = /^Message-ID:\s*(.+)$/im.exec(raw.toString("utf8"))?.[1]?.trim() ?? info.messageId ?? "";
    // Kopie in "Gesendet", damit der Betrieb die Antwort auch in seinem Mailprogramm sieht. Fehler hier sind
    // nicht kritisch (die Mail ist schon raus).
    await this.appendToSent(raw).catch(() => undefined);
    return { messageId };
  }

  private async appendToSent(raw: Buffer) {
    const client = await this.client();
    try {
      const boxes = await client.list();
      const sent = boxes.find((b) => b.specialUse === "\\Sent") ?? boxes.find((b) => /^(sent|gesendet|gesendete (objekte|elemente))$/i.test(b.name));
      if (sent) await client.append(sent.path, raw, ["\\Seen"]);
    } finally {
      await client.logout().catch(() => undefined);
    }
  }
}
