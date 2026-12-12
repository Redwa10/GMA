BEGIN;
SELECT plan(10);

-- Setup: Platform Admin, Gym A (grace = 1, fee = 100 ETB), Gym B, Owner A, Owner B, Member A1, Member A2
INSERT INTO auth.users (id, aud, role, email, phone)
VALUES
  ('00000000-0000-0000-0000-00000000f270', 'authenticated', 'authenticated', 'admin-f27@test.local', '+251911270000'),
  ('00000000-0000-0000-0000-00000000f271', 'authenticated', 'authenticated', 'owner-a-f27@test.local', '+251911270001'),
  ('00000000-0000-0000-0000-00000000f272', 'authenticated', 'authenticated', 'owner-b-f27@test.local', '+251911270002'),
  ('00000000-0000-0000-0000-00000000f273', 'authenticated', 'authenticated', 'member-a1-f27@test.local', '+251911270003');

INSERT INTO public.platform_admins (user_id)
VALUES ('00000000-0000-0000-0000-00000000f270');

INSERT INTO public.gyms (id, name, slug, timezone, billing_rate_birr, pass_fee_etb, billing_grace_members)
VALUES
  ('10000000-0000-0000-0000-00000000f271', 'F27 Gym Alpha', 'f27-gym-alpha', 'Africa/Addis_Ababa', 100.00, 100.00, 1),
  ('10000000-0000-0000-0000-00000000f272', 'F27 Gym Beta', 'f27-gym-beta', 'Africa/Addis_Ababa', 100.00, 100.00, 0);

INSERT INTO public.gym_staff (gym_id, user_id, role, full_name, phone, is_active)
VALUES
  ('10000000-0000-0000-0000-00000000f271', '00000000-0000-0000-0000-00000000f271', 'owner', 'Owner Alpha', '+251911270001', true),
  ('10000000-0000-0000-0000-00000000f272', '00000000-0000-0000-0000-00000000f272', 'owner', 'Owner Beta', '+251911270002', true);

INSERT INTO public.plans (id, gym_id, name, duration_days, price_birr, is_active)
VALUES
  ('20000000-0000-0000-0000-00000000f271', '10000000-0000-0000-0000-00000000f271', 'Monthly', 30, 2000.00, true);

INSERT INTO public.members (id, gym_id, user_id, member_code, full_name, phone)
VALUES
  ('30000000-0000-0000-0000-00000000f271', '10000000-0000-0000-0000-00000000f271', '00000000-0000-0000-0000-00000000f273', 'M-F27AAA1', 'Grace Member', '+251911270003'),
  ('30000000-0000-0000-0000-00000000f272', '10000000-0000-0000-0000-00000000f271', NULL, 'M-F27AAA2', 'Paid Member', '+251911270004');

-- 1. First member activation uses the 1 grace slot -> complimentary (0.00 ETB)
INSERT INTO public.memberships (id, gym_id, member_id, plan_id, start_date, end_date, status)
VALUES ('40000000-0000-0000-0000-00000000f271', '10000000-0000-0000-0000-00000000f271', '30000000-0000-0000-0000-00000000f271', '20000000-0000-0000-0000-00000000f271', current_date, current_date + 29, 'valid');

SELECT is(
  (SELECT event_type || ':' || unit_fee_etb::text FROM public.pass_billing_events WHERE membership_id = '40000000-0000-0000-0000-00000000f271'),
  'complimentary:0.00',
  'First activation within billing_grace_members records complimentary 0.00 ETB event'
);

-- 2. Second member activation exceeds grace limit -> activation (100.00 ETB)
INSERT INTO public.memberships (id, gym_id, member_id, plan_id, start_date, end_date, status)
VALUES ('40000000-0000-0000-0000-00000000f272', '10000000-0000-0000-0000-00000000f271', '30000000-0000-0000-0000-00000000f272', '20000000-0000-0000-0000-00000000f271', current_date, current_date + 29, 'valid');

SELECT is(
  (SELECT event_type || ':' || unit_fee_etb::text FROM public.pass_billing_events WHERE membership_id = '40000000-0000-0000-0000-00000000f272'),
  'activation:100.00',
  'Activation after grace quota records activation 100.00 ETB event'
);

-- 3. Renewal for existing member records renewal (100.00 ETB)
INSERT INTO public.memberships (id, gym_id, member_id, plan_id, start_date, end_date, status)
VALUES ('40000000-0000-0000-0000-00000000f273', '10000000-0000-0000-0000-00000000f271', '30000000-0000-0000-0000-00000000f271', '20000000-0000-0000-0000-00000000f271', current_date + 30, current_date + 59, 'valid');

SELECT is(
  (SELECT event_type || ':' || unit_fee_etb::text FROM public.pass_billing_events WHERE membership_id = '40000000-0000-0000-0000-00000000f273'),
  'renewal:100.00',
  'Subsequent membership for existing member records renewal 100.00 ETB event'
);

-- 4. Unique partial index prevents double-billing the same membership_id
SELECT throws_ok(
  $$INSERT INTO public.pass_billing_events (gym_id, member_id, membership_id, event_type, billing_period_ym, unit_fee_etb)
    VALUES ('10000000-0000-0000-0000-00000000f271', '30000000-0000-0000-0000-00000000f272', '40000000-0000-0000-0000-00000000f272', 'activation', to_char(now() AT TIME ZONE 'Africa/Addis_Ababa', 'YYYY-MM'), 100.00)$$,
  '23505',
  NULL,
  'Unique partial index blocks duplicate pass_billing_events for same membership_id'
);

-- 5. Voided membership is excluded from billable_passes & total_due_etb
INSERT INTO public.memberships (id, gym_id, member_id, plan_id, start_date, end_date, status)
VALUES ('40000000-0000-0000-0000-00000000f274', '10000000-0000-0000-0000-00000000f271', '30000000-0000-0000-0000-00000000f272', '20000000-0000-0000-0000-00000000f271', current_date + 30, current_date + 59, 'valid');
UPDATE public.memberships SET status = 'voided' WHERE id = '40000000-0000-0000-0000-00000000f274';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000f270', true);

SELECT is(
  (SELECT billable_passes::text || '/' || complimentary_passes::text || '/' || voided_passes::text || '/' || total_due_etb::text
   FROM public.get_platform_billing_summary(to_char(now() AT TIME ZONE 'Africa/Addis_Ababa', 'YYYY-MM'))
   WHERE gym_id = '10000000-0000-0000-0000-00000000f271'),
  '2/1/1/200.00',
  'Platform billing summary excludes voided membership and totals 2 billable (200.00 ETB), 1 complimentary, 1 voided'
);

-- 6. Platform admin can update gym billing terms & sync billing_rate_birr
SELECT is(
  (SELECT (public.update_gym_billing_terms('10000000-0000-0000-0000-00000000f272', 125.00, 5))->>'billing_rate_birr'),
  '125.00',
  'update_gym_billing_terms updates pass_fee_etb and syncs billing_rate_birr'
);

-- 7. Platform admin can transition settlement draft -> invoiced -> paid with payment_reference
SELECT is(
  (SELECT status || ':' || coalesce(payment_reference, '') || ':' || (paid_at IS NOT NULL)::text
   FROM public.upsert_gym_settlement_status(
     '10000000-0000-0000-0000-00000000f271',
     to_char(now() AT TIME ZONE 'Africa/Addis_Ababa', 'YYYY-MM'),
     'paid',
     'CBE-TXN-9988',
     'Settled via CBE'
   )),
  'paid:CBE-TXN-9988:true',
  'upsert_gym_settlement_status records paid status, reference, and paid_at'
);

-- 8. Owner A can read own gym statement
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000f271', true);
SELECT is(
  (SELECT (public.get_gym_billing_statement('10000000-0000-0000-0000-00000000f271', to_char(now() AT TIME ZONE 'Africa/Addis_Ababa', 'YYYY-MM')))->>'total_due_etb'),
  '200.00',
  'Gym owner can read own gym billing statement'
);

-- 9. Owner B is blocked from Gym A statement (42501)
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000f272', true);
SELECT throws_ok(
  $$SELECT public.get_gym_billing_statement('10000000-0000-0000-0000-00000000f271', to_char(now() AT TIME ZONE 'Africa/Addis_Ababa', 'YYYY-MM'))$$,
  '42501',
  NULL,
  'Other gym owner cannot read Gym A billing statement'
);

-- 10. Regular member is blocked from platform billing summary (42501)
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000f273', true);
SELECT throws_ok(
  $$SELECT * FROM public.get_platform_billing_summary(to_char(now() AT TIME ZONE 'Africa/Addis_Ababa', 'YYYY-MM'))$$,
  '42501',
  NULL,
  'Regular member cannot call get_platform_billing_summary'
);

SELECT * FROM finish();
ROLLBACK;
