BEGIN;

SET search_path TO public, extensions;

SELECT plan(8);

-- Resolve an active plan from seeded Gym A
CREATE TEMP TABLE _f22_vars AS
SELECT
  '11111111-1111-4111-8111-111111111100'::uuid AS gym_id,
  (SELECT id FROM public.plans WHERE gym_id = '11111111-1111-4111-8111-111111111100' AND is_active = true ORDER BY duration_days ASC LIMIT 1) AS plan_id;

-- 1. Non-owner staff cannot call import_members_csv
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT throws_ok(
  $$SELECT public.import_members_csv(
    '11111111-1111-4111-8111-111111111100',
    'f2200000-0000-4000-8000-000000000001',
    '[{"full_name":"Staff Try","phone":"+251911770001"}]'::jsonb
  )$$,
  '42501',
  NULL,
  'Non-owner staff cannot run import_members_csv'
);

-- 2. Owner: batch with 1 bad row fails validation atomically (0 rows inserted)
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);

SELECT is(
  (SELECT (public.import_members_csv(
    v.gym_id,
    'f2200000-0000-4000-8000-000000000002',
    jsonb_build_array(
      jsonb_build_object('full_name', 'Atomic Good', 'phone', '+251911770010', 'plan_id', v.plan_id, 'start_date', '2026-09-11'),
      jsonb_build_object('full_name', 'Atomic Bad Phone', 'phone', '0911770011', 'plan_id', v.plan_id, 'start_date', '2026-09-11')
    )
  ))->>'result' FROM _f22_vars v),
  'validation_failed',
  'Batch with invalid row returns validation_failed'
);

SELECT is(
  (SELECT count(*)::integer FROM public.members WHERE phone = '+251911770010'),
  0,
  'Validation failure inserts zero rows (atomic rollback)'
);

-- 3. Owner: valid batch with 2 rows (1 without payment, 1 with payment + end_date override)
SELECT is(
  (SELECT (res->>'result') || '|' || (res->>'imported_count') || '|' || (res->>'payments_count')
   FROM (
     SELECT public.import_members_csv(
       v.gym_id,
       'f2200000-0000-4000-8000-000000000003',
       jsonb_build_array(
         jsonb_build_object('full_name', 'Migrated Member One', 'phone', '+251911770021', 'plan_id', v.plan_id, 'start_date', '2026-09-11'),
         jsonb_build_object('full_name', 'Migrated Member Two', 'phone', '+251911770022', 'plan_id', v.plan_id, 'start_date', '2026-09-11', 'end_date', '2026-10-20', 'amount_birr', '2500', 'payment_method', 'cash')
       )
     ) AS res
     FROM _f22_vars v
   ) s),
  'imported|2|1',
  'Valid CSV batch imports 2 members and creates payment only when explicitly provided'
);

SELECT is(
  (SELECT ms.end_date
   FROM public.memberships ms
   JOIN public.members m ON m.id = ms.member_id
   WHERE m.phone = '+251911770022'),
  DATE '2026-10-20',
  'Optional end_date override is persisted on imported membership'
);

-- 4. Idempotency: replaying same request_id returns cached result without duplicating members
SELECT is(
  (SELECT (public.import_members_csv(
    v.gym_id,
    'f2200000-0000-4000-8000-000000000003',
    jsonb_build_array(
      jsonb_build_object('full_name', 'Migrated Member One', 'phone', '+251911770021', 'plan_id', v.plan_id, 'start_date', '2026-09-11')
    )
  ))->>'imported_count' FROM _f22_vars v),
  '2',
  'Replaying import_members_csv with the same request_id returns idempotent result'
);

-- 5. Duplicate phone against already-imported member is rejected
SELECT is(
  (SELECT (public.import_members_csv(
    v.gym_id,
    'f2200000-0000-4000-8000-000000000004',
    jsonb_build_array(
      jsonb_build_object('full_name', 'Dup Member', 'phone', '+251911770021', 'plan_id', v.plan_id, 'start_date', '2026-09-11')
    )
  ))->>'result' FROM _f22_vars v),
  'validation_failed',
  'Existing gym phone number is rejected on subsequent import'
);

-- 6. Single audit_logs entry recorded for the batch
SELECT is(
  (SELECT count(*)::integer
   FROM public.audit_logs
   WHERE gym_id = '11111111-1111-4111-8111-111111111100'
     AND action = 'import_members_csv'),
  1,
  'import_members_csv writes one audit_logs entry per committed batch'
);

SELECT * FROM finish(true);

ROLLBACK;
