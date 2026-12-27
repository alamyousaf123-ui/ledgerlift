-- LedgerLift: idempotent Stripe credit fulfilment.
-- This preserves the existing stripe_event_id column/unique constraint
-- while also writing the same Stripe event ID to idempotency_key so
-- conversion debits and payment credits share the app's idempotency scheme.

create unique index if not exists credit_transactions_idempotency_key_uidx
  on public.credit_transactions (idempotency_key)
  where idempotency_key is not null;

create or replace function public.fulfill_stripe_credit(
  p_user_id uuid,
  p_credits integer,
  p_event_id text,
  p_transaction_type text default 'stripe_payment'
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null
     or p_credits is null
     or p_credits not in (1, 10, 30)
     or p_event_id is null
     or length(trim(p_event_id)) < 8
     or length(trim(p_event_id)) > 255
     or p_transaction_type is distinct from 'stripe_payment' then
    raise exception 'Invalid Stripe credit fulfilment request';
  end if;

  insert into public.credit_balances (user_id, balance, updated_at)
  values (p_user_id, 0, now())
  on conflict (user_id) do nothing;

  perform 1
    from public.credit_balances
   where user_id = p_user_id
   for update;

  -- Recognise both historical and current Stripe event records.
  if exists (
    select 1
      from public.credit_transactions
     where stripe_event_id = p_event_id
        or idempotency_key = p_event_id
  ) then
    return false;
  end if;

  insert into public.credit_transactions (
    user_id, credits_change, transaction_type, stripe_event_id, idempotency_key
  )
  values (
    p_user_id, p_credits, p_transaction_type, p_event_id, p_event_id
  );

  update public.credit_balances
     set balance = balance + p_credits,
         updated_at = now()
   where user_id = p_user_id;

  return true;
end;
$$;

revoke all on function public.fulfill_stripe_credit(uuid, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.fulfill_stripe_credit(uuid, integer, text, text)
  to service_role;
