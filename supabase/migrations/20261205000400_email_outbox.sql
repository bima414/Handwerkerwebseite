-- =============================================================================
-- E-Mail-Versand (Scaleway Transactional Email)
--   * Jede interne Benachrichtigung erzeugt einen Eintrag in der Warteschlange, sofern der
--     Betrieb E-Mail-Benachrichtigungen nicht abgeschaltet hat. Empfänger ist die E-Mail des Betriebs.
--   * Feedbackanfragen an Kunden werden direkt aus der Server Action versendet und hier nur
--     protokolliert (ohne Inhalt, damit der Einmal-Link nie im Klartext gespeichert wird).
--   * Die Tabelle ist nur für die Service-Role erreichbar: Inhalte und Empfänger bleiben
--     außerhalb der Reichweite eingeloggter Nutzer und fremder Betriebe.
-- =============================================================================

alter table public.business_settings
  add column email_notifications boolean not null default true;

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('notification', 'feedback_request')),
  notification_id uuid references public.notifications (id) on delete cascade,
  feedback_id uuid references public.feedback (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text check (char_length(last_error) <= 1000),
  provider_message_id text check (char_length(provider_message_id) <= 200),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint email_outbox_reference check (
    (kind = 'notification' and notification_id is not null and feedback_id is null)
    or (kind = 'feedback_request' and feedback_id is not null and notification_id is null)
  )
);
create unique index email_outbox_notification_uidx on public.email_outbox (notification_id) where notification_id is not null;
create index email_outbox_due_idx on public.email_outbox (next_attempt_at) where status in ('pending', 'sending');
create index email_outbox_business_idx on public.email_outbox (business_id, created_at desc);

alter table public.email_outbox enable row level security;
alter table public.email_outbox force row level security;
-- Lesen ist erlaubt, aber ohne Policy liefert RLS für eingeloggte Nutzer keine Zeile.
-- Schreiben, Ändern und Löschen nur über die Service-Role.
revoke all on public.email_outbox from anon, authenticated;
grant select on public.email_outbox to authenticated;
-- Gehostete Supabase-Projekte vergeben für neue Tabellen keine Standardrechte mehr: explizit freigeben.
grant select, insert, update, delete on public.email_outbox to service_role;

-- Benachrichtigung -> Warteschlange
create or replace function private.notification_enqueue_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.business_settings s
    join public.businesses b on b.id = s.business_id
    where s.business_id = new.business_id
      and s.email_notifications
      and b.email is not null
  ) then
    insert into public.email_outbox (business_id, kind, notification_id)
    values (new.business_id, 'notification', new.id);
  end if;
  return new;
end;
$$;

create trigger notifications_enqueue_email after insert on public.notifications
  for each row execute function private.notification_enqueue_email();

-- Fällige Einträge atomar reservieren (nur Service-Role, die RLS ohnehin umgeht). Hängengebliebene Versuche (> 10 Minuten in "sending")
-- werden erneut vergeben. Nach 5 Versuchen bleibt der Eintrag auf "failed".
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
      where kind = 'notification'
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
