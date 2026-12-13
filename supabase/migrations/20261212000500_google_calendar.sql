-- Google Kalender: verschlüsselte Zugangsdaten je Betrieb.
--
-- Der Refresh-Token wird in der Anwendung mit AES-256-GCM verschlüsselt (Schlüssel INTEGRATION_ENCRYPTION_KEY,
-- liegt nicht in der Datenbank). Die Betriebs-ID ist als "additional authenticated data" Teil der Verschlüsselung:
-- Ein Chiffrat, das in die Zeile eines anderen Betriebs kopiert wird, lässt sich nicht entschlüsseln.
--
-- Zugriff ausschließlich über die Service-Role (Server). Eingeloggte Nutzer und anon haben keinerlei Rechte,
-- auch nicht auf die eigene Zeile: Der Token verlässt den Server nie.

create table public.integration_secrets (
  business_id uuid not null references public.businesses (id) on delete cascade,
  provider text not null check (provider in ('google_calendar')),
  ciphertext text not null check (char_length(ciphertext) between 20 and 8000),
  key_version smallint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (business_id, provider)
);

alter table public.integration_secrets enable row level security;
alter table public.integration_secrets force row level security;
revoke all on public.integration_secrets from public, anon, authenticated;
grant select, insert, update, delete on public.integration_secrets to service_role;

create trigger integration_secrets_updated_at before update on public.integration_secrets
  for each row execute function private.set_updated_at();

-- Termine merken sich, in welchem Google-Kalender ihr Eintrag liegt (für Absage und Löschung).
alter table public.appointments
  add column external_calendar text check (char_length(external_calendar) <= 50);
