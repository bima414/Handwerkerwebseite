-- Phase 2: Zwei-Faktor-Login für Plattform-Admins (Supabase TOTP).
--   1. Einmalige Wiederherstellungscodes, nur als scrypt-Hash gespeichert, nur serverseitig (Service-Role) lesbar.
--   2. MFA-Verification-Hook: höchstens 5 Fehlversuche pro Nutzer in 15 Minuten. Danach lehnt Supabase Auth
--      jeden Versuch ab (auch mit richtigem Code) und meldet alle Sitzungen des Nutzers ab.
--      Gehostet erst ab dem Teams-Plan aktivierbar; lokal über supabase/config.jsonc aktiv.

-- ---------------------------------------------------------------------------
-- Wiederherstellungscodes
-- ---------------------------------------------------------------------------
create table public.mfa_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null check (char_length(code_hash) <= 300),
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index mfa_recovery_codes_user_idx on public.mfa_recovery_codes (user_id) where used_at is null;

alter table public.mfa_recovery_codes enable row level security;
alter table public.mfa_recovery_codes force row level security;
revoke all on public.mfa_recovery_codes from anon, authenticated;
-- Keine Policies: Zugriff ausschließlich über die Service-Role (src/lib/auth/recovery-codes.ts).

-- ---------------------------------------------------------------------------
-- Fehlversuche beim zweiten Faktor
-- ---------------------------------------------------------------------------
create table private.mfa_failed_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index mfa_failed_attempts_user_idx on private.mfa_failed_attempts (user_id, attempted_at desc);

alter table private.mfa_failed_attempts enable row level security;
alter table private.mfa_failed_attempts force row level security;

grant usage on schema private to supabase_auth_admin;
grant select, insert, delete on private.mfa_failed_attempts to supabase_auth_admin;
create policy mfa_failed_attempts_auth_admin on private.mfa_failed_attempts
  for all to supabase_auth_admin using (true) with check (true);

create or replace function public.hook_mfa_verification_attempt(event jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := (event ->> 'user_id')::uuid;
  v_failures integer;
begin
  select count(*) into v_failures
  from private.mfa_failed_attempts
  where user_id = v_user and attempted_at > now() - interval '15 minutes';

  if v_failures >= 5 then
    return jsonb_build_object(
      'decision', 'reject',
      'message', 'Zu viele Fehlversuche. Bitte warten Sie 15 Minuten.'
    );
  end if;

  if (event ->> 'valid')::boolean then
    delete from private.mfa_failed_attempts where user_id = v_user;
  else
    insert into private.mfa_failed_attempts (user_id) values (v_user);
    delete from private.mfa_failed_attempts where attempted_at < now() - interval '1 day';
  end if;

  return jsonb_build_object('decision', 'continue');
end;
$$;

revoke all on function public.hook_mfa_verification_attempt(jsonb) from public, anon, authenticated;
grant execute on function public.hook_mfa_verification_attempt(jsonb) to supabase_auth_admin;
