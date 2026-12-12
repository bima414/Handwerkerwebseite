-- Telefon und WhatsApp als weitere Kanäle des KI-Mitarbeiters.
--
-- Ablauf: Ein Anruf oder eine WhatsApp-Nachricht kommt beim Anbieter (Twilio bzw. Meta) an, der Anbieter ruft
-- unseren Webhook auf. Der Server findet über die angerufene Nummer (bzw. die WhatsApp-Nummer-ID) den Betrieb,
-- führt die Unterhaltung und legt eine Anfrage im Dashboard an.
--
-- Datenhaltung:
--   * channel_numbers: welche Anbieter-Nummer zu welchem Betrieb gehört. Nur der Plattform-Admin (Service-Role)
--     trägt Nummern ein; Mitglieder des Betriebs sehen ihre eigenen Nummern.
--   * Eine Unterhaltung aus Telefon/WhatsApp nutzt dieselben Tabellen wie das Widget (conversations, messages,
--     leads, customers). Statt eines Browser-Tokens trägt sie in access_token_hash einen Hash, den nur der Server
--     berechnen kann (HMAC mit Server-Geheimnis über Anbieter, Nummer und Anruf-ID bzw. Absender). Damit
--     funktionieren die geprüften widget_*-Funktionen auch für diese Kanäle, ohne dass ein Website-Besucher eine
--     Telefon- oder WhatsApp-Unterhaltung über die Widget-API erreichen kann.
--   * channel_events: verhindert, dass eine vom Anbieter wiederholt zugestellte Nachricht doppelt beantwortet wird.
--     Enthält nur einen Hash der Nachrichten-ID, keine Inhalte.
-- Alle channel_*-Funktionen sind wie die widget_*-Funktionen nur für service_role ausführbar.

-- ---------------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------------

create table public.channel_numbers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  channel text not null check (channel in ('phone', 'whatsapp')),
  provider text not null check (provider in ('twilio', 'meta')),
  -- Twilio: die KI-Nummer im Format E.164 (+49...). Meta: die phone_number_id aus dem WhatsApp Manager.
  external_id text not null check (char_length(external_id) between 3 and 64),
  -- Nummer, wie sie dem Betrieb angezeigt wird (z. B. für die Rufumleitung).
  display_number text not null default '' check (char_length(display_number) <= 50),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, external_id),
  check ((channel = 'phone' and provider = 'twilio') or (channel = 'whatsapp' and provider = 'meta'))
);
create index channel_numbers_business_idx on public.channel_numbers (business_id);

create trigger channel_numbers_updated_at before update on public.channel_numbers
  for each row execute function private.set_updated_at();
create trigger channel_numbers_business_immutable before update on public.channel_numbers
  for each row execute function private.prevent_business_change();

alter table public.channel_numbers enable row level security;
alter table public.channel_numbers force row level security;
-- Lesen: Mitglieder des Betriebs. Anlegen, Ändern, Löschen: nur Service-Role (Plattform-Admin).
create policy channel_numbers_select on public.channel_numbers for select to authenticated
  using (private.is_active_member(business_id));
revoke all on public.channel_numbers from anon;
revoke insert, update, delete, truncate, references, trigger on public.channel_numbers from authenticated;
grant select on public.channel_numbers to authenticated;

create table public.channel_events (
  provider text not null check (provider in ('twilio', 'meta')),
  event_hash text not null check (char_length(event_hash) = 64),
  created_at timestamptz not null default now(),
  primary key (provider, event_hash)
);
create index channel_events_created_idx on public.channel_events (created_at);
alter table public.channel_events enable row level security;
alter table public.channel_events force row level security;
revoke all on public.channel_events from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Funktionen
-- ---------------------------------------------------------------------------

/**
 * Findet den Betrieb zu einer Anbieter-Nummer. Liefert null, wenn die Nummer unbekannt oder abgeschaltet ist
 * oder der Betrieb nicht aktiv bzw. nicht fertig eingerichtet ist. Abo und Funktionen prüft der Server danach
 * über widget_resolve.
 */
create or replace function public.channel_resolve(p_provider text, p_external_id text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('public_id', b.public_id, 'channel', n.channel)
  from public.channel_numbers n
  join public.businesses b on b.id = n.business_id
  where n.provider = p_provider and n.external_id = p_external_id and n.is_active
    and b.status = 'active' and b.onboarding_completed_at is not null;
$$;

/**
 * Laufende Unterhaltung zu einem Anruf bzw. WhatsApp-Absender holen oder neu anlegen.
 * p_token_hash ist der vom Server berechnete Hash (siehe Kopf). Eine beendete oder seit p_idle_hours
 * ruhende Unterhaltung verliert ihren Hash (danach ist sie über die Funktionen nicht mehr erreichbar),
 * und es beginnt eine neue. Bei einer neuen Unterhaltung wird p_greeting als erste Assistenten-Nachricht gespeichert.
 */
create or replace function public.channel_open_conversation(
  p_public_id text, p_channel text, p_token_hash text, p_greeting text, p_idle_hours integer default 168
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_bid uuid := private.widget_business(p_public_id);
  v_conv public.conversations;
  v_id uuid;
begin
  if p_channel not in ('phone', 'whatsapp') then
    raise exception 'widget_invalid_channel' using errcode = '22023';
  end if;
  if p_token_hash is null or char_length(p_token_hash) <> 64 then
    raise exception 'widget_unauthorized' using errcode = '28000';
  end if;

  select c.* into v_conv from public.conversations c
  where c.business_id = v_bid and c.access_token_hash = p_token_hash and c.channel = p_channel
  for update;

  if v_conv.id is not null then
    if v_conv.status <> 'closed' and v_conv.last_message_at > now() - make_interval(hours => greatest(p_idle_hours, 1)) then
      return jsonb_build_object('id', v_conv.id, 'status', v_conv.status, 'created', false);
    end if;
    update public.conversations set access_token_hash = null where id = v_conv.id and business_id = v_bid;
  end if;

  -- Ein Hash, der zu einem anderen Betrieb gehört, kann wegen der eindeutigen Spalte nicht doppelt vorkommen;
  -- der Server bildet ihn aus Anbieter-Nummer und Absender, die Nummer gehört genau einem Betrieb.
  insert into public.conversations (business_id, channel, access_token_hash)
  values (v_bid, p_channel, p_token_hash)
  returning id into v_id;
  if nullif(trim(p_greeting), '') is not null then
    insert into public.messages (business_id, conversation_id, role, content)
    values (v_bid, v_id, 'assistant', left(p_greeting, 8000));
  end if;
  return jsonb_build_object('id', v_id, 'status', 'ai_active', 'created', true);
end;
$$;

/**
 * Kontaktdaten aus Telefon oder WhatsApp: wie widget_save_contact, aber die Herkunft (source) kommt aus dem
 * Kanal der Unterhaltung, und ein vorläufiger Name ("Unbekannt") wird ersetzt, sobald der echte Name bekannt ist.
 * Der Status einer bestehenden Anfrage wird nur von "new" auf "callback_required" angehoben, nie zurückgesetzt.
 */
create or replace function public.channel_save_contact(
  p_public_id text, p_conversation_id uuid, p_token_hash text,
  p_name text, p_phone text, p_concern text, p_status text default 'new'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_conv public.conversations := private.widget_conversation(p_public_id, p_conversation_id, p_token_hash, true);
  v_bid uuid := v_conv.business_id;
  v_source text;
  v_customer uuid;
  v_lead uuid;
begin
  if v_conv.channel not in ('phone', 'whatsapp') then
    raise exception 'widget_invalid_channel' using errcode = '22023';
  end if;
  if p_status not in ('new', 'callback_required') then
    raise exception 'widget_invalid_status' using errcode = '22023';
  end if;
  v_source := v_conv.channel;

  v_customer := v_conv.customer_id;
  if v_customer is null and nullif(p_phone, '') is not null then
    select id into v_customer from public.customers
    where business_id = v_bid and phone = p_phone order by created_at limit 1;
  end if;
  if v_customer is null then
    insert into public.customers (business_id, name, phone, source)
    values (v_bid, p_name, nullif(p_phone, ''), v_source)
    returning id into v_customer;
  elsif p_name <> 'Unbekannt' then
    update public.customers set name = p_name where id = v_customer and business_id = v_bid and name = 'Unbekannt';
  end if;

  update public.conversations set customer_id = v_customer where id = v_conv.id and business_id = v_bid;

  select id into v_lead from public.leads where business_id = v_bid and conversation_id = v_conv.id limit 1;
  if v_lead is not null then
    update public.leads
    set customer_name = case when p_name <> 'Unbekannt' then p_name else customer_name end,
        phone = coalesce(nullif(p_phone, ''), phone),
        concern = p_concern,
        customer_id = v_customer,
        status = case when status = 'new' and p_status = 'callback_required' then 'callback_required' else status end
    where id = v_lead and business_id = v_bid;
    return jsonb_build_object('lead_id', v_lead, 'created', false);
  end if;

  insert into public.leads (business_id, customer_id, conversation_id, customer_name, phone, concern, source, status)
  values (v_bid, v_customer, v_conv.id, p_name, nullif(p_phone, ''), p_concern, v_source, p_status)
  returning id into v_lead;
  insert into public.notifications (business_id, type, title, body, link)
  values (
    v_bid, 'new_lead',
    left(case when v_source = 'phone' then 'Neuer Anruf: ' else 'Neue WhatsApp-Anfrage: ' end || p_name, 200),
    left(p_concern, 300), '/dashboard/anfragen/' || v_lead
  );
  return jsonb_build_object('lead_id', v_lead, 'created', true);
end;
$$;

/** Merkt sich eine Nachrichten-ID des Anbieters. true = neu, false = schon verarbeitet. Räumt Einträge > 30 Tage auf. */
create or replace function public.channel_claim_event(p_provider text, p_event_hash text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_inserted integer;
begin
  delete from public.channel_events where created_at < now() - interval '30 days';
  insert into public.channel_events (provider, event_hash) values (p_provider, p_event_hash)
  on conflict do nothing;
  get diagnostics v_inserted = row_count;
  return v_inserted = 1;
end;
$$;

do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'channel\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end;
$$;
