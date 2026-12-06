-- Lokale Datenbank wie gehostete Supabase-Projekte verhalten lassen: Neue Tabellen und Sequenzen
-- bekommen keine automatischen Rechte für anon, authenticated und service_role. Jede Tabelle braucht
-- damit eigene grant-Anweisungen (siehe 20261206000400_explicit_table_grants.sql), und die Tests
-- schlagen lokal fehl, wenn eine fehlt. Auf gehosteten Projekten ist das bereits der Zustand.
alter default privileges for role postgres in schema public revoke select, insert, update, delete on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke usage, select, update on sequences from anon, authenticated, service_role;
