-- =============================================================================
-- FloorCheck Initial Schema Migration (0001_init_floorcheck.sql)
-- Timezone rule: all standing & overdue calculations run strictly in Asia/Manila
-- Privacy rule: R.A. 10173 minimization; zero client policies on gym_qr_secrets
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Enums
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.gym_role as enum ('owner', 'staff', 'member');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.membership_status as enum ('active', 'frozen', 'archived');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.checkin_source as enum ('qr_scan', 'staff_manual', 'offline_sync');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_method as enum ('cash', 'gcash', 'maya', 'bank');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_verification as enum ('pending_verification', 'verified', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.floor_standing as enum ('paid', 'grace', 'pending_verification', 'overdue');
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------

-- 2.1 gyms
create table if not exists public.gyms (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  address text not null default '',
  grace_days integer not null default 3 check (grace_days between 0 and 14),
  floor_expiry_minutes integer not null default 150 check (floor_expiry_minutes between 30 and 480),
  default_monthly_php numeric(10, 2) not null default 600.00 check (default_monthly_php > 0),
  gcash_account_name text,
  gcash_number text,
  gcash_qr_path text,
  optional_lat double precision,
  optional_lng double precision,
  optional_max_meters integer check (optional_max_meters is null or (optional_max_meters between 50 and 1000)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2.2 gym_qr_secrets (server secret key ONLY — zero client RLS policies)
create table if not exists public.gym_qr_secrets (
  gym_id uuid primary key references public.gyms(id) on delete cascade,
  hmac_secret text not null default encode(gen_random_bytes(32), 'hex'),
  rotated_at timestamptz not null default now()
);

-- 2.3 profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  nickname text,
  phone text,
  avatar_path text,
  device_id_hash text,
  device_bound_at timestamptz,
  privacy_accepted_at timestamptz,
  privacy_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Prevent client roles from overwriting device binding columns directly
revoke update (device_id_hash, device_bound_at) on public.profiles from authenticated, anon;

-- 2.4 gym_memberships
create table if not exists public.gym_memberships (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.gym_role not null default 'member',
  status public.membership_status not null default 'active',
  member_code text not null,
  plan_name text not null default 'Monthly Unli',
  monthly_amount_php numeric(10, 2) not null default 600.00 check (monthly_amount_php >= 0),
  paid_through_date date,
  device_reset_requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (gym_id, user_id),
  unique (gym_id, member_code)
);

-- 2.5 floor_checkins
create table if not exists public.floor_checkins (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  membership_id uuid not null references public.gym_memberships(id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  captured_at timestamptz not null default now(),
  expires_at timestamptz not null,
  checked_out_at timestamptz,
  extended_once boolean not null default false,
  source public.checkin_source not null default 'qr_scan',
  checked_in_by uuid references public.profiles(id) on delete set null,
  device_id_hash text,
  standing_snapshot public.floor_standing not null default 'overdue',
  overdue_days_snapshot integer not null default 0,
  client_event_id uuid not null unique
);

create index if not exists idx_floor_checkins_active
  on public.floor_checkins (gym_id, expires_at)
  where checked_out_at is null;

create index if not exists idx_floor_checkins_membership
  on public.floor_checkins (membership_id, checked_in_at desc);

-- 2.6 payment_records (append-only money trail)
create table if not exists public.payment_records (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  membership_id uuid not null references public.gym_memberships(id) on delete cascade,
  amount_php numeric(10, 2) not null check (amount_php > 0),
  months_covered integer not null default 1 check (months_covered between 1 and 24),
  method public.payment_method not null,
  raw_ref text,
  normalized_ref text,
  proof_path text,
  verification_status public.payment_verification not null default 'pending_verification',
  notes text,
  logged_by uuid references public.profiles(id) on delete set null,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  constraint chk_non_cash_requires_ref check (method = 'cash' or normalized_ref is not null)
);

create unique index if not exists uq_gym_payment_ref
  on public.payment_records (gym_id, normalized_ref)
  where normalized_ref is not null and verification_status <> 'rejected';

create index if not exists idx_payment_records_gym_status
  on public.payment_records (gym_id, verification_status, created_at desc);

-- 2.7 payment_pings (max 1 ping per active visit)
create table if not exists public.payment_pings (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  membership_id uuid not null references public.gym_memberships(id) on delete cascade,
  checkin_id uuid not null references public.floor_checkins(id) on delete cascade,
  sent_by uuid references public.profiles(id) on delete set null,
  channel text not null check (channel in ('web_push', 'in_app')),
  message text not null,
  delivery_status text not null default 'sent',
  sent_at timestamptz not null default now(),
  constraint uq_one_ping_per_visit unique (checkin_id)
);

-- 2.8 push_subscriptions
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

-- 2.9 audit_logs (owner read-only, append-only)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_gym_created
  on public.audit_logs (gym_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 3. Helper Functions & Triggers
-- -----------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, nickname)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, 'Member'), '@', 1)),
    coalesce(new.raw_user_meta_data ->> 'nickname', null)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Automatically provision a random HMAC secret whenever a gym is created
create or replace function public.handle_new_gym_secret()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.gym_qr_secrets (gym_id)
  values (new.id)
  on conflict (gym_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_gym_created_secret on public.gyms;
create trigger on_gym_created_secret
  after insert on public.gyms
  for each row execute function public.handle_new_gym_secret();

-- Role helper (SECURITY DEFINER avoids RLS recursion)
create or replace function public.has_gym_role(p_gym_id uuid, p_roles public.gym_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.gym_memberships gm
    where gm.gym_id = p_gym_id
      and gm.user_id = auth.uid()
      and gm.status = 'active'
      and gm.role = any(p_roles)
  );
$$;

-- Live floor RPC (Asia/Manila timezone, strict sorting)
create or replace function public.get_live_floor(p_gym_id uuid)
returns table (
  checkin_id uuid,
  membership_id uuid,
  user_id uuid,
  member_code text,
  full_name text,
  nickname text,
  avatar_path text,
  plan_name text,
  monthly_amount_php numeric,
  paid_through_date date,
  checked_in_at timestamptz,
  expires_at timestamptz,
  extended_once boolean,
  source public.checkin_source,
  standing public.floor_standing,
  days_past_due integer,
  has_pending_payment boolean,
  ping_sent_this_visit boolean,
  ping_sent_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Manila')::date;
  v_grace_days integer;
begin
  if auth.uid() is not null and not public.has_gym_role(p_gym_id, array['owner'::public.gym_role, 'staff'::public.gym_role]) then
    raise exception 'FORBIDDEN: staff or owner role required';
  end if;

  select g.grace_days into v_grace_days from public.gyms g where g.id = p_gym_id;
  v_grace_days := coalesce(v_grace_days, 3);

  return query
  with active_rows as (
    select
      fc.id as checkin_id,
      gm.id as membership_id,
      gm.user_id,
      gm.member_code,
      p.full_name,
      p.nickname,
      p.avatar_path,
      gm.plan_name,
      gm.monthly_amount_php,
      gm.paid_through_date,
      fc.checked_in_at,
      fc.expires_at,
      fc.extended_once,
      fc.source,
      case
        when gm.paid_through_date is null then 999
        when gm.paid_through_date >= v_today then 0
        else (v_today - gm.paid_through_date)
      end as calc_days_past_due,
      exists (
        select 1 from public.payment_records pr
        where pr.membership_id = gm.id
          and pr.verification_status = 'pending_verification'
      ) as has_pending,
      pp.sent_at as ping_sent_at
    from public.floor_checkins fc
    join public.gym_memberships gm on gm.id = fc.membership_id
    join public.profiles p on p.id = gm.user_id
    left join public.payment_pings pp on pp.checkin_id = fc.id
    where fc.gym_id = p_gym_id
      and fc.checked_out_at is null
      and fc.expires_at > now()
  ),
  scored as (
    select
      ar.*,
      case
        when ar.has_pending then 'pending_verification'::public.floor_standing
        when ar.calc_days_past_due = 0 then 'paid'::public.floor_standing
        when ar.calc_days_past_due <= v_grace_days then 'grace'::public.floor_standing
        else 'overdue'::public.floor_standing
      end as calc_standing
    from active_rows ar
  )
  select
    s.checkin_id,
    s.membership_id,
    s.user_id,
    s.member_code,
    s.full_name,
    s.nickname,
    s.avatar_path,
    s.plan_name,
    s.monthly_amount_php,
    s.paid_through_date,
    s.checked_in_at,
    s.expires_at,
    s.extended_once,
    s.source,
    s.calc_standing as standing,
    s.calc_days_past_due as days_past_due,
    s.has_pending as has_pending_payment,
    (s.ping_sent_at is not null) as ping_sent_this_visit,
    s.ping_sent_at
  from scored s
  order by
    case s.calc_standing
      when 'overdue' then 1
      when 'grace' then 2
      when 'pending_verification' then 3
      when 'paid' then 4
    end asc,
    s.calc_days_past_due desc,
    s.checked_in_at asc;
end;
$$;

-- Owner-only payment verification & membership extension RPC (server secret key only)
create or replace function public.verify_payment_and_extend(
  p_payment_id uuid,
  p_verifier_id uuid
)
returns table (
  payment_id uuid,
  membership_id uuid,
  new_paid_through_date date
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Manila')::date;
  v_payment public.payment_records%rowtype;
  v_member public.gym_memberships%rowtype;
  v_new_date date;
begin
  select * into v_payment
  from public.payment_records
  where id = p_payment_id
  for update;

  if not found then
    raise exception 'PAYMENT_NOT_FOUND';
  end if;

  if v_payment.verification_status <> 'pending_verification' then
    raise exception 'PAYMENT_ALREADY_PROCESSED';
  end if;

  select * into v_member
  from public.gym_memberships
  where id = v_payment.membership_id
  for update;

  if not found then
    raise exception 'MEMBERSHIP_NOT_FOUND';
  end if;

  v_new_date := (
    greatest(coalesce(v_member.paid_through_date, v_today - 1), v_today - 1)
    + make_interval(months => v_payment.months_covered)
  )::date;

  update public.payment_records
  set verification_status = 'verified',
      verified_by = p_verifier_id,
      verified_at = now()
  where id = p_payment_id;

  update public.gym_memberships
  set paid_through_date = v_new_date,
      updated_at = now()
  where id = v_member.id;

  insert into public.audit_logs (gym_id, actor_id, action, target_type, target_id, metadata)
  values (
    v_payment.gym_id,
    p_verifier_id,
    'payment.verified',
    'payment_records',
    p_payment_id::text,
    jsonb_build_object(
      'membership_id', v_member.id,
      'amount_php', v_payment.amount_php,
      'months_covered', v_payment.months_covered,
      'method', v_payment.method,
      'previous_paid_through_date', v_member.paid_through_date,
      'new_paid_through_date', v_new_date
    )
  );

  return query select p_payment_id, v_member.id, v_new_date;
end;
$$;

revoke execute on function public.verify_payment_and_extend(uuid, uuid) from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Row Level Security (ALL 9 tables)
-- -----------------------------------------------------------------------------
alter table public.gyms enable row level security;
alter table public.gym_qr_secrets enable row level security; -- ZERO policies = server secret only
alter table public.profiles enable row level security;
alter table public.gym_memberships enable row level security;
alter table public.floor_checkins enable row level security;
alter table public.payment_records enable row level security;
alter table public.payment_pings enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.audit_logs enable row level security;

-- gyms
drop policy if exists gyms_read_member on public.gyms;
create policy gyms_read_member on public.gyms
  for select to authenticated
  using (public.has_gym_role(id, array['owner'::public.gym_role, 'staff'::public.gym_role, 'member'::public.gym_role]));

drop policy if exists gyms_update_owner on public.gyms;
create policy gyms_update_owner on public.gyms
  for update to authenticated
  using (public.has_gym_role(id, array['owner'::public.gym_role]))
  with check (public.has_gym_role(id, array['owner'::public.gym_role]));

-- profiles (self or staff/owner in same gym)
drop policy if exists profiles_read_self_or_staff on public.profiles;
create policy profiles_read_self_or_staff on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1
      from public.gym_memberships gm_target
      where gm_target.user_id = profiles.id
        and public.has_gym_role(gm_target.gym_id, array['owner'::public.gym_role, 'staff'::public.gym_role])
    )
  );

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- gym_memberships
drop policy if exists memberships_read_self_or_staff on public.gym_memberships;
create policy memberships_read_self_or_staff on public.gym_memberships
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_gym_role(gym_id, array['owner'::public.gym_role, 'staff'::public.gym_role])
  );

drop policy if exists memberships_owner_manage on public.gym_memberships;
create policy memberships_owner_manage on public.gym_memberships
  for all to authenticated
  using (public.has_gym_role(gym_id, array['owner'::public.gym_role]))
  with check (public.has_gym_role(gym_id, array['owner'::public.gym_role]));

-- floor_checkins
drop policy if exists checkins_read_self_or_staff on public.floor_checkins;
create policy checkins_read_self_or_staff on public.floor_checkins
  for select to authenticated
  using (
    public.has_gym_role(gym_id, array['owner'::public.gym_role, 'staff'::public.gym_role])
    or exists (
      select 1 from public.gym_memberships gm
      where gm.id = floor_checkins.membership_id and gm.user_id = auth.uid()
    )
  );

-- payment_records (append-only: NO client UPDATE or DELETE policies)
drop policy if exists payments_read_self_or_staff on public.payment_records;
create policy payments_read_self_or_staff on public.payment_records
  for select to authenticated
  using (
    public.has_gym_role(gym_id, array['owner'::public.gym_role, 'staff'::public.gym_role])
    or exists (
      select 1 from public.gym_memberships gm
      where gm.id = payment_records.membership_id and gm.user_id = auth.uid()
    )
  );

drop policy if exists payments_insert_member_or_staff on public.payment_records;
create policy payments_insert_member_or_staff on public.payment_records
  for insert to authenticated
  with check (
    public.has_gym_role(gym_id, array['owner'::public.gym_role, 'staff'::public.gym_role])
    or exists (
      select 1 from public.gym_memberships gm
      where gm.id = payment_records.membership_id
        and gm.user_id = auth.uid()
        and verification_status = 'pending_verification'
    )
  );

-- payment_pings
drop policy if exists pings_read_self_or_staff on public.payment_pings;
create policy pings_read_self_or_staff on public.payment_pings
  for select to authenticated
  using (
    public.has_gym_role(gym_id, array['owner'::public.gym_role, 'staff'::public.gym_role])
    or exists (
      select 1 from public.gym_memberships gm
      where gm.id = payment_pings.membership_id and gm.user_id = auth.uid()
    )
  );

-- push_subscriptions (strictly self-owned)
drop policy if exists push_subs_self on public.push_subscriptions;
create policy push_subs_self on public.push_subscriptions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- audit_logs (owner read-only; NO client INSERT/UPDATE/DELETE)
drop policy if exists audit_read_owner on public.audit_logs;
create policy audit_read_owner on public.audit_logs
  for select to authenticated
  using (public.has_gym_role(gym_id, array['owner'::public.gym_role]));

-- -----------------------------------------------------------------------------
-- 5. Private Storage Buckets
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values
  ('member-avatars', 'member-avatars', false),
  ('payment-proofs', 'payment-proofs', false),
  ('gym-assets', 'gym-assets', false)
on conflict (id) do nothing;
