-- Bunq payment automation extras
-- Run after the main schema.sql

alter table public.orders
  add column if not exists bunq_payment_id text unique;

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_matches (
  id uuid primary key default gen_random_uuid(),
  bunq_payment_id text not null unique,
  order_id uuid not null references public.orders (id) on delete cascade,
  match_type text not null check (match_type in ('reference', 'name', 'amount')),
  payer_name text,
  amount_cents integer not null,
  created_at timestamptz not null default now()
);

-- If payment_matches already existed with the old check, widen it:
alter table public.payment_matches drop constraint if exists payment_matches_match_type_check;
alter table public.payment_matches
  add constraint payment_matches_match_type_check
  check (match_type in ('reference', 'name', 'amount'));

create index if not exists payment_matches_order_id_idx
  on public.payment_matches (order_id);

alter table public.app_settings enable row level security;
alter table public.payment_matches enable row level security;

drop policy if exists "Service role full access app_settings" on public.app_settings;
create policy "Service role full access app_settings"
  on public.app_settings
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

drop policy if exists "Service role full access payment_matches" on public.payment_matches;
create policy "Service role full access payment_matches"
  on public.payment_matches
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');
