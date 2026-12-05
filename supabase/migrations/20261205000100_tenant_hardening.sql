-- Härtung der Mandantentrennung vor dem Livegang (Phase 1, Korrekturen K1 und K2).

-- K1: Inhaber/Admins konnten beliebige Nutzer-UUIDs als Mitglied eintragen und danach deren Profil
-- (Name, Telefon) lesen. Bis es Einladungen mit Token und Zustimmung des Eingeladenen gibt, legt nur
-- create_business (SECURITY DEFINER) Mitgliedschaften an.
drop policy if exists members_insert on public.business_members;

-- K2a: FORCE ROW LEVEL SECURITY auf allen Tabellen. Heute ohne Wirkung auf den Eigentümer postgres
-- (BYPASSRLS), schützt aber, falls Tabellen künftig einer Rolle ohne BYPASSRLS gehören.
do $$
declare
  r record;
begin
  for r in
    select n.nspname, c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'private') and c.relkind in ('r', 'p')
  loop
    execute format('alter table %I.%I enable row level security', r.nspname, r.relname);
    execute format('alter table %I.%I force row level security', r.nspname, r.relname);
  end loop;
end;
$$;

-- K2b: TRUNCATE ignoriert RLS; TRIGGER und REFERENCES braucht die App nicht.
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke truncate, trigger, references on table public.%I from anon, authenticated', t);
  end loop;
end;
$$;

alter default privileges for role postgres in schema public
  revoke truncate, trigger, references on tables from anon, authenticated;
