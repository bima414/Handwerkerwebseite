-- Premium hat einen festen Monatspreis (Entscheidung 2026-12-06) und ist damit wie Basic und Pro
-- über Stripe buchbar. Anbindungen an eigene Software bleiben ein individuelles Angebot (Kontaktformular).
update public.plans
set price_cents = 14900,
    description = 'Alles aus Pro plus Angebote, Rechnungen und bevorzugter Support'
where id = 'premium';
