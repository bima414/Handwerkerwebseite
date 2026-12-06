-- Nutzer-Verweise nur auf Mitglieder desselben Betriebs.
--
-- Spalten wie leads.assigned_to oder offers.created_by verweisen per Fremdschlüssel auf public.users.
-- Ohne weitere Prüfung konnte ein Betrieb dort eine beliebige UUID eintragen und an der Antwort
-- (Fremdschlüsselfehler 23503 oder Erfolg) erkennen, ob es diesen Nutzer auf der Plattform gibt.
-- Der BEFORE-Trigger läuft vor der Fremdschlüsselprüfung und lehnt jeden Nutzer ab, der nicht Mitglied
-- des Betriebs der Zeile ist. Ob die UUID existiert, ist an der Antwort nicht mehr zu erkennen.
-- Bei UPDATE wird nur geprüft, wenn sich der Wert ändert (alte Einträge ausgeschiedener Mitglieder bleiben gültig).

create or replace function private.enforce_member_refs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  col text;
  new_row jsonb := to_jsonb(new);
  old_row jsonb;
  new_val uuid;
begin
  if tg_op = 'UPDATE' then
    old_row := to_jsonb(old);
  end if;
  foreach col in array tg_argv loop
    new_val := (new_row ->> col)::uuid;
    continue when new_val is null;
    continue when tg_op = 'UPDATE' and new_val is not distinct from (old_row ->> col)::uuid;
    if not exists (
      select 1 from public.business_members m
      where m.business_id = new.business_id and m.user_id = new_val
    ) then
      raise exception 'Nutzer ist kein Mitglied dieses Betriebs' using errcode = '42501';
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function private.enforce_member_refs() from public, anon, authenticated;

do $$
declare
  spec record;
begin
  for spec in
    select * from (values
      ('appointments', array['created_by']),
      ('conversations', array['taken_over_by']),
      ('feedback', array['created_by']),
      ('invoices', array['created_by', 'approved_by']),
      ('knowledge_documents', array['created_by']),
      ('leads', array['assigned_to']),
      ('messages', array['author_id']),
      ('notifications', array['user_id']),
      ('offers', array['created_by', 'approved_by']),
      ('support_tickets', array['created_by'])
    ) as s(tbl, cols)
  loop
    execute format(
      'create trigger %I before insert or update of %s on public.%I for each row execute function private.enforce_member_refs(%s)',
      spec.tbl || '_member_refs',
      (select string_agg(quote_ident(c), ', ') from unnest(spec.cols) c),
      spec.tbl,
      (select string_agg(quote_literal(c), ', ') from unnest(spec.cols) c)
    );
  end loop;
end;
$$;
