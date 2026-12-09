BEGIN;

SET search_path TO public, extensions;

SELECT plan(9);

-- Pre-create an auth.users row to verify automatic owner pre-linking on platform_create_gym
INSERT INTO auth.users (id, phone, phone_confirmed_at, created_at, updated_at)
VALUES ('f2300000-0000-4000-8000-000000000099', '251911660099', now(), now(), now());

-- 1. Non-admin gym owner cannot call platform_create_gym or platform_list_gyms_overview
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);

SELECT throws_ok(
  $$SELECT public.platform_create_gym('Unauthorized Gym', 'unauth-gym', 'Owner', '+251911660001')$$,
  '42501',
  NULL,
  'Gym owner cannot call platform_create_gym'
);

SELECT throws_ok(
  $$SELECT * FROM public.platform_list_gyms_overview()$$,
  '42501',
  NULL,
  'Gym owner cannot call platform_list_gyms_overview'
);

-- 2. Platform admin can create a new gym with starter plans & auto-linked owner
SELECT set_config('request.jwt.claims', '{"sub":"99999999-9999-4999-8999-999999999999","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999999', true);

SELECT is(
  (SELECT (res->>'slug') || '|' || (res->>'plans_created') || '|' || (res->>'owner_user_id')
   FROM (
     SELECT public.platform_create_gym(
       'Kazanchis Strength',
       'kazanchis-strength',
       'Dawit Owner',
       '+251911660099',
       'Africa/Addis_Ababa',
       125.00,
       true
     ) AS res
   ) s),
  'kazanchis-strength|3|f2300000-0000-4000-8000-000000000099',
  'Platform admin creates gym, seeds 3 default plans, and auto-links existing owner user_id'
);

-- 3. Duplicate slug is rejected with 23505
SELECT throws_ok(
  $$SELECT public.platform_create_gym('Duplicate Gym', 'kazanchis-strength', 'Other Owner', '+251911660088')$$,
  '23505',
  NULL,
  'platform_create_gym rejects duplicate slug'
);

-- 4. Audit log entry written for platform_create_gym
SELECT is(
  (SELECT count(*)::integer
   FROM public.audit_logs al
   JOIN public.gyms g ON g.id = al.gym_id
   WHERE g.slug = 'kazanchis-strength'
     AND al.action = 'platform_create_gym'),
  1,
  'platform_create_gym writes an audit_logs entry'
);

-- 5. Platform admin can update gym billing rate (audited)
SELECT is(
  (SELECT (public.platform_update_gym_billing_rate(id, 175.50)).billing_rate_birr
   FROM public.gyms
   WHERE slug = 'kazanchis-strength'),
  175.50::numeric(10, 2),
  'Platform admin can update gym billing_rate_birr'
);

-- 6. Platform admin can update app_config.min_scanner_version
SELECT is(
  (public.platform_update_app_config('1.2.0')).min_scanner_version,
  '1.2.0',
  'Platform admin can update app_config.min_scanner_version'
);

SELECT throws_ok(
  $$SELECT public.platform_update_app_config('not-semver')$$,
  '22023',
  NULL,
  'platform_update_app_config rejects non-semver strings'
);

-- 7. platform_list_gyms_overview includes the newly created gym
SELECT ok(
  EXISTS (
    SELECT 1
    FROM public.platform_list_gyms_overview() o
    WHERE o.slug = 'kazanchis-strength'
      AND o.billing_rate_birr = 175.50
      AND o.owner_linked = true
  ),
  'platform_list_gyms_overview returns newly created gym with updated rate and linked owner'
);

SELECT * FROM finish(true);

ROLLBACK;
