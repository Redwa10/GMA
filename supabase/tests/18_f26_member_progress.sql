BEGIN;

SET search_path TO public, extensions;

SELECT plan(10);

-- Setup two authenticated members in Gym A
INSERT INTO auth.users (id, phone, phone_confirmed_at, created_at, updated_at)
VALUES
  ('f2600000-0000-4000-8000-000000000001', '251911440001', now(), now(), now()),
  ('f2600000-0000-4000-8000-000000000002', '251911440002', now(), now(), now());

INSERT INTO public.members (id, gym_id, user_id, member_code, full_name, phone)
VALUES
  ('f2600000-0000-4000-8000-000000000011', '11111111-1111-4111-8111-111111111100', 'f2600000-0000-4000-8000-000000000001', 'M-PRG2222', 'Progress Member One', '+251911440001'),
  ('f2600000-0000-4000-8000-000000000012', '11111111-1111-4111-8111-111111111100', 'f2600000-0000-4000-8000-000000000002', 'M-PRG3333', 'Progress Member Two', '+251911440002');

-- 1. Member One logs weight + height -> persists members.height_cm and returns log row
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"f2600000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'f2600000-0000-4000-8000-000000000001', true);

SELECT is(
  (public.log_member_weight('f2600000-0000-4000-8000-000000000011', 74.50, 176.0, DATE '2026-12-10')).weight_kg,
  74.50::numeric(5, 2),
  'Member One can log weight and height'
);

SELECT is(
  (SELECT height_cm FROM public.members WHERE id = 'f2600000-0000-4000-8000-000000000011'),
  176.0::numeric(5, 1),
  'log_member_weight persists height_cm on members row'
);

-- 2. Same-day logging cleanly upserts instead of duplicating
SELECT is(
  (public.log_member_weight('f2600000-0000-4000-8000-000000000011', 74.20, NULL, DATE '2026-12-10')).weight_kg,
  74.20::numeric(5, 2),
  'Logging a second weight on the same date upserts weight_kg'
);

SELECT is(
  (SELECT jsonb_array_length(public.get_member_progress('f2600000-0000-4000-8000-000000000011', 60)->'logs')),
  1,
  'Same-day upsert keeps a single row for that date'
);

-- 3. Out-of-range weight and height rejected with 22023
SELECT throws_ok(
  $$SELECT public.log_member_weight('f2600000-0000-4000-8000-000000000011', 15, 176.0, DATE '2026-12-11')$$,
  '22023',
  NULL,
  'log_member_weight rejects weight_kg < 25'
);

SELECT throws_ok(
  $$SELECT public.log_member_weight('f2600000-0000-4000-8000-000000000011', 74, 280.0, DATE '2026-12-11')$$,
  '22023',
  NULL,
  'log_member_weight rejects height_cm > 250'
);

-- 4. Cross-member isolation: Member Two cannot read, write, or delete Member One's logs
SELECT set_config('request.jwt.claims', '{"sub":"f2600000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'f2600000-0000-4000-8000-000000000002', true);

SELECT is(
  (SELECT count(*)::integer FROM public.member_weight_logs WHERE member_id = 'f2600000-0000-4000-8000-000000000011'),
  0,
  'Member Two cannot SELECT Member One weight logs via RLS'
);

SELECT throws_ok(
  $$SELECT public.get_member_progress('f2600000-0000-4000-8000-000000000011', 60)$$,
  '42501',
  NULL,
  'Member Two cannot call get_member_progress for Member One'
);

SELECT throws_ok(
  $$SELECT public.log_member_weight('f2600000-0000-4000-8000-000000000011', 80, NULL, DATE '2026-12-11')$$,
  '42501',
  NULL,
  'Member Two cannot call log_member_weight for Member One'
);

-- 5. Member One can delete their own log entry
SELECT set_config('request.jwt.claims', '{"sub":"f2600000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', 'f2600000-0000-4000-8000-000000000001', true);

SELECT is(
  (SELECT public.delete_member_weight_log(
    'f2600000-0000-4000-8000-000000000011',
    id
  ) FROM public.member_weight_logs WHERE member_id = 'f2600000-0000-4000-8000-000000000011' LIMIT 1),
  true,
  'Member One can delete their own weight log entry'
);

SELECT * FROM finish(true);

ROLLBACK;
