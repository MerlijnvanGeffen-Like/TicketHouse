-- Track when ticket QR emails were delivered (run in Supabase SQL editor)
alter table public.orders
  add column if not exists tickets_email_sent_at timestamptz;
