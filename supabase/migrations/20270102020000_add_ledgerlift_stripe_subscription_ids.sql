alter table public.ledgerlift_entitlements
  add column if not exists stripe_customer_id text unique,
  add column if not exists stripe_subscription_id text unique;

create index if not exists ledgerlift_entitlements_subscription_idx
  on public.ledgerlift_entitlements (stripe_subscription_id);

create index if not exists ledgerlift_entitlements_customer_idx
  on public.ledgerlift_entitlements (stripe_customer_id);
