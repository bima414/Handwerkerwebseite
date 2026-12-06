"use client";

import { useEffect, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database";

function safeNext(next: string | null, fallback: string) {
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")) return next;
  return fallback;
}

export function LinkHandler() {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    // Tokens sofort aus Adresszeile und Verlauf entfernen.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);

    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    const type = hash.get("type");
    const next = safeNext(query.get("next"), type === "recovery" ? "/passwort-neu" : "/onboarding");

    if (!accessToken || !refreshToken) {
      window.location.replace("/login?fehler=link");
      return;
    }

    const supabase = createBrowserClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { isSingleton: false, auth: { detectSessionInUrl: false, autoRefreshToken: false } },
    );
    supabase.auth
      .setSession({ access_token: accessToken, refresh_token: refreshToken })
      .then(({ error }) => {
        if (error) window.location.replace("/login?fehler=link");
        else window.location.replace(next);
      })
      .catch(() => setFailed(true));
  }, []);

  if (failed) {
    return (
      <p className="text-sm text-muted-foreground">
        Der Link konnte nicht verarbeitet werden. <a className="underline" href="/login">Zur Anmeldung</a>
      </p>
    );
  }
  return <p className="text-sm text-muted-foreground">Einen Moment, Sie werden angemeldet …</p>;
}
