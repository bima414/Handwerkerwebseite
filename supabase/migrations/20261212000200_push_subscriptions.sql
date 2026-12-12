-- =============================================================================
-- Push-Benachrichtigungen aufs Handy (Web Push, ohne laufende Kosten)
--   * Jedes Gerät eines Mitglieds meldet sich selbst an (push_subscriptions). Ein Mitglied sieht und
--     löscht nur die eigenen Geräte, fremde Betriebe sehen nichts.
--   * Die Endpunkt-Adresse kommt vom Browser. Erlaubt sind nur die Push-Dienste von Google, Apple,
--     Mozilla und Microsoft, damit der Server keine beliebigen Adressen aufruft.
--   * Versendet wird serverseitig (Service-Role). Jede Benachrichtigung wird einmal reserviert
--     (notifications.pushed_at), auch wenn mehrere Prozesse gleichzeitig laufen.
--   * Der Text der Push-Nachricht enthält keine Kundendaten (Sperrbildschirm), nur die Art des Ereignisses.
-- =============================================================================

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  endpoint text not null check (
    char_length(endpoint) <= 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
  ),
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  device_label text not null default '' check (char_length(device_label) <= 100),
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failures integer not null default 0 check (failures >= 0),
  unique (user_id, endpoint)
);
create index push_subscriptions_business_idx on public.push_subscriptions (business_id);

alter table public.push_subscriptions enable row level security;
alter table public.push_subscriptions force row level security;

create policy push_subscriptions_select on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()) and private.is_active_member(business_id));
create policy push_subscriptions_insert on public.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_active_member(business_id));
create policy push_subscriptions_update on public.push_subscriptions for update to authenticated
  using (user_id = (select auth.uid()) and private.is_active_member(business_id))
  with check (user_id = (select auth.uid()) and private.is_active_member(business_id));
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()) and private.is_active_member(business_id));

-- Gehostete Supabase-Projekte vergeben für neue Tabellen keine Standardrechte mehr: explizit freigeben.
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;

-- Nutzer-Verweis nur auf Mitglieder desselben Betriebs (wie bei allen anderen Tabellen).
create trigger push_subscriptions_member_refs before insert or update of user_id on public.push_subscriptions
  for each row execute function private.enforce_member_refs('user_id');

-- Benachrichtigungen: Push-Versand einmalig reservieren.
alter table public.notifications add column pushed_at timestamptz;
update public.notifications set pushed_at = created_at where pushed_at is null;

-- Reserviert Benachrichtigungen der letzten 30 Minuten, die noch nicht per Push verschickt wurden.
-- Ältere werden nicht mehr nachgeschickt (eine Stunden alte Meldung auf dem Handy hilft niemandem).
create or replace function public.claim_push_notifications(p_limit integer default 50)
returns table (id uuid, business_id uuid, user_id uuid, type text, link text)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  return query
  update public.notifications n
     set pushed_at = now()
   where n.id in (
     select x.id from public.notifications x
      where x.pushed_at is null and x.created_at > now() - interval '30 minutes'
      order by x.created_at
      limit greatest(1, least(p_limit, 200))
      for update skip locked
   )
  returning n.id, n.business_id, n.user_id, n.type, n.link;
end;
$$;

revoke all on function public.claim_push_notifications(integer) from public, anon, authenticated;
grant execute on function public.claim_push_notifications(integer) to service_role;
