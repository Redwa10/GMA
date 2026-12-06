BEGIN;

SET search_path TO public, extensions;

SELECT plan(13);

-- ---------------------------------------------------------------------------
-- Setup synthetic members with active, expiring, and expired memberships
-- ---------------------------------------------------------------------------
INSERT INTO public.members (id, gym_id, member_code, full_name, phone)
VALUES
  ('cccccccc-cccc-4ccc-8ccc-cccccccc0001', '11111111-1111-4111-8111-111111111100', 'M-CHKA222', 'Active Test', '+251911660001'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccc0002', '11111111-1111-4111-8111-111111111100', 'M-CHKE333', 'Expiring Test', '+251911660002'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccc0003', '11111111-1111-4111-8111-111111111100', 'M-CHKX444', 'Expired Test', '+251911660003');

INSERT INTO public.memberships (gym_id, member_id, plan_id, start_date, end_date, status)
VALUES
  (
    '11111111-1111-4111-8111-111111111100',
    'cccccccc-cccc-4ccc-8ccc-cccccccc0001',
    '11111111-1111-4111-8111-111111111201',
    (now() AT TIME ZONE 'Africa/Addis_Ababa')::date - 5,
    (now() AT TIME ZONE 'Africa/Addis_Ababa')::date + 20,
    'valid'
  ),
  (
    '11111111-1111-4111-8111-111111111100',
    'cccccccc-cccc-4ccc-8ccc-cccccccc0002',
    '11111111-1111-4111-8111-111111111201',
    (now() AT TIME ZONE 'Africa/Addis_Ababa')::date - 28,
    (now() AT TIME ZONE 'Africa/Addis_Ababa')::date + 1,
    'valid'
  ),
  (
    '11111111-1111-4111-8111-111111111100',
    'cccccccc-cccc-4ccc-8ccc-cccccccc0003',
    '11111111-1111-4111-8111-111111111201',
    (now() AT TIME ZONE 'Africa/Addis_Ababa')::date - 40,
    (now() AT TIME ZONE 'Africa/Addis_Ababa')::date - 10,
    'valid'
  );

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

-- 1. Active member admitted
SELECT is(
  (public.record_check_in(
    '11111111-1111-4111-8111-111111111100',
    'dddddddd-dddd-4ddd-8ddd-dddddddd0001'::uuid,
    'M-CHKA222',
    now(),
    now(),
    'usb_scanner',
    NULL,
    'admitted',
    NULL,
    'active',
    'web-desk'
  ) ->> 'result'),
  'recorded',
  'Active member check-in is recorded'
);

-- 2. Idempotent on same client_id
SELECT is(
  (public.record_check_in(
    '11111111-1111-4111-8111-111111111100',
    'dddddddd-dddd-4ddd-8ddd-dddddddd0001'::uuid,
    'M-CHKA222',
    now(),
    now(),
    'usb_scanner',
    NULL,
    'admitted',
    NULL,
    'active',
    'web-desk'
  ) ->> 'result'),
  'recorded',
  'Repeated client_id returns idempotent recorded result'
);

-- 3. Duplicate window blocks second admitted scan with different client_id
SELECT is(
  (public.record_check_in(
    '11111111-1111-4111-8111-111111111100',
    'dddddddd-dddd-4ddd-8ddd-dddddddd0002'::uuid,
    'M-CHKA222',
    now(),
    now(),
    'usb_scanner',
    NULL,
    'admitted',
    NULL,
    'active',
    'web-desk-2'
  ) ->> 'result'),
  'duplicate',
  'Duplicate scan within window returns duplicate'
);

-- 4. Expiring member admitted
SELECT is(
  (public.record_check_in(
    '11111111-1111-4111-8111-111111111100',
    'dddddddd-dddd-4ddd-8ddd-dddddddd0003'::uuid,
    'M-CHKE333',
    now(),
    now(),
    'usb_scanner',
    NULL,
    'admitted',
    NULL,
    'expiring',
    'web-desk'
  ) ->> 'status_at_scan'),
  'expiring',
  'Expiring member check-in records status_at_scan = expiring'
);

-- 5. Expired member rejected for admitted
SELECT is(
  (public.record_check_in(
    '11111111-1111-4111-8111-111111111100',
    'dddddddd-dddd-4ddd-8ddd-dddddddd0004'::uuid,
    'M-CHKX444',
    now(),
    now(),
    'usb_scanner',
    NULL,
    'admitted',
    NULL,
    'expired',
    'web-desk'
  ) ->> 'result'),
  'rejected',
  'Expired member is rejected when outcome is admitted'
);

-- 6. Expired member denied ignores duplicate window (can be denied twice)
SELECT is(
  (public.record_check_in(
    '11111111-1111-4111-8111-111111111100',
    'dddddddd-dddd-4ddd-8ddd-dddddddd0005'::uuid,
    'M-CHKX444',
    now(),
    now(),
    'usb_scanner',
    NULL,
    'denied',
    NULL,
    'expired',
    'web-desk'
  ) ->> 'result'),
  'recorded',
  'Expired member denied outcome is recorded'
);

SELECT is(
  (public.record_check_in(
    '11111111-1111-4111-8111-111111111100',
    'dddddddd-dddd-4ddd-8ddd-dddddddd0006'::uuid,
    'M-CHKX444',
    now(),
    now(),
    'usb_scanner',
    NULL,
    'denied',
    NULL,
    'expired',
    'web-desk'
  ) ->> 'result'),
  'recorded',
  'Denied check-ins ignore duplicate scan window'
);

-- 7. Override requires reason, and records with reason
SELECT throws_ok(
  $$SELECT public.record_check_in('11111111-1111-4111-8111-111111111100', 'dddddddd-dddd-4ddd-8ddd-dddddddd0007'::uuid, 'M-CHKX444', now(), now(), 'usb_scanner', NULL, 'override', '   ', 'expired', 'web-desk')$$,
  '22023',
  NULL,
  'Override requires a non-empty override_reason'
);

SELECT is(
  (public.record_check_in(
    '11111111-1111-4111-8111-111111111100',
    'dddddddd-dddd-4ddd-8ddd-dddddddd0008'::uuid,
    'M-CHKX444',
    now(),
    now(),
    'usb_scanner',
    NULL,
    'override',
    'Promised to renew tomorrow',
    'expired',
    'web-desk'
  ) ->> 'result'),
  'recorded',
  'Override with reason records check-in'
);

-- 8. Cross-gym member_code resolves to unknown
SELECT is(
  (public.record_check_in(
    '11111111-1111-4111-8111-111111111100',
    'dddddddd-dddd-4ddd-8ddd-dddddddd0009'::uuid,
    'M-BBAAAABBB',
    now(),
    now(),
    'usb_scanner',
    NULL,
    'admitted',
    NULL,
    NULL,
    'web-desk'
  ) ->> 'result'),
  'unknown',
  'Member code from another gym resolves to unknown'
);

-- 9. Clock skew > 600s sets clock_suspect = true
SELECT is(
  (SELECT (public.record_check_in(
    '11111111-1111-4111-8111-111111111100',
    'dddddddd-dddd-4ddd-8ddd-dddddddd0010'::uuid,
    'M-CHKA222',
    now() - interval '2 hours',
    now() - interval '2 hours',
    'scanner_app',
    NULL,
    'admitted',
    NULL,
    'active',
    'android-1'
  ) ->> 'result')),
  'duplicate',
  'Clock skew shifts checked_in_at by skew and detects duplicate'
);

-- 10. Cross-tenant staff denied
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222202","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222202', true);

SELECT throws_ok(
  $$SELECT public.record_check_in('11111111-1111-4111-8111-111111111100', 'dddddddd-dddd-4ddd-8ddd-dddddddd0011'::uuid, 'M-CHKA222', now(), now(), 'usb_scanner', NULL, 'admitted', NULL, NULL, 'web-desk')$$,
  '42501',
  NULL,
  'Staff B cannot call record_check_in for Gym A'
);

-- 11. Non-staff member denied
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111112","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111112', true);

SELECT throws_ok(
  $$SELECT public.record_check_in('11111111-1111-4111-8111-111111111100', 'dddddddd-dddd-4ddd-8ddd-dddddddd0012'::uuid, 'M-CHKA222', now(), now(), 'usb_scanner', NULL, 'admitted', NULL, NULL, 'web-desk')$$,
  '42501',
  NULL,
  'Member A2 cannot call record_check_in'
);

SELECT * FROM finish(true);

ROLLBACK;
