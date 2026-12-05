BEGIN;

SET search_path TO public, extensions;

SELECT plan(9);

-- ---------------------------------------------------------------------------
-- 1. Pre-create gym_staff with NULL user_id, then confirm auth.users phone
--    -> Direction A trigger links gym_staff.user_id and members.user_id
-- ---------------------------------------------------------------------------
INSERT INTO public.gym_staff (id, gym_id, user_id, full_name, phone, role, is_active)
VALUES (
  '99999999-9999-4999-8999-999999999001',
  '11111111-1111-4111-8111-111111111100',
  NULL,
  'Pre-created Staff',
  '+251911888888',
  'staff',
  true
);

INSERT INTO public.members (id, gym_id, user_id, member_code, full_name, phone)
VALUES (
  '99999999-9999-4999-8999-999999999002',
  '22222222-2222-4222-8222-222222222200',
  NULL,
  'M-TEST999',
  'Pre-created Member',
  '+251911888888'
);

-- Unconfirmed auth.users insert must NOT link user_id
INSERT INTO auth.users (
  instance_id, id, aud, role, phone, phone_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
VALUES (
  '00000000-0000-0000-0000-000000000000',
  '99999999-9999-4999-8999-999999999100',
  'authenticated',
  'authenticated',
  '251911888888',
  NULL,
  '{"provider":"phone","providers":["phone"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
);

SELECT is(
  (SELECT user_id FROM public.gym_staff WHERE id = '99999999-9999-4999-8999-999999999001'),
  NULL::uuid,
  'Unconfirmed auth.users phone insert does not link gym_staff'
);

SELECT is(
  (SELECT user_id FROM public.members WHERE id = '99999999-9999-4999-8999-999999999002'),
  NULL::uuid,
  'Unconfirmed auth.users phone insert does not link member'
);

-- Confirm phone -> Direction A trigger links both gym_staff and member rows
UPDATE auth.users
SET phone_confirmed_at = now()
WHERE id = '99999999-9999-4999-8999-999999999100';

SELECT is(
  (SELECT user_id FROM public.gym_staff WHERE id = '99999999-9999-4999-8999-999999999001'),
  '99999999-9999-4999-8999-999999999100'::uuid,
  'Confirmed auth.users phone links pre-created gym_staff.user_id'
);

SELECT is(
  (SELECT user_id FROM public.members WHERE id = '99999999-9999-4999-8999-999999999002'),
  '99999999-9999-4999-8999-999999999100'::uuid,
  'Confirmed auth.users phone links pre-created members.user_id'
);

-- ---------------------------------------------------------------------------
-- 2. Direction B: inserting a new gym_staff or member row for an already-confirmed
--    phone automatically links user_id (including multi-gym staff)
-- ---------------------------------------------------------------------------
INSERT INTO public.gym_staff (id, gym_id, user_id, full_name, phone, role, is_active)
VALUES (
  '99999999-9999-4999-8999-999999999003',
  '22222222-2222-4222-8222-222222222200',
  NULL,
  'Multi-gym Staff',
  '+251911888888',
  'owner',
  true
);

SELECT is(
  (SELECT user_id FROM public.gym_staff WHERE id = '99999999-9999-4999-8999-999999999003'),
  '99999999-9999-4999-8999-999999999100'::uuid,
  'Inserting gym_staff with already-confirmed phone links user_id automatically'
);

INSERT INTO public.members (id, gym_id, user_id, member_code, full_name, phone)
VALUES (
  '99999999-9999-4999-8999-999999999004',
  '11111111-1111-4111-8111-111111111100',
  NULL,
  'M-TEST888',
  'Cross-Gym Member',
  '+251911888888'
);

SELECT is(
  (SELECT user_id FROM public.members WHERE id = '99999999-9999-4999-8999-999999999004'),
  '99999999-9999-4999-8999-999999999100'::uuid,
  'Inserting member with already-confirmed phone links user_id automatically'
);

-- ---------------------------------------------------------------------------
-- 3. Multi-gym user sees both gyms via RLS
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"99999999-9999-4999-8999-999999999100","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999100', true);

SELECT is(
  (SELECT count(*)::integer FROM public.gym_staff WHERE user_id = '99999999-9999-4999-8999-999999999100'),
  2,
  'Multi-gym user sees both gym_staff memberships'
);

SELECT is(
  (SELECT count(*)::integer FROM public.gyms),
  2,
  'Multi-gym user sees both gyms under RLS'
);

RESET ROLE;

-- ---------------------------------------------------------------------------
-- 4. Invalid phone on gym_staff is rejected by CHECK constraint
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $$INSERT INTO public.gym_staff (gym_id, full_name, phone, role) VALUES ('11111111-1111-4111-8111-111111111100', 'Bad Phone', '0911000000', 'staff')$$,
  '23514',
  NULL,
  'gym_staff enforces Ethiopian phone CHECK constraint'
);

SELECT * FROM finish(true);

ROLLBACK;
