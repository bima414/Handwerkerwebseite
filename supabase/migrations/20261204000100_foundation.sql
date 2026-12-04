-- HandwerkAI – Grundlagen: Erweiterungen, private Hilfsfunktionen, Benutzer, Betriebe, Mitgliedschaften,
-- Einstellungen, Tarife und Abonnements.
--
-- Sicherheitsprinzipien (siehe ARCHITECTURE.md):
--   * Jede geschäftsbezogene Tabelle hat eine Spalte business_id und Row Level Security.
--   * Hilfsfunktionen liegen im nicht per API exponierten Schema "private".
--   * Fremdschlüssel zwischen Mandantentabellen sind zusammengesetzt (business_id, id), damit
--     ein Datensatz niemals auf Daten eines anderen Betriebs verweisen kann.

create extension if not exists btree_gist with schema extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Generische Trigger
-- ---------------------------------------------------------------------------

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Verhindert, dass ein Datensatz nachträglich einem anderen Betrieb zugeordnet wird.
create or replace function private.prevent_business_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.business_id is distinct from old.business_id then
    raise exception 'business_id darf nicht geändert werden' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Benutzerprofile (Spiegel von auth.users)
-- ---------------------------------------------------------------------------

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 200),
  phone text check (char_length(phone) <= 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger users_updated_at before update on public.users
  for each row execute function private.set_updated_at();

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (id, full_name, phone)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 200),
    left(new.raw_user_meta_data ->> 'phone', 50)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- Plattform-Administratoren (strikt getrennt; nur per SQL/Service-Role pflegbar)
-- ---------------------------------------------------------------------------

create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Tarife
-- ---------------------------------------------------------------------------

create table public.plans (
  id text primary key check (id ~ '^[a-z0-9_]{2,32}$'),
  name text not null,
  description text not null default '',
  -- null = individueller Preis (auf Anfrage)
  price_cents integer check (price_cents is null or price_cents >= 0),
  currency text not null default 'EUR',
  stripe_price_id text,
  features text[] not null default '{}',
  is_active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create trigger plans_updated_at before update on public.plans
  for each row execute function private.set_updated_at();

-- Produktannahmen laut Geschäftsplan; Preise im Admin-Bereich änderbar.
insert into public.plans (id, name, description, price_cents, features, sort_order) values
  ('basic', 'Basic', 'KI-Chat, Kundenanfragen und Basis-Dashboard', 4900,
     array['ai_chat', 'leads', 'customers', 'dashboard', 'widget'], 10),
  ('pro', 'Pro', 'Alles aus Basic plus Terminassistent, Feedback und erweiterte KI-Konfiguration', 9900,
     array['ai_chat', 'leads', 'customers', 'dashboard', 'widget', 'appointments', 'feedback', 'advanced_ai'], 20),
  ('premium', 'Premium', 'Erweiterte Automatisierung, individuelle Integrationen und persönlicher Support', null,
     array['ai_chat', 'leads', 'customers', 'dashboard', 'widget', 'appointments', 'feedback', 'advanced_ai',
           'offers', 'invoices', 'integrations', 'priority_support'], 30);

-- ---------------------------------------------------------------------------
-- Betriebe (Mandanten)
-- ---------------------------------------------------------------------------

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  -- Öffentliche, nicht geheime ID für das Chatwidget.
  public_id text not null unique
    default ('hw_' || encode(extensions.gen_random_bytes(12), 'hex'))
    check (public_id ~ '^hw_[a-f0-9]{24}$'),
  name text not null check (char_length(name) between 2 and 200),
  industry text not null default 'elektro' check (industry in ('elektro', 'sanitaer_heizung', 'maler', 'tischler', 'dachdecker', 'sonstiges')),
  contact_name text not null default '' check (char_length(contact_name) <= 200),
  email text check (char_length(email) <= 320),
  phone text check (char_length(phone) <= 50),
  street text check (char_length(street) <= 200),
  postal_code text check (char_length(postal_code) <= 10),
  city text check (char_length(city) <= 100),
  website text check (char_length(website) <= 300),
  logo_url text check (char_length(logo_url) <= 500),
  brand_color text not null default '#1e3a8a' check (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  status text not null default 'active' check (status in ('active', 'suspended')),
  suspended_reason text,
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger businesses_updated_at before update on public.businesses
  for each row execute function private.set_updated_at();

create table public.business_members (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  role text not null default 'staff' check (role in ('owner', 'admin', 'staff')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create index business_members_user_idx on public.business_members (user_id);

-- ---------------------------------------------------------------------------
-- Zugriffsprüfungen (SECURITY DEFINER, damit RLS-Policies nicht rekursiv werden)
-- ---------------------------------------------------------------------------

create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins pa where pa.user_id = (select auth.uid())
  );
$$;

-- Mitglied unabhängig vom Sperrstatus (nur zum Lesen des eigenen Betriebs).
create or replace function private.is_member(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.business_members m
    where m.business_id = p_business_id and m.user_id = (select auth.uid())
  );
$$;

-- Mitglied eines aktiven (nicht gesperrten) Betriebs – Grundlage aller Datenzugriffe.
create or replace function private.is_active_member(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members m
    join public.businesses b on b.id = m.business_id
    where m.business_id = p_business_id
      and m.user_id = (select auth.uid())
      and b.status = 'active'
  );
$$;

create or replace function private.has_role(p_business_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members m
    join public.businesses b on b.id = m.business_id
    where m.business_id = p_business_id
      and m.user_id = (select auth.uid())
      and m.role = any (p_roles)
      and b.status = 'active'
  );
$$;

-- Nutzer, die mit dem aktuellen Nutzer mindestens einen Betrieb teilen.
create or replace function private.shares_business_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members a
    join public.business_members b on a.business_id = b.business_id
    where a.user_id = (select auth.uid()) and b.user_id = p_user_id
  );
$$;

grant execute on function private.is_platform_admin() to authenticated;
grant execute on function private.is_member(uuid) to authenticated;
grant execute on function private.is_active_member(uuid) to authenticated;
grant execute on function private.has_role(uuid, text[]) to authenticated;
grant execute on function private.shares_business_with(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Einstellungen des KI-Mitarbeiters und des Betriebs
-- ---------------------------------------------------------------------------

create table public.business_settings (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  assistant_name text not null default 'Digitaler Assistent' check (char_length(assistant_name) <= 80),
  greeting text not null default 'Hallo! Wie kann ich Ihnen helfen?' check (char_length(greeting) <= 500),
  service_area text not null default '' check (char_length(service_area) <= 2000),
  display_phone text check (char_length(display_phone) <= 50),
  -- {"mon":[{"start":"08:00","end":"17:00"}], ...}
  opening_hours jsonb not null default '{
    "mon":[{"start":"08:00","end":"17:00"}],
    "tue":[{"start":"08:00","end":"17:00"}],
    "wed":[{"start":"08:00","end":"17:00"}],
    "thu":[{"start":"08:00","end":"17:00"}],
    "fri":[{"start":"08:00","end":"15:00"}],
    "sat":[],
    "sun":[]
  }'::jsonb,
  excluded_services text not null default '' check (char_length(excluded_services) <= 4000),
  escalation_rules text not null default '' check (char_length(escalation_rules) <= 4000),
  emergency_info text not null default '' check (char_length(emergency_info) <= 2000),
  -- Terminregeln
  appointment_auto_confirm boolean not null default false,
  default_appointment_minutes integer not null default 60 check (default_appointment_minutes between 15 and 600),
  buffer_minutes integer not null default 30 check (buffer_minutes between 0 and 240),
  min_notice_hours integer not null default 24 check (min_notice_hours between 0 and 720),
  booking_horizon_days integer not null default 28 check (booking_horizon_days between 1 and 180),
  holiday_state text not null default 'BY' check (holiday_state ~ '^[A-Z]{2}$'),
  timezone text not null default 'Europe/Berlin',
  -- Widget
  widget_enabled boolean not null default true,
  widget_allowed_origins text[] not null default '{}',
  privacy_policy_url text check (char_length(privacy_policy_url) <= 500),
  -- Datenschutz
  data_retention_days integer not null default 365 check (data_retention_days between 30 and 3650),
  updated_at timestamptz not null default now()
);

create trigger business_settings_updated_at before update on public.business_settings
  for each row execute function private.set_updated_at();
create trigger business_settings_fixed_business before update on public.business_settings
  for each row execute function private.prevent_business_change();

-- ---------------------------------------------------------------------------
-- Abonnements (Schreibzugriff ausschließlich serverseitig über Stripe-Webhooks / Service-Role)
-- ---------------------------------------------------------------------------

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references public.businesses (id) on delete cascade,
  plan_id text not null references public.plans (id),
  status text not null default 'trialing'
    check (status in ('trialing', 'active', 'past_due', 'canceled', 'incomplete', 'incomplete_expired', 'unpaid', 'paused')),
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function private.set_updated_at();

-- Liefert true, wenn der Betrieb ein Feature laut Tarif und Zahlungsstatus nutzen darf.
create or replace function private.has_feature(p_business_id uuid, p_feature text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.subscriptions s
    join public.plans p on p.id = s.plan_id
    where s.business_id = p_business_id
      and p_feature = any (p.features)
      and (
        s.status in ('active', 'past_due')
        or (s.status = 'trialing' and (s.trial_ends_at is null or s.trial_ends_at > now()))
      )
  );
$$;

grant execute on function private.has_feature(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Registrierung eines Betriebs (atomar)
-- ---------------------------------------------------------------------------

create or replace function public.create_business(
  p_name text,
  p_contact_name text,
  p_industry text,
  p_phone text,
  p_email text,
  p_street text,
  p_postal_code text,
  p_city text,
  p_website text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_business uuid;
begin
  if v_user is null then
    raise exception 'Nicht angemeldet' using errcode = '42501';
  end if;

  if exists (select 1 from public.business_members where user_id = v_user and role = 'owner') then
    raise exception 'Für dieses Konto existiert bereits ein Betrieb' using errcode = '23505';
  end if;

  insert into public.businesses (name, contact_name, industry, phone, email, street, postal_code, city, website)
  values (trim(p_name), trim(p_contact_name), p_industry, p_phone, lower(p_email), p_street, p_postal_code, p_city, nullif(trim(p_website), ''))
  returning id into v_business;

  insert into public.business_members (business_id, user_id, role) values (v_business, v_user, 'owner');

  insert into public.business_settings (business_id, display_phone) values (v_business, p_phone);

  -- 14 Tage Testphase mit Pro-Funktionsumfang, keine Zahlungsdaten erforderlich.
  insert into public.subscriptions (business_id, plan_id, status, trial_ends_at)
  values (v_business, 'pro', 'trialing', now() + interval '14 days');

  insert into public.activity_logs (business_id, actor_id, action, entity_type, entity_id)
  values (v_business, v_user, 'business.created', 'business', v_business);

  return v_business;
end;
$$;

revoke all on function public.create_business(text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.create_business(text, text, text, text, text, text, text, text, text) to authenticated;
