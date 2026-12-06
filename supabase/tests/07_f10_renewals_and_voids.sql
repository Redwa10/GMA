BEGIN;

SET search_path TO public, extensions;

SELECT plan(14);

-- ---------------------------------------------------------------------------
-- Setup synthetic active and expired members + old check-in for 10m window test
-- ---------------------------------------------------------------------------
INSERT INTO public.members (id, gym_id, member_code, full_name, phone)
VALUES
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeee0001', '11111111-1111-4111-8111-111111111100', 'M-RENW222', 'Active Renew', '+251911550001'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeee0002', '11111111-1111-4111-8111-111111111100', 'M-RENW333', 'Expired Renew', '+251911550002');

INSERT INTO public.memberships (id, gym_id, member_id, plan_id, start_date, end_date, status)
VALUES
  (
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee1001',
    '11111111-1111-4111-8111-111111111100',
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee0001',
    '11111111-1111-4111-8111-111111111201',
    (now() AT TIME ZONE 'Africa/Addis_Ababa')::date - 5,
    (now() AT TIME ZONE 'Africa/Addis_Ababa')::date + 10,
    'valid'
  ),
  (
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee1002',
    '11111111-1111-4111-8111-111111111100',
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee0002',
    '11111111-1111-4111-8111-111111111201',
    (now() AT TIME ZONE 'Africa/Addis_Ababa')::date - 40,
    (now() AT TIME ZONE 'Africa/Addis_Ababa')::date - 10,
    'valid'
  );

INSERT INTO public.check_ins (id, gym_id, member_id, checked_in_at, source, outcome, status_at_scan, days_left_at_scan, status)
VALUES
  (
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee2001',
    '11111111-1111-4111-8111-111111111100',
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee0001',
    now() - interval '2 minutes',
    'usb_scanner',
    'admitted',
    'active',
    10,
    'valid'
  ),
  (
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee2002',
    '11111111-1111-4111-8111-111111111100',
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee0001',
    now() - interval '20 minutes',
    'usb_scanner',
    'admitted',
    'active',
    10,
    'valid'
  );

-- ---------------------------------------------------------------------------
-- 1. Staff A renews active member -> stacks after effective_end_date (+11)
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT is(
  (public.record_renewal(
    '11111111-1111-4111-8111-111111111100',
    'ffffffff-ffff-4fff-8fff-ffffffff0001'::uuid,
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee0001',
    '11111111-1111-4111-8111-111111111201',
    1500.00,
    'mobile_money',
    NULL
  ) ->> 'start_date')::date,
  (now() AT TIME ZONE 'Africa/Addis_Ababa')::date + 11,
  'Active member renewal stacks on effective_end_date + 1'
);

-- Idempotency on record_renewal
SELECT is(
  (public.record_renewal(
    '11111111-1111-4111-8111-111111111100',
    'ffffffff-ffff-4fff-8fff-ffffffff0001'::uuid,
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee0001',
    '11111111-1111-4111-8111-111111111201',
    1500.00,
    'mobile_money',
    NULL
  ) ->> 'result'),
  'recorded',
  'Repeated record_renewal request_id returns stored result'
);

SELECT is(
  (SELECT count(*)::integer FROM public.memberships WHERE member_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeee0001' AND status = 'valid'),
  2,
  'Idempotent record_renewal creates only 1 new membership'
);

-- ---------------------------------------------------------------------------
-- 2. Staff A renews expired member -> starts today
-- ---------------------------------------------------------------------------
SELECT is(
  (public.record_renewal(
    '11111111-1111-4111-8111-111111111100',
    'ffffffff-ffff-4fff-8fff-ffffffff0002'::uuid,
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee0002',
    '11111111-1111-4111-8111-111111111201',
    1500.00,
    'cash',
    NULL
  ) ->> 'start_date')::date,
  (now() AT TIME ZONE 'Africa/Addis_Ababa')::date,
  'Expired member renewal starts today'
);

-- Custom start_date +/- 30 days validation
SELECT throws_ok(
  $$SELECT public.record_renewal('11111111-1111-4111-8111-111111111100', 'ffffffff-ffff-4fff-8fff-ffffffff0003'::uuid, 'eeeeeeee-eeee-4eee-8eee-eeeeeeee0002', '11111111-1111-4111-8111-111111111201', 1500.00, 'cash', ((now() AT TIME ZONE 'Africa/Addis_Ababa')::date - 31))$$,
  '22023',
  NULL,
  'record_renewal rejects custom start_date > 30 days ago'
);

-- ---------------------------------------------------------------------------
-- 3. void_check_in: staff within 10m allowed, >10m denied; owner anytime allowed
-- ---------------------------------------------------------------------------
SELECT is(
  (public.void_check_in(
    '11111111-1111-4111-8111-111111111100',
    'ffffffff-ffff-4fff-8fff-ffffffff0004'::uuid,
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee2001',
    'Scanned wrong pass'
  ) ->> 'result'),
  'voided',
  'Staff A can void check-in within 10 minutes'
);

SELECT throws_ok(
  $$SELECT public.void_check_in('11111111-1111-4111-8111-111111111100', 'ffffffff-ffff-4fff-8fff-ffffffff0005'::uuid, 'eeeeeeee-eeee-4eee-8eee-eeeeeeee2002', 'Late void')$$,
  '42501',
  NULL,
  'Staff A cannot void check-in older than 10 minutes'
);

-- Owner A can void check-in older than 10 minutes
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);

SELECT is(
  (public.void_check_in(
    '11111111-1111-4111-8111-111111111100',
    'ffffffff-ffff-4fff-8fff-ffffffff0006'::uuid,
    'eeeeeeee-eeee-4eee-8eee-eeeeeeee2002',
    'Owner correction'
  ) ->> 'result'),
  'voided',
  'Owner A can void check-in older than 10 minutes'
);

-- ---------------------------------------------------------------------------
-- 4. void_payment: staff can void payment AND linked membership becomes voided
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT throws_ok(
  $$SELECT public.void_payment('11111111-1111-4111-8111-111111111100', 'ffffffff-ffff-4fff-8fff-ffffffff0007'::uuid, (SELECT id FROM public.payments WHERE member_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeee0002' LIMIT 1), '   ')$$,
  '22023',
  NULL,
  'void_payment requires non-empty reason'
);

SELECT is(
  (public.void_payment(
    '11111111-1111-4111-8111-111111111100',
    'ffffffff-ffff-4fff-8fff-ffffffff0008'::uuid,
    (SELECT id FROM public.payments WHERE member_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeee0002' LIMIT 1),
    'Duplicate entry'
  ) ->> 'result'),
  'voided',
  'Staff A can void payment with reason'
);

SELECT is(
  (SELECT status FROM public.memberships WHERE id = (SELECT membership_id FROM public.payments WHERE member_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeee0002' LIMIT 1)),
  'voided',
  'void_payment also voids linked membership'
);

-- ---------------------------------------------------------------------------
-- 5. Audit logs & cross-tenant Staff B denied
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);

SELECT is(
  (SELECT count(*)::integer FROM public.audit_logs WHERE gym_id = '11111111-1111-4111-8111-111111111100' AND action IN ('record_renewal', 'void_check_in', 'void_payment')),
  5,
  'record_renewal, void_check_in, and void_payment write audit_logs entries'
);

SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222202","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222202', true);

SELECT throws_ok(
  $$SELECT public.record_renewal('11111111-1111-4111-8111-111111111100', 'ffffffff-ffff-4fff-8fff-ffffffff0009'::uuid, 'eeeeeeee-eeee-4eee-8eee-eeeeeeee0001', '11111111-1111-4111-8111-111111111201', 1500, 'cash', NULL)$$,
  '42501',
  NULL,
  'Staff B cannot call record_renewal for Gym A'
);

SELECT throws_ok(
  $$SELECT public.void_payment('11111111-1111-4111-8111-111111111100', 'ffffffff-ffff-4fff-8fff-ffffffff0010'::uuid, (SELECT id FROM public.payments WHERE member_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeee0001' LIMIT 1), 'Cross tenant')$$,
  '42501',
  NULL,
  'Staff B cannot call void_payment for Gym A'
);

SELECT * FROM finish(true);

ROLLBACK;
