-- Postfach: Der Betrieb verbindet sein E-Mail-Konto (IMAP/SMTP), HandwerkAI liest neue Mails, markiert wichtige
-- und schlägt Antworten vor. Gesendet wird nur nach Freigabe durch einen Menschen.
--
-- Datenschutz:
--  * Das Postfach-Passwort liegt verschlüsselt in integration_secrets (provider 'mail_imap', nur service_role).
--  * Mails und Entwürfe sehen nur Inhaber und Admins des Betriebs (nicht Mitarbeiter): Darin stehen
--    Finanzamt-, Krankenkassen- und Rechnungsmails.
--  * Eingeloggte Nutzer dürfen nur lesen. Alle Änderungen laufen über den Server (Rollenprüfung im Code,
--    Service-Role mit festem business_id-Filter), damit Status, Kontingent und Versand nicht am Server
--    vorbei verändert werden können.
--  * HandwerkAI löscht, verschiebt oder markiert im Postfach des Betriebs nichts (nur lesender IMAP-Zugriff).
--    Die Kopie hier wird nach 90 Tagen gelöscht (Cron).

alter table public.integration_secrets drop constraint integration_secrets_provider_check;
alter table public.integration_secrets
  add constraint integration_secrets_provider_check check (provider in ('google_calendar', 'mail_imap'));

-- ---------------------------------------------------------------------------
-- Verbundenes Postfach (ein Konto je Betrieb)
-- ---------------------------------------------------------------------------
create table public.mail_accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references public.businesses (id) on delete cascade,
  provider text not null default 'imap' check (provider in ('imap')),
  email_address text not null check (char_length(email_address) between 3 and 254),
  display_name text check (char_length(display_name) <= 120),
  imap_host text not null check (char_length(imap_host) between 3 and 253),
  imap_port integer not null check (imap_port in (143, 993)),
  smtp_host text not null check (char_length(smtp_host) between 3 and 253),
  smtp_port integer not null check (smtp_port in (465, 587)),
  username text not null check (char_length(username) between 1 and 254),
  status text not null default 'connected' check (status in ('connected', 'error')),
  last_error text check (char_length(last_error) <= 500),
  last_sync_at timestamptz,
  -- IMAP-Fortschritt: nur neue Mails (UID größer als last_uid) werden abgerufen.
  uid_validity bigint,
  last_uid bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id)
);

-- ---------------------------------------------------------------------------
-- Eingegangene Mails (Kopie für die Anzeige, ohne Anhänge)
-- ---------------------------------------------------------------------------
create table public.mail_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  account_id uuid not null references public.mail_accounts (id) on delete cascade,
  uid_validity bigint not null,
  uid bigint not null,
  message_id text check (char_length(message_id) <= 998),
  references_header text check (char_length(references_header) <= 4000),
  from_name text check (char_length(from_name) <= 200),
  from_address text not null check (char_length(from_address) <= 254),
  reply_to text check (char_length(reply_to) <= 254),
  subject text not null default '' check (char_length(subject) <= 998),
  received_at timestamptz not null,
  body_text text not null default '' check (char_length(body_text) <= 60000),
  attachment_names text[] not null default '{}',
  is_bulk boolean not null default false,
  -- Einordnung: category für die Liste, important + Gründe für die Markierung.
  category text not null default 'sonstiges'
    check (category in ('kunde', 'geschaeftlich', 'behoerde', 'werbung', 'sonstiges')),
  important boolean not null default false,
  important_reasons text[] not null default '{}',
  rule_reasons text[] not null default '{}',
  ai_summary text check (char_length(ai_summary) <= 500),
  -- offen = KI-Auswertung steht aus; geprueft = KI hat ausgewertet (zählt ins Kontingent);
  -- uebersprungen = Newsletter oder No-Reply, keine KI nötig.
  ai_state text not null default 'offen' check (ai_state in ('offen', 'geprueft', 'uebersprungen')),
  ai_checked_at timestamptz,
  status text not null default 'neu' check (status in ('neu', 'entwurf', 'beantwortet', 'erledigt')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, uid_validity, uid),
  unique (id, business_id)
);

create index mail_messages_business_received on public.mail_messages (business_id, received_at desc);

-- ---------------------------------------------------------------------------
-- Antwortentwürfe (von der KI oder vom Betrieb selbst geschrieben)
-- ---------------------------------------------------------------------------
create table public.mail_drafts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  message_id uuid not null references public.mail_messages (id) on delete cascade,
  source text not null check (source in ('ki', 'betrieb')),
  body text not null check (char_length(body) between 1 and 20000),
  status text not null default 'offen' check (status in ('offen', 'gesendet', 'abgelehnt', 'fehler')),
  error text check (char_length(error) <= 500),
  created_by uuid references public.users (id) on delete set null,
  sent_by uuid references public.users (id) on delete set null,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'gesendet' or sent_at is not null)
);

create index mail_drafts_message on public.mail_drafts (message_id, created_at desc);
create index mail_drafts_business_ai on public.mail_drafts (business_id, created_at) where source = 'ki';
-- Höchstens ein offener Entwurf je Mail (auch bei gleichzeitigen Abrufen).
create unique index mail_drafts_one_open on public.mail_drafts (message_id) where status = 'offen';

-- Zeilen gehören immer zum selben Betrieb wie ihr Konto bzw. ihre Mail.
alter table public.mail_messages
  add constraint mail_messages_account_same_business
  foreign key (account_id, business_id) references public.mail_accounts (id, business_id) on delete cascade;
alter table public.mail_drafts
  add constraint mail_drafts_message_same_business
  foreign key (message_id, business_id) references public.mail_messages (id, business_id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Rechte und Row Level Security
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['mail_accounts', 'mail_messages', 'mail_drafts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (private.has_role(business_id, array[''owner'', ''admin'']))',
      t || '_select', t);
    execute format('create trigger %I before update on public.%I for each row execute function private.set_updated_at()',
                   t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function private.prevent_business_change()',
                   t || '_fixed_business', t);
  end loop;
end;
$$;

create trigger mail_drafts_member_refs before insert or update of created_by, sent_by on public.mail_drafts
  for each row execute function private.enforce_member_refs('created_by', 'sent_by');

-- ---------------------------------------------------------------------------
-- Tarif: Postfach in Pro und Premium
-- ---------------------------------------------------------------------------
update public.plans set features = array_append(features, 'mailbox')
where id in ('pro', 'premium') and not ('mailbox' = any (features));
