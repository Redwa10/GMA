BEGIN;

SET search_path TO public, extensions;

SELECT plan(19);

-- ---------------------------------------------------------------------------
-- 1. Gym A owner can create, update, pause/activate plans + audit logs written
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);

SELECT is(
  (SELECT name FROM public.create_plan('11111111-1111-4111-8111-111111111100', 'Student Monthly', 30, 1100.00)),
  'Student Monthly',
  'Owner A can create a plan via create_plan RPC'
);

SELECT is(
  (SELECT count(*)::integer FROM public.audit_logs WHERE gym_id = '11111111-1111-4111-8111-111111111100' AND action = 'create_plan'),
  1,
  'create_plan writes an audit_logs entry'
);

SELECT is(
  (SELECT price_birr::numeric(10,2) FROM public.update_plan('11111111-1111-4111-8111-111111111100', '11111111-1111-4111-8111-111111111201', 'Monthly Unlimited', 30, 1750.00)),
  1750.00::numeric(10,2),
  'Owner A can update an existing Gym A plan'
);

SELECT is(
  (SELECT is_active FROM public.set_plan_active('11111111-1111-4111-8111-111111111100', '11111111-1111-4111-8111-111111111201', false)),
  false,
  'Owner A can pause a Gym A plan'
);

SELECT is(
  (SELECT is_active FROM public.set_plan_active('11111111-1111-4111-8111-111111111100', '11111111-1111-4111-8111-111111111201', true)),
  true,
  'Owner A can re-activate a Gym A plan'
);

SELECT is(
  (SELECT count(*)::integer FROM public.audit_logs WHERE gym_id = '11111111-1111-4111-8111-111111111100' AND action IN ('update_plan', 'pause_plan', 'activate_plan')),
  3,
  'update_plan, pause_plan, and activate_plan write audit_logs entries'
);

-- ---------------------------------------------------------------------------
-- 2. Gym A owner can update gym settings + audit log written
-- ---------------------------------------------------------------------------
SELECT is(
  (SELECT expiring_threshold_days FROM public.update_gym_settings(
    '11111111-1111-4111-8111-111111111100',
    'https://example.invalid/addis-iron/new-logo.png',
    'Mon-Sun 06:00-22:00',
    '+251911223344',
    5,
    0,
    45
  )),
  5,
  'Owner A can update Gym A settings via update_gym_settings RPC'
);

SELECT is(
  (SELECT count(*)::integer FROM public.audit_logs WHERE gym_id = '11111111-1111-4111-8111-111111111100' AND action = 'update_gym_settings'),
  1,
  'update_gym_settings writes an audit_logs entry'
);

-- ---------------------------------------------------------------------------
-- 3. Validation bounds enforced
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $$SELECT public.create_plan('11111111-1111-4111-8111-111111111100', 'Bad Duration', 0, 100)$$,
  '22023',
  NULL,
  'create_plan rejects duration_days <= 0'
);

SELECT throws_ok(
  $$SELECT public.create_plan('11111111-1111-4111-8111-111111111100', 'Negative Price', 30, -10)$$,
  '22023',
  NULL,
  'create_plan rejects negative price_birr'
);

SELECT throws_ok(
  $$SELECT public.update_gym_settings('11111111-1111-4111-8111-111111111100', NULL, NULL, '0911000000', 3, 0, 60)$$,
  '22023',
  NULL,
  'update_gym_settings rejects invalid Ethiopian support_phone'
);

SELECT throws_ok(
  $$SELECT public.update_gym_settings('11111111-1111-4111-8111-111111111100', NULL, NULL, '+251911000000', 3, 0, 0)$$,
  '22023',
  NULL,
  'update_gym_settings rejects duplicate_scan_window_mins <= 0'
);

SELECT throws_ok(
  $$SELECT public.update_gym_settings('11111111-1111-4111-8111-111111111100', NULL, NULL, NULL, -1, 0, 60)$$,
  '22023',
  NULL,
  'update_gym_settings rejects negative expiring_threshold_days'
);

-- ---------------------------------------------------------------------------
-- 4. Non-owner staff (Staff A) denied on all plan and settings RPCs
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT throws_ok(
  $$SELECT public.create_plan('11111111-1111-4111-8111-111111111100', 'Staff Plan', 30, 500)$$,
  '42501',
  NULL,
  'Staff A cannot call create_plan'
);

SELECT throws_ok(
  $$SELECT public.update_plan('11111111-1111-4111-8111-111111111100', '11111111-1111-4111-8111-111111111201', 'Hacked', 30, 1)$$,
  '42501',
  NULL,
  'Staff A cannot call update_plan'
);

SELECT throws_ok(
  $$SELECT public.set_plan_active('11111111-1111-4111-8111-111111111100', '11111111-1111-4111-8111-111111111201', false)$$,
  '42501',
  NULL,
  'Staff A cannot call set_plan_active'
);

SELECT throws_ok(
  $$SELECT public.update_gym_settings('11111111-1111-4111-8111-111111111100', NULL, NULL, NULL, 3, 0, 60)$$,
  '42501',
  NULL,
  'Staff A cannot call update_gym_settings'
);

-- ---------------------------------------------------------------------------
-- 5. Cross-tenant Owner (Owner B) denied on Gym A RPCs
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222201","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222201', true);

SELECT throws_ok(
  $$SELECT public.create_plan('11111111-1111-4111-8111-111111111100', 'Cross Tenant', 30, 100)$$,
  '42501',
  NULL,
  'Owner B cannot call create_plan for Gym A'
);

SELECT throws_ok(
  $$SELECT public.update_gym_settings('11111111-1111-4111-8111-111111111100', NULL, NULL, NULL, 3, 0, 60)$$,
  '42501',
  NULL,
  'Owner B cannot call update_gym_settings for Gym A'
);

SELECT * FROM finish(true);

ROLLBACK;
