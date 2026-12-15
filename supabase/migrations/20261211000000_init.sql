-- SnapSplit initial schema (PRD §6.3)
-- All amounts are integer rupiah (bigint). Percentages stored as numeric rate (basis points handled in app).
-- Run with: supabase db push  (or paste into SQL Editor)

create extension if not exists pgcrypto;

-- updated_at helper
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============ split_sessions ============
create table if not exists public.split_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  title text not null default '',
  status text not null default 'draft'
    check (status in ('draft','active','completed','expired')),
  payer_participant_id uuid,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_split_sessions_owner on public.split_sessions(owner_id);
drop trigger if exists trg_split_sessions_updated on public.split_sessions;
create trigger trg_split_sessions_updated before update on public.split_sessions
  for each row execute function public.set_updated_at();

-- ============ receipts ============
create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.split_sessions(id) on delete cascade,
  merchant_name text,
  subtotal bigint not null default 0,
  discount_total bigint not null default 0,
  service_total bigint not null default 0,
  tax_total bigint not null default 0,
  rounding_total bigint not null default 0,
  other_total bigint not null default 0,
  grand_total bigint not null default 0,
  printed_total bigint,
  price_includes_tax boolean not null default false,
  currency text not null default 'IDR',
  created_at timestamptz not null default now()
);
create index if not exists idx_receipts_session on public.receipts(session_id);

-- ============ receipt_items ============
create table if not exists public.receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.receipts(id) on delete cascade,
  name text not null,
  quantity integer not null default 1 check (quantity > 0),
  unit_price bigint not null default 0,
  total_price bigint not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_receipt_items_receipt on public.receipt_items(receipt_id);

-- ============ participants ============
create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.split_sessions(id) on delete cascade,
  name text not null,
  is_host boolean not null default false,
  sort_order integer not null default 0,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_participants_session on public.participants(session_id);
create unique index if not exists uq_participants_session_name
  on public.participants(session_id, lower(name));

-- FK payer -> participants (participants table now exists)
alter table public.split_sessions
  add constraint fk_split_sessions_payer
  foreign key (payer_participant_id) references public.participants(id) on delete set null;

-- ============ item_assignments ============
create table if not exists public.item_assignments (
  id uuid primary key default gen_random_uuid(),
  receipt_item_id uuid not null references public.receipt_items(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  share_units integer not null default 1 check (share_units > 0),
  unique (receipt_item_id, participant_id)
);
create index if not exists idx_item_assignments_item on public.item_assignments(receipt_item_id);
create index if not exists idx_item_assignments_participant on public.item_assignments(participant_id);

-- ============ bill_adjustments ============
create table if not exists public.bill_adjustments (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.receipts(id) on delete cascade,
  type text not null check (type in ('tax','service','discount','rounding','other')),
  calculation_type text not null check (calculation_type in ('percentage','fixed')),
  allocation_method text not null default 'proportional'
    check (allocation_method in ('proportional','equal','manual')),
  rate numeric,
  amount bigint not null default 0,
  basis_amount bigint,
  created_at timestamptz not null default now()
);
create index if not exists idx_bill_adjustments_receipt on public.bill_adjustments(receipt_id);

-- ============ adjustment_allocations (manual, P1) ============
create table if not exists public.adjustment_allocations (
  adjustment_id uuid not null references public.bill_adjustments(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  amount bigint not null default 0,
  primary key (adjustment_id, participant_id)
);

-- ============ payment_methods ============
create table if not exists public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.split_sessions(id) on delete cascade,
  type text not null check (type in ('bank','ewallet','qris')),
  provider text,
  account_name text,
  account_value text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_payment_methods_session on public.payment_methods(session_id);

-- ============ session_shares ============
create table if not exists public.session_shares (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.split_sessions(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_session_shares_session on public.session_shares(session_id);
create index if not exists idx_session_shares_token on public.session_shares(token_hash);

-- ============ Row Level Security ============
-- Host access is scoped by owner_id = auth.uid() (Anonymous Auth).
-- Guests have NO direct table access; they only go through Edge Functions (service_role).
alter table public.split_sessions enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_items enable row level security;
alter table public.participants enable row level security;
alter table public.item_assignments enable row level security;
alter table public.bill_adjustments enable row level security;
alter table public.adjustment_allocations enable row level security;
alter table public.payment_methods enable row level security;
alter table public.session_shares enable row level security;

create policy "owner full access sessions" on public.split_sessions
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "owner full access receipts" on public.receipts
  for all using (exists (select 1 from public.split_sessions s where s.id = receipts.session_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.split_sessions s where s.id = receipts.session_id and s.owner_id = auth.uid()));

create policy "owner full access items" on public.receipt_items
  for all using (exists (
    select 1 from public.receipts r join public.split_sessions s on s.id = r.session_id
    where r.id = receipt_items.receipt_id and s.owner_id = auth.uid()))
  with check (exists (
    select 1 from public.receipts r join public.split_sessions s on s.id = r.session_id
    where r.id = receipt_items.receipt_id and s.owner_id = auth.uid()));

create policy "owner full access participants" on public.participants
  for all using (exists (select 1 from public.split_sessions s where s.id = participants.session_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.split_sessions s where s.id = participants.session_id and s.owner_id = auth.uid()));

create policy "owner full access assignments" on public.item_assignments
  for all using (exists (
    select 1 from public.receipt_items i
    join public.receipts r on r.id = i.receipt_id
    join public.split_sessions s on s.id = r.session_id
    where i.id = item_assignments.receipt_item_id and s.owner_id = auth.uid()))
  with check (exists (
    select 1 from public.receipt_items i
    join public.receipts r on r.id = i.receipt_id
    join public.split_sessions s on s.id = r.session_id
    where i.id = item_assignments.receipt_item_id and s.owner_id = auth.uid()));

create policy "owner full access adjustments" on public.bill_adjustments
  for all using (exists (
    select 1 from public.receipts r join public.split_sessions s on s.id = r.session_id
    where r.id = bill_adjustments.receipt_id and s.owner_id = auth.uid()))
  with check (exists (
    select 1 from public.receipts r join public.split_sessions s on s.id = r.session_id
    where r.id = bill_adjustments.receipt_id and s.owner_id = auth.uid()));

create policy "owner full access allocs" on public.adjustment_allocations
  for all using (exists (
    select 1 from public.bill_adjustments a
    join public.receipts r on r.id = a.receipt_id
    join public.split_sessions s on s.id = r.session_id
    where a.id = adjustment_allocations.adjustment_id and s.owner_id = auth.uid()))
  with check (exists (
    select 1 from public.bill_adjustments a
    join public.receipts r on r.id = a.receipt_id
    join public.split_sessions s on s.id = r.session_id
    where a.id = adjustment_allocations.adjustment_id and s.owner_id = auth.uid()));

create policy "owner full access payment" on public.payment_methods
  for all using (exists (select 1 from public.split_sessions s where s.id = payment_methods.session_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.split_sessions s where s.id = payment_methods.session_id and s.owner_id = auth.uid()));

create policy "owner full access shares" on public.session_shares
  for all using (exists (select 1 from public.split_sessions s where s.id = session_shares.session_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.split_sessions s where s.id = session_shares.session_id and s.owner_id = auth.uid()));

-- ============ Retention cleanup ============
-- Requires pg_cron (enable in Supabase dashboard: Database > Extensions > pg_cron).
-- Deletes sessions whose share expired/revoked > 7 days ago, and never-shared drafts untouched > 30 days.
create or replace function public.cleanup_expired_sessions()
returns void language plpgsql security definer as $$
begin
  delete from public.split_sessions s
  where
    exists (
      select 1 from public.session_shares sh
      where sh.session_id = s.id
        and (sh.revoked_at is not null and sh.revoked_at < now() - interval '7 days'
             or sh.expires_at < now() - interval '7 days')
    )
    or (
      not exists (select 1 from public.session_shares sh where sh.session_id = s.id)
      and s.updated_at < now() - interval '30 days'
    );
end;
$$;

-- Jadwalkan hanya bila pg_cron sudah aktif (Database > Extensions > pg_cron).
-- Bila belum aktif, blok ini dilewati tanpa error; jalankan schedule-nya belakangan.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'cron') then
    perform cron.schedule('cleanup-expired-sessions', '0 3 * * *', $$ select public.cleanup_expired_sessions(); $$);
  else
    raise notice 'pg_cron belum aktif — jadwal cleanup dilewati. Aktifkan di Database > Extensions, lalu jalankan: select cron.schedule(''cleanup-expired-sessions'', ''0 3 * * *'', ''select public.cleanup_expired_sessions();'');';
  end if;
end;
$$;
