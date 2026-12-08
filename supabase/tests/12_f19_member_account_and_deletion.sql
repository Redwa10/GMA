BEGIN;

SET search_path TO public, extensions;

SELECT plan(8);

-- Setup 3 test auth users:
--   u1: member with NO active membership (should anonymize + delete auth.users)
--   u2: member WITH active membership (should unlink + keep anonymized_at NULL + delete auth.users)
--   u3: seeded Staff A (11111111-1111-4111-8111-111111111102) also linked as a member (should NOT delete auth.users)
INSERT INTO auth.users (id, phone, phone_confirmed_at, created_at, updated_at)
VALUES
  ('eeeeeeee-1111-4111-8111-000000000001', '251911771101', now(), now(), now()),
  ('eeeeeeee-1111-4111-8111-000000000002', '251911771102', now(), now(), now());

INSERT INTO public.members (id, gym_id, user_id, member_code, full_name, phone, photo_path)
VALUES
  (
    'ffffffff-1111-4111-8111-000000000001',
    '11111111-1111-4111-8111-111111111100',
    'eeeeeeee-1111-4111-8111-000000000001',
    'M-DEK2222',
    'Expired Delete Me',
    '+251911771101',
    '11111111-1111-4111-8111-111111111100/ffffffff-1111-4111-8111-000000000001/a.jpg'
  ),
  (
    'ffffffff-1111-4111-8111-000000000002',
    '11111111-1111-4111-8111-111111111100',
    'eeeeeeee-1111-4111-8111-000000000002',
    'M-DEK3333',
    'Active Delete Me',
    '+251911771102',
    NULL
  ),
  (
    'ffffffff-1111-4111-8111-000000000003',
    '11111111-1111-4111-8111-111111111100',
    '11111111-1111-4111-8111-111111111102',
    'M-DEK4444',
    'Staff Also Member',
    '+251911771103',
    NULL
  );

INSERT INTO public.memberships (gym_id, member_id, plan_id, start_date, end_date, status)
VALUES (
  '11111111-1111-4111-8111-111111111100',
  'ffffffff-1111-4111-8111-000000000002',
  '11111111-1111-4111-8111-111111111201',
  (now() AT TIME ZONE 'Africa/Addis_Ababa')::date - 1,
  (now() AT TIME ZONE 'Africa/Addis_Ababa')::date + 20,
  'valid'
);

-- 1. update_own_weekly_goal
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"eeeeeeee-1111-4111-8111-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'eeeeeeee-1111-4111-8111-000000000001', true);

SELECT is(
  (public.update_own_weekly_goal('ffffffff-1111-4111-8111-000000000001', 5)).weekly_goal,
  5,
  'Member can update their own weekly_goal'
);

SELECT throws_ok(
  $$SELECT public.update_own_weekly_goal('ffffffff-1111-4111-8111-000000000001', 8)$$,
  '22023',
  NULL,
  'update_own_weekly_goal rejects values outside 1..7'
);

-- Staff A cannot update another member's weekly_goal
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT throws_ok(
  $$SELECT public.update_own_weekly_goal('ffffffff-1111-4111-8111-000000000001', 4)$$,
  '42501',
  NULL,
  'Staff cannot call update_own_weekly_goal for another member'
);

-- 2. Member u1 (no active membership) requests deletion -> immediate anonymization + auth deleted
SELECT set_config('request.jwt.claims', '{"sub":"eeeeeeee-1111-4111-8111-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'eeeeeeee-1111-4111-8111-000000000001', true);

SELECT is(
  (public.request_account_deletion('Moving away') ->> 'anonymized_count')::integer,
  1,
  'Member without active membership is anonymized immediately'
);

-- 3. Member u2 (active membership) requests deletion -> unlinked, pending anonymization, auth deleted
SELECT set_config('request.jwt.claims', '{"sub":"eeeeeeee-1111-4111-8111-000000000002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'eeeeeeee-1111-4111-8111-000000000002', true);

SELECT is(
  (public.request_account_deletion('Done for now') ->> 'pending_count')::integer,
  1,
  'Member with active membership is unlinked and kept pending anonymization'
);

-- 4. Staff A (also a member) requests deletion -> member anonymized, auth.users preserved
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT is(
  (public.request_account_deletion('Remove member profile only') ->> 'auth_deleted')::boolean,
  false,
  'Active gym_staff user preserves auth.users when requesting member account deletion'
);

-- 5. Verify final DB state as postgres
RESET ROLE;

SELECT ok(
  (SELECT anonymized_at IS NOT NULL AND user_id IS NULL AND photo_path IS NULL FROM public.members WHERE id = 'ffffffff-1111-4111-8111-000000000001')
  AND NOT EXISTS (SELECT 1 FROM auth.users WHERE id = 'eeeeeeee-1111-4111-8111-000000000001'),
  'u1 member row is anonymized and auth.users row is deleted'
);

SELECT ok(
  (SELECT deletion_requested_at IS NOT NULL AND anonymized_at IS NULL AND user_id IS NULL FROM public.members WHERE id = 'ffffffff-1111-4111-8111-000000000002')
  AND EXISTS (SELECT 1 FROM auth.users WHERE id = '11111111-1111-4111-8111-111111111102'),
  'u2 stays un-anonymized while active membership exists, and Staff A auth.users remains intact'
);

SELECT * FROM finish(true);

ROLLBACK;
