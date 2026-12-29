-- Single-use expiring invite codes for invite-only gym onboarding
create table if not exists public.gym_invites (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  code text not null unique,
  label text,
  role public.gym_role not null default 'member',
  expires_at timestamptz not null,
  created_by uuid references auth.users(id) on delete set null,
  redeemed_by uuid references auth.users(id) on delete set null,
  redeemed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_gym_invites_gym_created
  on public.gym_invites (gym_id, created_at desc);

alter table public.gym_invites enable row level security;
