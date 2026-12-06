-- Öffentliches Chatwidget: Datenzugriff nur noch über eng geschnittene Datenbankfunktionen.
--
-- Bisher hat src/lib/widget/service.ts mit der Service-Role direkt auf die Tabellen zugegriffen und musste
-- in jeder Abfrage selbst an den Filter auf business_id denken. Jetzt gilt:
--   * Jede Funktion löst den Betrieb selbst aus der öffentlichen Widget-ID auf (nur aktive, fertig eingerichtete Betriebe).
--   * Jede Funktion, die eine Unterhaltung betrifft, prüft selbst Betrieb, Unterhaltungs-ID und Token-Hash.
--   * Der Server-Code ruft nur noch diese Funktionen auf (Test: tests/unit/service-role-allowlist.test.ts).
-- Ein vergessener Filter im TypeScript-Code kann so keine Daten eines anderen Betriebs mehr treffen.
--
-- Die Funktionen sind nur für service_role ausführbar, nicht für anon oder authenticated. Grund: Mit dem
-- öffentlichen anon-Schlüssel wären sie direkt über die Supabase-API erreichbar, vorbei an Rate Limit,
-- Origin-Prüfung und Tageslimit der Next.js-Routen. Sie laufen als Aufrufer (SECURITY INVOKER).
--
-- Fehler werden als Exception mit fester Meldung gemeldet (widget_not_found, widget_unauthorized,
-- widget_closed, widget_contact_required); der Server übersetzt sie in HTTP-Antworten.

-- ---------------------------------------------------------------------------
-- Hilfsfunktionen (Schema private, nicht über die API erreichbar)
-- ---------------------------------------------------------------------------

create or replace function private.widget_business(p_public_id text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select b.id into v_id
  from public.businesses b
  where b.public_id = p_public_id and b.status = 'active' and b.onboarding_completed_at is not null;
  if v_id is null then
    raise exception 'widget_not_found' using errcode = 'P0002';
  end if;
  return v_id;
end;
$$;

-- p_allow_closed: Für Schreibvorgänge, die zu einer bereits angenommenen Kundennachricht gehören (KI-Antwort,
-- Anfrage, Benachrichtigung). Schließt das Team die Unterhaltung, während die KI noch antwortet, gehen diese
-- Daten sonst verloren. Neue Nachrichten und Termine auf beendeten Unterhaltungen bleiben gesperrt; die
-- Routen prüfen den Status vorher über widget_authorize.
create or replace function private.widget_conversation(
  p_public_id text, p_conversation_id uuid, p_token_hash text, p_allow_closed boolean default false
)
returns public.conversations
language plpgsql
stable
set search_path = ''
as $$
declare
  v_conv public.conversations;
begin
  select c.* into v_conv
  from public.conversations c
  where c.id = p_conversation_id
    and c.business_id = private.widget_business(p_public_id)
    and c.access_token_hash is not null
    and c.access_token_hash = p_token_hash;
  if v_conv.id is null then
    raise exception 'widget_unauthorized' using errcode = '28000';
  end if;
  if v_conv.status = 'closed' and not p_allow_closed then
    raise exception 'widget_closed' using errcode = '55000';
  end if;
  return v_conv;
end;
$$;

-- ---------------------------------------------------------------------------
-- Betrieb (ohne Unterhaltung)
-- ---------------------------------------------------------------------------

/** Betrieb, Einstellungen und Abo für die Prüfung im Server (Abo-Status, Funktionen, Widget freigegeben). */
create or replace function public.widget_resolve(p_public_id text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'business', to_jsonb(b),
    'settings', to_jsonb(s),
    'subscription', (
      select to_jsonb(sub) || jsonb_build_object('plan', case when p.id is null then null else jsonb_build_object('features', p.features) end)
      from public.subscriptions sub
      left join public.plans p on p.id = sub.plan_id
      where sub.business_id = b.id
    )
  )
  from public.businesses b
  join public.business_settings s on s.business_id = b.id
  where b.id = private.widget_business(p_public_id);
$$;

/** Aktive Leistungen und veröffentlichte Wissensdokumente für die KI. */
create or replace function public.widget_knowledge(p_public_id text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with biz as (select private.widget_business(p_public_id) as id)
  select jsonb_build_object(
    'services', coalesce((
      select jsonb_agg(jsonb_build_object('name', sv.name, 'description', sv.description, 'price_info', sv.price_info, 'duration_minutes', sv.duration_minutes) order by sv.name)
      from public.services sv, biz where sv.business_id = biz.id and sv.is_active
    ), '[]'::jsonb),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object('kind', d.kind, 'title', d.title, 'content', d.content) order by d.created_at)
      from (
        select kd.* from public.knowledge_documents kd, biz
        where kd.business_id = biz.id and kd.is_published
        order by kd.created_at limit 100
      ) d
    ), '[]'::jsonb)
  );
$$;

/** Belegte Zeiten (Termine und Abwesenheiten) für die Slot-Berechnung. Nur Zeiträume, keine Kundendaten. */
create or replace function public.widget_busy(p_public_id text, p_until timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with biz as (select private.widget_business(p_public_id) as id)
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object('start', a.block_start, 'end', a.block_end) as x
    from public.appointments a, biz
    where a.business_id = biz.id and a.status in ('requested', 'confirmed') and a.block_start < p_until and a.block_end > now()
    union all
    select jsonb_build_object('start', t.starts_at, 'end', t.ends_at)
    from public.time_off t, biz
    where t.business_id = biz.id and t.starts_at < p_until and t.ends_at > now()
  ) busy;
$$;

create or replace function public.widget_service_duration(p_public_id text, p_service_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select sv.duration_minutes from public.services sv
  where sv.id = p_service_id and sv.business_id = private.widget_business(p_public_id);
$$;

-- ---------------------------------------------------------------------------
-- Unterhaltung
-- ---------------------------------------------------------------------------

/** Neue Unterhaltung mit Einwilligung und Begrüßung. Das Token erzeugt der Server, hier liegt nur sein Hash. */
create or replace function public.widget_start_conversation(p_public_id text, p_token_hash text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_bid uuid := private.widget_business(p_public_id);
  v_id uuid;
begin
  if p_token_hash is null or char_length(p_token_hash) <> 64 then
    raise exception 'widget_unauthorized' using errcode = '28000';
  end if;
  insert into public.conversations (business_id, channel, access_token_hash, consent_given_at)
  values (v_bid, 'widget', p_token_hash, now())
  returning id into v_id;
  insert into public.messages (business_id, conversation_id, role, content)
  select v_bid, v_id, 'assistant', s.greeting from public.business_settings s where s.business_id = v_bid;
  return v_id;
end;
$$;

/** Prüft Token und liefert Status der Unterhaltung (auch für beendete, damit der Server 410 melden kann). */
create or replace function public.widget_authorize(p_public_id text, p_conversation_id uuid, p_token_hash text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', c.id, 'status', c.status, 'customer_id', c.customer_id)
  from private.widget_conversation(p_public_id, p_conversation_id, p_token_hash, true) c;
$$;

create or replace function public.widget_list_messages(
  p_public_id text, p_conversation_id uuid, p_token_hash text, p_after timestamptz default null
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'role', m.role, 'content', m.content, 'created_at', m.created_at) order by m.created_at), '[]'::jsonb)
  from (
    select msg.* from public.messages msg,
      private.widget_conversation(p_public_id, p_conversation_id, p_token_hash) c
    where msg.business_id = c.business_id and msg.conversation_id = c.id
      and msg.role in ('customer', 'assistant', 'staff')
      and (p_after is null or msg.created_at > p_after)
    order by msg.created_at
    limit 100
  ) m;
$$;

/** Speichert die Kundennachricht und liefert Status plus die letzten 20 Nachrichten als Verlauf für die KI. */
create or replace function public.widget_add_customer_message(
  p_public_id text, p_conversation_id uuid, p_token_hash text, p_content text
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_conv public.conversations := private.widget_conversation(p_public_id, p_conversation_id, p_token_hash);
  v_history jsonb;
begin
  insert into public.messages (business_id, conversation_id, role, content)
  values (v_conv.business_id, v_conv.id, 'customer', p_content);
  update public.conversations set last_message_at = now()
  where id = v_conv.id and business_id = v_conv.business_id;

  select coalesce(jsonb_agg(jsonb_build_object('role', h.role, 'content', h.content) order by h.created_at, h.id), '[]'::jsonb)
  into v_history
  from (
    select m.role, m.content, m.created_at, m.id from public.messages m
    where m.business_id = v_conv.business_id and m.conversation_id = v_conv.id
      and m.role in ('customer', 'assistant', 'staff')
    order by m.created_at desc, m.id desc
    limit 20
  ) h;
  return jsonb_build_object('status', v_conv.status, 'history', v_history);
end;
$$;

/** Speichert die KI-Antwort und den Verbrauch. */
create or replace function public.widget_record_reply(
  p_public_id text, p_conversation_id uuid, p_token_hash text,
  p_content text, p_metadata jsonb, p_provider text, p_model text, p_input_tokens integer, p_output_tokens integer, p_outcome text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_conv public.conversations := private.widget_conversation(p_public_id, p_conversation_id, p_token_hash, true);
begin
  insert into public.messages (business_id, conversation_id, role, content, metadata)
  values (v_conv.business_id, v_conv.id, 'assistant', p_content, coalesce(p_metadata, '{}'::jsonb));
  insert into public.ai_usage (business_id, conversation_id, provider, model, input_tokens, output_tokens, outcome)
  values (v_conv.business_id, v_conv.id, p_provider, p_model, coalesce(p_input_tokens, 0), coalesce(p_output_tokens, 0), p_outcome);
end;
$$;

/** Anfrage zu dieser Unterhaltung (oder null). */
create or replace function public.widget_lead(p_public_id text, p_conversation_id uuid, p_token_hash text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', l.id, 'status', l.status, 'customer_id', l.customer_id)
  from public.leads l, private.widget_conversation(p_public_id, p_conversation_id, p_token_hash, true) c
  where l.business_id = c.business_id and l.conversation_id = c.id
  limit 1;
$$;

/**
 * Kontaktdaten aus dem Widget: Kunde suchen (E-Mail ohne Groß/Klein, sonst Telefon) oder anlegen,
 * Unterhaltung verknüpfen, Anfrage anlegen oder aktualisieren. Neue Anfrage erzeugt eine Benachrichtigung.
 */
create or replace function public.widget_save_contact(
  p_public_id text, p_conversation_id uuid, p_token_hash text,
  p_name text, p_phone text, p_email text, p_concern text, p_city text, p_status text default 'new'
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_conv public.conversations := private.widget_conversation(p_public_id, p_conversation_id, p_token_hash, true);
  v_bid uuid := v_conv.business_id;
  v_customer uuid;
  v_lead uuid;
begin
  if p_status not in ('new', 'callback_required') then
    raise exception 'widget_invalid_status' using errcode = '22023';
  end if;
  if nullif(p_email, '') is not null then
    select id into v_customer from public.customers
    where business_id = v_bid and lower(email) = lower(p_email) order by created_at limit 1;
  end if;
  if v_customer is null and nullif(p_phone, '') is not null then
    select id into v_customer from public.customers
    where business_id = v_bid and phone = p_phone order by created_at limit 1;
  end if;
  if v_customer is null then
    insert into public.customers (business_id, name, phone, email, city, source)
    values (v_bid, p_name, nullif(p_phone, ''), nullif(p_email, ''), nullif(p_city, ''), 'widget')
    returning id into v_customer;
  end if;

  update public.conversations set customer_id = v_customer where id = v_conv.id and business_id = v_bid;

  select id into v_lead from public.leads where business_id = v_bid and conversation_id = v_conv.id limit 1;
  if v_lead is not null then
    update public.leads
    set customer_name = p_name, phone = nullif(p_phone, ''), email = nullif(p_email, ''), concern = p_concern, customer_id = v_customer
    where id = v_lead and business_id = v_bid;
    return jsonb_build_object('lead_id', v_lead, 'created', false);
  end if;

  insert into public.leads (business_id, customer_id, conversation_id, customer_name, phone, email, concern, source, status)
  values (v_bid, v_customer, v_conv.id, p_name, nullif(p_phone, ''), nullif(p_email, ''), p_concern, 'widget', p_status)
  returning id into v_lead;
  insert into public.notifications (business_id, type, title, body, link)
  values (v_bid, 'new_lead', left('Neue Anfrage von ' || p_name, 200), left(p_concern, 300), '/dashboard/anfragen/' || v_lead);
  return jsonb_build_object('lead_id', v_lead, 'created', true);
end;
$$;

/** Neue Anfrage auf "Rückruf nötig" setzen, wenn die KI an einen Menschen übergibt. */
create or replace function public.widget_flag_callback(p_public_id text, p_conversation_id uuid, p_token_hash text)
returns void
language sql
set search_path = ''
as $$
  update public.leads l set status = 'callback_required'
  from private.widget_conversation(p_public_id, p_conversation_id, p_token_hash, true) c
  where l.business_id = c.business_id and l.conversation_id = c.id and l.status = 'new';
$$;

/** Benachrichtigung an das Team: Kunde braucht einen Mitarbeiter. */
create or replace function public.widget_notify_handoff(
  p_public_id text, p_conversation_id uuid, p_token_hash text, p_title text, p_body text
)
returns void
language sql
set search_path = ''
as $$
  insert into public.notifications (business_id, type, title, body, link)
  select c.business_id, 'human_handoff', left(p_title, 200), left(p_body, 300), '/dashboard/nachrichten/' || c.id
  from private.widget_conversation(p_public_id, p_conversation_id, p_token_hash, true) c;
$$;

/**
 * Terminwunsch zur Anfrage dieser Unterhaltung. Puffer und automatische Bestätigung kommen aus den
 * Einstellungen des Betriebs. Doppelbuchung verhindert der Exclusion-Constraint (23P01).
 */
create or replace function public.widget_request_appointment(
  p_public_id text, p_conversation_id uuid, p_token_hash text,
  p_start timestamptz, p_end timestamptz, p_service_id uuid default null
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_conv public.conversations := private.widget_conversation(p_public_id, p_conversation_id, p_token_hash);
  v_bid uuid := v_conv.business_id;
  v_lead public.leads;
  v_settings public.business_settings;
  v_service uuid;
  v_appt uuid;
begin
  select * into v_lead from public.leads where business_id = v_bid and conversation_id = v_conv.id limit 1;
  if v_lead.id is null then
    raise exception 'widget_contact_required' using errcode = 'P0001';
  end if;
  select * into v_settings from public.business_settings where business_id = v_bid;
  if p_service_id is not null then
    select id into v_service from public.services where id = p_service_id and business_id = v_bid;
  end if;

  insert into public.appointments (business_id, lead_id, customer_id, service_id, title, starts_at, ends_at, buffer_minutes, status, source)
  values (
    v_bid, v_lead.id, v_lead.customer_id, v_service,
    left(v_lead.customer_name || ': ' || left(v_lead.concern, 120), 200),
    p_start, p_end, v_settings.buffer_minutes,
    case when v_settings.appointment_auto_confirm then 'confirmed' else 'requested' end,
    'widget'
  )
  returning id into v_appt;

  update public.leads
  set status = case when v_settings.appointment_auto_confirm then 'appointment_confirmed' else 'appointment_requested' end,
      preferred_time = to_char(p_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  where id = v_lead.id and business_id = v_bid;

  insert into public.notifications (business_id, type, title, body, link)
  values (
    v_bid, 'appointment_request',
    case when v_settings.appointment_auto_confirm then 'Neuer Termin gebucht' else 'Neue Terminanfrage – Freigabe erforderlich' end,
    left(v_lead.customer_name, 300), '/dashboard/termine'
  );
  return jsonb_build_object(
    'id', v_appt,
    'status', case when v_settings.appointment_auto_confirm then 'confirmed' else 'requested' end
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Rechte: nur service_role (der Next.js-Server). Supabase vergibt EXECUTE auf neue Funktionen in public
-- standardmäßig auch an anon und authenticated, deshalb ausdrücklich entziehen.
-- ---------------------------------------------------------------------------

do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and p.proname like 'widget\_%')
       or (n.nspname = 'private' and p.proname in ('widget_business', 'widget_conversation'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end;
$$;
