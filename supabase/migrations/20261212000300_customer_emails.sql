-- =============================================================================
-- E-Mails an Endkunden
--   1. Eingangsbestätigung: Wer im Chatwidget eine Anfrage mit E-Mail-Adresse abschickt, bekommt eine
--      kurze Bestätigung. Sie enthält keine Eingaben des Absenders (kein Name, kein Anliegen), damit das
--      Formular nicht zum Versand beliebiger Texte an fremde Adressen missbraucht werden kann. Höchstens
--      eine Bestätigung je Adresse und Betrieb in 24 Stunden. Abschaltbar in den Einstellungen.
--   2. Automatische Bewertungsbitte: Ist sie eingeschaltet (Standard: aus), bekommt ein Kunde mit
--      dokumentierter Einwilligung (BGH VI ZR 225/17) frühestens 20 Stunden nach Abschluss des Auftrags
--      eine Bewertungsbitte. Je Auftrag höchstens eine, je Kunde höchstens eine in 90 Tagen.
-- =============================================================================

alter table public.business_settings
  add column lead_confirmation_email boolean not null default true,
  add column auto_feedback_request boolean not null default false;

-- Zeitpunkt des Auftragsabschlusses (updated_at ändert sich bei jeder Bearbeitung).
alter table public.leads add column completed_at timestamptz;
update public.leads set completed_at = updated_at where status = 'completed';

create or replace function private.lead_set_completed_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
    new.completed_at := now();
  elsif new.status <> 'completed' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;
revoke all on function private.lead_set_completed_at() from public, anon, authenticated;

create trigger leads_completed_at before insert or update of status on public.leads
  for each row execute function private.lead_set_completed_at();

-- Warteschlange: neue Art "lead_confirmation" mit Verweis auf die Anfrage.
alter table public.email_outbox
  add column lead_id uuid,
  add constraint email_outbox_lead_fk foreign key (business_id, lead_id)
    references public.leads (business_id, id) on delete cascade,
  drop constraint email_outbox_kind_check,
  add constraint email_outbox_kind_check check (kind in ('notification', 'feedback_request', 'lead_confirmation')),
  drop constraint email_outbox_reference,
  add constraint email_outbox_reference check (
    (kind = 'notification' and notification_id is not null and feedback_id is null and lead_id is null)
    or (kind = 'feedback_request' and feedback_id is not null and notification_id is null and lead_id is null)
    or (kind = 'lead_confirmation' and lead_id is not null and notification_id is null and feedback_id is null)
  );
create unique index email_outbox_lead_uidx on public.email_outbox (lead_id) where kind = 'lead_confirmation';

create or replace function private.lead_enqueue_confirmation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.source <> 'widget' or nullif(new.email, '') is null then
    return new;
  end if;
  if not exists (select 1 from public.business_settings s where s.business_id = new.business_id and s.lead_confirmation_email) then
    return new;
  end if;
  -- Höchstens eine Bestätigung je Adresse und Betrieb in 24 Stunden.
  if exists (
    select 1 from public.email_outbox o
    join public.leads l on l.id = o.lead_id and l.business_id = o.business_id
    where o.business_id = new.business_id and o.kind = 'lead_confirmation'
      and o.created_at > now() - interval '24 hours'
      and lower(l.email) = lower(new.email)
  ) then
    return new;
  end if;
  insert into public.email_outbox (business_id, kind, lead_id) values (new.business_id, 'lead_confirmation', new.id);
  return new;
end;
$$;
revoke all on function private.lead_enqueue_confirmation() from public, anon, authenticated;

create trigger leads_enqueue_confirmation after insert on public.leads
  for each row execute function private.lead_enqueue_confirmation();

-- Versand reserviert jetzt Benachrichtigungen und Eingangsbestätigungen.
create or replace function public.claim_email_outbox(p_limit integer default 20)
returns setof public.email_outbox
language plpgsql
security invoker
set search_path = ''
as $$
begin
  return query
  update public.email_outbox o
     set status = 'sending', attempts = o.attempts + 1, locked_at = now()
   where o.id in (
     select id from public.email_outbox
      where kind in ('notification', 'lead_confirmation')
        and attempts < 5
        and ((status = 'pending' and next_attempt_at <= now())
             or (status = 'sending' and locked_at < now() - interval '10 minutes'))
      order by next_attempt_at
      limit greatest(1, least(p_limit, 100))
      for update skip locked
   )
  returning o.*;
end;
$$;

revoke all on function public.claim_email_outbox(integer) from public, anon, authenticated;
grant execute on function public.claim_email_outbox(integer) to service_role;

-- Fällige automatische Bewertungsbitten (nur Service-Role, für den täglichen Cron).
create or replace function public.due_auto_feedback(p_limit integer default 50)
returns table (lead_id uuid, business_id uuid, customer_id uuid, email text, business_name text, business_email text)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.id, l.business_id, c.id, c.email, b.name, b.email
  from public.leads l
  join public.businesses b on b.id = l.business_id
  join public.business_settings s on s.business_id = l.business_id
  join public.customers c on c.id = l.customer_id and c.business_id = l.business_id
  where s.auto_feedback_request
    and b.status = 'active'
    and l.status = 'completed'
    and l.completed_at <= now() - interval '20 hours'
    and l.completed_at > now() - interval '14 days'
    and nullif(c.email, '') is not null
    and c.feedback_consent_at is not null
    and private.has_feature(l.business_id, 'feedback')
    and not exists (select 1 from public.feedback f where f.business_id = l.business_id and f.lead_id = l.id)
    and not exists (
      select 1 from public.feedback f
      where f.business_id = l.business_id and f.customer_id = c.id and f.created_at > now() - interval '90 days'
    )
  order by l.completed_at
  limit greatest(1, least(p_limit, 200));
$$;

revoke all on function public.due_auto_feedback(integer) from public, anon, authenticated;
grant execute on function public.due_auto_feedback(integer) to service_role;
