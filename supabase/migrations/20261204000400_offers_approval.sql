-- Angebote & Rechnungen: Freigabe nur durch Inhaber/Administrator, dokumentiert mit eigener Nutzer-ID.
-- Freigegebene Dokumente sind unveränderlich (Positionen und Beträge), nur der Status darf weiterlaufen.

create or replace function private.enforce_document_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  -- Service-Role / interne Prozesse (uid null) werden nicht eingeschränkt.
  if uid is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'Neue Dokumente müssen als Entwurf angelegt werden' using errcode = '42501';
    end if;
    return new;
  end if;

  if old.status = 'draft' and new.status <> 'draft' then
    if not private.has_role(new.business_id, array['owner', 'admin']) then
      raise exception 'Nur Inhaber oder Administratoren dürfen freigeben' using errcode = '42501';
    end if;
    if new.approved_by is distinct from uid then
      raise exception 'Die Freigabe muss durch den angemeldeten Nutzer erfolgen' using errcode = '42501';
    end if;
  elsif old.status <> 'draft' then
    -- Nach der Freigabe: Inhalte und Freigabevermerk eingefroren.
    if new.approved_by is distinct from old.approved_by or new.approved_at is distinct from old.approved_at
       or new.net_total_cents <> old.net_total_cents or new.vat_rate <> old.vat_rate
       or new.number is distinct from old.number or new.status = 'draft' then
      raise exception 'Freigegebene Dokumente können nicht mehr geändert werden' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger offers_enforce_approval before insert or update on public.offers
  for each row execute function private.enforce_document_approval();
create trigger invoices_enforce_approval before insert or update on public.invoices
  for each row execute function private.enforce_document_approval();

create or replace function private.items_only_in_draft()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent_status text;
  rec record := coalesce(new, old);
begin
  if (select auth.uid()) is null then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'offer_items' then
    select status into parent_status from public.offers where id = rec.offer_id;
  else
    select status into parent_status from public.invoices where id = rec.invoice_id;
  end if;
  if parent_status is not null and parent_status <> 'draft' then
    raise exception 'Positionen freigegebener Dokumente sind unveränderlich' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger offer_items_draft_only before insert or update or delete on public.offer_items
  for each row execute function private.items_only_in_draft();
create trigger invoice_items_draft_only before insert or update or delete on public.invoice_items
  for each row execute function private.items_only_in_draft();

-- Tarif-Gating auf Datenbankebene (Angebote/Rechnungen ab Premium).
drop policy offers_insert on public.offers;
create policy offers_insert on public.offers for insert to authenticated
  with check (private.is_active_member(business_id) and private.has_feature(business_id, 'offers'));
drop policy invoices_insert on public.invoices;
create policy invoices_insert on public.invoices for insert to authenticated
  with check (private.is_active_member(business_id) and private.has_feature(business_id, 'invoices'));
