-- Pro Konto höchstens ein eigener Betrieb (Rolle owner).
-- create_business prüft das zwar vorher, aber zwei gleichzeitige Aufrufe (z. B. zwei Seitenaufrufe
-- direkt nach dem ersten Login) sahen beide "noch kein Betrieb" und legten zwei Betriebe an.
-- Der eindeutige Index macht die Prüfung atomar: Der zweite Aufruf scheitert beim Einfügen der
-- Mitgliedschaft, und seine ganze Transaktion (inklusive des angelegten Betriebs) wird zurückgerollt.
create unique index if not exists business_members_one_owned_business_per_user
  on public.business_members (user_id)
  where role = 'owner';
