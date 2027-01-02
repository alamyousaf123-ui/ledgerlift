-- LedgerLift usage entitlements and atomic server-side quota consumption.
-- Apply to the LedgerLift Supabase project only after review.
create table if not exists public.ledgerlift_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free','pro','business')),
  subscription_status text not null default 'inactive',
  current_period_start timestamptz,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.ledgerlift_usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id text not null,
  plan text not null check (plan in ('free','pro','business')),
  usage_day date not null default (now() at time zone 'UTC')::date,
  created_at timestamptz not null default now(),
  unique (user_id, request_id)
);

create index if not exists ledgerlift_usage_user_day_idx
  on public.ledgerlift_usage_events (user_id, usage_day);

alter table public.ledgerlift_entitlements enable row level security;
alter table public.ledgerlift_usage_events enable row level security;

drop policy if exists "Users can read own LedgerLift entitlement" on public.ledgerlift_entitlements;
create policy "Users can read own LedgerLift entitlement"
  on public.ledgerlift_entitlements for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can read own LedgerLift usage" on public.ledgerlift_usage_events;
create policy "Users can read own LedgerLift usage"
  on public.ledgerlift_usage_events for select to authenticated
  using (auth.uid() = user_id);

revoke all on public.ledgerlift_entitlements from anon, authenticated;
grant select on public.ledgerlift_entitlements to authenticated;
revoke all on public.ledgerlift_usage_events from anon, authenticated;
grant select on public.ledgerlift_usage_events to authenticated;
revoke all on sequence public.ledgerlift_usage_events_id_seq from anon, authenticated;

create or replace function public.consume_ledgerlift_allowance(
  p_user_id uuid,
  p_request_id text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text := 'free';
  v_status text := 'inactive';
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_count integer := 0;
  v_limit integer := 2;
  v_today date := (now() at time zone 'UTC')::date;
  v_existing public.ledgerlift_usage_events%rowtype;
begin
  if p_user_id is null or p_request_id is null
     or length(p_request_id) < 8 or length(p_request_id) > 100 then
    raise exception 'Invalid usage request';
  end if;

  -- Serialize quota checks per account so concurrent requests cannot overspend.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  select * into v_existing
  from public.ledgerlift_usage_events
  where user_id = p_user_id and request_id = p_request_id;

  if found then
    return jsonb_build_object('success', true, 'already_processed', true,
      'plan', v_existing.plan);
  end if;

  select plan, subscription_status, current_period_start, current_period_end
    into v_plan, v_status, v_period_start, v_period_end
  from public.ledgerlift_entitlements
  where user_id = p_user_id;

  if v_plan is null then v_plan := 'free'; end if;
  if v_plan <> 'free' and (v_status not in ('active','trialing')
      or v_period_start is null or v_period_end is null
      or now() < v_period_start or now() >= v_period_end) then
    v_plan := 'free';
  end if;

  if v_plan = 'pro' then v_limit := 200;
  elsif v_plan = 'business' then v_limit := 500;
  else v_limit := 2;
  end if;

  if v_plan = 'free' then
    select count(*) into v_count from public.ledgerlift_usage_events
      where user_id = p_user_id and usage_day = v_today;
  else
    select count(*) into v_count from public.ledgerlift_usage_events
      where user_id = p_user_id
        and created_at >= v_period_start and created_at < v_period_end;
  end if;

  if v_count >= v_limit then
    return jsonb_build_object('success', false, 'plan', v_plan,
      'used', v_count, 'limit', v_limit);
  end if;

  insert into public.ledgerlift_usage_events(user_id, request_id, plan, usage_day)
    values (p_user_id, p_request_id, v_plan, v_today)
    on conflict (user_id, request_id) do nothing;

  return jsonb_build_object('success', true, 'already_processed', false,
    'plan', v_plan, 'used', v_count + 1, 'limit', v_limit);
end;
$$;

revoke all on function public.consume_ledgerlift_allowance(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_ledgerlift_allowance(uuid, text) to service_role;
