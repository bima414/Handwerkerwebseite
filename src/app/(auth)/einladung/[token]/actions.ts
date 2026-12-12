"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { clientIp, hashIp, rateLimit } from "@/lib/security";
import { hashInviteToken, isInviteToken } from "@/lib/auth/invite";
import { logError } from "@/lib/audit";
import type { FormState } from "@/lib/validation/common";

/**
 * Einladungslink des Inhabers einlösen. Bewusst per Knopfdruck (POST) und nicht beim Öffnen des Links,
 * damit Link-Vorschauen in Messengern den einmaligen Link nicht verbrauchen.
 * Danach ist der Inhaber angemeldet und legt sein Passwort fest.
 */
export async function acceptInvite(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = formData.get("token");
  const ip = hashIp(clientIp(await headers()));
  if (!(await rateLimit(`invite:${ip}`, 10, 3600))) return { error: "Zu viele Versuche. Bitte versuchen Sie es später erneut." };
  const invalid = { error: "Dieser Einladungslink ist ungültig, abgelaufen oder wurde schon benutzt. Bitte fordern Sie bei uns einen neuen an." };
  if (!isInviteToken(token)) return invalid;

  const db = createServiceClient();
  const { data: rows, error } = await db.rpc("redeem_owner_invite", { p_token_hash: hashInviteToken(token) });
  const row = rows?.[0];
  if (error || !row) return invalid;

  // Einmal-Anmeldung über Supabase Auth: Link-Token serverseitig erzeugen und sofort einlösen (Sitzung als Cookie).
  const { data: user } = await db.auth.admin.getUserById(row.user_id);
  const email = user?.user?.email;
  const { data: link, error: linkError } = email
    ? await db.auth.admin.generateLink({ type: "recovery", email })
    : { data: null, error: new Error("Konto ohne E-Mail") };
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    await logError("invite.generate_link", linkError, {}, row.business_id);
    return { error: "Die Anmeldung hat nicht geklappt. Bitte melden Sie sich bei uns, wir schicken einen neuen Link." };
  }
  const supabase = await createClient();
  const { error: otpError } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
  if (otpError) {
    await logError("invite.verify", otpError, {}, row.business_id);
    return { error: "Die Anmeldung hat nicht geklappt. Bitte melden Sie sich bei uns, wir schicken einen neuen Link." };
  }
  redirect("/passwort-neu?willkommen=1");
}
