-- HandwerkAI – Schutz der kostenlosen Testphase vor Mehrfachanmeldungen.
--
-- 1. Website ist Pflichtangabe; daraus wird eine normalisierte Domain abgeleitet, die der Betrieb
--    nicht selbst ändern kann. Das Chatwidget antwortet nur auf dieser Domain.
-- 2. Die Testphase beginnt erst, wenn eine Zahlungskarte bei Stripe hinterlegt ist (ohne Abbuchung).
-- 3. Jede Karte (Stripe-Fingerprint, nur als SHA-256 gespeichert) und jede Domain bekommt höchstens
--    eine Testphase. Die Sperrliste liegt im Schema private und ist für Betriebe unsichtbar.

-- ---------------------------------------------------------------------------
-- Domain
-- ---------------------------------------------------------------------------
create or replace function private.normalize_domain(p_url text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(trim(coalesce(p_url, ''))), '^[a-z][a-z0-9+.-]*://', ''),
        '[/?#:].*$', ''),
      '^www\.', ''),
    '');
$$;

alter table public.businesses
  add column website_domain text generated always as (private.normalize_domain(website)) stored;
create index businesses_website_domain_idx on public.businesses (website_domain);

-- Website (und damit die Domain) ändert nur noch der Plattformbetreiber.
revoke update on public.businesses from authenticated;
grant update (name, contact_name, industry, email, phone, street, postal_code, city, logo_url,
              brand_color, onboarding_completed_at) on public.businesses to authenticated;

-- Registrierung: Website ist Pflicht.
create or replace function private.require_website()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Generierte Spalten sind in BEFORE-Triggern noch nicht berechnet.
  v_domain text := private.normalize_domain(new.website);
begin
  if v_domain is null or v_domain !~ '^[a-z0-9-]+(\.[a-z0-9-]+)*$' then
    raise exception 'Bitte die Webseite des Betriebs angeben' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger businesses_require_website before insert on public.businesses
  for each row execute function private.require_website();

-- ---------------------------------------------------------------------------
-- Kartenprüfung und Sperrliste
-- ---------------------------------------------------------------------------
alter table public.subscriptions
  add column card_verified_at timestamptz,
  add column trial_denied_reason text check (trial_denied_reason in ('card', 'domain'));

create table private.trial_claims (
  kind text not null check (kind in ('card', 'domain')),
  value_hash text not null check (char_length(value_hash) between 8 and 200),
  -- Bleibt nach Löschung des Betriebs bestehen (nur Hash), damit Löschen + Neuanmelden nichts bringt.
  business_id uuid references public.businesses (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (kind, value_hash)
);
alter table private.trial_claims enable row level security;
alter table private.trial_claims force row level security;

-- Testphase starten, nachdem Stripe eine Karte bestätigt hat. Nur Service-Role (Stripe-Webhook).
-- Ergebnis: 'started', 'denied_card', 'denied_domain', 'already', 'not_found'.
create or replace function public.start_trial(p_business_id uuid, p_card_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_domain text;
  v_sub public.subscriptions%rowtype;
  v_reason text;
begin
  select website_domain into v_domain from public.businesses where id = p_business_id and status = 'active';
  select * into v_sub from public.subscriptions where business_id = p_business_id for update;
  if not found or v_domain is null then
    return 'not_found';
  end if;
  if v_sub.card_verified_at is not null then
    return 'already';
  end if;

  if exists (select 1 from private.trial_claims c where c.kind = 'card' and c.value_hash = p_card_hash
             and c.business_id is distinct from p_business_id) then
    v_reason := 'card';
  elsif exists (select 1 from private.trial_claims c where c.kind = 'domain' and c.value_hash = v_domain
                and c.business_id is distinct from p_business_id) then
    v_reason := 'domain';
  end if;

  if v_reason is not null then
    -- Karte ist hinterlegt, aber keine (weitere) kostenlose Testphase.
    update public.subscriptions
    set card_verified_at = now(), trial_denied_reason = v_reason,
        trial_ends_at = case when status = 'trialing' then now() else trial_ends_at end
    where business_id = p_business_id;
    insert into public.notifications (business_id, type, title, body, link)
    values (p_business_id, 'system', 'Keine kostenlose Testphase möglich',
            'Für diese Zahlungskarte oder Webseite wurde bereits eine Testphase genutzt. Sie können direkt einen Tarif buchen.',
            '/dashboard/abonnement');
    insert into public.activity_logs (business_id, actor_type, action, entity_type, entity_id, metadata)
    values (p_business_id, 'system', 'trial.denied', 'business', p_business_id, jsonb_build_object('reason', v_reason));
    return 'denied_' || v_reason;
  end if;

  insert into private.trial_claims (kind, value_hash, business_id) values ('card', p_card_hash, p_business_id)
    on conflict do nothing;
  insert into private.trial_claims (kind, value_hash, business_id) values ('domain', v_domain, p_business_id)
    on conflict do nothing;
  update public.subscriptions
  set card_verified_at = now(), trial_ends_at = now() + interval '14 days'
  where business_id = p_business_id;
  insert into public.activity_logs (business_id, actor_type, action, entity_type, entity_id)
  values (p_business_id, 'system', 'trial.started', 'business', p_business_id);
  return 'started';
end;
$$;

revoke all on function public.start_trial(uuid, text) from public, anon, authenticated;
grant execute on function public.start_trial(uuid, text) to service_role;

-- Testphase zählt nur mit hinterlegter Karte (oder laufendem Stripe-Abo) und nie unbegrenzt.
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
        or (s.status = 'trialing'
            and s.trial_ends_at > now()
            and (s.card_verified_at is not null or s.stripe_subscription_id is not null))
      )
  );
$$;

-- Bestehende Betriebe (vor dieser Änderung freigeschaltet) behalten ihre laufende Testphase.
update public.subscriptions s set card_verified_at = s.created_at
from public.businesses b
where b.id = s.business_id and b.status <> 'pending' and s.card_verified_at is null;

-- ---------------------------------------------------------------------------
-- Mögliche Doppelanmeldungen (für den Admin-Bereich, nur Service-Role)
-- ---------------------------------------------------------------------------
create or replace function private.normalize_phone(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p ~ '^\s*(\+|00)49' then '0' || regexp_replace(regexp_replace(p, '^\s*(\+|00)49', ''), '\D', '', 'g')
    else nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '')
  end;
$$;

create or replace function public.business_duplicates(p_business_id uuid)
returns table (id uuid, name text, status text, reasons text[])
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select * from public.businesses where id = p_business_id),
  card as (
    select c2.business_id
    from private.trial_claims c1
    join private.trial_claims c2 on c2.kind = 'card' and c2.value_hash = c1.value_hash and c2.business_id <> c1.business_id
    where c1.kind = 'card' and c1.business_id = p_business_id
  )
  select b.id, b.name, b.status,
         array_remove(array[
           case when b.website_domain = me.website_domain then 'Gleiche Webseite' end,
           case when private.normalize_phone(b.phone) = private.normalize_phone(me.phone) then 'Gleiche Telefonnummer' end,
           case when lower(b.email) = lower(me.email) then 'Gleiche E-Mail-Adresse' end,
           case when lower(trim(b.street)) = lower(trim(me.street)) and b.postal_code = me.postal_code then 'Gleiche Adresse' end,
           case when lower(trim(b.name)) = lower(trim(me.name)) then 'Gleicher Firmenname' end,
           case when b.id in (select business_id from card) then 'Gleiche Zahlungskarte' end
         ], null) as reasons
  from public.businesses b, me
  where b.id <> me.id
    and (b.website_domain = me.website_domain
         or private.normalize_phone(b.phone) = private.normalize_phone(me.phone)
         or lower(b.email) = lower(me.email)
         or (lower(trim(b.street)) = lower(trim(me.street)) and b.postal_code = me.postal_code)
         or lower(trim(b.name)) = lower(trim(me.name))
         or b.id in (select business_id from card))
  order by b.created_at
  limit 20;
$$;

revoke all on function public.business_duplicates(uuid) from public, anon, authenticated;
grant execute on function public.business_duplicates(uuid) to service_role;
