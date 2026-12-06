-- HandwerkAI – Chatwidget: freiwillige Einwilligung in Bewertungsanfragen per E-Mail im Kontaktformular.
-- Ersetzt widget_save_contact um den Parameter p_feedback_consent. Rechte wie alle widget_*-Funktionen:
-- nur service_role, SECURITY INVOKER.

drop function public.widget_save_contact(text, uuid, text, text, text, text, text, text, text);

create or replace function public.widget_save_contact(
  p_public_id text, p_conversation_id uuid, p_token_hash text,
  p_name text, p_phone text, p_email text, p_concern text, p_city text, p_status text default 'new',
  p_feedback_consent boolean default false
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_conv public.conversations := private.widget_conversation(p_public_id, p_conversation_id, p_token_hash, true);
  v_bid uuid := v_conv.business_id;
  v_customer uuid;
  v_lead uuid;
begin
  if p_status not in ('new', 'callback_required') then
    raise exception 'widget_invalid_status' using errcode = '22023';
  end if;
  if nullif(p_email, '') is not null then
    select id into v_customer from public.customers
    where business_id = v_bid and lower(email) = lower(p_email) order by created_at limit 1;
  end if;
  if v_customer is null and nullif(p_phone, '') is not null then
    select id into v_customer from public.customers
    where business_id = v_bid and phone = p_phone order by created_at limit 1;
  end if;
  if v_customer is null then
    insert into public.customers (business_id, name, phone, email, city, source)
    values (v_bid, p_name, nullif(p_phone, ''), nullif(p_email, ''), nullif(p_city, ''), 'widget')
    returning id into v_customer;
  end if;

  -- Freiwillige Einwilligung in Bewertungsanfragen per E-Mail (BGH VI ZR 225/17). Nur mit E-Mail-Adresse,
  -- eine bestehende Einwilligung wird nicht überschrieben, ein Nein entfernt keine frühere Einwilligung.
  -- Nur wenn die gespeicherte Adresse des Kunden die eingegebene ist: Wird der Kunde über die Telefonnummer
  -- gefunden und hat eine andere Adresse, gilt die Einwilligung nicht für diese andere Adresse.
  if p_feedback_consent and nullif(p_email, '') is not null then
    update public.customers
    set feedback_consent_at = now(), feedback_consent_source = 'widget'
    where id = v_customer and business_id = v_bid and feedback_consent_at is null
      and lower(email) = lower(p_email);
  end if;

  update public.conversations set customer_id = v_customer where id = v_conv.id and business_id = v_bid;

  select id into v_lead from public.leads where business_id = v_bid and conversation_id = v_conv.id limit 1;
  if v_lead is not null then
    update public.leads
    set customer_name = p_name, phone = nullif(p_phone, ''), email = nullif(p_email, ''), concern = p_concern, customer_id = v_customer
    where id = v_lead and business_id = v_bid;
    return jsonb_build_object('lead_id', v_lead, 'created', false);
  end if;

  insert into public.leads (business_id, customer_id, conversation_id, customer_name, phone, email, concern, source, status)
  values (v_bid, v_customer, v_conv.id, p_name, nullif(p_phone, ''), nullif(p_email, ''), p_concern, 'widget', p_status)
  returning id into v_lead;
  insert into public.notifications (business_id, type, title, body, link)
  values (v_bid, 'new_lead', left('Neue Anfrage von ' || p_name, 200), left(p_concern, 300), '/dashboard/anfragen/' || v_lead);
  return jsonb_build_object('lead_id', v_lead, 'created', true);
end;
$$;

revoke all on function public.widget_save_contact(text, uuid, text, text, text, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.widget_save_contact(text, uuid, text, text, text, text, text, text, text, boolean) to service_role;
