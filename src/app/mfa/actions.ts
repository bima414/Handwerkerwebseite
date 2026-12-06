"use server";

import { redirect } from "next/navigation";
import { z } from "@/lib/zod";
import { createClient } from "@/lib/supabase/server";
import { getUser } from "@/lib/auth/dal";
import { isPlatformAdmin } from "@/lib/auth/admin-access";
import { rateLimit } from "@/lib/security";
import { safeNext } from "@/lib/safe-next";
import { logSystemActivity } from "@/lib/audit";
import { consumeRecoveryCode, deleteAllFactors, replaceRecoveryCodes } from "@/lib/auth/recovery-codes";

// Zusätzliches Limit in der App (pro Nutzer). Die verbindliche Grenze setzt der MFA-Hook in der Datenbank,
// weil Supabase Auth auch direkt aufgerufen werden kann.
const VERIFY_LIMIT = { max: 5, windowSeconds: 900 };
const RECOVERY_LIMIT = { max: 5, windowSeconds: 900 };

const codeSchema = z.string().trim().regex(/^\d{6}$/, "Bitte den 6-stelligen Code aus Ihrer Authenticator-App eingeben.");
const factorSchema = z.string().uuid();

export type EnrollState = { error?: string; factorId?: string; qrCode?: string; secret?: string; codes?: string[] };
export type MfaState = { error?: string; codes?: string[] };

/**
 * Der zweite Faktor ist nur für Plattform-Admins vorgesehen und wird nur bei ihnen abgefragt. Andere Nutzer
 * könnten sonst einen Faktor einrichten, der beim Login nie verlangt wird, sie aber beim Passwortwechsel blockiert.
 */
async function currentUserOrLogin() {
  const user = await getUser();
  if (!user) redirect("/login?next=/mfa");
  if (!(await isPlatformAdmin(await createClient(), user.id))) redirect("/dashboard");
  return user;
}

function verifyError(error: { code?: string; status?: number } | null): string {
  if (error?.code === "mfa_verification_rejected" || error?.status === 429) {
    return "Zu viele Fehlversuche. Bitte warten Sie 15 Minuten und melden Sie sich dann erneut an.";
  }
  return "Der Code ist nicht korrekt oder abgelaufen.";
}

/** Startet die Einrichtung: entfernt nicht abgeschlossene Faktoren und erzeugt einen neuen TOTP-Faktor. */
export async function startEnrollment(): Promise<EnrollState> {
  await currentUserOrLogin();
  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  if (factors?.totp.some((f) => f.status === "verified")) return { error: "Es ist bereits ein zweiter Faktor eingerichtet." };
  for (const f of factors?.all ?? []) {
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator-App", issuer: "HandwerkAI" });
  if (error || !data) return { error: "Die Einrichtung konnte nicht gestartet werden. Bitte erneut versuchen." };
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

/** Schließt die Einrichtung mit dem ersten Code ab (Sitzung wird aal2) und erzeugt Wiederherstellungscodes. */
export async function confirmEnrollment(prev: EnrollState, formData: FormData): Promise<EnrollState> {
  const user = await currentUserOrLogin();
  const factorId = factorSchema.safeParse(formData.get("factorId"));
  const code = codeSchema.safeParse(formData.get("code"));
  if (!factorId.success) return { error: "Die Einrichtung ist abgelaufen. Bitte neu starten." };
  if (!code.success) return { ...prev, error: code.error.issues[0].message };
  if (!(await rateLimit(`mfa-verify:${user.id}`, VERIFY_LIMIT.max, VERIFY_LIMIT.windowSeconds))) {
    return { ...prev, error: "Zu viele Versuche. Bitte warten Sie 15 Minuten." };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factorId.data, code: code.data });
  if (error) return { ...prev, error: verifyError(error) };
  await logSystemActivity({ actorId: user.id, actorType: "system", action: "mfa.enrolled", entityType: "user", entityId: user.id });
  try {
    return { codes: await replaceRecoveryCodes(user.id) };
  } catch {
    // Der Faktor ist bereits aktiv. Die Codes lassen sich auf /mfa neu erzeugen.
    return { error: "Der zweite Faktor ist aktiv, aber die Wiederherstellungscodes konnten nicht erzeugt werden. Bitte die Seite neu laden und dort neue Codes erzeugen." };
  }
}

/** Anmeldung mit vorhandenem Faktor (aal1 → aal2). */
export async function verifyChallenge(_prev: MfaState, formData: FormData): Promise<MfaState> {
  const user = await currentUserOrLogin();
  const factorId = factorSchema.safeParse(formData.get("factorId"));
  const code = codeSchema.safeParse(formData.get("code"));
  if (!factorId.success) return { error: "Ungültige Anfrage." };
  if (!code.success) return { error: code.error.issues[0].message };
  if (!(await rateLimit(`mfa-verify:${user.id}`, VERIFY_LIMIT.max, VERIFY_LIMIT.windowSeconds))) {
    return { error: "Zu viele Versuche. Bitte warten Sie 15 Minuten." };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factorId.data, code: code.data });
  if (error) return { error: verifyError(error) };
  redirect(safeNext(formData.get("next")?.toString(), "/admin"));
}

/**
 * Wiederherstellungscode einlösen: Code wird verbraucht, alle Faktoren werden entfernt, danach muss sofort ein
 * neuer Faktor eingerichtet werden. Der Admin-Bereich bleibt bis dahin gesperrt (Sitzung ist nur aal1).
 */
export async function redeemRecoveryCode(_prev: MfaState, formData: FormData): Promise<MfaState> {
  const user = await currentUserOrLogin();
  const raw = z.string().trim().min(10).max(40).safeParse(formData.get("recoveryCode"));
  if (!raw.success) return { error: "Bitte einen Wiederherstellungscode eingeben (Format XXXXX-XXXXX)." };
  if (!(await rateLimit(`mfa-recovery:${user.id}`, RECOVERY_LIMIT.max, RECOVERY_LIMIT.windowSeconds))) {
    return { error: "Zu viele Versuche. Bitte warten Sie 15 Minuten." };
  }
  if (!(await consumeRecoveryCode(user.id, raw.data))) {
    return { error: "Dieser Wiederherstellungscode ist ungültig oder wurde bereits verwendet." };
  }
  await deleteAllFactors(user.id);
  await logSystemActivity({ actorId: user.id, actorType: "system", action: "mfa.recovery_code_used", entityType: "user", entityId: user.id });
  redirect(`/mfa?wiederhergestellt=1&next=${encodeURIComponent(safeNext(formData.get("next")?.toString(), "/admin"))}`);
}

/** Neue Wiederherstellungscodes (ersetzt alle alten). Nur mit bestätigtem zweiten Faktor. */
export async function regenerateRecoveryCodes(): Promise<MfaState> {
  const user = await currentUserOrLogin();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims.aal !== "aal2") return { error: "Bitte bestätigen Sie zuerst Ihren zweiten Faktor." };
  let codes: string[];
  try {
    codes = await replaceRecoveryCodes(user.id);
  } catch {
    return { error: "Neue Codes konnten nicht erzeugt werden. Ihre bisherigen Codes gelten weiter. Bitte erneut versuchen." };
  }
  await logSystemActivity({ actorId: user.id, actorType: "system", action: "mfa.recovery_codes_regenerated", entityType: "user", entityId: user.id });
  return { codes };
}
