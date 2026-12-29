-- Opt-in Gym Buddy connections & 1-on-1 text chat (R.A. 10173 privacy-minimized)
-- Exposes zero phone numbers, emails, or payment standing.

create table if not exists public.buddy_connections (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  requester_membership_id uuid not null references public.gym_memberships(id) on delete cascade,
  addressee_membership_id uuid not null references public.gym_memberships(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'blocked')),
  blocked_by_membership_id uuid references public.gym_memberships(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_membership_id <> addressee_membership_id)
);

-- Ensure only one connection row exists between any two members regardless of direction
create unique index if not exists idx_buddy_connections_pair
  on public.buddy_connections (
    gym_id,
    least(requester_membership_id, addressee_membership_id),
    greatest(requester_membership_id, addressee_membership_id)
  );

create index if not exists idx_buddy_connections_requester
  on public.buddy_connections (requester_membership_id, status);

create index if not exists idx_buddy_connections_addressee
  on public.buddy_connections (addressee_membership_id, status);

create table if not exists public.buddy_messages (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  connection_id uuid not null references public.buddy_connections(id) on delete cascade,
  sender_membership_id uuid not null references public.gym_memberships(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_buddy_messages_connection_created
  on public.buddy_messages (connection_id, created_at asc);

alter table public.buddy_connections enable row level security;
alter table public.buddy_messages enable row level security;

-- Read-only RLS policy so Supabase Realtime streams messages ONLY to accepted thread participants
drop policy if exists "buddy_messages_select_participants" on public.buddy_messages;
create policy "buddy_messages_select_participants"
  on public.buddy_messages
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.buddy_connections bc
      join public.gym_memberships gm
        on gm.id in (bc.requester_membership_id, bc.addressee_membership_id)
      where bc.id = buddy_messages.connection_id
        and bc.status = 'accepted'
        and gm.user_id = auth.uid()
        and gm.status = 'active'
    )
  );

-- Enable Realtime broadcasts on buddy_messages (safe if already added)
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'buddy_messages'
  ) then
    alter publication supabase_realtime add table public.buddy_messages;
  end if;
end $$;
