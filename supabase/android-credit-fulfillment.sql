-- LedgerLift Android-only Google Play credits.
-- Website Stripe credits remain in public.credit_balances / public.credit_transactions.
-- This file documents the Android-only database objects deployed for the mobile branch.

create table if not exists public.android_credit_balances (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.android_credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  credits_change integer not null,
  transaction_type text not null check (transaction_type in ('google_play_payment', 'conversion')),
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);

alter table public.android_credit_balances enable row level security;
alter table public.android_credit_transactions enable row level security;

grant select on public.android_credit_balances to authenticated;

drop policy if exists "Users can view their own Android credit balance" on public.android_credit_balances;
create policy "Users can view their own Android credit balance"
  on public.android_credit_balances
  for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.android_credit_transactions from anon, authenticated;

-- See the database project for the deployed security-definer functions:
-- public.fulfill_google_play_credit(uuid, integer, text)
-- public.consume_android_conversion_credit(uuid, text)
-- Both functions are executable by service_role only.
