-- CampusSwap Supabase Schema
-- Run this script in the Supabase SQL Editor.

create extension if not exists pgcrypto;

-- 1. Colleges (expandable multi-college support, seeded with JSSATEB)
create table if not exists public.colleges (
  id text primary key,
  short_name text not null,
  name text not null,
  city text not null,
  domain text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.colleges (id, short_name, name, city, domain, active)
values
  ('jssateb', 'JSSATEB', 'JSS Academy of Technical Education, Bengaluru', 'Bengaluru', 'jssateb.ac.in', true),
  ('rvce', 'RVCE', 'RV College of Engineering', 'Bengaluru', 'rvce.edu.in', false),
  ('bmsce', 'BMSCE', 'BMS College of Engineering', 'Bengaluru', 'bmsce.ac.in', false),
  ('pesu', 'PESU', 'PES University', 'Bengaluru', 'pes.edu', false)
on conflict (id) do nothing;

alter table public.colleges enable row level security;

drop policy if exists "Anyone can view colleges" on public.colleges;
create policy "Anyone can view colleges"
  on public.colleges for select
  using (true);

-- 2. Profiles (auto-created by trigger on auth.users; never auto-verified)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  college_id text references public.colleges(id),
  department text,
  semester int check (semester between 1 and 8),
  avatar_url text,
  is_verified boolean not null default false,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id and is_verified = false);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Prevent authenticated users from self-escalating is_verified
create or replace function public.preserve_profile_verification()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'authenticated' then
    new.is_verified := old.is_verified;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_profile_verification on public.profiles;
create trigger guard_profile_verification
  before update on public.profiles
  for each row execute procedure public.preserve_profile_verification();

-- Trigger to auto-create a profile row when a new auth.users account is created
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, is_verified, onboarding_completed)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    false,
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 3. Listings
create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id) on delete cascade,
  college_id text not null references public.colleges(id),
  title text not null,
  description text,
  category text not null check (category in ('books', 'tech', 'dorm', 'gear')),
  price_inr int not null check (price_inr >= 0),
  original_price_inr int check (original_price_inr is null or original_price_inr >= 0),
  condition text not null check (condition in ('Like New', 'Good', 'Fair')),
  meetup_spot text not null,
  image_url text,
  image_urls text[] not null default '{}',
  listing_type text not null default 'sell' check (listing_type in ('sell', 'exchange', 'free')),
  status text not null default 'active' check (status in ('active', 'reserved', 'sold', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.listings enable row level security;

drop policy if exists "Anyone can view active listings or own listings" on public.listings;
create policy "Anyone can view active listings or own listings"
  on public.listings for select
  using (status in ('active', 'reserved') or auth.uid() = seller_id);

drop policy if exists "Users can create own listings" on public.listings;
create policy "Users can create own listings"
  on public.listings for insert
  with check (auth.uid() = seller_id);

drop policy if exists "Users can update own listings" on public.listings;
create policy "Users can update own listings"
  on public.listings for update
  using (auth.uid() = seller_id)
  with check (auth.uid() = seller_id);

drop policy if exists "Users can delete own listings" on public.listings;
create policy "Users can delete own listings"
  on public.listings for delete
  using (auth.uid() = seller_id);

-- 4. Favorites
create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, listing_id)
);

alter table public.favorites enable row level security;

drop policy if exists "Users can view own favorites" on public.favorites;
create policy "Users can view own favorites"
  on public.favorites for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own favorites" on public.favorites;
create policy "Users can insert own favorites"
  on public.favorites for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own favorites" on public.favorites;
create policy "Users can delete own favorites"
  on public.favorites for delete
  using (auth.uid() = user_id);
