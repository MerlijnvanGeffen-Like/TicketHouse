-- Pin each order to a Tikkie rotation slot (0 = first URL, 1 = second, …).
-- Run once in the Supabase SQL editor.

alter table public.orders
  add column if not exists tikkie_link_index integer;

comment on column public.orders.tikkie_link_index is
  'Index into TIKKIE_10_URL / TIKKIE_10_URL_2 / … pool; each link used max ~25 times';
