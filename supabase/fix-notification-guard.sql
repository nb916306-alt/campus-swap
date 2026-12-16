-- Fix chat-notification upserts rejected by phase5b_guard_notification_update.
-- Run after phase5b.sql in Supabase SQL Editor.

create or replace function public.phase5b_guard_notification_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Notification writes performed inside our own AFTER-trigger functions are
  -- nested trigger executions. Keep the direct-client column guard below.
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if auth.role() = 'authenticated' and (
    new.id is distinct from old.id
    or new.user_id is distinct from old.user_id
    or new.type is distinct from old.type
    or new.title is distinct from old.title
    or new.body is distinct from old.body
    or new.link is distinct from old.link
    or new.created_at is distinct from old.created_at
  ) then
    raise exception 'Only read_at can be changed';
  end if;
  return new;
end;
$$;

-- Re-declare every notification-writing trigger function with the required
-- privilege boundary and a pinned search_path.
create or replace function public.phase5b_listing_moderation_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.moderation_status is distinct from new.moderation_status
     and new.moderation_status in ('removed', 'active') then
    insert into public.notifications(user_id, type, title, body, link)
    select new.seller_id, 'listing_moderation',
      case when new.moderation_status = 'removed' then 'Listing removed' else 'Listing restored' end,
      case when new.moderation_status = 'removed'
        then 'A moderator removed your listing: '
        else 'A moderator restored your listing: ' end || new.title,
      '/listing/' || new.id::text
    where not public.phase5b_is_blocked(new.seller_id, coalesce(auth.uid(), new.seller_id));
  end if;
  return new;
end;
$$;

create or replace function public.phase5b_report_review_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_id uuid;
  listing_title text;
begin
  if old.status is distinct from new.status and new.status in ('resolved', 'dismissed') then
    select l.seller_id, l.title into owner_id, listing_title
    from public.listings l where l.id = new.listing_id;
    if not public.phase5b_is_blocked(new.reporter_id, coalesce(new.reviewed_by, auth.uid(), new.reporter_id))
       and (owner_id is null or not public.phase5b_is_blocked(new.reporter_id, owner_id)) then
      insert into public.notifications(user_id, type, title, body, link)
      values (
        new.reporter_id,
        'report_reviewed',
        'Report reviewed',
        'Your report about “' || coalesce(listing_title, 'a listing') || '” was ' || new.status || '.',
        '/listing/' || new.listing_id::text
      );
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.phase5b_chat_message_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recipient uuid;
  listing_title text;
  n_body text;
  n_title text;
  n_link text;
begin
  select case when c.buyer_id = new.sender_id then c.seller_id else c.buyer_id end,
         l.title, c.id
    into recipient, listing_title, n_link
    from public.chats c
    left join public.listings l on l.id = c.listing_id
    where c.id = new.chat_id;

  if recipient is null or recipient = new.sender_id
     or public.phase5b_is_blocked(recipient, new.sender_id) then
    return new;
  end if;

  n_body := left(new.content, 160);
  n_title := 'New message about ' || coalesce(listing_title, 'your chat');
  n_link := '/chat/' || n_link::text;

  insert into public.notifications(user_id, type, title, body, link, created_at)
  values (recipient, 'chat_message', n_title, n_body, n_link, new.created_at)
  on conflict (user_id, link) where type = 'chat_message'
  do update set
    title = excluded.title,
    body = excluded.body,
    read_at = null,
    created_at = excluded.created_at;
  return new;
end;
$$;

create or replace function public.phase5b_listing_saved_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_id uuid;
  listing_title text;
begin
  select seller_id, title into owner_id, listing_title
  from public.listings where id = new.listing_id;
  if owner_id is not null and owner_id <> new.user_id
     and not public.phase5b_is_blocked(owner_id, new.user_id) then
    insert into public.notifications(user_id, type, title, body, link)
    values (
      owner_id,
      'listing_saved',
      'Someone saved your listing',
      'Someone saved “' || coalesce(listing_title, 'your listing') || '”.',
      '/listing/' || new.listing_id::text
    );
  end if;
  return new;
end;
$$;

-- RLS and privileges intentionally remain unchanged: authenticated users may
-- select their notifications and update only read_at; no insert/delete grants.
