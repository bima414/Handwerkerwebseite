-- =============================================================================
-- Termin verschoben: Der Kunde bekommt eine kurze E-Mail "Ihr Termin wurde verschoben von X auf Y".
--
-- Ein Termin wird verschoben, indem sein Datensatz neue Zeiten bekommt (kein zweiter Termin). Dadurch
-- bleiben Anfrage, Kunde und Google-Eintrag verknüpft, und der alte Zeitpunkt ist sofort wieder frei.
-- Der Trigger reiht die Mail ein, sobald sich starts_at eines aktiven Termins ändert und zur Anfrage
-- oder zum Kunden eine E-Mail-Adresse gespeichert ist. Der Inhalt wird erst beim Versand aus den
-- aktuellen Daten gebaut (Name des Betriebs, alter und neuer Zeitpunkt), Kundendaten werden in der
-- Warteschlange nicht gespeichert. Ohne eingerichteten Mailversand bleibt der Eintrag "pending";
-- veraltete Einträge verschickt der Versand später nicht mehr.
-- =============================================================================

alter table public.email_outbox
  add column appointment_id uuid,
  add column previous_starts_at timestamptz,
  add constraint email_outbox_appointment_fk foreign key (business_id, appointment_id)
    references public.appointments (business_id, id) on delete cascade,
  drop constraint email_outbox_kind_check,
  add constraint email_outbox_kind_check check (kind in ('notification', 'feedback_request', 'lead_confirmation', 'appointment_moved')),
  drop constraint email_outbox_reference,
  add constraint email_outbox_reference check (
    (kind = 'notification' and notification_id is not null and feedback_id is null and lead_id is null and appointment_id is null)
    or (kind = 'feedback_request' and feedback_id is not null and notification_id is null and lead_id is null and appointment_id is null)
    or (kind = 'lead_confirmation' and lead_id is not null and notification_id is null and feedback_id is null and appointment_id is null)
    or (kind = 'appointment_moved' and appointment_id is not null and previous_starts_at is not null
        and notification_id is null and feedback_id is null and lead_id is null)
  );
create index email_outbox_appointment_idx on public.email_outbox (appointment_id) where appointment_id is not null;

create or replace function private.appointment_enqueue_moved()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if new.starts_at = old.starts_at
     or old.status not in ('requested', 'confirmed')
     or new.status not in ('requested', 'confirmed')
     or new.starts_at < now() then
    return new;
  end if;
  select coalesce(nullif(l.email, ''), nullif(c.email, '')) into v_email
  from (select 1) one
  left join public.leads l on l.id = new.lead_id and l.business_id = new.business_id
  left join public.customers c on c.id = new.customer_id and c.business_id = new.business_id;
  if v_email is null then
    return new;
  end if;
  insert into public.email_outbox (business_id, kind, appointment_id, previous_starts_at)
  values (new.business_id, 'appointment_moved', new.id, old.starts_at);
  return new;
end;
$$;
revoke all on function private.appointment_enqueue_moved() from public, anon, authenticated;

create trigger appointments_enqueue_moved after update of starts_at on public.appointments
  for each row execute function private.appointment_enqueue_moved();

-- Versand reserviert jetzt auch Terminverschiebungen.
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
      where kind in ('notification', 'lead_confirmation', 'appointment_moved')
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
