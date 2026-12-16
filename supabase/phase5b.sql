-- CampusSwap Phase 5B: in-app notifications only. Review and run manually in Supabase SQL Editor.
-- No verification workflow is created. Existing is_verified data is retained and locked below.

-- Preserve verification for authenticated clients on every profile write. Existing admins/owners
-- operating through trusted SQL retain control of the column.
create or replace function public.phase5b_preserve_profile_verification()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() = 'authenticated' and not public.is_admin() then
    new.is_verified := old.is_verified;
  end if;
  return new;
end;
$$;
drop trigger if exists phase5b_guard_profile_verification on public.profiles;
create trigger phase5b_guard_profile_verification before update on public.profiles
for each row execute procedure public.phase5b_preserve_profile_verification();

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_created_idx on public.notifications(user_id, created_at desc);
create unique index if not exists notifications_chat_group_idx on public.notifications(user_id, link) where type = 'chat_message';
alter table public.notifications enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='notifications' and policyname='Users read own notifications') then
    create policy "Users read own notifications" on public.notifications for select to authenticated using (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='notifications' and policyname='Users mark own notifications read') then
    create policy "Users mark own notifications read" on public.notifications for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;
-- Column privilege is the hard boundary: clients may update read_at only, never other fields.
revoke insert, delete on public.notifications from anon, authenticated;
revoke update on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public.phase5b_guard_notification_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() = 'authenticated' and (
    new.id is distinct from old.id or new.user_id is distinct from old.user_id or
    new.type is distinct from old.type or new.title is distinct from old.title or
    new.body is distinct from old.body or new.link is distinct from old.link or
    new.created_at is distinct from old.created_at
  ) then raise exception 'Only read_at can be changed'; end if;
  return new;
end;
$$;
drop trigger if exists phase5b_guard_notification_update on public.notifications;
create trigger phase5b_guard_notification_update before update on public.notifications
for each row execute procedure public.phase5b_guard_notification_update();

-- All event handlers suppress notifications across either direction of a block.
create or replace function public.phase5b_is_blocked(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.blocks x where (x.blocker_id=a and x.blocked_id=b) or (x.blocker_id=b and x.blocked_id=a));
$$;
revoke all on function public.phase5b_is_blocked(uuid,uuid) from public;

create or replace function public.phase5b_listing_moderation_notification()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.moderation_status is distinct from new.moderation_status and new.moderation_status in ('removed','active') then
    insert into public.notifications(user_id,type,title,body,link)
    select new.seller_id, 'listing_moderation',
      case when new.moderation_status='removed' then 'Listing removed' else 'Listing restored' end,
      case when new.moderation_status='removed' then 'A moderator removed your listing: ' else 'A moderator restored your listing: ' end || new.title,
      '/listing/' || new.id::text
    where not public.phase5b_is_blocked(new.seller_id, coalesce(auth.uid(), new.seller_id));
  end if;
  return new;
end;
$$;
drop trigger if exists phase5b_listing_moderation_notification on public.listings;
create trigger phase5b_listing_moderation_notification after update of moderation_status on public.listings
for each row execute procedure public.phase5b_listing_moderation_notification();

create or replace function public.phase5b_report_review_notification()
returns trigger language plpgsql security definer set search_path = public as $$
declare owner_id uuid; listing_title text;
begin
  if old.status is distinct from new.status and new.status in ('resolved','dismissed') then
    select l.seller_id,l.title into owner_id,listing_title from public.listings l where l.id=new.listing_id;
    if not public.phase5b_is_blocked(new.reporter_id, coalesce(new.reviewed_by, auth.uid(), new.reporter_id))
       and (owner_id is null or not public.phase5b_is_blocked(new.reporter_id, owner_id)) then
      insert into public.notifications(user_id,type,title,body,link)
      values (new.reporter_id,'report_reviewed','Report reviewed',
        'Your report about “' || coalesce(listing_title,'a listing') || '” was ' || new.status || '.',
        '/listing/' || new.listing_id::text);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists phase5b_report_review_notification on public.reports;
create trigger phase5b_report_review_notification after update of status on public.reports
for each row execute procedure public.phase5b_report_review_notification();

create or replace function public.phase5b_chat_message_notification()
returns trigger language plpgsql security definer set search_path = public as $$
declare recipient uuid; listing_title text; n_body text; n_title text; n_link text;
begin
  select case when c.buyer_id=new.sender_id then c.seller_id else c.buyer_id end,
         l.title, c.id
    into recipient,listing_title,n_link
    from public.chats c left join public.listings l on l.id=c.listing_id where c.id=new.chat_id;
  if recipient is null or recipient=new.sender_id or public.phase5b_is_blocked(recipient,new.sender_id) then return new; end if;
  n_body := left(new.content,160);
  n_title := 'New message about ' || coalesce(listing_title,'your chat');
  n_link := '/chat/' || n_link::text;
  insert into public.notifications(user_id,type,title,body,link,created_at)
  values(recipient,'chat_message',n_title,n_body,n_link,new.created_at)
  on conflict (user_id,link) where type='chat_message'
  do update set title=excluded.title, body=excluded.body, read_at=null, created_at=excluded.created_at;
  return new;
end;
$$;
drop trigger if exists phase5b_chat_message_notification on public.messages;
create trigger phase5b_chat_message_notification after insert on public.messages
for each row execute procedure public.phase5b_chat_message_notification();

create or replace function public.phase5b_listing_saved_notification()
returns trigger language plpgsql security definer set search_path = public as $$
declare owner_id uuid; listing_title text;
begin
  select seller_id,title into owner_id,listing_title from public.listings where id=new.listing_id;
  if owner_id is not null and owner_id <> new.user_id and not public.phase5b_is_blocked(owner_id,new.user_id) then
    insert into public.notifications(user_id,type,title,body,link)
    values(owner_id,'listing_saved','Someone saved your listing',
      'Someone saved “' || coalesce(listing_title,'your listing') || '”.','/listing/' || new.listing_id::text);
  end if;
  return new;
end;
$$;
drop trigger if exists phase5b_listing_saved_notification on public.favorites;
create trigger phase5b_listing_saved_notification after insert on public.favorites
for each row execute procedure public.phase5b_listing_saved_notification();

-- Idempotently add notifications to Supabase Realtime publication.
do $$ begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime') and not exists (
    select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications'
  ) then alter publication supabase_realtime add table public.notifications; end if;
end $$;
