-- Explizite Tabellenrechte für die API-Rollen.
-- Neue gehostete Supabase-Projekte vergeben für Tabellen, die die Rolle postgres anlegt, keine
-- Standardrechte mehr an anon, authenticated und service_role (Default Privileges nur noch
-- TRUNCATE/REFERENCES/TRIGGER/MAINTAIN). Die lokale CLI-Datenbank vergibt sie weiterhin. Ohne diese
-- Migration bekommt ein angemeldeter Nutzer auf gehosteten Projekten "permission denied" auf jeder Tabelle.
-- Wer welche Zeile sieht, regeln weiterhin die RLS-Policies. Hier werden nur die Rechte gesetzt,
-- die lokal schon galten (ohne TRUNCATE, das RLS umgehen würde).

-- Angemeldete Nutzer: alle Mandantentabellen. contact_requests und mfa_recovery_codes bleiben
-- gesperrt (nur Service-Role),
-- businesses darf nur spaltenweise geändert werden (siehe 20261204000300_rls.sql).
grant select, insert, delete on
  public.activity_logs, public.ai_usage, public.appointments, public.business_members,
  public.business_settings, public.businesses, public.conversations, public.customers,
  public.error_logs, public.feedback, public.integrations, public.invoice_items, public.invoices,
  public.knowledge_documents, public.leads, public.messages, public.notifications, public.offer_items,
  public.offers, public.plans, public.platform_admins, public.services, public.stripe_events,
  public.subscriptions, public.support_tickets, public.time_off, public.users
  to authenticated;

grant update on
  public.activity_logs, public.ai_usage, public.appointments, public.business_members,
  public.business_settings, public.conversations, public.customers,
  public.error_logs, public.feedback, public.integrations, public.invoice_items, public.invoices,
  public.knowledge_documents, public.leads, public.messages, public.notifications, public.offer_items,
  public.offers, public.plans, public.platform_admins, public.services, public.stripe_events,
  public.subscriptions, public.support_tickets, public.time_off, public.users
  to authenticated;

-- Service-Role (Widget-API, Webhooks, Cron, Admin): alle Tabellen, auch mfa_recovery_codes und
-- contact_requests. Sie umgeht RLS ohnehin. "all tables" deckt auch Tabellen aus früher
-- einsortierten Migrationen anderer Branches ab (z. B. email_outbox). Tabellen, die NACH dieser
-- Migration entstehen, brauchen eigene grant-Zeilen.
grant select, insert, update, delete on all tables in schema public to service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;
