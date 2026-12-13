"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createLinkClient } from "@/lib/supabase/link-client";
import { z } from "@/lib/zod";
import { emailSchema, fieldErrorsFrom, formToObject, passwordSchema, type FormState } from "@/lib/validation/common";
import { clientIp, hashIp, rateLimit } from "@/lib/security";
import { loginSchema, registerSchema } from "@/lib/validation/auth";
import { safeNext } from "@/lib/safe-next";
import { isAdminMfaRequired } from "@/lib/auth/admin-access";


export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    // Keine Unterscheidung zwischen "Nutzer unbekannt" und "Passwort falsch" (Enumeration-Schutz).
    if (error.code === "email_not_confirmed") {
      return { error: "Bitte bestätigen Sie zuerst Ihre E-Mail-Adresse über den Link in unserer E-Mail." };
    }
    if (error.status === 429) return { error: "Zu viele Anmeldeversuche. Bitte warten Sie einen Moment." };
    return { error: "E-Mail-Adresse oder Passwort ist nicht korrekt." };
  }
  const next = safeNext(formData.get("next")?.toString());
  // Plattform-Admins bestätigen direkt nach dem Passwort den zweiten Faktor (bzw. richten ihn ein).
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  const { data: adminRow } = userId
    ? await supabase.from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle()
    : { data: null };
  if (adminRow && isAdminMfaRequired() && claims?.claims.aal !== "aal2") {
    redirect(`/mfa?next=${encodeURIComponent(next.startsWith("/admin") ? next : "/admin")}`);
  }
  redirect(next);
}

export async function register(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = formToObject(formData);
  // Honeypot gegen Bots
  if (raw.company_fax) return { error: "Die Registrierung konnte nicht abgeschlossen werden." };

  const parsed = registerSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const d = parsed.data;

  const supabase = await createClient();
  const origin = (await headers()).get("origin") ?? process.env.NEXT_PUBLIC_APP_URL ?? "";
  // Ohne PKCE, damit der Bestätigungslink auch auf einem anderen Gerät funktioniert (siehe link-client.ts).
  const { data, error } = await createLinkClient().auth.signUp({
    email: d.email,
    password: d.password,
    options: {
      emailRedirectTo: `${origin}/auth/link?next=/onboarding`,
      // Betriebsdaten werden für den Fall der E-Mail-Bestätigung zwischengespeichert und
      // beim ersten Login über create_business angelegt.
      data: {
        full_name: d.full_name,
        phone: d.phone,
        company_name: d.company_name,
        industry: d.industry,
        street: d.street,
        postal_code: d.postal_code,
        city: d.city,
        website: d.website ?? "",
      },
    },
  });

  if (error) {
    if (error.code === "user_already_exists" || error.code === "email_exists") {
      return { error: "Für diese E-Mail-Adresse besteht bereits ein Konto. Bitte melden Sie sich an." };
    }
    if (error.code === "weak_password") {
      return { fieldErrors: { password: "Das Passwort ist zu schwach. Bitte ein längeres Passwort wählen." } };
    }
    if (error.status === 429) return { error: "Zu viele Versuche. Bitte warten Sie einen Moment." };
    return { error: "Die Registrierung ist fehlgeschlagen. Bitte versuchen Sie es erneut." };
  }

  if (!data.session) {
    // E-Mail-Bestätigung aktiv (Produktion)
    redirect("/registrieren/bestaetigen");
  }
  // Ohne E-Mail-Bestätigung: Sitzung in die Cookies übernehmen.
  const { error: sessionError } = await supabase.auth.setSession(data.session);
  if (sessionError) redirect("/login");

  const { error: rpcError } = await supabase.rpc("create_business", {
    p_name: d.company_name,
    p_contact_name: d.full_name,
    p_industry: d.industry,
    p_phone: d.phone,
    p_email: d.email,
    p_street: d.street,
    p_postal_code: d.postal_code,
    p_city: d.city,
    p_website: d.website,
  });
  if (rpcError) {
    return { error: "Ihr Konto wurde angelegt, der Betrieb konnte aber nicht gespeichert werden. Bitte melden Sie sich an, um es erneut zu versuchen." };
  }
  redirect("/onboarding");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login?abgemeldet=1");
}

const resetRequestSchema = z.object({ email: emailSchema });

/** Sendet einen Link zum Zurücksetzen. Antwortet immer gleich (kein Hinweis, ob das Konto existiert). */
export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = resetRequestSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const ip = hashIp(clientIp(await headers()));
  if (!(await rateLimit(`pwreset:${ip}`, 5, 3600))) return { error: "Zu viele Anfragen. Bitte versuchen Sie es später erneut." };
  const origin = (await headers()).get("origin") ?? process.env.NEXT_PUBLIC_APP_URL ?? "";
  // Ohne PKCE, damit der Link auch auf einem anderen Gerät funktioniert (siehe link-client.ts).
  await createLinkClient().auth.resetPasswordForEmail(parsed.data.email, { redirectTo: `${origin}/auth/link?next=/passwort-neu` });
  return { ok: true, message: "Falls ein Konto mit dieser E-Mail-Adresse besteht, haben wir Ihnen einen Link zum Zurücksetzen gesendet." };
}

const newPasswordSchema = z
  .object({ password: passwordSchema, password_confirm: z.string() })
  .refine((v) => v.password === v.password_confirm, { message: "Passwörter stimmen nicht überein.", path: ["password_confirm"] });

export async function setNewPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Der Link ist abgelaufen. Bitte fordern Sie einen neuen an." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  // Mit eingerichtetem zweiten Faktor verlangt Supabase Auth dafür aal2: erst Code bestätigen, dann Passwort setzen.
  if (error?.code === "insufficient_aal") redirect("/mfa?next=/passwort-neu");
  if (error) return { error: "Das Passwort konnte nicht gespeichert werden. Bitte wählen Sie ein anderes Passwort." };
  redirect("/dashboard");
}
