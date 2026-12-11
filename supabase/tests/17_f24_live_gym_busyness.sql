BEGIN;

SET search_path TO public, extensions;

SELECT plan(11);

-- 1. Seeded Gym A defaults to busy_threshold = 25
SELECT is(
  (SELECT busy_threshold FROM public.gyms WHERE id = '11111111-1111-4111-8111-111111111100'),
  25,
  'gyms.busy_threshold defaults to 25'
);

-- 2. Owner A can update busy_threshold to 5 (minimum allowed), and < 5 is rejected
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);

SELECT is(
  (SELECT busy_threshold FROM public.update_gym_settings(
    '11111111-1111-4111-8111-111111111100',
    NULL,
    'Mon-Sun 06:00-22:00',
    '+251911223344',
    3,
    0,
    60,
    NULL,
    NULL,
    NULL,
    5
  )),
  5,
  'Owner A can update busy_threshold via update_gym_settings'
);

SELECT throws_ok(
  $$SELECT public.update_gym_settings('11111111-1111-4111-8111-111111111100', NULL, NULL, NULL, 3, 0, 60, NULL, NULL, NULL, 4)$$,
  '22023',
  NULL,
  'update_gym_settings rejects busy_threshold < 5'
);

-- Setup clean member & check-ins in Gym A as superuser
RESET ROLE;

INSERT INTO auth.users (id, phone, phone_confirmed_at, created_at, updated_at)
VALUES ('f2400000-0000-4000-8000-000000000001', '251911550001', now(), now(), now());

INSERT INTO public.members (id, gym_id, user_id, member_code, full_name, phone)
VALUES
  ('f2400000-0000-4000-8000-000000000011', '11111111-1111-4111-8111-111111111100', 'f2400000-0000-4000-8000-000000000001', 'M-BSY2222', 'Busy Member 1', '+251911550001'),
  ('f2400000-0000-4000-8000-000000000012', '11111111-1111-4111-8111-111111111100', NULL, 'M-BSY3333', 'Busy Member 2', '+251911550002'),
  ('f2400000-0000-4000-8000-000000000013', '11111111-1111-4111-8111-111111111100', NULL, 'M-BSY4444', 'Busy Member 3', '+251911550003'),
  ('f2400000-0000-4000-8000-000000000014', '11111111-1111-4111-8111-111111111100', NULL, 'M-BSY5555', 'Busy Member 4', '+251911550004');

-- Remove any recent seeded check-ins in Gym A so our count is deterministic
DELETE FROM public.check_ins
WHERE gym_id = '11111111-1111-4111-8111-111111111100'
  AND checked_in_at >= now() - interval '90 minutes';

-- Insert 2 valid recent check-ins (2/5 = 40% -> moderate), plus 1 voided, 1 denied, and 1 older than 90 mins (all excluded)
INSERT INTO public.check_ins (id, gym_id, member_id, checked_in_at, source, outcome, status_at_scan, status, voided_at)
VALUES
  ('f2400000-0000-4000-8000-000000000101', '11111111-1111-4111-8111-111111111100', 'f2400000-0000-4000-8000-000000000011', now() - interval '15 minutes', 'usb_scanner', 'admitted', 'active', 'valid', NULL),
  ('f2400000-0000-4000-8000-000000000102', '11111111-1111-4111-8111-111111111100', 'f2400000-0000-4000-8000-000000000012', now() - interval '45 minutes', 'usb_scanner', 'override', 'expired', 'valid', NULL),
  ('f2400000-0000-4000-8000-000000000103', '11111111-1111-4111-8111-111111111100', 'f2400000-0000-4000-8000-000000000013', now() - interval '10 minutes', 'usb_scanner', 'admitted', 'active', 'voided', now()),
  ('f2400000-0000-4000-8000-000000000104', '11111111-1111-4111-8111-111111111100', 'f2400000-0000-4000-8000-000000000014', now() - interval '20 minutes', 'usb_scanner', 'denied', 'expired', 'valid', NULL),
  ('f2400000-0000-4000-8000-000000000105', '11111111-1111-4111-8111-111111111100', 'f2400000-0000-4000-8000-000000000013', now() - interval '120 minutes', 'usb_scanner', 'admitted', 'active', 'valid', NULL);

-- 3. Gym A member can call get_gym_busyness and sees active_count=2, level='moderate', 17 hourly buckets (6..22)
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"f2400000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'f2400000-0000-4000-8000-000000000001', true);

SELECT is(
  (SELECT (res->>'active_count') || '|' || (res->>'busy_threshold') || '|' || (res->>'level')
   FROM (SELECT public.get_gym_busyness('11111111-1111-4111-8111-111111111100') AS res) s),
  '2|5|moderate',
  'get_gym_busyness counts only trailing 90m valid admitted/override check-ins and classifies moderate at 40%'
);

SELECT is(
  jsonb_array_length(public.get_gym_busyness('11111111-1111-4111-8111-111111111100')->'hourly_profile'),
  17,
  'hourly_profile returns 17 hourly buckets (06:00 through 22:00)'
);

-- 4. Adding 2 more valid check-ins (4/5 = 80%) transitions level to 'busy'
RESET ROLE;
INSERT INTO public.check_ins (id, gym_id, member_id, checked_in_at, source, outcome, status_at_scan, status, voided_at)
VALUES
  ('f2400000-0000-4000-8000-000000000106', '11111111-1111-4111-8111-111111111100', 'f2400000-0000-4000-8000-000000000013', now() - interval '5 minutes', 'usb_scanner', 'admitted', 'active', 'valid', NULL),
  ('f2400000-0000-4000-8000-000000000107', '11111111-1111-4111-8111-111111111100', 'f2400000-0000-4000-8000-000000000014', now() - interval '3 minutes', 'usb_scanner', 'admitted', 'active', 'valid', NULL);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"f2400000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'f2400000-0000-4000-8000-000000000001', true);

SELECT is(
  public.get_gym_busyness('11111111-1111-4111-8111-111111111100')->>'level',
  'busy',
  'get_gym_busyness classifies busy at >= 80%'
);

-- 5. Zero member PII keys in returned JSON + 7-day weekly_profiles & current_dow
SELECT is(
  (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(public.get_gym_busyness('11111111-1111-4111-8111-111111111100')) AS k),
  ARRAY['active_count', 'busy_threshold', 'current_dow', 'current_hour', 'hourly_profile', 'level', 'weekly_profiles'],
  'get_gym_busyness exposes only aggregate keys with zero member PII'
);

SELECT ok(
  ((public.get_gym_busyness('11111111-1111-4111-8111-111111111100')->>'current_dow')::integer BETWEEN 0 AND 6),
  'get_gym_busyness returns current_dow in 0..6'
);

SELECT is(
  (SELECT count(*)::integer
   FROM jsonb_each(public.get_gym_busyness('11111111-1111-4111-8111-111111111100')->'weekly_profiles') AS kv(k, v)
   WHERE k IN ('0', '1', '2', '3', '4', '5', '6')
     AND jsonb_array_length(v) = 17),
  7,
  'weekly_profiles contains all 7 weekdays ("0".."6") each with 17 hourly buckets (06:00..22:00)'
);

-- 6. Cross-tenant isolation: Gym A member cannot query Gym B busyness
SELECT throws_ok(
  $$SELECT public.get_gym_busyness('22222222-2222-4222-8222-222222222200')$$,
  '42501',
  NULL,
  'Gym A member cannot call get_gym_busyness for Gym B'
);

-- 7. Non-owner staff cannot update busy_threshold
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT throws_ok(
  $$SELECT public.update_gym_settings('11111111-1111-4111-8111-111111111100', NULL, NULL, NULL, 3, 0, 60, NULL, NULL, NULL, 20)$$,
  '42501',
  NULL,
  'Non-owner staff cannot update busy_threshold'
);

SELECT * FROM finish(true);

ROLLBACK;
