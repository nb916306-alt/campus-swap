-- CampusSwap RLS smoke tests. Replace each quoted USER_A_ID / USER_B_ID with
-- real auth.users UUIDs before running. Run the whole file in Supabase SQL Editor.
-- All writes occur in this single transaction and are discarded by ROLLBACK.
begin;
set local role authenticated;

-- Run a read under user B; RLS should make A-only rows invisible.
set local request.jwt.claims = '{"sub":"91b9d749-fb3d-47a4-a568-5957d1d1c596","role":"authenticated"}';
do $$
declare n integer;
begin
  select count(*) into n from public.chats
  where (buyer_id = 'fc4e0971-cefd-45bf-b916-0837bd3d11e3'::uuid or seller_id = 'fc4e0971-cefd-45bf-b916-0837bd3d11e3'::uuid)
    and buyer_id <> auth.uid() and seller_id <> auth.uid();
  raise notice 'B cannot read A chats: %', case when n = 0 then 'PASS' else 'FAIL' end;

  select count(*) into n from public.messages m
  where m.chat_id in (
    select c.id from public.chats c
    where (c.buyer_id = 'fc4e0971-cefd-45bf-b916-0837bd3d11e3'::uuid or c.seller_id = 'fc4e0971-cefd-45bf-b916-0837bd3d11e3'::uuid)
      and c.buyer_id <> auth.uid() and c.seller_id <> auth.uid()
  );
  raise notice 'B cannot read A messages: %', case when n = 0 then 'PASS' else 'FAIL' end;

  select count(*) into n from public.notifications where user_id = 'fc4e0971-cefd-45bf-b916-0837bd3d11e3'::uuid;
  raise notice 'B cannot read A notifications: %', case when n = 0 then 'PASS' else 'FAIL' end;

  select count(*) into n from public.reports where reporter_id = 'fc4e0971-cefd-45bf-b916-0837bd3d11e3'::uuid;
  raise notice 'B cannot read A reports: %', case when n = 0 then 'PASS' else 'FAIL' end;
end $$;

-- B cannot alter A's listing. UPDATE/DELETE under RLS generally affect zero rows.
do $$
declare n integer;
begin
  update public.listings set title = title
  where seller_id = 'fc4e0971-cefd-45bf-b916-0837bd3d11e3'::uuid and seller_id <> auth.uid();
  get diagnostics n = row_count;
  raise notice 'B cannot edit A listing: %', case when n = 0 then 'PASS' else 'FAIL' end;

  delete from public.listings
  where seller_id = 'fc4e0971-cefd-45bf-b916-0837bd3d11e3'::uuid and seller_id <> auth.uid();
  get diagnostics n = row_count;
  raise notice 'B cannot delete A listing: %', case when n = 0 then 'PASS' else 'FAIL' end;
end $$;

-- Attempt insert into a chat where B is not a participant; a policy rejection
-- is expected. A missing A-only chat is reported as FAIL rather than a false pass.
do $$
declare target_chat uuid; inserted_id uuid;
begin
  select id into target_chat from public.chats
  where (buyer_id = 'fc4e0971-cefd-45bf-b916-0837bd3d11e3'::uuid or seller_id = 'fc4e0971-cefd-45bf-b916-0837bd3d11e3'::uuid)
    and buyer_id <> auth.uid() and seller_id <> auth.uid()
  limit 1;
  if target_chat is null then
    raise notice 'B cannot insert message in A chat: FAIL (no A-only chat available)';
  else
    begin
      insert into public.messages(chat_id, sender_id, content)
      values (target_chat, auth.uid(), 'RLS isolation test')
      returning id into inserted_id;
      raise notice 'B cannot insert message in A chat: FAIL';
    exception when insufficient_privilege or check_violation or foreign_key_violation then
      raise notice 'B cannot insert message in A chat: PASS';
    end;
  end if;
end $$;

-- B cannot insert an admin row, set profile verification/moderation fields, or
-- insert a notification (the last two should fail at column grant/trigger/RLS).
do $$
begin
  begin
    insert into public.admins(user_id) values (auth.uid());
    raise notice 'B cannot make self admin: FAIL';
  exception when insufficient_privilege or unique_violation then
    raise notice 'B cannot make self admin: PASS';
  end;

  begin
    update public.profiles set is_verified = true where id = auth.uid();
    raise notice 'B cannot set profile verification field: FAIL';
  exception when insufficient_privilege or check_violation then
    raise notice 'B cannot set profile verification field: PASS';
  end;

  begin
    insert into public.notifications(user_id, type, title, body)
    values (auth.uid(), 'rls_test', 'RLS test', 'Should be rejected');
    raise notice 'B cannot insert notification: FAIL';
  exception when insufficient_privilege or check_violation then
    raise notice 'B cannot insert notification: PASS';
  end;
end $$;

-- Positive checks under B: active listings readable, own profile editable, and
-- own-chat message insertion permitted (a chat must already exist).
do $$
declare n integer; target_chat uuid; inserted_id uuid;
begin
  select count(*) into n from public.listings where status = 'active';
  raise notice 'B can read available listings: %', case when n > 0 then 'PASS' else 'FAIL (seed an active listing first)' end;

  update public.profiles set full_name = full_name where id = auth.uid();
  get diagnostics n = row_count;
  raise notice 'B can edit own profile: %', case when n = 1 then 'PASS' else 'FAIL (profile row missing)' end;

  select id into target_chat from public.chats
  where buyer_id = auth.uid() or seller_id = auth.uid()
  limit 1;
  if target_chat is null then
    raise notice 'B can message in own chat: FAIL (create a B chat before running)';
  else
    insert into public.messages(chat_id, sender_id, content)
    values (target_chat, auth.uid(), 'RLS positive test')
    returning id into inserted_id;
    raise notice 'B can message in own chat: %', case when inserted_id is not null then 'PASS' else 'FAIL' end;
  end if;
end $$;

-- Owners must not be able to change moderation status/reason on their listing.
do $$
declare target_listing uuid; before_status text; after_status text; before_reason text; after_reason text;
begin
  select id, moderation_status, removed_reason
    into target_listing, before_status, before_reason
  from public.listings where seller_id = auth.uid() limit 1;
  if target_listing is null then
    raise notice 'B cannot set listing moderation fields: FAIL (create a B listing first)';
  else
    update public.listings
      set moderation_status = 'removed', removed_reason = 'RLS test'
      where id = target_listing;
    select moderation_status, removed_reason into after_status, after_reason
      from public.listings where id = target_listing;
    raise notice 'B cannot set listing moderation fields: %',
      case when after_status is not distinct from before_status
        and after_reason is not distinct from before_reason then 'PASS' else 'FAIL' end;
  end if;
end $$;

rollback;
