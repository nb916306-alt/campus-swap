-- CampusSwap Phase 4: Real-Time Private Buyer-Seller Chat
-- Run this script in the Supabase SQL Editor. Do not run automatically from app code.

-- 1. Chats table (one thread per listing + buyer; no self-chat)
create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message text,
  last_message_at timestamptz,
  constraint chats_listing_buyer_unique unique (listing_id, buyer_id),
  constraint chats_no_self_chat check (buyer_id <> seller_id)
);

-- 2. Messages table (1 to 1000 non-whitespace characters)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (
    char_length(btrim(content)) >= 1
    and char_length(content) <= 1000
  ),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

-- 3. Performance indexes for inbox sorting, keyset pagination, and unread counts
create index if not exists chats_buyer_latest_idx
  on public.chats (buyer_id, last_message_at desc nulls last, updated_at desc);

create index if not exists chats_seller_latest_idx
  on public.chats (seller_id, last_message_at desc nulls last, updated_at desc);

create index if not exists messages_chat_created_idx
  on public.messages (chat_id, created_at desc, id desc);

create index if not exists messages_unread_idx
  on public.messages (chat_id, sender_id)
  where read_at is null;

-- 4. Enable Row Level Security
alter table public.chats enable row level security;
alter table public.messages enable row level security;

-- 5. RLS Policies (created idempotently via pg_policies checks)
do $$
begin
  -- Chats: only buyer or seller can read
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'chats'
      and policyname = 'Chat participants can view own chats'
  ) then
    create policy "Chat participants can view own chats"
      on public.chats for select
      to authenticated
      using (auth.uid() = buyer_id or auth.uid() = seller_id);
  end if;

  -- Chats: buyer can initiate chat with the listing's actual seller (never with self)
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'chats'
      and policyname = 'Buyers can create chat with listing seller'
  ) then
    create policy "Buyers can create chat with listing seller"
      on public.chats for insert
      to authenticated
      with check (
        auth.uid() = buyer_id
        and buyer_id <> seller_id
        and exists (
          select 1 from public.listings l
          where l.id = listing_id
            and l.seller_id = chats.seller_id
        )
      );
  end if;

  -- Messages: only buyer or seller of the parent chat can read
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'messages'
      and policyname = 'Chat participants can view chat messages'
  ) then
    create policy "Chat participants can view chat messages"
      on public.messages for select
      to authenticated
      using (
        exists (
          select 1 from public.chats c
          where c.id = messages.chat_id
            and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())
        )
      );
  end if;

  -- Messages: only buyer or seller of the parent chat can send, and only as themselves
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'messages'
      and policyname = 'Chat participants can send messages as themselves'
  ) then
    create policy "Chat participants can send messages as themselves"
      on public.messages for insert
      to authenticated
      with check (
        auth.uid() = sender_id
        and exists (
          select 1 from public.chats c
          where c.id = messages.chat_id
            and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())
        )
      );
  end if;

  -- Messages: only the OTHER participant in the chat can mark messages as read
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'messages'
      and policyname = 'Other participant can mark messages as read'
  ) then
    create policy "Other participant can mark messages as read"
      on public.messages for update
      to authenticated
      using (
        sender_id <> auth.uid()
        and exists (
          select 1 from public.chats c
          where c.id = messages.chat_id
            and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())
        )
      )
      with check (
        sender_id <> auth.uid()
        and read_at is not null
        and exists (
          select 1 from public.chats c
          where c.id = messages.chat_id
            and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())
        )
      );
  end if;

  -- Profiles: allow chat participants to view their counterpart's name & avatar
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and policyname = 'Chat participants can view counterpart profiles'
  ) then
    create policy "Chat participants can view counterpart profiles"
      on public.profiles for select
      to authenticated
      using (
        exists (
          select 1 from public.chats c
          where (c.buyer_id = auth.uid() and c.seller_id = profiles.id)
             or (c.seller_id = auth.uid() and c.buyer_id = profiles.id)
        )
      );
  end if;

  -- Listings: allow chat participants to keep viewing the listing attached to their chat even if sold/archived
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'listings'
      and policyname = 'Chat participants can view chat listings'
  ) then
    create policy "Chat participants can view chat listings"
      on public.listings for select
      to authenticated
      using (
        exists (
          select 1 from public.chats c
          where c.listing_id = listings.id
            and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())
        )
      );
  end if;
end
$$;

-- 6. Trigger to prevent authenticated updates from altering message body or ownership
create or replace function public.preserve_message_immutable_fields()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'authenticated' then
    new.id := old.id;
    new.chat_id := old.chat_id;
    new.sender_id := old.sender_id;
    new.content := old.content;
    new.created_at := old.created_at;
    new.read_at := coalesce(old.read_at, new.read_at);
  end if;
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'guard_message_immutable_fields'
      and tgrelid = 'public.messages'::regclass
  ) then
    create trigger guard_message_immutable_fields
      before update on public.messages
      for each row execute procedure public.preserve_message_immutable_fields();
  end if;
end
$$;

-- 7. Trigger to update parent chat's last_message, last_message_at, and updated_at on new message
create or replace function public.handle_new_chat_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.chats
  set
    last_message = new.content,
    last_message_at = new.created_at,
    updated_at = greatest(updated_at, new.created_at)
  where id = new.chat_id;
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'on_chat_message_inserted'
      and tgrelid = 'public.messages'::regclass
  ) then
    create trigger on_chat_message_inserted
      after insert on public.messages
      for each row execute procedure public.handle_new_chat_message();
  end if;
end
$$;

-- 8. Enable Supabase Realtime on public.messages
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'messages'
     )
  then
    alter publication supabase_realtime add table public.messages;
  end if;
end
$$;
