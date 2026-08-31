-- 15-minute reservation hold
-- Run in Supabase SQL editor (safe to re-run).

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

create or replace function public.reserve_order(
  p_name text,
  p_email text,
  p_quantity integer,
  p_amount_cents integer,
  p_order_reference text,
  p_manage_token_hash text,
  p_capacity integer default 100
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

-- Optional: cancel already-stale pending holds now
update public.orders
set status = 'cancelled'
where status = 'pending'
  and created_at < now() - interval '15 minutes';
