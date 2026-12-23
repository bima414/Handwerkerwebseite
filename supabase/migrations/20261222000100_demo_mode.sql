-- Vorführmodus: ein Musterbetrieb mit erfundenen Daten, dessen Dashboard sich auf vier Bereiche
-- (Anfragen, Termine, Aufs Handy, Monatsbericht) verkleinern lässt.
--
-- Schutz echter Kundendaten:
--   * is_demo wird nur beim Anlegen gesetzt und ist danach fest. Ein echter Betrieb kann nie zum
--     Musterbetrieb werden (und umgekehrt).
--   * Beispieldaten schreibt und löscht nur reset_demo_business, und diese Funktion bricht bei jedem
--     Betrieb ohne is_demo ab.
--   * Beide Spalten ändert nur die Service-Role; authenticated hat darauf kein Update-Recht
--     (Spaltenrechte aus 20261205000230_trial_abuse.sql).
-- Keine neue Tabelle, die bestehenden RLS-Regeln gelten unverändert auch für den Musterbetrieb.

alter table public.businesses
  add column is_demo boolean not null default false,
  add column demo_mode boolean not null default false,
  add constraint businesses_demo_mode_only_demo check (is_demo or not demo_mode);

create or replace function private.lock_is_demo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_demo is distinct from old.is_demo then
    raise exception 'is_demo steht nach dem Anlegen fest' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.lock_is_demo() from public, anon, authenticated;

create trigger businesses_lock_is_demo before update of is_demo on public.businesses
  for each row execute function private.lock_is_demo();

-- ---------------------------------------------------------------------------
-- Musterbetrieb anlegen (Admin-Bereich). Das Konto legt die App vorher ohne Passwort an.
-- Alle E-Mail-Automatiken sind aus, damit aus dem Musterbetrieb nie eine Mail an Dritte geht.
-- ---------------------------------------------------------------------------
create or replace function public.admin_create_demo_business(p_admin uuid, p_owner uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business uuid;
begin
  if not exists (select 1 from public.platform_admins where user_id = p_admin) then
    raise exception 'Kein Plattform-Admin' using errcode = '42501';
  end if;
  if exists (select 1 from public.business_members where user_id = p_owner) then
    raise exception 'Dieses Konto gehört bereits zu einem Betrieb' using errcode = '23505';
  end if;

  insert into public.businesses (name, contact_name, industry, phone, street, postal_code, city, website,
                                 status, approved_at, approved_by, onboarding_completed_at, is_demo)
  values ('Musterbetrieb Elektro', 'Max Muster', 'elektro', '030 23125 100', 'Musterstraße 1', '12345', 'Musterstadt',
          'https://musterbetrieb.example', 'active', now(), p_admin, now(), true)
  returning id into v_business;

  insert into public.business_members (business_id, user_id, role) values (v_business, p_owner, 'owner');
  insert into public.business_settings (business_id, display_phone, holiday_state, service_area, email_notifications,
                                        lead_confirmation_email, auto_feedback_request)
  values (v_business, '030 23125 100', 'NW', 'Musterstadt und 20 km Umkreis', false, false, false);
  -- Kein Testphasen-Ablauf mitten in einer Vorführung, keine Verbindung zu Stripe.
  insert into public.subscriptions (business_id, plan_id, status) values (v_business, 'pro', 'active');

  insert into public.activity_logs (business_id, actor_id, actor_type, action, entity_type, entity_id)
  values (v_business, p_admin, 'admin', 'admin.demo_business_created', 'business', v_business);
  return v_business;
end;
$$;

-- ---------------------------------------------------------------------------
-- Beispieldaten ersetzen (alles oder nichts, eine Transaktion).
-- p_data: { customers, conversations, messages, leads, appointments, notifications }, siehe src/lib/demo/data.ts
-- ---------------------------------------------------------------------------
create or replace function public.reset_demo_business(p_business_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.businesses where id = p_business_id and is_demo for update;
  if not found then
    raise exception 'Beispieldaten sind nur im Musterbetrieb erlaubt' using errcode = '42501';
  end if;

  delete from public.notifications where business_id = p_business_id;
  delete from public.appointments where business_id = p_business_id;
  delete from public.time_off where business_id = p_business_id;
  delete from public.leads where business_id = p_business_id;
  delete from public.conversations where business_id = p_business_id;
  delete from public.customers where business_id = p_business_id;

  insert into public.customers (id, business_id, name, phone, city, source, created_at)
  select r.id, p_business_id, r.name, r.phone, r.city, r.source, r.created_at
  from jsonb_populate_recordset(null::public.customers, p_data -> 'customers') r;

  insert into public.conversations (id, business_id, channel, status, customer_id, consent_given_at, last_message_at, created_at)
  select r.id, p_business_id, r.channel, r.status, r.customer_id, r.created_at, r.last_message_at, r.created_at
  from jsonb_populate_recordset(null::public.conversations, p_data -> 'conversations') r;

  insert into public.messages (business_id, conversation_id, role, content, created_at)
  select p_business_id, r.conversation_id, r.role, r.content, r.created_at
  from jsonb_populate_recordset(null::public.messages, p_data -> 'messages') r;

  insert into public.leads (id, business_id, customer_id, conversation_id, customer_name, phone, concern, preferred_time,
                            source, status, won_value_cents, created_at)
  select r.id, p_business_id, r.customer_id, r.conversation_id, r.customer_name, r.phone, r.concern, r.preferred_time,
         r.source, r.status, r.won_value_cents, r.created_at
  from jsonb_populate_recordset(null::public.leads, p_data -> 'leads') r;

  insert into public.appointments (business_id, lead_id, customer_id, title, location, starts_at, ends_at, status, source)
  select p_business_id, r.lead_id, r.customer_id, r.title, r.location, r.starts_at, r.ends_at, r.status, r.source
  from jsonb_populate_recordset(null::public.appointments, p_data -> 'appointments') r;

  -- pushed_at gesetzt: Beim Auffrischen klingelt kein Handy.
  insert into public.notifications (business_id, type, title, body, link, read_at, created_at, pushed_at)
  select p_business_id, r.type, r.title, r.body, r.link, r.read_at, r.created_at, now()
  from jsonb_populate_recordset(null::public.notifications, p_data -> 'notifications') r;
end;
$$;

revoke all on function public.admin_create_demo_business(uuid, uuid) from public, anon, authenticated;
revoke all on function public.reset_demo_business(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_create_demo_business(uuid, uuid) to service_role;
grant execute on function public.reset_demo_business(uuid, jsonb) to service_role;
