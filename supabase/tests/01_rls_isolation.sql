BEGIN;

SET search_path TO public, extensions;

SELECT plan(46);

-- ---------------------------------------------------------------------------
-- 1. Seed sanity checks (privileged role)
-- ---------------------------------------------------------------------------
SELECT is(
  (SELECT count(*)::integer FROM public.members WHERE gym_id = '11111111-1111-4111-8111-111111111100'),
  40,
  'Seeded Gym A has 40 members'
);

SELECT is(
  (SELECT count(*)::integer FROM public.members WHERE gym_id = '22222222-2222-4222-8222-222222222200'),
  40,
  'Seeded Gym B has 40 members'
);

-- ---------------------------------------------------------------------------
-- 2. Gym A staff (staff-a): can read Gym A, cannot read Gym B,
--    cannot read owner-only tables, and cannot write to plans or Gym B data
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT is((SELECT count(*)::integer FROM public.gyms), 1, 'Staff A sees only 1 gym');
SELECT is((SELECT count(*)::integer FROM public.gyms WHERE id = '22222222-2222-4222-8222-222222222200'), 0, 'Staff A cannot see Gym B');
SELECT is((SELECT count(*)::integer FROM public.gym_staff), 2, 'Staff A sees only Gym A staff');
SELECT is((SELECT count(*)::integer FROM public.plans), 2, 'Staff A sees only Gym A plans');
SELECT is((SELECT count(*)::integer FROM public.members), 40, 'Staff A sees only Gym A members');
SELECT is((SELECT count(*)::integer FROM public.members WHERE gym_id = '22222222-2222-4222-8222-222222222200'), 0, 'Staff A sees 0 Gym B members');
SELECT is((SELECT count(*)::integer FROM public.memberships), 39, 'Staff A sees only Gym A memberships');
SELECT is((SELECT count(*)::integer FROM public.payments), 39, 'Staff A sees only Gym A payments');
SELECT is((SELECT count(*)::integer FROM public.check_ins), 12, 'Staff A sees only Gym A check-ins');
SELECT is((SELECT count(*)::integer FROM public.billing_periods), 0, 'Staff A cannot read billing_periods (owner only)');
SELECT is((SELECT count(*)::integer FROM public.audit_logs), 0, 'Staff A cannot read audit_logs (owner only)');

SELECT throws_ok(
  $$INSERT INTO public.plans (gym_id, name, duration_days, price_birr) VALUES ('11111111-1111-4111-8111-111111111100', 'Hack Plan', 30, 1.00)$$,
  '42501',
  NULL,
  'Staff A cannot insert plans directly'
);

SELECT throws_ok(
  $$UPDATE public.plans SET price_birr = 1.00 WHERE gym_id = '11111111-1111-4111-8111-111111111100'$$,
  '42501',
  NULL,
  'Staff A cannot update plans directly'
);

SELECT throws_ok(
  $$DELETE FROM public.plans WHERE gym_id = '11111111-1111-4111-8111-111111111100'$$,
  '42501',
  NULL,
  'Staff A cannot delete plans directly'
);

SELECT throws_ok(
  $$INSERT INTO public.members (gym_id, member_code, full_name, phone) VALUES ('22222222-2222-4222-8222-222222222200', 'M-ZZZZZZZ', 'Intruder', '+251911999999')$$,
  '42501',
  NULL,
  'Staff A cannot insert into Gym B members'
);

SELECT throws_ok(
  $$UPDATE public.members SET full_name = 'Tampered' WHERE gym_id = '22222222-2222-4222-8222-222222222200'$$,
  '42501',
  NULL,
  'Staff A cannot update Gym B members'
);

SELECT throws_ok(
  $$DELETE FROM public.members WHERE gym_id = '22222222-2222-4222-8222-222222222200'$$,
  '42501',
  NULL,
  'Staff A cannot delete Gym B members'
);

-- ---------------------------------------------------------------------------
-- 3. Gym B staff (staff-b): symmetric isolation check
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222202","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222202', true);

SELECT is((SELECT count(*)::integer FROM public.gyms), 1, 'Staff B sees only 1 gym');
SELECT is((SELECT count(*)::integer FROM public.members WHERE gym_id = '22222222-2222-4222-8222-222222222200'), 40, 'Staff B sees Gym B 40 members');
SELECT is((SELECT count(*)::integer FROM public.members WHERE gym_id = '11111111-1111-4111-8111-111111111100'), 0, 'Staff B sees 0 Gym A members');
SELECT throws_ok(
  $$UPDATE public.plans SET price_birr = 1.00 WHERE gym_id = '22222222-2222-4222-8222-222222222200'$$,
  '42501',
  NULL,
  'Staff B cannot update Gym B plans directly'
);

-- ---------------------------------------------------------------------------
-- 4. Gym A owner (owner-a): can read Gym A billing_periods and audit_logs,
--    still cannot see Gym B, and cannot write plans directly (RPC-only)
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);

SELECT is((SELECT count(*)::integer FROM public.billing_periods), 1, 'Owner A sees only Gym A billing_periods');
SELECT is((SELECT count(*)::integer FROM public.billing_periods WHERE gym_id = '22222222-2222-4222-8222-222222222200'), 0, 'Owner A cannot see Gym B billing_periods');
SELECT is((SELECT count(*)::integer FROM public.audit_logs), 1, 'Owner A sees only Gym A audit_logs');
SELECT is((SELECT count(*)::integer FROM public.audit_logs WHERE gym_id = '22222222-2222-4222-8222-222222222200'), 0, 'Owner A cannot see Gym B audit_logs');
SELECT throws_ok(
  $$UPDATE public.plans SET price_birr = 999.00 WHERE gym_id = '11111111-1111-4111-8111-111111111100'$$,
  '42501',
  NULL,
  'Owner A cannot update plans directly without RPC'
);

-- ---------------------------------------------------------------------------
-- 5. Member A1 (member-a1): sees only own records + Gym A gym/plans
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

SELECT is((SELECT count(*)::integer FROM public.members), 1, 'Member A1 sees only own member row');
SELECT is((SELECT id::text FROM public.members LIMIT 1), '11111111-1111-4111-8111-111111120001', 'Member A1 row matches own member ID');
SELECT is((SELECT count(*)::integer FROM public.memberships), 1, 'Member A1 sees only own memberships');
SELECT is((SELECT count(*)::integer FROM public.payments), 1, 'Member A1 sees only own payments');
SELECT is((SELECT count(*)::integer FROM public.check_ins), 1, 'Member A1 sees only own check-ins');
SELECT is((SELECT count(*)::integer FROM public.gyms), 1, 'Member A1 sees only own gym');
SELECT is((SELECT count(*)::integer FROM public.plans), 2, 'Member A1 sees only own gym plans');
SELECT is((SELECT count(*)::integer FROM public.billing_periods), 0, 'Member A1 sees 0 billing_periods');
SELECT is((SELECT count(*)::integer FROM public.audit_logs), 0, 'Member A1 sees 0 audit_logs');

SELECT throws_ok(
  $$UPDATE public.members SET weekly_goal = 7 WHERE id = '11111111-1111-4111-8111-111111120001'$$,
  '42501',
  NULL,
  'Member A1 cannot update own member row directly'
);

-- ---------------------------------------------------------------------------
-- 6. Deactivated staff loses access immediately (rolled back at end of test)
-- ---------------------------------------------------------------------------
RESET ROLE;
UPDATE public.gym_staff
SET is_active = false
WHERE user_id = '11111111-1111-4111-8111-111111111102';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT is((SELECT count(*)::integer FROM public.members), 0, 'Deactivated Staff A sees 0 members');
SELECT is((SELECT count(*)::integer FROM public.gyms), 0, 'Deactivated Staff A sees 0 gyms');

-- ---------------------------------------------------------------------------
-- 7. Platform admin sees both gyms
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);

SELECT is((SELECT count(*)::integer FROM public.gyms), 2, 'Platform admin sees both gyms');
SELECT is((SELECT count(*)::integer FROM public.members), 80, 'Platform admin sees all 80 members');

-- ---------------------------------------------------------------------------
-- 8. Anon role: no direct tenant access, narrow branding RPC works
-- ---------------------------------------------------------------------------
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '', true);
SELECT set_config('request.jwt.claim.sub', '', true);

SELECT is((SELECT count(*)::integer FROM public.gyms), 0, 'Anon cannot read gyms directly');
SELECT is((SELECT name FROM public.get_gym_branding('addis-iron')), 'Addis Iron Gym', 'Anon can look up narrow gym branding by slug');

-- ---------------------------------------------------------------------------
-- 9. Audit logs append-only enforcement (privileged role)
-- ---------------------------------------------------------------------------
RESET ROLE;

SELECT throws_ok(
  $$UPDATE public.audit_logs SET action = 'tampered' WHERE id = '11111111-1111-4111-8111-111111170001'$$,
  '42501',
  NULL,
  'audit_logs blocks UPDATE even for privileged role'
);

SELECT throws_ok(
  $$DELETE FROM public.audit_logs WHERE id = '11111111-1111-4111-8111-111111170001'$$,
  '42501',
  NULL,
  'audit_logs blocks DELETE even for privileged role'
);

SELECT * FROM finish(true);

ROLLBACK;
