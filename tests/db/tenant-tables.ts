/** Alle Tabellen in public mit Spalte business_id. Der Katalogtest prüft, dass diese Liste vollständig ist. */
export const TENANT_TABLES = [
  "activity_logs",
  "ai_usage",
  "appointments",
  "business_members",
  "business_settings",
  "channel_numbers",
  "conversations",
  "customers",
  "email_outbox",
  "error_logs",
  "feedback",
  "integration_secrets",
  "integrations",
  "invoice_items",
  "invoices",
  "knowledge_documents",
  "leads",
  "mail_accounts",
  "mail_drafts",
  "mail_messages",
  "messages",
  "notifications",
  "offer_items",
  "offers",
  "push_subscriptions",
  "services",
  "subscriptions",
  "support_tickets",
  "time_off",
] as const;

/** Tabellen, auf die eingeloggte Nutzer gar keinen Zugriff haben (auch nicht auf die eigenen Zeilen). */
export const SERVICE_ONLY_TABLES: readonly TenantTable[] = ["integration_secrets"];

export type TenantTable = (typeof TENANT_TABLES)[number];
