import "server-only";

/** Zentrale, serverseitige Konfiguration. Fehlende optionale Dienste werden als "nicht eingerichtet" behandelt. */
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Umgebungsvariable ${name} fehlt. Siehe .env.example`);
  return value;
}

export const serverEnv = {
  get supabaseUrl() {
    return required("NEXT_PUBLIC_SUPABASE_URL");
  },
  get supabaseAnonKey() {
    return required("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  },
  get serviceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  get appUrl() {
    return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  },
  get rateLimitSalt() {
    return process.env.RATE_LIMIT_SALT ?? "";
  },
};

export const integrations = {
  stripeConfigured: () => Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET),
  aiConfigured: () =>
    process.env.AI_PROVIDER === "anthropic" && Boolean(process.env.ANTHROPIC_API_KEY),
};
