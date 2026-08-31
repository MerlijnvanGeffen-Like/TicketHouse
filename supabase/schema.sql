-- House party ticketing schema
-- Run this in the Supabase SQL editor.

create extension if not exists "pgcrypto";

create type public.order_status as enum ('pending', 'paid', 'cancelled');

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  quantity integer not null check (quantity >= 1 and quantity <= 2),
  amount_cents integer not null check (amount_cents > 0),
  order_reference text not null unique,
  manage_token_hash text not null unique,
  status public.order_status not null default 'pending',
  tikkie_link_index integer,
  tickets_email_sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  ticket_number integer not null check (ticket_number >= 1),
  -- Plain token is embedded in the QR image for display; hash is used for lookup.
  qr_token text not null unique,
  qr_token_hash text not null unique,
  checked_in boolean not null default false,
  checked_in_at timestamptz,
  created_at timestamptz not null default now(),
  unique (order_id, ticket_number)
);

create index orders_status_idx on public.orders (status);
create index orders_created_at_idx on public.orders (created_at desc);
create index tickets_order_id_idx on public.tickets (order_id);
create index tickets_qr_token_hash_idx on public.tickets (qr_token_hash);

-- Active tickets = paid + pending younger than 15 minutes
create or replace function public.active_ticket_count()
returns integer
language sql
stable
as $$
  select coalesce(sum(quantity), 0)::integer
  from public.orders
  where status = 'paid'
     or (
       status = 'pending'
       and created_at >= now() - interval '15 minutes'
     );
$$;

-- Expire stale holds before capacity check
create or replace function public.reserve_order(
  p_name text,
  p_email text,
  p_quantity integer,
  p_amount_cents integer,
  p_order_reference text,
  p_manage_token_hash text,
  p_capacity integer default 120
)
returns public.orders
language plpgsql
as $$
declare
  v_active integer;
  v_order public.orders;
begin
  if p_quantity < 1 or p_quantity > 2 then
    raise exception 'INVALID_QUANTITY';
  end if;

  lock table public.orders in exclusive mode;

  update public.orders
  set status = 'cancelled'
  where status = 'pending'
    and created_at < now() - interval '15 minutes';

  select public.active_ticket_count() into v_active;

  if v_active + p_quantity > p_capacity then
    raise exception 'SOLD_OUT';
  end if;

  insert into public.orders (
    name,
    email,
    quantity,
    amount_cents,
    order_reference,
    manage_token_hash,
    status
  ) values (
    p_name,
    p_email,
    p_quantity,
    p_amount_cents,
    p_order_reference,
    p_manage_token_hash,
    'pending'
  )
  returning * into v_order;

  return v_order;
end;
$$;

alter table public.orders enable row level security;
alter table public.tickets enable row level security;

-- No direct client access; the Next.js server uses the service role key.
-- Organiser auth is handled via Supabase Auth in the app.

create policy "Service role full access orders"
  on public.orders
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

create policy "Service role full access tickets"
  on public.tickets
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');
