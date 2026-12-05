-- Kontaktanfragen von Interessenten (Marketing-Website). Kein Client-Zugriff; nur serverseitig (Service-Role).
create table public.contact_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  company text not null default '' check (char_length(company) <= 200),
  email text not null check (char_length(email) <= 320),
  phone text check (char_length(phone) <= 40),
  topic text not null default 'allgemein' check (topic in ('allgemein', 'demo', 'premium', 'datenschutz')),
  message text not null check (char_length(message) between 10 and 5000),
  status text not null default 'open' check (status in ('open', 'done')),
  consent_given_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.contact_requests enable row level security;
revoke all on public.contact_requests from anon, authenticated;
create index contact_requests_created_idx on public.contact_requests (created_at desc);
