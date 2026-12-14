/**
 * Anbieter-Schicht des Postfachs. Heute gibt es IMAP/SMTP mit Passwort; Microsoft 365 (Graph, OAuth) und
 * Gmail (Gmail-API, OAuth) können später dieselbe Schnittstelle umsetzen, ohne dass Einordnung, KI,
 * Datenbank oder Oberfläche sich ändern.
 */

export type IncomingMail = {
  uidValidity: number;
  uid: number;
  messageId: string | null;
  references: string | null;
  fromName: string;
  fromAddress: string;
  replyTo: string | null;
  subject: string;
  receivedAt: Date;
  bodyText: string;
  attachmentNames: string[];
  isBulk: boolean;
};

export type SyncCursor = { uidValidity: number | null; lastUid: number };

export type OutgoingReply = {
  fromAddress: string;
  fromName: string;
  to: string;
  subject: string;
  body: string;
  inReplyTo: string | null;
  references: string | null;
};

export interface MailProvider {
  /** Anmeldung prüfen (beim Verbinden), ohne etwas abzurufen. */
  verify(): Promise<void>;
  /** Neue Mails seit dem Cursor, älteste zuerst, höchstens `limit`. Ändert im Postfach nichts. */
  fetchNew(cursor: SyncCursor, opts: { limit: number; firstSyncDays: number }): Promise<{ mails: IncomingMail[]; cursor: SyncCursor }>;
  /** Antwort über das Konto des Betriebs senden; legt, wenn möglich, eine Kopie in "Gesendet" ab. */
  send(reply: OutgoingReply): Promise<{ messageId: string }>;
}

export class MailAuthError extends Error {}
export class MailConnectionError extends Error {}
