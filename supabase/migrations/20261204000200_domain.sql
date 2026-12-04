-- HandwerkAI – Fachliche Tabellen: Wissensbasis, CRM, Unterhaltungen, Termine, Feedback,
-- Benachrichtigungen, Angebote/Rechnungen (vorbereitet), Protokolle und Integrationen.

-- ---------------------------------------------------------------------------
-- Dienstleistungen & Wissensbasis
-- ---------------------------------------------------------------------------

create table public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 200),
  description text not null default '' check (char_length(description) <= 4000),
  -- Preisangaben nur, wenn der Betrieb sie ausdrücklich hinterlegt. Die KI nennt keine anderen Preise.
  price_info text check (char_length(price_info) <= 500),
  duration_minutes integer check (duration_minutes between 15 and 600),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id)
);
create index services_business_idx on public.services (business_id);

create table public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null default 'note' check (kind in ('faq', 'price_list', 'company_info', 'service_area', 'note')),
  title text not null check (char_length(title) between 2 and 200),
  content text not null check (char_length(content) between 1 and 20000),
  -- Nur freigegebene Dokumente werden an die KI übergeben.
  is_published boolean not null default true,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index knowledge_documents_business_idx on public.knowledge_documents (business_id, is_published);

-- ---------------------------------------------------------------------------
-- Kunden & Anfragen
-- ---------------------------------------------------------------------------

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  email text check (char_length(email) <= 320),
  phone text check (char_length(phone) <= 50),
  street text check (char_length(street) <= 200),
  postal_code text check (char_length(postal_code) <= 10),
  city text check (char_length(city) <= 100),
  notes text not null default '' check (char_length(notes) <= 10000),
  source text not null default 'manual' check (source in ('manual', 'widget', 'phone', 'whatsapp', 'email', 'import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id)
);
create index customers_business_idx on public.customers (business_id, created_at desc);
create index customers_business_email_idx on public.customers (business_id, lower(email));

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  channel text not null default 'widget' check (channel in ('widget', 'whatsapp', 'phone', 'email', 'internal')),
  status text not null default 'ai_active' check (status in ('ai_active', 'human_takeover', 'closed')),
  customer_id uuid,
  -- SHA-256 des Zugriffstokens, das nur der Browser des Website-Besuchers kennt.
  access_token_hash text unique,
  consent_given_at timestamptz,
  taken_over_by uuid references public.users (id) on delete set null,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, customer_id) references public.customers (business_id, id) on delete set null (customer_id)
);
create index conversations_business_idx on public.conversations (business_id, last_message_at desc);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid,
  conversation_id uuid,
  customer_name text not null check (char_length(customer_name) between 1 and 200),
  phone text check (char_length(phone) <= 50),
  email text check (char_length(email) <= 320),
  concern text not null check (char_length(concern) between 1 and 5000),
  preferred_time text check (char_length(preferred_time) <= 500),
  source text not null default 'manual' check (source in ('manual', 'widget', 'phone', 'whatsapp', 'email')),
  status text not null default 'new' check (status in (
    'new', 'in_progress', 'callback_required', 'appointment_requested',
    'appointment_confirmed', 'completed', 'rejected')),
  assigned_to uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, customer_id) references public.customers (business_id, id) on delete set null (customer_id),
  foreign key (business_id, conversation_id) references public.conversations (business_id, id) on delete set null (conversation_id)
);
create index leads_business_status_idx on public.leads (business_id, status, created_at desc);
create index leads_business_created_idx on public.leads (business_id, created_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  conversation_id uuid not null,
  role text not null check (role in ('customer', 'assistant', 'staff', 'system')),
  content text not null check (char_length(content) between 1 and 8000),
  author_id uuid references public.users (id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (business_id, conversation_id) references public.conversations (business_id, id) on delete cascade
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);
create index messages_business_idx on public.messages (business_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Termine & Abwesenheiten
-- ---------------------------------------------------------------------------

create table public.time_off (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text not null default '' check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index time_off_business_idx on public.time_off (business_id, starts_at);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid,
  customer_id uuid,
  service_id uuid,
  title text not null check (char_length(title) between 1 and 200),
  notes text not null default '' check (char_length(notes) <= 4000),
  location text check (char_length(location) <= 300),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  buffer_minutes integer not null default 0 check (buffer_minutes between 0 and 240),
  -- Belegter Zeitraum inkl. Puffer (Anfahrt/Nachbereitung) – per Trigger berechnet.
  block_start timestamptz not null default now(),
  block_end timestamptz not null default now(),
  status text not null default 'requested' check (status in ('requested', 'confirmed', 'canceled', 'completed')),
  source text not null default 'manual' check (source in ('manual', 'widget', 'phone', 'whatsapp')),
  external_event_id text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (business_id, id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete set null (lead_id),
  foreign key (business_id, customer_id) references public.customers (business_id, id) on delete set null (customer_id),
  foreign key (business_id, service_id) references public.services (business_id, id) on delete set null (service_id),
  -- Doppelbuchungsschutz auf Datenbankebene: aktive Termine eines Betriebs dürfen sich nicht überschneiden.
  constraint appointments_no_overlap exclude using gist (
    business_id with =,
    tstzrange(block_start, block_end, '[)') with &&
  ) where (status in ('requested', 'confirmed'))
);
create index appointments_business_start_idx on public.appointments (business_id, starts_at);

create or replace function private.appointments_compute_block()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.block_start := new.starts_at;
  new.block_end := new.ends_at + make_interval(mins => new.buffer_minutes);
  return new;
end;
$$;

create trigger appointments_block before insert or update of starts_at, ends_at, buffer_minutes
  on public.appointments for each row execute function private.appointments_compute_block();

-- ---------------------------------------------------------------------------
-- Feedback
-- ---------------------------------------------------------------------------

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid,
  customer_id uuid,
  -- SHA-256 des einmaligen Links an den Kunden.
  token_hash text not null unique,
  rating smallint check (rating between 1 and 5),
  comment text check (char_length(comment) <= 4000),
  suggestion text check (char_length(suggestion) <= 4000),
  requested_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  submitted_at timestamptz,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete set null (lead_id),
  foreign key (business_id, customer_id) references public.customers (business_id, id) on delete set null (customer_id)
);
create index feedback_business_idx on public.feedback (business_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Benachrichtigungen
-- ---------------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  -- null = an alle Mitglieder des Betriebs
  user_id uuid references public.users (id) on delete cascade,
  type text not null check (type in ('new_lead', 'callback', 'appointment_request', 'negative_feedback', 'human_handoff', 'system')),
  title text not null check (char_length(title) <= 200),
  body text not null default '' check (char_length(body) <= 2000),
  link text check (char_length(link) <= 500),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_business_idx on public.notifications (business_id, created_at desc);

-- Negative Bewertungen (1–2 Sterne) erzeugen automatisch eine interne Benachrichtigung.
create or replace function private.feedback_notify_negative()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.submitted_at is not null and old.submitted_at is null and new.rating <= 2 then
    insert into public.notifications (business_id, type, title, body, link)
    values (new.business_id, 'negative_feedback',
            'Negative Bewertung erhalten (' || new.rating || ' von 5)',
            coalesce(left(new.comment, 300), ''),
            '/dashboard/feedback');
  end if;
  return new;
end;
$$;

create trigger feedback_negative after update of submitted_at on public.feedback
  for each row execute function private.feedback_notify_negative();

-- ---------------------------------------------------------------------------
-- Angebote & Rechnungen (Phase 5 – Datenmodell vorbereitet; Freigabe immer durch Menschen)
-- ---------------------------------------------------------------------------

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid,
  lead_id uuid,
  number text,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '' check (char_length(description) <= 10000),
  status text not null default 'draft' check (status in ('draft', 'approved', 'sent', 'accepted', 'rejected', 'expired')),
  vat_rate numeric(5,2) not null default 19.00 check (vat_rate between 0 and 100),
  net_total_cents bigint not null default 0,
  ai_generated boolean not null default false,
  approved_by uuid references public.users (id) on delete set null,
  approved_at timestamptz,
  valid_until date,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, number),
  foreign key (business_id, customer_id) references public.customers (business_id, id) on delete set null (customer_id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete set null (lead_id),
  -- Ein Angebot kann nur mit dokumentierter menschlicher Freigabe den Entwurfsstatus verlassen.
  check (status = 'draft' or (approved_by is not null and approved_at is not null))
);

create table public.offer_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  offer_id uuid not null,
  position integer not null default 0,
  kind text not null default 'labor' check (kind in ('labor', 'material', 'other')),
  description text not null check (char_length(description) between 1 and 2000),
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  unit text not null default 'Std.' check (char_length(unit) <= 20),
  unit_price_cents bigint not null default 0 check (unit_price_cents >= 0),
  foreign key (business_id, offer_id) references public.offers (business_id, id) on delete cascade
);
create index offer_items_offer_idx on public.offer_items (offer_id);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid,
  offer_id uuid,
  number text,
  status text not null default 'draft' check (status in ('draft', 'approved', 'sent', 'paid', 'canceled')),
  service_date date,
  due_date date,
  vat_rate numeric(5,2) not null default 19.00 check (vat_rate between 0 and 100),
  net_total_cents bigint not null default 0,
  approved_by uuid references public.users (id) on delete set null,
  approved_at timestamptz,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, number),
  foreign key (business_id, customer_id) references public.customers (business_id, id) on delete set null (customer_id),
  foreign key (business_id, offer_id) references public.offers (business_id, id) on delete set null (offer_id),
  check (status = 'draft' or (approved_by is not null and approved_at is not null))
);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  invoice_id uuid not null,
  position integer not null default 0,
  kind text not null default 'labor' check (kind in ('labor', 'material', 'other')),
  description text not null check (char_length(description) between 1 and 2000),
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  unit text not null default 'Std.' check (char_length(unit) <= 20),
  unit_price_cents bigint not null default 0 check (unit_price_cents >= 0),
  foreign key (business_id, invoice_id) references public.invoices (business_id, id) on delete cascade
);
create index invoice_items_invoice_idx on public.invoice_items (invoice_id);

-- ---------------------------------------------------------------------------
-- Integrationen (nur als "verbunden" markiert, wenn tatsächlich autorisiert)
-- ---------------------------------------------------------------------------

create table public.integrations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  provider text not null check (provider in ('google_calendar', 'whatsapp', 'phone')),
  status text not null default 'not_connected' check (status in ('not_connected', 'connected', 'error')),
  connected_at timestamptz,
  last_error text,
  -- Keine Zugangstoken hier speichern; dafür ist ein verschlüsselter Secret-Store vorgesehen.
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (business_id, provider),
  check (status <> 'connected' or connected_at is not null)
);

-- ---------------------------------------------------------------------------
-- Protokolle, KI-Nutzung, Fehler, Support
-- ---------------------------------------------------------------------------

create table public.activity_logs (
  id bigint generated always as identity primary key,
  business_id uuid references public.businesses (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  actor_type text not null default 'user' check (actor_type in ('user', 'assistant', 'system', 'admin', 'customer')),
  action text not null check (char_length(action) <= 100),
  entity_type text check (char_length(entity_type) <= 50),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_logs_business_idx on public.activity_logs (business_id, created_at desc);

create table public.ai_usage (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  conversation_id uuid,
  provider text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  outcome text not null default 'ok' check (outcome in ('ok', 'error', 'guardrail', 'disabled')),
  created_at timestamptz not null default now()
);
create index ai_usage_business_idx on public.ai_usage (business_id, created_at desc);

create table public.error_logs (
  id bigint generated always as identity primary key,
  business_id uuid references public.businesses (id) on delete set null,
  source text not null check (char_length(source) <= 100),
  message text not null check (char_length(message) <= 2000),
  context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index error_logs_created_idx on public.error_logs (created_at desc);

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  created_by uuid references public.users (id) on delete set null,
  subject text not null check (char_length(subject) between 3 and 200),
  body text not null check (char_length(body) between 1 and 10000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.stripe_events (
  id text primary key,
  type text not null,
  processed_at timestamptz not null default now()
);

-- Ratenbegrenzung (fester Zeitfenster-Zähler), nur serverseitig nutzbar.
create table private.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  count integer not null
);

create or replace function public.rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into private.rate_limits as r (key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update
    set count = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.count + 1 end,
        window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning count into v_count;
  return v_count <= p_limit;
end;
$$;

revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- updated_at- und business_id-Schutztrigger
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['services', 'knowledge_documents', 'customers', 'leads', 'appointments',
                           'offers', 'invoices', 'integrations', 'support_tickets'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.set_updated_at()',
                   t || '_updated_at', t);
  end loop;

  foreach t in array array['services', 'knowledge_documents', 'customers', 'leads', 'conversations', 'messages',
                           'time_off', 'appointments', 'feedback', 'notifications', 'offers', 'offer_items',
                           'invoices', 'invoice_items', 'integrations', 'support_tickets'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.prevent_business_change()',
                   t || '_fixed_business', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Löschkonzept: abgeschlossene Widget-Unterhaltungen nach Ablauf der Aufbewahrungsfrist entfernen.
-- Wird per Cron (Supabase pg_cron oder Vercel Cron) aufgerufen.
-- ---------------------------------------------------------------------------

create or replace function public.purge_expired_conversations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.conversations c
  using public.business_settings s
  where s.business_id = c.business_id
    and c.last_message_at < now() - make_interval(days => s.data_retention_days);
  get diagnostics v_deleted = row_count;

  delete from private.rate_limits where window_start < now() - interval '1 day';
  return v_deleted;
end;
$$;

revoke all on function public.purge_expired_conversations() from public, anon, authenticated;
grant execute on function public.purge_expired_conversations() to service_role;
