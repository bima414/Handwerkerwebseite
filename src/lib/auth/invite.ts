import { createHash, randomBytes } from "node:crypto";

/** Einladungslinks für Inhaber: Im Link steht das Token, in der Datenbank nur sein SHA-256. */
export const newInviteToken = () => randomBytes(32).toString("base64url");
export const hashInviteToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const isInviteToken = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);
