import type { Metadata } from "next";
import { LinkHandler } from "./handler";

export const metadata: Metadata = { title: "Anmeldung", robots: { index: false } };

/**
 * Ziel der E-Mail-Links (Registrierung bestätigen, Passwort zurücksetzen).
 * Supabase hängt die Sitzung als URL-Fragment (#access_token=...) an. Das Fragment erreicht
 * den Server nie, deshalb übernimmt eine Client-Komponente die Sitzung in die Cookies.
 */
export default function AuthLinkPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <LinkHandler />
    </main>
  );
}
