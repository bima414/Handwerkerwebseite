-- HandwerkAI – Neue Betriebe kommen erst nach Freischaltung durch den Plattformbetreiber hinein.
--
-- Registrierung bleibt möglich, der Betrieb startet aber mit status = 'pending'. Alle Datenzugriffe
-- hängen an private.is_active_member / private.has_role (status = 'active'), ein wartender Betrieb
-- sieht also keine Fachdaten, kann nichts anlegen und das Chatwidget antwortet nicht.
-- Den Status setzt ausschließlich die Service-Role (Admin-Bereich); Betriebe haben kein Update-Recht darauf.

alter table public.businesses drop constraint businesses_status_check;
alter table public.businesses
  add constraint businesses_status_check check (status in ('pending', 'active', 'suspended')),
  alter column status set default 'pending',
  add column approved_at timestamptz,
  add column approved_by uuid references auth.users (id) on delete set null;

-- Bereits vorhandene Betriebe gelten als freigeschaltet.
update public.businesses set approved_at = created_at where status <> 'pending' and approved_at is null;

-- Freischaltung: Status aktiv, Testphase beginnt erst jetzt (14 Tage ab Freigabe), Protokolleintrag.
create or replace function public.approve_business(p_business_id uuid, p_admin uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  update public.businesses
  set status = 'active', approved_at = now(), approved_by = p_admin
  where id = p_business_id and status = 'pending';
  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    return false;
  end if;

  update public.subscriptions
  set trial_ends_at = now() + interval '14 days'
  where business_id = p_business_id and status = 'trialing';

  insert into public.activity_logs (business_id, actor_id, actor_type, action, entity_type, entity_id)
  values (p_business_id, p_admin, 'admin', 'admin.business_approved', 'business', p_business_id);
  return true;
end;
$$;

revoke all on function public.approve_business(uuid, uuid) from public, anon, authenticated;
grant execute on function public.approve_business(uuid, uuid) to service_role;
