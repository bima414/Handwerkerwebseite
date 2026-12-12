-- HandwerkAI – Betriebsseite: eine einfache, von der Plattform gehostete Seite für Betriebe ohne (gute) eigene Website.
--
-- Inhalt: Kurzbeschreibung, Leistungen (aus services), Einzugsgebiet und Arbeitszeiten (aus business_settings),
-- Kontakt, Chat (Widget) sowie Impressum und Datenschutzhinweise des Betriebs.
--
-- Sicherheit:
-- - Mitglieder lesen nur die Seite des eigenen Betriebs, schreiben dürfen Inhaber und Administratoren (RLS).
-- - anon hat keinen Tabellenzugriff. Die öffentliche Seite liest ausschließlich über page_resolve(), die nur
--   service_role ausführen darf und nur veröffentlichte Seiten aktiver Betriebe mit ausgewählten Spalten liefert.
--   Kundendaten (customers, leads, conversations ...) liest die Funktion nie.

create table public.business_pages (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  -- Adresse der Seite: /betrieb/<slug>
  slug text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$' and slug !~ '--'),
  published boolean not null default false,
  published_at timestamptz,
  headline text not null default '' check (char_length(headline) <= 150),
  about text not null default '' check (char_length(about) <= 3000),
  show_opening_hours boolean not null default true,
  -- Impressum (§ 5 DDG). Pflichtangaben je nach Rechtsform; der Betrieb trägt sie selbst ein.
  legal_name text not null default '' check (char_length(legal_name) <= 200),
  legal_representative text not null default '' check (char_length(legal_representative) <= 300),
  register_entry text not null default '' check (char_length(register_entry) <= 200),
  vat_id text not null default '' check (vat_id = '' or vat_id ~ '^DE[0-9]{9}$'),
  chamber text not null default '' check (char_length(chamber) <= 300),
  professional_title text not null default '' check (char_length(professional_title) <= 300),
  -- Link zum Google-Unternehmensprofil (Maps-Eintrag). Nur https auf Google-Domains: keine offene Weiterleitung.
  google_profile_url text check (google_profile_url is null or (
    char_length(google_profile_url) <= 500
    and google_profile_url ~ '^https://(g\.page|maps\.app\.goo\.gl|goo\.gl/maps|search\.google\.com|(www\.|maps\.)?google\.(com|de|at|ch|nl|be|lu|fr|it|es|pl|dk|co\.uk))/'
  )),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Ohne Firmierung kein Impressum, ohne Impressum keine Veröffentlichung.
  constraint business_pages_publish_requires_imprint check (not published or char_length(legal_name) >= 2)
);

create trigger business_pages_updated_at before update on public.business_pages
  for each row execute function private.set_updated_at();
create trigger business_pages_fixed_business before update on public.business_pages
  for each row execute function private.prevent_business_change();

alter table public.business_pages enable row level security;
alter table public.business_pages force row level security;
revoke all on table public.business_pages from anon;
revoke truncate, trigger, references on table public.business_pages from authenticated;

create policy business_pages_select on public.business_pages for select to authenticated
  using (private.is_active_member(business_id));
create policy business_pages_insert on public.business_pages for insert to authenticated
  with check (private.has_role(business_id, array['owner', 'admin']));
create policy business_pages_update on public.business_pages for update to authenticated
  using (private.has_role(business_id, array['owner', 'admin']))
  with check (private.has_role(business_id, array['owner', 'admin']));
create policy business_pages_delete on public.business_pages for delete to authenticated
  using (private.has_role(business_id, array['owner', 'admin']));

-- ---------------------------------------------------------------------------
-- Öffentliche Seite: nur veröffentlichte Seiten aktiver Betriebe, nur Spalten, die auf die Seite gehören.
-- Ob das Abo die Seite (noch) trägt, prüft der Server mit derselben Logik wie beim Widget.
-- ---------------------------------------------------------------------------
create or replace function public.page_resolve(p_slug text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'page', jsonb_build_object(
      'slug', p.slug, 'headline', p.headline, 'about', p.about, 'show_opening_hours', p.show_opening_hours,
      'legal_name', p.legal_name, 'legal_representative', p.legal_representative,
      'register_entry', p.register_entry, 'vat_id', p.vat_id, 'chamber', p.chamber,
      'professional_title', p.professional_title, 'google_profile_url', p.google_profile_url,
      'updated_at', p.updated_at
    ),
    'business', jsonb_build_object(
      'public_id', b.public_id, 'name', b.name, 'industry', b.industry,
      'email', b.email, 'phone', b.phone, 'street', b.street, 'postal_code', b.postal_code, 'city', b.city,
      'website', b.website, 'logo_url', b.logo_url, 'brand_color', b.brand_color
    ),
    'settings', jsonb_build_object(
      'service_area', s.service_area, 'display_phone', s.display_phone, 'opening_hours', s.opening_hours,
      'widget_enabled', s.widget_enabled, 'data_retention_days', s.data_retention_days
    ),
    'services', coalesce((
      select jsonb_agg(jsonb_build_object('name', sv.name, 'description', sv.description, 'price_info', sv.price_info) order by sv.name)
      from public.services sv
      where sv.business_id = b.id and sv.is_active
    ), '[]'::jsonb),
    'subscription', (
      -- Nur was isSubscriptionUsable/hasFeature brauchen; die Stripe-ID selbst verlässt die Datenbank nicht.
      select jsonb_build_object(
        'status', sub.status, 'trial_ends_at', sub.trial_ends_at, 'card_verified_at', sub.card_verified_at,
        'stripe_subscription_id', case when sub.stripe_subscription_id is null then null else 'vorhanden' end,
        'plan', case when pl.id is null then null else jsonb_build_object('features', pl.features) end
      )
      from public.subscriptions sub
      left join public.plans pl on pl.id = sub.plan_id
      where sub.business_id = b.id
    )
  )
  from public.business_pages p
  join public.businesses b on b.id = p.business_id
  join public.business_settings s on s.business_id = b.id
  where p.slug = lower(p_slug) and p.published and b.status = 'active';
$$;

revoke all on function public.page_resolve(text) from public, anon, authenticated;
grant execute on function public.page_resolve(text) to service_role;
