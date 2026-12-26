-- LedgerLift: safely deduct one credit for each conversion download.
-- Run this file in the Supabase SQL Editor before testing the new API.

alter table public.credit_transactions
  add column if not exists idempotency_key text;

create unique index if not exists credit_transactions_idempotency_key_uidx
  on public.credit_transactions (idempotency_key)
  where idempotency_key is not null;

create or replace function public.consume_conversion_credit(
  p_user_id uuid,
  p_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_balance integer;
begin
  if p_user_id is null
     or p_request_id is null
     or length(trim(p_request_id)) < 8
     or length(trim(p_request_id)) > 100 then
    raise exception 'Invalid conversion credit request';
  end if;

  select balance
    into current_balance
    from public.credit_balances
   where user_id = p_user_id
   for update;

  if not found then
    return jsonb_build_object('success', false, 'balance', 0);
  end if;

  if exists (
    select 1
      from public.credit_transactions
     where idempotency_key = p_request_id
       and user_id = p_user_id
  ) then
    return jsonb_build_object(
      'success', true,
      'already_processed', true,
      'balance', current_balance
    );
  end if;

  if current_balance < 1 then
    return jsonb_build_object('success', false, 'balance', current_balance);
  end if;

  insert into public.credit_transactions (
    user_id, credits_change, transaction_type, idempotency_key
  )
  values (p_user_id, -1, 'conversion', p_request_id);

  update public.credit_balances
     set balance = balance - 1, updated_at = now()
   where user_id = p_user_id
  returning balance into current_balance;

  return jsonb_build_object('success', true, 'balance', current_balance);
end;
$$;

revoke all on function public.consume_conversion_credit(uuid, text)
  from public, anon, authenticated;

grant execute on function public.consume_conversion_credit(uuid, text)
  to service_role;
