-- CampusSwap Phase 6A: security hardening.
-- Run this script manually in the Supabase SQL Editor. It is intentionally idempotent.

-- ============================================================================
-- 1. Length / range constraints that were missing
-- ============================================================================

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_email_len' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_email_len check (char_length(email) between 3 and 320);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_full_name_len' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_full_name_len check (char_length(full_name) <= 100);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_department_len' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_department_len check (department is null or char_length(department) <= 100);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_avatar_url_len' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_avatar_url_len check (avatar_url is null or char_length(avatar_url) <= 2048);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'listings_title_len' and conrelid = 'public.listings'::regclass) then
    alter table public.listings add constraint listings_title_len check (char_length(btrim(title)) between 3 and 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'listings_description_len' and conrelid = 'public.listings'::regclass) then
    alter table public.listings add constraint listings_description_len check (description is null or char_length(description) <= 2000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'listings_meetup_spot_len' and conrelid = 'public.listings'::regclass) then
    alter table public.listings add constraint listings_meetup_spot_len check (char_length(btrim(meetup_spot)) between 1 and 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'listings_price_max' and conrelid = 'public.listings'::regclass) then
    alter table public.listings add constraint listings_price_max check (price_inr between 0 and 10000000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'listings_original_price_max' and conrelid = 'public.listings'::regclass) then
    alter table public.listings add constraint listings_original_price_max check (original_price_inr is null or original_price_inr between 0 and 10000000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'listings_image_url_len' and conrelid = 'public.listings'::regclass) then
    alter table public.listings add constraint listings_image_url_len check (image_url is null or char_length(image_url) <= 2048);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'listings_image_urls_len' and conrelid = 'public.listings'::regclass) then
    alter table public.listings add constraint listings_image_urls_len check (
      cardinality(image_urls) <= 10
      and not exists (select 1 from unnest(image_urls) u where char_length(u) > 2048)
    );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'notifications_title_len' and conrelid = 'public.notifications'::regclass) then
    alter table public.notifications add constraint notifications_title_len check (char_length(title) between 1 and 200);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'notifications_body_len' and conrelid = 'public.notifications'::regclass) then
    alter table public.notifications add constraint notifications_body_len check (char_length(body) between 1 and 1000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'notifications_link_len' and conrelid = 'public.notifications'::regclass) then
    alter table public.notifications add constraint notifications_link_len check (link is null or char_length(link) <= 512);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'colleges_text_len' and conrelid = 'public.colleges'::regclass) then
    alter table public.colleges add constraint colleges_text_len check (
      char_length(short_name) between 1 and 40
      and char_length(name) between 1 and 200
      and char_length(city) between 1 and 100
      and char_length(domain) between 3 and 200
    );
  end if;
end
$$;

-- ============================================================================
-- 2. Explicit ownership guard on profiles update (id is immutable for clients)
-- ============================================================================

create or replace function public.phase6a_guard_profile_identity()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.role() = 'authenticated' then
    new.id := old.id;
  end if;
  return new;
end;
$$;

drop trigger if exists phase6a_guard_profile_identity on public.profiles;
create trigger phase6a_guard_profile_identity
  before update on public.profiles
  for each row execute procedure public.phase6a_guard_profile_identity();

-- ============================================================================
-- 3. Performance indexes requested in the audit
-- ============================================================================

create index if not exists listings_college_status_created_idx
  on public.listings (college_id, status, created_at desc);

create index if not exists listings_seller_created_idx
  on public.listings (seller_id, created_at desc);

create index if not exists notifications_user_read_idx
  on public.notifications (user_id, read_at);

create index if not exists favorites_user_created_idx
  on public.favorites (user_id, created_at desc);

-- ============================================================================
-- 4. Re-affirm that normal clients cannot write admin/moderation ownership
-- ============================================================================

-- No INSERT/UPDATE policy exists on public.admins. These grants only let clients
-- read their own admin row through RLS; they do not grant table write privileges.
grant select on public.admins to authenticated;
revoke insert, update, delete on public.admins from anon, authenticated;

-- Notifications remain read-only except for read_at, as in phase5b.sql.
revoke insert, delete on public.notifications from anon, authenticated;
revoke update on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
