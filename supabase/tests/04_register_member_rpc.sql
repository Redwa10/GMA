BEGIN;

SET search_path TO public, extensions;

SELECT plan(14);

-- ---------------------------------------------------------------------------
-- 1. Staff A registers a new member atomically (member + membership + payment + audit)
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT is(
  (public.register_member(
    '11111111-1111-4111-8111-111111111100',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid,
    'Bekele Molla',
    '+251911777777',
    NULL,
    '11111111-1111-4111-8111-111111111201',
    1400.00,
    'cash',
    (now() AT TIME ZONE 'Africa/Addis_Ababa')::date
  ) ->> 'result'),
  'created',
  'Staff A can register a new member via register_member'
);

SELECT matches(
  (SELECT member_code FROM public.members WHERE gym_id = '11111111-1111-4111-8111-111111111100' AND phone = '+251911777777'),
  '^M-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{7}$',
  'Generated member_code matches M-XXXXXXX format'
);

SELECT is(
  (SELECT (ms.end_date - ms.start_date) FROM public.memberships ms JOIN public.members m ON m.id = ms.member_id WHERE m.phone = '+251911777777' AND m.gym_id = '11111111-1111-4111-8111-111111111100'),
  29,
  'Inclusive end_date = start_date + duration_days - 1 (30d plan -> +29 days)'
);

SELECT is(
  (SELECT p.expected_amount_birr::numeric(10,2) FROM public.payments p JOIN public.members m ON m.id = p.member_id WHERE m.phone = '+251911777777' AND m.gym_id = '11111111-1111-4111-8111-111111111100'),
  1500.00::numeric(10,2),
  'Payment records expected_amount_birr from plan price even when custom amount paid'
);

-- ---------------------------------------------------------------------------
-- 2. Idempotency: same request_id returns stored result and creates no extra rows
-- ---------------------------------------------------------------------------
SELECT is(
  (public.register_member(
    '11111111-1111-4111-8111-111111111100',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid,
    'Bekele Molla',
    '+251911777777',
    NULL,
    '11111111-1111-4111-8111-111111111201',
    1400.00,
    'cash',
    (now() AT TIME ZONE 'Africa/Addis_Ababa')::date
  ) ->> 'result'),
  'created',
  'Repeated request_id returns stored created result'
);

SELECT is(
  (SELECT count(*)::integer FROM public.members WHERE gym_id = '11111111-1111-4111-8111-111111111100' AND phone = '+251911777777'),
  1,
  'Idempotency prevents duplicate member creation'
);

-- ---------------------------------------------------------------------------
-- 3. Duplicate phone with different request_id returns { result: 'exists', member_id }
-- ---------------------------------------------------------------------------
SELECT is(
  (public.register_member(
    '11111111-1111-4111-8111-111111111100',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'::uuid,
    'Duplicate Person',
    '+251911777777',
    NULL,
    '11111111-1111-4111-8111-111111111201',
    1500.00,
    'mobile_money',
    NULL
  ) ->> 'result'),
  'exists',
  'Duplicate phone within same gym returns exists'
);

-- ---------------------------------------------------------------------------
-- 4. Validation checks: amount_birr > 0, phone format, start_date +/- 30 days
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $$SELECT public.register_member('11111111-1111-4111-8111-111111111100', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'::uuid, 'Zero Pay', '+251911777778', NULL, '11111111-1111-4111-8111-111111111201', 0, 'cash', NULL)$$,
  '22023',
  NULL,
  'register_member rejects amount_birr <= 0'
);

SELECT throws_ok(
  $$SELECT public.register_member('11111111-1111-4111-8111-111111111100', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4'::uuid, 'Bad Phone', '0911777778', NULL, '11111111-1111-4111-8111-111111111201', 1500, 'cash', NULL)$$,
  '22023',
  NULL,
  'register_member rejects invalid Ethiopian phone'
);

SELECT throws_ok(
  $$SELECT public.register_member('11111111-1111-4111-8111-111111111100', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5'::uuid, 'Too Old', '+251911777778', NULL, '11111111-1111-4111-8111-111111111201', 1500, 'cash', ((now() AT TIME ZONE 'Africa/Addis_Ababa')::date - 31))$$,
  '22023',
  NULL,
  'register_member rejects start_date older than 30 days'
);

SELECT throws_ok(
  $$SELECT public.register_member('11111111-1111-4111-8111-111111111100', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6'::uuid, 'Too Future', '+251911777778', NULL, '11111111-1111-4111-8111-111111111201', 1500, 'cash', ((now() AT TIME ZONE 'Africa/Addis_Ababa')::date + 31))$$,
  '22023',
  NULL,
  'register_member rejects start_date more than 30 days in future'
);

-- ---------------------------------------------------------------------------
-- 5. Audit log written (checked as Owner A) & cross-tenant Staff B denied
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);

SELECT is(
  (SELECT count(*)::integer FROM public.audit_logs WHERE gym_id = '11111111-1111-4111-8111-111111111100' AND action = 'register_member'),
  1,
  'register_member writes an audit_logs entry'
);

SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222202","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222202', true);

SELECT throws_ok(
  $$SELECT public.register_member('11111111-1111-4111-8111-111111111100', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7'::uuid, 'Cross Tenant', '+251911777779', NULL, '11111111-1111-4111-8111-111111111201', 1500, 'cash', NULL)$$,
  '42501',
  NULL,
  'Staff B cannot call register_member for Gym A'
);

-- Member A2 (non-staff) cannot call register_member
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111112","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111112', true);

SELECT throws_ok(
  $$SELECT public.register_member('11111111-1111-4111-8111-111111111100', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8'::uuid, 'Member Hack', '+251911777779', NULL, '11111111-1111-4111-8111-111111111201', 1500, 'cash', NULL)$$,
  '42501',
  NULL,
  'Member A2 cannot call register_member'
);

SELECT * FROM finish(true);

ROLLBACK;
