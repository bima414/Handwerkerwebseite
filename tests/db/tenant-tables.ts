/** Alle Tabellen in public mit Spalte business_id. Der Katalogtest prüft, dass diese Liste vollständig ist. */
export const TENANT_TABLES = [
  "activity_logs",
  "ai_usage",
  "appointments",
  "business_members",
  "business_settings",
  "conversations",
  "customers",
  "email_outbox",
  "error_logs",
  "feedback",
  "integrations",
  "invoice_items",
  "invoices",
  "knowledge_documents",
  "leads",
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

export type TenantTable = (typeof TENANT_TABLES)[number];
