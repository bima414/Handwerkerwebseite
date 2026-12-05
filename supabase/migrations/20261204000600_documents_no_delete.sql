-- Freigegebene Angebote/Rechnungen dürfen von Nutzern nicht gelöscht werden (Storno statt Löschung).
create or replace function private.prevent_approved_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and old.status <> 'draft' then
    raise exception 'Freigegebene Dokumente können nicht gelöscht werden' using errcode = '42501';
  end if;
  return old;
end;
$$;

create trigger offers_prevent_delete before delete on public.offers
  for each row execute function private.prevent_approved_delete();
create trigger invoices_prevent_delete before delete on public.invoices
  for each row execute function private.prevent_approved_delete();
