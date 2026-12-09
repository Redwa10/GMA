BEGIN;

SET search_path TO public, extensions;

SELECT plan(10);

-- 1. Ethiopian calendar reference vectors & Nehase+Pagume range (A2, A3)
SELECT is(
  private.ethiopian_to_gregorian(2016, 1, 1),
  DATE '2023-09-12',
  'Meskerem 1, 2016 E.C. converts to 2023-09-12'
);

SELECT is(
  private.ethiopian_to_gregorian(2019, 1, 1),
  DATE '2026-09-11',
  'Meskerem 1, 2019 E.C. converts to 2026-09-11'
);

SELECT is(
  (SELECT period_start::text || '..' || period_end::text
   FROM private.billing_period_range(2015, 12)),
  '2023-08-07..2023-09-11',
  'Billing month 12 in leap year 2015 E.C. extends through 6-day Pagume'
);

SELECT is(
  (SELECT period_start::text || '..' || period_end::text
   FROM private.billing_period_range(2016, 12)),
  '2024-08-07..2024-09-10',
  'Billing month 12 in non-leap year 2016 E.C. extends through 5-day Pagume'
);

-- Setup a fresh isolated gym for exact billing counts (including anonymized & voided)
INSERT INTO public.gyms (id, name, slug, billing_rate_birr)
VALUES ('eeeeeeee-1111-4111-8111-000000000001', 'Billing Test Gym', 'billing-test-gym', 150.00);

INSERT INTO public.plans (id, gym_id, name, duration_days, price_birr)
VALUES ('eeeeeeee-2222-4222-8222-000000000001', 'eeeeeeee-1111-4111-8111-000000000001', 'Monthly', 30, 1500.00);

INSERT INTO public.gym_staff (id, gym_id, user_id, full_name, phone, role, is_active)
VALUES (
  'eeeeeeee-3333-4333-8333-000000000001',
  'eeeeeeee-1111-4111-8111-000000000001',
  '11111111-1111-4111-8111-111111111101',
  'Billing Owner',
  '+251911880001',
  'owner',
  true
);

-- Insert 3 members:
--   M1: active valid membership overlapping Meskerem 2019 (2026-09-11..2026-10-10) + second valid membership (distinct count = 1)
--   M2: anonymized member with valid membership overlapping Meskerem 2019 (MUST count -> total 2)
--   M3: voided membership overlapping Meskerem 2019 (MUST NOT count)
INSERT INTO public.members (id, gym_id, member_code, full_name, phone, anonymized_at)
VALUES
  ('eeeeeeee-4444-4444-8444-000000000001', 'eeeeeeee-1111-4111-8111-000000000001', 'M-BIL2222', 'Billable Active', '+251911880011', NULL),
  ('eeeeeeee-4444-4444-8444-000000000002', 'eeeeeeee-1111-4111-8111-000000000001', 'M-BIL3333', 'Deleted Member', NULL, now()),
  ('eeeeeeee-4444-4444-8444-000000000003', 'eeeeeeee-1111-4111-8111-000000000001', 'M-BIL4444', 'Voided Only', '+251911880013', NULL);

INSERT INTO public.memberships (gym_id, member_id, plan_id, start_date, end_date, status, created_by)
VALUES
  ('eeeeeeee-1111-4111-8111-000000000001', 'eeeeeeee-4444-4444-8444-000000000001', 'eeeeeeee-2222-4222-8222-000000000001', DATE '2026-09-01', DATE '2026-09-15', 'valid', '11111111-1111-4111-8111-111111111101'),
  ('eeeeeeee-1111-4111-8111-000000000001', 'eeeeeeee-4444-4444-8444-000000000001', 'eeeeeeee-2222-4222-8222-000000000001', DATE '2026-09-16', DATE '2026-10-15', 'valid', '11111111-1111-4111-8111-111111111101'),
  ('eeeeeeee-1111-4111-8111-000000000001', 'eeeeeeee-4444-4444-8444-000000000002', 'eeeeeeee-2222-4222-8222-000000000001', DATE '2026-10-10', DATE '2026-11-08', 'valid', '11111111-1111-4111-8111-111111111101'),
  ('eeeeeeee-1111-4111-8111-000000000001', 'eeeeeeee-4444-4444-8444-000000000003', 'eeeeeeee-2222-4222-8222-000000000001', DATE '2026-09-12', DATE '2026-10-11', 'voided', '11111111-1111-4111-8111-111111111101');

-- 2. Gym owner can view get_billing_preview (count=2, amount=300.00), but CANNOT finalize
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);

SELECT is(
  (SELECT live_member_count::text || '|' || live_amount_birr::text
   FROM public.get_billing_preview('eeeeeeee-1111-4111-8111-000000000001', 2019, 1)),
  '2|300.00',
  'Owner preview counts distinct valid members (including anonymized, excluding voided)'
);

SELECT throws_ok(
  $$SELECT public.finalize_billing_period('eeeeeeee-1111-4111-8111-000000000001', 2019, 1)$$,
  '42501',
  NULL,
  'Gym owner cannot finalize_billing_period (platform_admin only)'
);

-- 3. Platform admin can finalize_billing_period and advance status draft -> sent -> paid
SELECT set_config('request.jwt.claims', '{"sub":"99999999-9999-4999-8999-999999999999","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999999', true);

SELECT is(
  (SELECT (bp).member_count::text || '|' || (bp).amount_birr::text || '|' || (bp).status
   FROM (SELECT public.finalize_billing_period('eeeeeeee-1111-4111-8111-000000000001', 2019, 1) AS bp) s),
  '2|300.00|draft',
  'Platform admin finalizes billing period with immutable snapshot'
);

SELECT throws_ok(
  $$SELECT public.finalize_billing_period('eeeeeeee-1111-4111-8111-000000000001', 2019, 1)$$,
  '23505',
  NULL,
  'Re-finalizing the same billing period is rejected (immutable snapshot)'
);

SELECT is(
  (SELECT (public.update_billing_period_status(id, 'paid')).status
   FROM public.billing_periods
   WHERE gym_id = 'eeeeeeee-1111-4111-8111-000000000001'
     AND eth_year = 2019
     AND eth_month = 1),
  'paid',
  'Platform admin can update billing period status to paid'
);

SELECT is(
  (SELECT count(*)::integer
   FROM public.audit_logs
   WHERE gym_id = 'eeeeeeee-1111-4111-8111-000000000001'
     AND action IN ('finalize_billing_period', 'update_billing_period_status')),
  2,
  'finalize_billing_period and update_billing_period_status write audit_logs entries'
);

SELECT * FROM finish(true);

ROLLBACK;
