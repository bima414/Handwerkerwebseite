-- Rechnungen: Betreff und Hinweistext (analog Angeboten)
alter table public.invoices
  add column title text not null default '' check (char_length(title) <= 200),
  add column notes text not null default '' check (char_length(notes) <= 10000);
