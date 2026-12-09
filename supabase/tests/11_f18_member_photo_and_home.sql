BEGIN;

SET search_path TO public, extensions;

SELECT plan(10);

-- Setup two linked member users in Gym A
INSERT INTO auth.users (id, phone, phone_confirmed_at, created_at, updated_at)
VALUES
  ('cccccccc-1111-4111-8111-000000000001', '251911990001', now(), now(), now()),
  ('cccccccc-1111-4111-8111-000000000002', '251911990002', now(), now(), now());

INSERT INTO public.members (id, gym_id, user_id, member_code, full_name, phone, updated_at)
VALUES
  (
    'dddddddd-1111-4111-8111-000000000001',
    '11111111-1111-4111-8111-111111111100',
    'cccccccc-1111-4111-8111-000000000001',
    'M-PHT2222',
    'Photo Member One',
    '+251911990001',
    now() - interval '1 hour'
  ),
  (
    'dddddddd-1111-4111-8111-000000000002',
    '11111111-1111-4111-8111-111111111100',
    'cccccccc-1111-4111-8111-000000000002',
    'M-PHT3333',
    'Photo Member Two',
    '+251911990002',
    now() - interval '1 hour'
  );

-- 1. Member One sets their own photo with valid <gym_id>/<member_id>/ path
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"cccccccc-1111-4111-8111-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'cccccccc-1111-4111-8111-000000000001', true);

SELECT is(
  (public.set_own_member_photo(
    'dddddddd-1111-4111-8111-000000000001',
    '11111111-1111-4111-8111-111111111100/dddddddd-1111-4111-8111-000000000001/avatar.jpg'
  )).photo_path,
  '11111111-1111-4111-8111-111111111100/dddddddd-1111-4111-8111-000000000001/avatar.jpg',
  'Member can set their own photo_path'
);

SELECT ok(
  (SELECT updated_at > now() - interval '5 minutes' FROM public.members WHERE id = 'dddddddd-1111-4111-8111-000000000001'),
  'set_own_member_photo bumps members.updated_at for scanner incremental sync'
);

SELECT throws_ok(
  $$SELECT public.set_own_member_photo('dddddddd-1111-4111-8111-000000000001', '22222222-2222-4222-8222-222222222200/other/avatar.jpg')$$,
  '22023',
  NULL,
  'set_own_member_photo rejects mismatched gym/member path prefix'
);

-- 2. Member Two cannot set Member One's photo
SELECT set_config('request.jwt.claims', '{"sub":"cccccccc-1111-4111-8111-000000000002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'cccccccc-1111-4111-8111-000000000002', true);

SELECT throws_ok(
  $$SELECT public.set_own_member_photo('dddddddd-1111-4111-8111-000000000001', '11111111-1111-4111-8111-111111111100/dddddddd-1111-4111-8111-000000000001/evil.jpg')$$,
  '42501',
  NULL,
  'Another member cannot set Member One photo'
);

-- 3. Staff A cannot set Member One's photo (ASSUMPTION A18)
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT throws_ok(
  $$SELECT public.set_own_member_photo('dddddddd-1111-4111-8111-000000000001', '11111111-1111-4111-8111-111111111100/dddddddd-1111-4111-8111-000000000001/staff.jpg')$$,
  '42501',
  NULL,
  'Gym staff cannot set member photo'
);

-- 4. Owner A cannot set Member One's photo, and can view the audit log entry
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);

SELECT throws_ok(
  $$SELECT public.set_own_member_photo('dddddddd-1111-4111-8111-000000000001', '11111111-1111-4111-8111-111111111100/dddddddd-1111-4111-8111-000000000001/owner.jpg')$$,
  '42501',
  NULL,
  'Gym owner cannot set member photo'
);

SELECT is(
  (SELECT count(*)::integer FROM public.audit_logs WHERE entity_id = 'dddddddd-1111-4111-8111-000000000001' AND action = 'set_own_member_photo'),
  1,
  'set_own_member_photo writes an audit_logs entry'
);

-- 5. Safe Storage RLS path helpers never throw on non-UUID paths and enforce ownership
SELECT is(
  private.is_staff_member_photo_path('11111111-1111-4111-8111-111111111100/dddddddd-1111-4111-8111-000000000001/avatar.jpg'),
  true,
  'Gym owner passes is_staff_member_photo_path for their gym'
);

SELECT is(
  private.is_staff_member_photo_path('not-a-uuid/logo.png'),
  false,
  'is_staff_member_photo_path returns false safely for non-UUID paths'
);

SELECT set_config('request.jwt.claims', '{"sub":"cccccccc-1111-4111-8111-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'cccccccc-1111-4111-8111-000000000001', true);

SELECT is(
  private.is_own_member_photo_path('11111111-1111-4111-8111-111111111100/dddddddd-1111-4111-8111-000000000001/avatar.jpg')
    AND NOT private.is_own_member_photo_path('not-a-uuid/file.jpg'),
  true,
  'is_own_member_photo_path allows own <gym_id>/<member_id>/ path and safely rejects non-UUID paths'
);

SELECT * FROM finish(true);

ROLLBACK;
