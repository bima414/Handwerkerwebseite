-- HandwerkAI – Monatsbericht je Betrieb und Einrichtung eines Betriebs durch den Plattformbetreiber.
--
-- Monatsbericht: zwei Auswertungsfunktionen mit den Rechten des Aufrufers (security invoker),
-- RLS greift also wie bei lead_funnel. Sie liefern nur Zeitpunkte, Quellen und Ergebnisse,
-- keine Namen, Anliegen oder Nachrichtentexte.
--
-- Einrichtung: Der Plattformbetreiber legt Betrieb und Inhaber-Konto an und schickt dem Inhaber
-- einen Einladungslink. Alles läuft nur über die Service-Role (Admin-Bereich).

-- ---------------------------------------------------------------------------
-- 1. Ergebnis je Anfrage (eine Definition von "Auftrag" und "Umsatz" für Übersicht und Monatsbericht)
-- ---------------------------------------------------------------------------
create or replace function public.lead_outcomes(p_business_id uuid, p_from timestamptz, p_to timestamptz)
returns table (
  lead_id uuid,
  created_at timestamptz,
  source text,
  has_appointment boolean,
  is_won boolean,
  revenue_cents bigint,
  paid_cents bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with l as (
    select l.id, l.created_at, l.source, l.status, l.won_value_cents
    from public.leads l
    where l.business_id = p_business_id
      and l.created_at >= p_from and l.created_at < p_to
  ),
  inv as (
    -- Jede Rechnung genau einer Anfrage zuordnen: direkt oder über das Angebot.
    select coalesce(i.lead_id, o.lead_id) as lead_id,
           sum(i.net_total_cents) as total,
           sum(i.net_total_cents) filter (where i.status = 'paid') as paid
    from public.invoices i
    left join public.offers o on o.business_id = i.business_id and o.id = i.offer_id
    where i.business_id = p_business_id
      and i.status in ('approved', 'sent', 'paid')
      and coalesce(i.lead_id, o.lead_id) in (select id from l)
    group by 1
  ),
  acc as (
    select distinct o.lead_id
    from public.offers o
    where o.business_id = p_business_id and o.status = 'accepted' and o.lead_id in (select id from l)
  ),
  appt as (
    select distinct a.lead_id
    from public.appointments a
    where a.business_id = p_business_id and a.status <> 'canceled' and a.lead_id in (select id from l)
  )
  select l.id,
         l.created_at,
         l.source,
         (appt.lead_id is not null),
         (l.status = 'completed' or acc.lead_id is not null or inv.lead_id is not null or l.won_value_cents is not null),
         case
           when l.status = 'completed' or acc.lead_id is not null or inv.lead_id is not null or l.won_value_cents is not null
             then coalesce(inv.total, l.won_value_cents, 0)
           else 0
         end::bigint,
         coalesce(inv.paid, 0)::bigint
  from l
  left join inv on inv.lead_id = l.id
  left join acc on acc.lead_id = l.id
  left join appt on appt.lead_id = l.id;
$$;

revoke all on function public.lead_outcomes(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.lead_outcomes(uuid, timestamptz, timestamptz) to authenticated, service_role;

-- lead_funnel rechnet jetzt auf lead_outcomes, damit beide Auswertungen dieselben Regeln nutzen.
create or replace function public.lead_funnel(p_business_id uuid, p_from timestamptz, p_to timestamptz)
returns table (
  source text,
  leads bigint,
  with_appointment bigint,
  won bigint,
  revenue_cents bigint,
  paid_cents bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select o.source,
         count(*)::bigint,
         count(*) filter (where o.has_appointment)::bigint,
         count(*) filter (where o.is_won)::bigint,
         coalesce(sum(o.revenue_cents), 0)::bigint,
         coalesce(sum(o.paid_cents), 0)::bigint
  from public.lead_outcomes(p_business_id, p_from, p_to) o
  group by o.source
  order by o.source;
$$;

-- ---------------------------------------------------------------------------
-- 2. Gespräche eines Zeitraums: Beginn, Kanal und ob die KI geantwortet hat (ohne Inhalte)
-- ---------------------------------------------------------------------------
create or replace function public.conversation_activity(p_business_id uuid, p_from timestamptz, p_to timestamptz)
returns table (
  conversation_id uuid,
  created_at timestamptz,
  channel text,
  ai_replied boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id,
         c.created_at,
         c.channel,
         exists (
           select 1 from public.messages m
           where m.business_id = c.business_id and m.conversation_id = c.id and m.role = 'assistant'
         )
  from public.conversations c
  where c.business_id = p_business_id
    and c.created_at >= p_from and c.created_at < p_to;
$$;

revoke all on function public.conversation_activity(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.conversation_activity(uuid, timestamptz, timestamptz) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Betrieb durch den Plattformbetreiber anlegen
--    Das Inhaber-Konto legt die App vorher über die Auth-Admin-API an (ohne Passwort).
--    Der Betrieb ist sofort freigeschaltet; die Testphase braucht weiterhin eine Karte,
--    außer der Betreiber verzichtet ausdrücklich darauf (p_trial_without_card).
-- ---------------------------------------------------------------------------
create or replace function public.admin_create_business(
  p_admin uuid,
  p_owner uuid,
  p_name text,
  p_contact_name text,
  p_industry text,
  p_phone text,
  p_email text,
  p_street text,
  p_postal_code text,
  p_city text,
  p_website text,
  p_trial_without_card boolean default false
)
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

  insert into public.businesses (name, contact_name, industry, phone, email, street, postal_code, city, website,
                                 status, approved_at, approved_by)
  values (trim(p_name), trim(p_contact_name), p_industry, p_phone, lower(p_email), p_street, p_postal_code, p_city,
          nullif(trim(p_website), ''), 'active', now(), p_admin)
  returning id into v_business;

  insert into public.business_members (business_id, user_id, role) values (v_business, p_owner, 'owner');
  insert into public.business_settings (business_id, display_phone) values (v_business, p_phone);
  insert into public.subscriptions (business_id, plan_id, status, trial_ends_at, card_verified_at)
  values (v_business, 'pro', 'trialing', now() + interval '14 days',
          case when p_trial_without_card then now() end);

  insert into public.activity_logs (business_id, actor_id, actor_type, action, entity_type, entity_id, metadata)
  values (v_business, p_admin, 'admin', 'admin.business_created_for_customer', 'business', v_business,
          jsonb_build_object('trial_without_card', p_trial_without_card));
  return v_business;
end;
$$;

revoke all on function public.admin_create_business(uuid, uuid, text, text, text, text, text, text, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_create_business(uuid, uuid, text, text, text, text, text, text, text, text, text, boolean)
  to service_role;

-- ---------------------------------------------------------------------------
-- 4. Einladungslinks für Inhaber
--    Gespeichert wird nur der SHA-256 des Tokens. Ein Link gilt 7 Tage und nur einmal;
--    ein neuer Link macht ältere ungültig.
-- ---------------------------------------------------------------------------
create table private.owner_invites (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index owner_invites_business_idx on private.owner_invites (business_id, created_at desc);
alter table private.owner_invites enable row level security;
alter table private.owner_invites force row level security;

create or replace function public.create_owner_invite(p_business_id uuid, p_token_hash text, p_admin uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_expires timestamptz := now() + interval '7 days';
begin
  select user_id into v_owner from public.business_members where business_id = p_business_id and role = 'owner' limit 1;
  if v_owner is null then
    raise exception 'Betrieb ohne Inhaber' using errcode = 'P0002';
  end if;
  update private.owner_invites set revoked_at = now()
  where business_id = p_business_id and used_at is null and revoked_at is null;
  insert into private.owner_invites (business_id, user_id, token_hash, expires_at, created_by)
  values (p_business_id, v_owner, p_token_hash, v_expires, p_admin);
  insert into public.activity_logs (business_id, actor_id, actor_type, action, entity_type, entity_id)
  values (p_business_id, p_admin, 'admin', 'admin.owner_invite_created', 'business', p_business_id);
  return v_expires;
end;
$$;

-- Löst einen Link ein (einmalig). Gibt das Konto zurück oder nichts, wenn der Link ungültig ist.
create or replace function public.redeem_owner_invite(p_token_hash text)
returns table (user_id uuid, business_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  update private.owner_invites i
  set used_at = now()
  where i.token_hash = p_token_hash and i.used_at is null and i.revoked_at is null and i.expires_at > now()
  returning i.user_id, i.business_id;
end;
$$;

-- Für den Admin-Bereich: Stand des letzten Links (ohne Token).
create or replace function public.owner_invite_status(p_business_id uuid)
returns table (created_at timestamptz, expires_at timestamptz, used_at timestamptz, revoked_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select i.created_at, i.expires_at, i.used_at, i.revoked_at
  from private.owner_invites i
  where i.business_id = p_business_id
  order by i.created_at desc
  limit 1;
$$;

revoke all on function public.create_owner_invite(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.redeem_owner_invite(text) from public, anon, authenticated;
revoke all on function public.owner_invite_status(uuid) from public, anon, authenticated;
grant execute on function public.create_owner_invite(uuid, text, uuid) to service_role;
grant execute on function public.redeem_owner_invite(text) to service_role;
grant execute on function public.owner_invite_status(uuid) to service_role;
