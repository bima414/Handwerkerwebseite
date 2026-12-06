-- HandwerkAI – Erfolgsmessung (Anfrage → Auftrag → Umsatz) und Weiterleitung zu Google-Bewertungen.
--
-- Alle neuen Spalten liegen in Tabellen, die bereits per RLS auf den eigenen Betrieb beschränkt sind.
-- Die Auswertungsfunktion läuft mit den Rechten des Aufrufers (security invoker), RLS greift also auch dort.

-- ---------------------------------------------------------------------------
-- 1. Auftragswert an der Anfrage (für Betriebe, die Rechnungen in einer anderen Software schreiben)
-- ---------------------------------------------------------------------------
alter table public.leads
  add column won_value_cents bigint check (won_value_cents between 0 and 100000000000);

comment on column public.leads.won_value_cents is
  'Manuell erfasster Auftragswert netto in Cent. Wird nur genutzt, wenn keine freigegebene Rechnung mit der Anfrage verknüpft ist.';

-- ---------------------------------------------------------------------------
-- 2. Rechnungen direkt einer Anfrage zuordnen (bisher nur über Angebot möglich)
-- ---------------------------------------------------------------------------
alter table public.invoices
  add column lead_id uuid,
  add constraint invoices_lead_fk foreign key (business_id, lead_id)
    references public.leads (business_id, id) on delete set null (lead_id);
create index invoices_business_lead_idx on public.invoices (business_id, lead_id) where lead_id is not null;
create index offers_business_lead_idx on public.offers (business_id, lead_id) where lead_id is not null;

-- Bestehende Rechnungen, die aus einem Angebot stammen, erben dessen Anfrage.
update public.invoices i
set lead_id = o.lead_id
from public.offers o
where o.business_id = i.business_id and o.id = i.offer_id and i.lead_id is null and o.lead_id is not null;

-- ---------------------------------------------------------------------------
-- 3. Einwilligung des Kunden in Bewertungsanfragen per E-Mail
--    BGH, Urteil vom 10.07.2018, VI ZR 225/17: Eine Zufriedenheitsumfrage per E-Mail ist Werbung und
--    braucht eine Einwilligung (oder die Voraussetzungen von § 7 Abs. 3 UWG).
-- ---------------------------------------------------------------------------
alter table public.customers
  add column feedback_consent_at timestamptz,
  add column feedback_consent_source text
    check (feedback_consent_source in ('in_person', 'written', 'phone', 'email', 'widget')),
  add constraint customers_feedback_consent_complete
    check ((feedback_consent_at is null) = (feedback_consent_source is null));

-- ---------------------------------------------------------------------------
-- 4. Google-Bewertungslink des Betriebs
--    Nur https-Links auf Google-Domains, damit der Feedback-Link nicht auf beliebige Seiten umleitet.
-- ---------------------------------------------------------------------------
alter table public.business_settings
  add column google_review_url text
    check (google_review_url is null or (
      char_length(google_review_url) <= 500
      and google_review_url ~ '^https://(g\.page|maps\.app\.goo\.gl|search\.google\.com|(www\.|maps\.)?google\.(com|de|at|ch|nl|be|lu|fr|it|es|pl|dk|co\.uk))/'
    ));

-- Wann der Kunde vom Feedback-Formular aus zu Google weitergegangen ist (erster Klick).
-- Ob er dort tatsächlich eine Bewertung abgibt, ist ohne Google-Business-Profile-API nicht messbar.
alter table public.feedback
  add column google_redirect_at timestamptz;

-- ---------------------------------------------------------------------------
-- 5. Auswertung: Anfragen eines Zeitraums und was daraus wurde, je Quelle
--    "Auftrag" = Status "Abgeschlossen" ODER angenommenes Angebot ODER freigegebene Rechnung
--                ODER erfasster Auftragswert.
--    Umsatz    = Summe freigegebener, nicht stornierter Rechnungen (netto), sonst Auftragswert.
-- ---------------------------------------------------------------------------
create or replace function public.lead_funnel(p_business_id uuid, p_from timestamptz, p_to timestamptz)
returns table (
  source text,
  leads bigint,
  with_appointment bigint,
  won bigint,
  revenue_cents bigint,
  paid_cents bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with l as (
    select l.id, l.source, l.status, l.won_value_cents
    from public.leads l
    where l.business_id = p_business_id
      and l.created_at >= p_from and l.created_at < p_to
  ),
  inv as (
    -- Jede Rechnung genau einer Anfrage zuordnen: direkt oder über das Angebot.
    select coalesce(i.lead_id, o.lead_id) as lead_id,
           sum(i.net_total_cents) as total,
           sum(i.net_total_cents) filter (where i.status = 'paid') as paid
    from public.invoices i
    left join public.offers o on o.business_id = i.business_id and o.id = i.offer_id
    where i.business_id = p_business_id
      and i.status in ('approved', 'sent', 'paid')
      and coalesce(i.lead_id, o.lead_id) in (select id from l)
    group by 1
  ),
  acc as (
    select distinct o.lead_id
    from public.offers o
    where o.business_id = p_business_id and o.status = 'accepted' and o.lead_id in (select id from l)
  ),
  appt as (
    select distinct a.lead_id
    from public.appointments a
    where a.business_id = p_business_id and a.status <> 'canceled' and a.lead_id in (select id from l)
  ),
  per_lead as (
    select l.source,
           (appt.lead_id is not null) as has_appt,
           (l.status = 'completed' or acc.lead_id is not null or inv.lead_id is not null or l.won_value_cents is not null) as is_won,
           coalesce(inv.total, l.won_value_cents, 0) as revenue,
           coalesce(inv.paid, 0) as paid
    from l
    left join inv on inv.lead_id = l.id
    left join acc on acc.lead_id = l.id
    left join appt on appt.lead_id = l.id
  )
  select source,
         count(*)::bigint,
         count(*) filter (where has_appt)::bigint,
         count(*) filter (where is_won)::bigint,
         coalesce(sum(revenue) filter (where is_won), 0)::bigint,
         coalesce(sum(paid), 0)::bigint
  from per_lead
  group by source
  order by source;
$$;

revoke all on function public.lead_funnel(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.lead_funnel(uuid, timestamptz, timestamptz) to authenticated;
