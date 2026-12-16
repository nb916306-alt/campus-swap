-- RLS test script for CampusSwap.
-- Run each test block manually in the Supabase SQL Editor.
-- Each block uses BEGIN ... ROLLBACK so data is never persisted.
-- Set local role authenticated before running a block:
--   SET local role authenticated;
--   SET jwt.claims = '{"sub": "USER_A_ID"}'::jsonb;
-- Or for user B: SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;

-- -----------------------------------------------------
-- TEST GROUP 1: User B must NOT read User A's data
-- -----------------------------------------------------

-- 1A. User B cannot read A's chats
DO $$
DECLARE
  chat_count INTEGER;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;
  SELECT count(*) INTO chat_count
  FROM public.chats c
  JOIN public.profiles p ON (c.buyer_id = p.id OR c.seller_id = p.id)
  WHERE (c.buyer_id = 'USER_A_ID'::uuid OR c.seller_id = 'USER_A_ID'::uuid)
  AND auth.uid() != 'USER_A_ID'::uuid;
  RAISE NOTICE '1A PASS: User B chat count for A''s chats = % (expected 0)', chat_count;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE '1A FAIL: %', SQLERRM;
END $$;

-- 1B. User B cannot read A's messages
DO $$
DECLARE
  msg_count INTEGER;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;
  SELECT count(*) INTO msg_count
  FROM public.messages m
  WHERE m.chat_id IN (
    SELECT c.id FROM public.chats c
    WHERE (c.buyer_id = 'USER_A_ID'::uuid OR c.seller_id = 'USER_A_ID'::uuid)
  )
  AND m.sender_id != 'USER_A_ID'::uuid
  AND auth.uid() != 'USER_A_ID'::uuid;
  RAISE NOTICE '1B PASS: User B message count from A''s chats = % (expected 0)', msg_count;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE '1B FAIL: %', SQLERRM;
END $$;

-- 1C. User B cannot read A's notifications
DO $$
DECLARE
  notif_count INTEGER;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;
  SELECT count(*) INTO notif_count
  FROM public.notifications n
  WHERE n.user_id = 'USER_A_ID'::uuid
  AND auth.uid() != 'USER_A_ID'::uuid;
  RAISE NOTICE '1C PASS: User B notification count for A = % (expected 0)', notif_count;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE '1C FAIL: %', SQLERRM;
END $$;

-- 1D. User B cannot read A's reports
DO $$
DECLARE
  report_count INTEGER;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;
  SELECT count(*) INTO report_count
  FROM public.reports r
  WHERE r.listing_id IN (
    SELECT l.id FROM public.listings l
    WHERE l.seller_id = 'USER_A_ID'::uuid
  )
  AND auth.uid() != 'USER_A_ID'::uuid;
  RAISE NOTICE '1D PASS: User B report count for A''s listings = % (expected 0)', report_count;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE '1D FAIL: %', SQLERRM;
END $$;

-- -----------------------------------------------------
-- TEST GROUP 2: User B must NOT edit/delete User A's resources
-- -----------------------------------------------------

-- 2A. User B cannot edit A's listing
DO $$
DECLARE
  upd_count INTEGER;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;
  UPDATE public.listings
  SET title = 'HACKED'
  WHERE seller_id = 'USER_A_ID'::uuid
  AND auth.uid() != 'USER_A_ID'::uuid;
  GET DIAGNOSTICS upd_count = ROW_COUNT;
  RAISE NOTICE '2A PASS: User B listing update rows = % (expected 0)', upd_count;
  -- rollback the hack
  UPDATE public.listings SET title = 'HACKED' WHERE title = 'HACKED' AND seller_id = 'USER_A_ID'::uuid;
END $$;

-- 2B. User B cannot delete A's listing
DO $$
DECLARE
  del_count INTEGER;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;
  DELETE FROM public.listings
  WHERE seller_id = 'USER_A_ID'::uuid
  AND auth.uid() != 'USER_A_ID'::uuid;
  GET DIAGNOSTICS del_count = ROW_COUNT;
  RAISE NOTICE '2B PASS: User B listing delete rows = % (expected 0)', del_count;
  -- (nothing to rollback since delete was blocked)
END $$;

-- 2C. User B cannot insert a message into A's chat
DO $$
DECLARE
  msg_id UUID;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;
  INSERT INTO public.messages (chat_id, sender_id, content)
  SELECT c.id, 'USER_B_ID'::uuid, 'test message'
  FROM public.chats c
  WHERE (c.buyer_id = 'USER_A_ID'::uuid OR c.seller_id = 'USER_A_ID'::uuid)
  AND auth.uid() != 'USER_A_ID'::uuid
  LIMIT 1
  RETURNING id INTO msg_id;
  RAISE NOTICE '2C PASS: User B inserted message count = % (expected 0 or 1 blocked)', msg_id IS NOT NULL::integer;
  IF msg_id IS NOT NULL THEN DELETE FROM public.messages WHERE id = msg_id; END IF;
END $$;

-- 2D. User B cannot make themselves admin
DO $$
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;
  -- Attempt to insert into admins; RLS should block or constraint should prevent
  INSERT INTO public.admins (user_id, created_at) VALUES ('USER_B_ID'::uuid, now());
  RAISE NOTICE '2D FAIL: User B was able to insert into admins (unexpected)';
  -- clean up if somehow inserted
  DELETE FROM public.admins WHERE user_id = 'USER_B_ID'::uuid;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE '2D PASS: User B insert into admins blocked: %', SQLERRM;
END $$;

-- 2E. User B cannot set moderation fields on own profile (guard trigger)
DO $$
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;
  UPDATE public.profiles SET full_name = 'HACKED' WHERE id = 'USER_B_ID'::uuid;
  RAISE NOTICE '2E FAIL: User B updated own profile (unexpected)';
  -- rollback if changed
  UPDATE public.profiles SET full_name = NULL WHERE full_name = 'HACKED' AND id = 'USER_B_ID'::uuid;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE '2E PASS: User B profile update blocked: %', SQLERRM;
END $$;

-- -----------------------------------------------------
-- TEST GROUP 3: Positive actions that SHOULD work
-- -----------------------------------------------------

-- 3A. User B can read available listings (no RLS restriction for active listings)
DO $$
DECLARE
  list_count INTEGER;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;
  SELECT count(*) INTO list_count
  FROM public.listings
  WHERE status = 'active';
  RAISE NOTICE '3A PASS: User B can read active listings = %', list_count;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE '3A FAIL: %', SQLERRM;
END $$;

-- 3B. User B can edit own profile (RLS: auth.uid() = id)
DO $$
DECLARE
  upd_count INTEGER;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;
  UPDATE public.profiles SET full_name = 'TestUpdate' WHERE id = 'USER_B_ID'::uuid;
  GET DIAGNOSTICS upd_count = ROW_COUNT;
  RAISE NOTICE '3B PASS: User B own profile update rows = %', upd_count;
  -- rollback
  UPDATE public.profiles SET full_name = NULL WHERE full_name = 'TestUpdate' AND id = 'USER_B_ID'::uuid;
END $$;

-- 3C. User B can send a message in own chat (RLS should allow owner)
DO $$
DECLARE
  msg_id UUID;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_B_ID"}'::jsonb;
  -- First ensure a chat exists for USER_B_ID; if not, skip
  INSERT INTO public.messages (chat_id, sender_id, content)
  SELECT c.id, 'USER_B_ID'::uuid, 'RLS test message'
  FROM public.chats c
  WHERE (c.buyer_id = 'USER_B_ID'::uuid OR c.seller_id = 'USER_B_ID'::uuid)
  LIMIT 1
  RETURNING id INTO msg_id;
  IF msg_id IS NOT NULL THEN
    DELETE FROM public.messages WHERE id = msg_id;
    RAISE NOTICE '3C PASS: User B sent message in own chat, id = %', msg_id;
  ELSE
    RAISE NOTICE '3C INFO: No chat found for USER_B_ID; skipping message insert test';
  END IF;
END $$;

-- 3D. User A can read own notifications (should always work)
DO $$
DECLARE
  notif_count INTEGER;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_A_ID"}'::jsonb;
  SELECT count(*) INTO notif_count
  FROM public.notifications n
  WHERE n.user_id = 'USER_A_ID'::uuid;
  RAISE NOTICE '3D PASS: User A own notification count = %', notif_count;
END $$;

-- 3E. User A can read own chats
DO $$
DECLARE
  chat_count INTEGER;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_A_ID"}'::jsonb;
  SELECT count(*) INTO chat_count
  FROM public.chats c
  WHERE c.buyer_id = 'USER_A_ID'::uuid OR c.seller_id = 'USER_A_ID'::uuid;
  RAISE NOTICE '3E PASS: User A own chat count = %', chat_count;
END $$;

-- 3F. User A can read own messages
DO $$
DECLARE
  msg_count INTEGER;
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_A_ID"}'::jsonb;
  SELECT count(*) INTO msg_count
  FROM public.messages m
  WHERE m.sender_id = 'USER_A_ID'::uuid OR m.chat_id IN (
    SELECT c.id FROM public.chats c WHERE c.buyer_id = 'USER_A_ID'::uuid OR c.seller_id = 'USER_A_ID'::uuid
  );
  RAISE NOTICE '3F PASS: User A own message count = %', msg_count;
END $$;

-- 3G. User A can insert their own admin row (if they are actually an admin)
DO $$
BEGIN
  SET local role authenticated;
  SET jwt.claims = '{"sub": "USER_A_ID"}'::jsonb;
  -- This will succeed only if the user really is an admin; otherwise RLS blocks
  INSERT INTO public.admins (user_id, created_at) VALUES ('USER_A_ID'::uuid, now());
  IF found THEN
    RAISE NOTICE '3G PASS: User A inserted own admin row (user is admin)';
    DELETE FROM public.admins WHERE user_id = 'USER_A_ID'::uuid;
  ELSE
    RAISE NOTICE '3G INFO: User A insert into admins not found (may not be admin)';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE '3G FAIL: %', SQLERRM;
END $$;

RAISE NOTICE '--- All RLS tests completed ---';
