BEGIN;

SET search_path TO public, extensions;

SELECT plan(10);

-- ---------------------------------------------------------------------------
-- 1. Direction A: Member rows exist BEFORE auth.users phone confirmation
--    Multi-gym member (+251911880001) in Gym A and Gym B, plus an anonymized row
-- ---------------------------------------------------------------------------
INSERT INTO public.members (id, gym_id, member_code, full_name, phone)
VALUES
  ('aaaaaaaa-1111-4111-8111-000000000001', '11111111-1111-4111-8111-111111111100', 'M-ABK2222', 'Member Multi', '+251911880001'),
  ('aaaaaaaa-2222-4222-8222-000000000002', '22222222-2222-4222-8222-222222222200', 'M-ABK3333', 'Member Multi', '+251911880001');

INSERT INTO public.members (id, gym_id, member_code, full_name, phone, anonymized_at)
VALUES
  ('aaaaaaaa-1111-4111-8111-000000000003', '11111111-1111-4111-8111-111111111100', 'M-ABK4444', 'Anonymized Member', '+251911880002', now());

-- Confirm auth.users rows (Supabase stores auth phone without leading '+')
INSERT INTO auth.users (id, phone, phone_confirmed_at, created_at, updated_at)
VALUES
  ('bbbbbbbb-1111-4111-8111-000000000001', '251911880001', now(), now(), now()),
  ('bbbbbbbb-1111-4111-8111-000000000002', '251911880002', now(), now(), now());

SELECT is(
  (SELECT count(*)::integer FROM public.members WHERE phone_digits = '251911880001' AND user_id = 'bbbbbbbb-1111-4111-8111-000000000001'),
  2,
  'Direction A: confirming auth user links all matching non-anonymized member rows across gyms'
);

SELECT is(
  (SELECT user_id FROM public.members WHERE id = 'aaaaaaaa-1111-4111-8111-000000000003'),
  NULL::uuid,
  'Direction A: anonymized member rows are never linked on phone confirmation'
);

-- ---------------------------------------------------------------------------
-- 2. Direction B2: auth.users confirmed BEFORE member insert or phone update
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, phone, phone_confirmed_at, created_at, updated_at)
VALUES
  ('bbbbbbbb-1111-4111-8111-000000000003', '251911880003', now(), now(), now()),
  ('bbbbbbbb-1111-4111-8111-000000000004', '251911880004', now(), now(), now());

INSERT INTO public.members (id, gym_id, member_code, full_name, phone)
VALUES
  ('aaaaaaaa-1111-4111-8111-000000000004', '11111111-1111-4111-8111-111111111100', 'M-ABK5555', 'Late Registered', '+251911880003');

SELECT is(
  (SELECT user_id FROM public.members WHERE id = 'aaaaaaaa-1111-4111-8111-000000000004'),
  'bbbbbbbb-1111-4111-8111-000000000003'::uuid,
  'Direction B2 (insert): new member row links automatically to existing confirmed auth user'
);

-- Update phone to another confirmed user -> re-links user_id
UPDATE public.members
SET phone = '+251911880004'
WHERE id = 'aaaaaaaa-1111-4111-8111-000000000004';

SELECT is(
  (SELECT user_id FROM public.members WHERE id = 'aaaaaaaa-1111-4111-8111-000000000004'),
  'bbbbbbbb-1111-4111-8111-000000000004'::uuid,
  'Direction B2 (update): updating member phone re-links user_id to matching confirmed auth user'
);

-- ---------------------------------------------------------------------------
-- 3. SMS Rate Limiting (5 per phone / 15 mins) & privileges
-- ---------------------------------------------------------------------------
SELECT is(
  (public.check_sms_rate_limit('251911880099', '1.2.3.4', 5, 20, 15) ->> 'allowed')::boolean,
  true,
  'check_sms_rate_limit allows 1st OTP request'
);

SELECT public.check_sms_rate_limit('251911880099', '1.2.3.4', 5, 20, 15);
SELECT public.check_sms_rate_limit('251911880099', '1.2.3.4', 5, 20, 15);
SELECT public.check_sms_rate_limit('251911880099', '1.2.3.4', 5, 20, 15);
SELECT public.check_sms_rate_limit('251911880099', '1.2.3.4', 5, 20, 15);

SELECT is(
  public.check_sms_rate_limit('251911880099', '1.2.3.4', 5, 20, 15) ->> 'reason',
  'phone_rate_limit',
  'check_sms_rate_limit blocks 6th OTP request for same phone within 15m'
);

SELECT ok(
  NOT has_function_privilege('authenticated', 'public.check_sms_rate_limit(text, text, integer, integer, integer)', 'EXECUTE'),
  'authenticated role cannot execute check_sms_rate_limit'
);

-- ---------------------------------------------------------------------------
-- 4. Public gym landing & sitemap RPCs (anon-executable)
-- ---------------------------------------------------------------------------
SET LOCAL ROLE anon;

SELECT ok(
  (SELECT count(*) FROM public.list_public_gyms()) >= 2,
  'anon can list public gym slugs for sitemap.xml'
);

SELECT is(
  (SELECT slug FROM public.get_public_gym_landing((SELECT slug FROM public.list_public_gyms() LIMIT 1))),
  (SELECT slug FROM public.list_public_gyms() LIMIT 1),
  'anon can look up public gym landing metadata by slug'
);

SELECT is(
  (SELECT count(*)::integer FROM public.get_public_gym_landing('nonexistent-gym-slug-xyz')),
  0,
  'get_public_gym_landing returns 0 rows for unknown slug'
);

SELECT * FROM finish(true);

ROLLBACK;
