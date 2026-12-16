-- CampusSwap Phase 5A: Report Listing, Block User, and Admin Moderation
-- Run this script in the Supabase SQL Editor. Do not run automatically from app code.

-- ============================================================================
-- 1. Admins table & is_admin() security definer helper
-- ============================================================================
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

-- Normal users can only check their own admin row; never read other admins or modify rows.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'admins'
      and policyname = 'Users can view own admin status'
  ) then
    create policy "Users can view own admin status"
      on public.admins for select
      to authenticated
      using (auth.uid() = user_id);
  end if;
end
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admins a
    where a.user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- ============================================================================
-- 2. Blocks table & cross-user block helper
-- ============================================================================
create table if not exists public.blocks (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint blocks_pair_unique unique (blocker_id, blocked_id),
  constraint blocks_no_self_block check (blocker_id <> blocked_id)
);

create index if not exists blocks_blocker_idx
  on public.blocks (blocker_id, blocked_id);

create index if not exists blocks_blocked_idx
  on public.blocks (blocked_id, blocker_id);

alter table public.blocks enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'blocks'
      and policyname = 'Users can view own blocks'
  ) then
    create policy "Users can view own blocks"
      on public.blocks for select
      to authenticated
      using (auth.uid() = blocker_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'blocks'
      and policyname = 'Users can create own blocks'
  ) then
    create policy "Users can create own blocks"
      on public.blocks for insert
      to authenticated
      with check (
        auth.uid() = blocker_id
        and blocker_id <> blocked_id
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'blocks'
      and policyname = 'Users can delete own blocks'
  ) then
    create policy "Users can delete own blocks"
      on public.blocks for delete
      to authenticated
      using (auth.uid() = blocker_id);
  end if;
end
$$;

-- Checks whether either user has blocked the other without exposing blocks rows to the blocked user.
create or replace function public.is_blocked_between(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when user_a is null or user_b is null then false
    else exists (
      select 1
      from public.blocks b
      where (b.blocker_id = user_a and b.blocked_id = user_b)
         or (b.blocker_id = user_b and b.blocked_id = user_a)
    )
  end;
$$;

revoke all on function public.is_blocked_between(uuid, uuid) from public;
grant execute on function public.is_blocked_between(uuid, uuid) to anon, authenticated, service_role;

-- Safe per-user RPC for ChatScreen to know whether the current user blocked or was blocked by the counterpart.
create or replace function public.get_pair_block_status(other_user_id uuid)
returns table (i_blocked boolean, blocked_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    exists (
      select 1 from public.blocks b
      where b.blocker_id = auth.uid() and b.blocked_id = other_user_id
    ) as i_blocked,
    exists (
      select 1 from public.blocks b
      where b.blocker_id = other_user_id and b.blocked_id = auth.uid()
    ) as blocked_me;
$$;

revoke all on function public.get_pair_block_status(uuid) from public;
grant execute on function public.get_pair_block_status(uuid) to authenticated, service_role;

-- ============================================================================
-- 3. Listings moderation columns, guard trigger & RLS updates
-- ============================================================================
alter table public.listings
  add column if not exists moderation_status text not null default 'active',
  add column if not exists removed_reason text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'listings_moderation_status_check'
      and conrelid = 'public.listings'::regclass
  ) then
    alter table public.listings
      add constraint listings_moderation_status_check
      check (moderation_status in ('active', 'removed'));
  end if;
end
$$;

create index if not exists listings_moderation_status_idx
  on public.listings (moderation_status, created_at desc);

-- Only admins (or service_role) can set moderation_status or removed_reason.
create or replace function public.guard_listing_moderation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'authenticated' and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.moderation_status := 'active';
      new.removed_reason := null;
    elsif tg_op = 'UPDATE' then
      new.moderation_status := old.moderation_status;
      new.removed_reason := old.removed_reason;
    end if;
  end if;
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'guard_listing_moderation_fields'
      and tgrelid = 'public.listings'::regclass
  ) then
    create trigger guard_listing_moderation_fields
      before insert or update on public.listings
      for each row execute procedure public.guard_listing_moderation();
  end if;
end
$$;

-- Replace permissive listing SELECT policies so removed listings and blocked pairs are enforced in RLS.
drop policy if exists "Anyone can view active listings or own listings" on public.listings;
drop policy if exists "Chat participants can view chat listings" on public.listings;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'listings'
      and policyname = 'Listings visibility with moderation and blocks'
  ) then
    create policy "Listings visibility with moderation and blocks"
      on public.listings for select
      using (
        auth.uid() = seller_id
        or public.is_admin()
        or (
          moderation_status = 'active'
          and status in ('active', 'reserved')
          and not public.is_blocked_between(auth.uid(), seller_id)
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'listings'
      and policyname = 'Chat participants can view active chat listings'
  ) then
    create policy "Chat participants can view active chat listings"
      on public.listings for select
      to authenticated
      using (
        moderation_status = 'active'
        and not public.is_blocked_between(auth.uid(), listings.seller_id)
        and exists (
          select 1 from public.chats c
          where c.listing_id = listings.id
            and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'listings'
      and policyname = 'Admins can update listing moderation'
  ) then
    create policy "Admins can update listing moderation"
      on public.listings for update
      to authenticated
      using (public.is_admin())
      with check (public.is_admin());
  end if;
end
$$;

-- ============================================================================
-- 4. Reports table & RLS
-- ============================================================================
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  reason text not null check (
    reason in (
      'spam',
      'fake_or_scam',
      'wrong_category',
      'prohibited_item',
      'inappropriate',
      'other'
    )
  ),
  details text check (details is null or char_length(details) <= 500),
  status text not null default 'open' check (
    status in ('open', 'reviewing', 'resolved', 'dismissed')
  ),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint reports_reporter_listing_unique unique (reporter_id, listing_id)
);

create index if not exists reports_status_created_idx
  on public.reports (status, created_at desc);

create index if not exists reports_listing_idx
  on public.reports (listing_id);

alter table public.reports enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'reports'
      and policyname = 'Reporters and admins can view reports'
  ) then
    create policy "Reporters and admins can view reports"
      on public.reports for select
      to authenticated
      using (auth.uid() = reporter_id or public.is_admin());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'reports'
      and policyname = 'Users can report other users listings'
  ) then
    create policy "Users can report other users listings"
      on public.reports for insert
      to authenticated
      with check (
        auth.uid() = reporter_id
        and status = 'open'
        and reviewed_by is null
        and reviewed_at is null
        and exists (
          select 1 from public.listings l
          where l.id = listing_id
            and l.seller_id <> auth.uid()
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'reports'
      and policyname = 'Admins can update reports'
  ) then
    create policy "Admins can update reports"
      on public.reports for update
      to authenticated
      using (public.is_admin())
      with check (public.is_admin());
  end if;
end
$$;

-- ============================================================================
-- 5. Enforce block rules on chats & messages
-- ============================================================================
drop policy if exists "Buyers can create chat with listing seller" on public.chats;
drop policy if exists "Chat participants can send messages as themselves" on public.messages;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'chats'
      and policyname = 'Buyers can create chat with unblocked listing seller'
  ) then
    create policy "Buyers can create chat with unblocked listing seller"
      on public.chats for insert
      to authenticated
      with check (
        auth.uid() = buyer_id
        and buyer_id <> seller_id
        and not public.is_blocked_between(buyer_id, seller_id)
        and exists (
          select 1 from public.listings l
          where l.id = listing_id
            and l.seller_id = chats.seller_id
            and l.moderation_status = 'active'
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'messages'
      and policyname = 'Unblocked chat participants can send messages'
  ) then
    create policy "Unblocked chat participants can send messages"
      on public.messages for insert
      to authenticated
      with check (
        auth.uid() = sender_id
        and exists (
          select 1 from public.chats c
          where c.id = messages.chat_id
            and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())
            and not public.is_blocked_between(c.buyer_id, c.seller_id)
        )
      );
  end if;
end
$$;

-- ============================================================================
-- 6. Profiles SELECT policies for blocked users list & admin moderation
-- ============================================================================
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and policyname = 'Users can view profiles they blocked'
  ) then
    create policy "Users can view profiles they blocked"
      on public.profiles for select
      to authenticated
      using (
        exists (
          select 1 from public.blocks b
          where b.blocker_id = auth.uid()
            and b.blocked_id = profiles.id
        )
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and policyname = 'Admins can view all profiles'
  ) then
    create policy "Admins can view all profiles"
      on public.profiles for select
      to authenticated
      using (public.is_admin());
  end if;
end
$$;

-- insert into public.admins (user_id) select id from auth.users where email = 'nb916306@gmail.com';
