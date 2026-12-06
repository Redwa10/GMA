BEGIN;

SET search_path TO public, extensions;

SELECT plan(12);

-- Ensure Owner A (11111111-1111-4111-8111-111111111301) is the sole active owner of Gym A
-- for deterministic last-owner guard testing inside this rolled-back transaction.
UPDATE public.gym_staff
SET is_active = false
WHERE gym_id = '11111111-1111-4111-8111-111111111100'
  AND role = 'owner'
  AND id <> '11111111-1111-4111-8111-111111111301';

-- Insert a test auth.sessions row for seeded Staff A (user_id 11111111-1111-4111-8111-111111111102)
INSERT INTO auth.sessions (id, user_id, created_at, updated_at)
VALUES (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa9001'::uuid,
  '11111111-1111-4111-8111-111111111102'::uuid,
  now(),
  now()
)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 1. Staff A (non-owner) cannot create staff
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT throws_ok(
  $$SELECT public.create_staff_member('11111111-1111-4111-8111-111111111100', 'New Desk', '+251911770001', 'staff')$$,
  '42501',
  NULL,
  'Non-owner staff cannot call create_staff_member'
);

-- ---------------------------------------------------------------------------
-- 2. Owner A validations and create_staff_member
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);

SELECT throws_ok(
  $$SELECT public.create_staff_member('11111111-1111-4111-8111-111111111100', 'Bad Phone', '0911770001', 'staff')$$,
  '22023',
  NULL,
  'create_staff_member rejects invalid Ethiopian phone format'
);

SELECT is(
  (public.create_staff_member(
    '11111111-1111-4111-8111-111111111100',
    'Selamawit Desk',
    '+251911770001',
    'staff'
  )).full_name,
  'Selamawit Desk',
  'Owner A can create a new staff account'
);

SELECT throws_ok(
  $$SELECT public.create_staff_member('11111111-1111-4111-8111-111111111100', 'Dup Phone', '+251911770001', 'staff')$$,
  '23505',
  NULL,
  'create_staff_member rejects duplicate phone in the same gym'
);

-- ---------------------------------------------------------------------------
-- 3. update_staff_member & last-owner demotion guard
-- ---------------------------------------------------------------------------
SELECT is(
  (public.update_staff_member(
    '11111111-1111-4111-8111-111111111100',
    (SELECT id FROM public.gym_staff WHERE gym_id = '11111111-1111-4111-8111-111111111100' AND phone = '+251911770001'),
    'Selamawit Lead',
    'owner'
  )).role,
  'owner',
  'Owner A can update staff full_name and promote role to owner'
);

SELECT is(
  (public.update_staff_member(
    '11111111-1111-4111-8111-111111111100',
    (SELECT id FROM public.gym_staff WHERE gym_id = '11111111-1111-4111-8111-111111111100' AND phone = '+251911770001'),
    'Selamawit Desk',
    'staff'
  )).role,
  'staff',
  'Owner A can demote secondary owner back to staff'
);

SELECT throws_ok(
  $$SELECT public.update_staff_member(
    '11111111-1111-4111-8111-111111111100',
    '11111111-1111-4111-8111-111111111301',
    'Owner A',
    'staff'
  )$$,
  '22023',
  NULL,
  'Cannot demote the last active owner of the gym'
);

-- ---------------------------------------------------------------------------
-- 4. set_staff_active: self-deactivation guard, session revocation, reactivate
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $$SELECT public.set_staff_active('11111111-1111-4111-8111-111111111100', '11111111-1111-4111-8111-111111111301', false)$$,
  '22023',
  NULL,
  'Owner cannot deactivate their own account'
);

SELECT is(
  (public.set_staff_active(
    '11111111-1111-4111-8111-111111111100',
    '11111111-1111-4111-8111-111111111302',
    false
  )).is_active,
  false,
  'Owner A can deactivate Staff A'
);

SELECT is(
  (public.set_staff_active(
    '11111111-1111-4111-8111-111111111100',
    '11111111-1111-4111-8111-111111111302',
    true
  )).is_active,
  true,
  'Owner A can reactivate Staff A'
);

-- ---------------------------------------------------------------------------
-- 5. Cross-tenant isolation: Owner B cannot manage Gym A staff
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222201","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222201', true);

SELECT throws_ok(
  $$SELECT public.set_staff_active('11111111-1111-4111-8111-111111111100', '11111111-1111-4111-8111-111111111302', false)$$,
  '42501',
  NULL,
  'Owner B cannot deactivate Gym A staff'
);

RESET ROLE;
SELECT is(
  (SELECT count(*)::integer FROM auth.sessions WHERE user_id = '11111111-1111-4111-8111-111111111102'::uuid),
  0,
  'Deactivating Staff A with no other active gym or member context revokes auth.sessions'
);

SELECT * FROM finish(true);

ROLLBACK;
