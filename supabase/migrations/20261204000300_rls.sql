-- HandwerkAI – Row Level Security.
--
-- Grundregel: Zugriff nur für Mitglieder des jeweiligen (aktiven) Betriebs.
-- Öffentliche Zugriffe (Widget, Feedback-Link) laufen ausschließlich über serverseitige
-- Route Handler mit Service-Role und expliziter business_id-Filterung – anon hat keinen Tabellenzugriff.

-- Alles zunächst sperren.
do $$
declare
  t text;
begin
  for t in
    select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon', t);
  end loop;
end;
$$;

alter table private.rate_limits enable row level security;

-- ---------------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------------
create policy users_select on public.users for select to authenticated
  using (id = (select auth.uid()) or private.shares_business_with(id));
create policy users_update on public.users for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- platform_admins: nur eigener Eintrag lesbar (für die UI-Prüfung); Schreiben nur Service-Role.
-- ---------------------------------------------------------------------------
create policy platform_admins_select_self on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- plans: aktive Tarife sind öffentlich lesbar (Preisseite).
-- ---------------------------------------------------------------------------
grant select on public.plans to anon;
create policy plans_public_select on public.plans for select to anon, authenticated
  using (is_active);

-- ---------------------------------------------------------------------------
-- businesses
-- ---------------------------------------------------------------------------
create policy businesses_select on public.businesses for select to authenticated
  using (private.is_member(id));
create policy businesses_update on public.businesses for update to authenticated
  using (private.has_role(id, array['owner', 'admin']))
  with check (private.has_role(id, array['owner', 'admin']));

-- Sensible Spalten dürfen Kunden nicht selbst ändern.
revoke update on public.businesses from authenticated;
grant update (name, contact_name, industry, email, phone, street, postal_code, city, website, logo_url,
              brand_color, onboarding_completed_at) on public.businesses to authenticated;

-- ---------------------------------------------------------------------------
-- business_members
-- ---------------------------------------------------------------------------
create policy members_select on public.business_members for select to authenticated
  using (private.is_member(business_id));
create policy members_insert on public.business_members for insert to authenticated
  with check (private.has_role(business_id, array['owner', 'admin']) and role <> 'owner');
create policy members_update on public.business_members for update to authenticated
  using (private.has_role(business_id, array['owner']) and user_id <> (select auth.uid()))
  with check (private.has_role(business_id, array['owner']) and role <> 'owner');
create policy members_delete on public.business_members for delete to authenticated
  using (private.has_role(business_id, array['owner', 'admin']) and role <> 'owner');

-- ---------------------------------------------------------------------------
-- business_settings
-- ---------------------------------------------------------------------------
create policy settings_select on public.business_settings for select to authenticated
  using (private.is_active_member(business_id));
create policy settings_update on public.business_settings for update to authenticated
  using (private.has_role(business_id, array['owner', 'admin']))
  with check (private.has_role(business_id, array['owner', 'admin']));

-- ---------------------------------------------------------------------------
-- subscriptions: nur lesen. Änderungen ausschließlich über Stripe-Webhook (Service-Role).
-- ---------------------------------------------------------------------------
create policy subscriptions_select on public.subscriptions for select to authenticated
  using (private.is_member(business_id));

-- ---------------------------------------------------------------------------
-- Generische Policies für Mandantentabellen
--   read:   alle aktiven Mitglieder
--   write:  alle aktiven Mitglieder (CRM) bzw. owner/admin (Konfiguration)
--   delete: owner/admin
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  -- CRM-Tabellen: Mitarbeiter dürfen anlegen und bearbeiten.
  foreach t in array array['customers', 'leads', 'conversations', 'messages', 'notifications',
                           'offers', 'offer_items', 'invoices', 'invoice_items'] loop
    execute format('create policy %I on public.%I for select to authenticated using (private.is_active_member(business_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.is_active_member(business_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (private.is_active_member(business_id)) with check (private.is_active_member(business_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (private.has_role(business_id, array[''owner'', ''admin'']))', t || '_delete', t);
  end loop;

  -- Konfigurationstabellen: nur owner/admin schreiben.
  foreach t in array array['services', 'knowledge_documents', 'time_off'] loop
    execute format('create policy %I on public.%I for select to authenticated using (private.is_active_member(business_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.has_role(business_id, array[''owner'', ''admin'']))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (private.has_role(business_id, array[''owner'', ''admin''])) with check (private.has_role(business_id, array[''owner'', ''admin'']))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (private.has_role(business_id, array[''owner'', ''admin'']))', t || '_delete', t);
  end loop;
end;
$$;

-- Benachrichtigungen: nur an alle oder an den Nutzer selbst gerichtete sichtbar.
drop policy notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (private.is_active_member(business_id) and (user_id is null or user_id = (select auth.uid())));

-- Tarifabhängige Funktionen auch auf Datenbankebene absichern.
create policy appointments_select on public.appointments for select to authenticated
  using (private.is_active_member(business_id));
create policy appointments_insert on public.appointments for insert to authenticated
  with check (private.is_active_member(business_id) and private.has_feature(business_id, 'appointments'));
create policy appointments_update on public.appointments for update to authenticated
  using (private.is_active_member(business_id))
  with check (private.is_active_member(business_id) and private.has_feature(business_id, 'appointments'));
create policy appointments_delete on public.appointments for delete to authenticated
  using (private.has_role(business_id, array['owner', 'admin']));

create policy feedback_select on public.feedback for select to authenticated
  using (private.is_active_member(business_id));
create policy feedback_insert on public.feedback for insert to authenticated
  with check (private.is_active_member(business_id) and private.has_feature(business_id, 'feedback')
              and submitted_at is null and rating is null);
-- Bewertungen dürfen vom Betrieb weder verändert noch gelöscht werden (keine Manipulation).

-- Integrationen: nur lesen; Verbindungsstatus setzt ausschließlich der Server nach erfolgreicher Autorisierung.
create policy integrations_select on public.integrations for select to authenticated
  using (private.is_active_member(business_id));

-- Aktivitätsprotokoll: lesen für owner/admin; schreiben nur als man selbst; unveränderlich.
create policy activity_logs_select on public.activity_logs for select to authenticated
  using (private.has_role(business_id, array['owner', 'admin']));
create policy activity_logs_insert on public.activity_logs for insert to authenticated
  with check (private.is_active_member(business_id) and actor_id = (select auth.uid()) and actor_type = 'user');

-- KI-Nutzung: Betrieb sieht eigene Nutzung; geschrieben wird serverseitig.
create policy ai_usage_select on public.ai_usage for select to authenticated
  using (private.has_role(business_id, array['owner', 'admin']));

-- Support: Betrieb sieht/erstellt eigene Tickets.
create policy support_select on public.support_tickets for select to authenticated
  using (private.is_member(business_id));
create policy support_insert on public.support_tickets for insert to authenticated
  with check (private.is_member(business_id) and created_by = (select auth.uid()) and status = 'open' and admin_note is null);

-- error_logs, stripe_events: kein Client-Zugriff (nur Service-Role).

-- Hinweis: access_token_hash / token_hash sind SHA-256-Hashes zufälliger 256-Bit-Token und
-- lassen keine Rückschlüsse auf die Token zu; die Spalten bleiben für Mitglieder lesbar.
