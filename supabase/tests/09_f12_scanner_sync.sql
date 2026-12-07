BEGIN;

SET search_path TO public, extensions;

SELECT plan(11);

-- ---------------------------------------------------------------------------
-- Setup (as postgres): pick distinct seeded Gym A members and mutate them.
--   m3: has a payment -> payment update must bump updated_at
--   m2: receives a new membership -> must bump updated_at
--   m1: untouched -> must NOT appear in incremental sync
--   m4: anonymized -> must appear in removed_member_ids
-- ---------------------------------------------------------------------------
SELECT set_config('test.m3', (
  SELECT p.member_id::text
  FROM public.payments p
  JOIN public.members m ON m.id = p.member_id
  WHERE p.gym_id = '11111111-1111-4111-8111-111111111100'
    AND m.anonymized_at IS NULL
  ORDER BY p.member_id
  LIMIT 1
), true);

SELECT set_config('test.m2', (
  SELECT id::text FROM public.members
  WHERE gym_id = '11111111-1111-4111-8111-111111111100'
    AND anonymized_at IS NULL
    AND id <> current_setting('test.m3')::uuid
  ORDER BY id LIMIT 1
), true);

SELECT set_config('test.m1', (
  SELECT id::text FROM public.members
  WHERE gym_id = '11111111-1111-4111-8111-111111111100'
    AND anonymized_at IS NULL
    AND id NOT IN (current_setting('test.m3')::uuid, current_setting('test.m2')::uuid)
    AND updated_at < now()
  ORDER BY id LIMIT 1
), true);

SELECT set_config('test.m4', (
  SELECT id::text FROM public.members
  WHERE gym_id = '11111111-1111-4111-8111-111111111100'
    AND anonymized_at IS NULL
    AND id NOT IN (
      current_setting('test.m3')::uuid,
      current_setting('test.m2')::uuid,
      current_setting('test.m1')::uuid
    )
  ORDER BY id LIMIT 1
), true);

INSERT INTO public.memberships (gym_id, member_id, plan_id, start_date, end_date, status)
VALUES (
  '11111111-1111-4111-8111-111111111100',
  current_setting('test.m2')::uuid,
  '11111111-1111-4111-8111-111111111201',
  (now() AT TIME ZONE 'Africa/Addis_Ababa')::date + 370,
  (now() AT TIME ZONE 'Africa/Addis_Ababa')::date + 400,
  'valid'
);

UPDATE public.payments
SET amount_birr = amount_birr
WHERE member_id = current_setting('test.m3')::uuid;

UPDATE public.members
SET anonymized_at = now()
WHERE id = current_setting('test.m4')::uuid;

-- ---------------------------------------------------------------------------
-- Staff A full sync
-- ---------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT is(
  jsonb_array_length(public.get_scanner_sync('11111111-1111-4111-8111-111111111100', NULL) -> 'members'),
  (SELECT count(*)::integer FROM public.members WHERE gym_id = '11111111-1111-4111-8111-111111111100' AND anonymized_at IS NULL),
  'Full sync returns every non-anonymized Gym A member'
);

SELECT ok(
  NOT ((public.get_scanner_sync('11111111-1111-4111-8111-111111111100', NULL) -> 'members')
    @> jsonb_build_array(jsonb_build_object('id', current_setting('test.m4')))),
  'Full sync excludes anonymized members'
);

SELECT is(
  public.get_scanner_sync('11111111-1111-4111-8111-111111111100', NULL) -> 'removed_member_ids',
  '[]'::jsonb,
  'Full sync returns no removed_member_ids'
);

SELECT is(
  jsonb_array_length(public.get_scanner_sync('11111111-1111-4111-8111-111111111100', NULL) -> 'plans'),
  (SELECT count(*)::integer FROM public.plans WHERE gym_id = '11111111-1111-4111-8111-111111111100' AND is_active = true),
  'Sync returns only active Gym A plans'
);

-- ---------------------------------------------------------------------------
-- Staff A incremental sync (since = transaction now())
-- ---------------------------------------------------------------------------
SELECT ok(
  NOT ((public.get_scanner_sync('11111111-1111-4111-8111-111111111100', now()) -> 'members')
    @> jsonb_build_array(jsonb_build_object('id', current_setting('test.m1')))),
  'Incremental sync excludes untouched members'
);

SELECT ok(
  (public.get_scanner_sync('11111111-1111-4111-8111-111111111100', now()) -> 'members')
    @> jsonb_build_array(jsonb_build_object('id', current_setting('test.m2'))),
  'Incremental sync includes member whose memberships changed'
);

SELECT ok(
  (public.get_scanner_sync('11111111-1111-4111-8111-111111111100', now()) -> 'members')
    @> jsonb_build_array(jsonb_build_object('id', current_setting('test.m3'))),
  'Incremental sync includes member whose payments changed'
);

SELECT ok(
  (public.get_scanner_sync('11111111-1111-4111-8111-111111111100', now()) -> 'removed_member_ids')
    @> jsonb_build_array(current_setting('test.m4')),
  'Incremental sync lists anonymized member in removed_member_ids'
);

SELECT is(
  (
    SELECT (elem ->> 'effective_end_date')::date
    FROM jsonb_array_elements(public.get_scanner_sync('11111111-1111-4111-8111-111111111100', now()) -> 'members') elem
    WHERE elem ->> 'id' = current_setting('test.m2')
  ),
  (now() AT TIME ZONE 'Africa/Addis_Ababa')::date + 400,
  'effective_end_date is the latest valid membership end_date'
);

-- ---------------------------------------------------------------------------
-- Cross-tenant and anon denial
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222202","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222202', true);

SELECT throws_ok(
  $$SELECT public.get_scanner_sync('11111111-1111-4111-8111-111111111100', NULL)$$,
  '42501',
  NULL,
  'Staff B cannot sync Gym A data'
);

RESET ROLE;
SELECT ok(
  NOT has_function_privilege('anon', 'public.get_scanner_sync(uuid, timestamptz)', 'EXECUTE'),
  'anon cannot execute get_scanner_sync'
);

SELECT * FROM finish(true);

ROLLBACK;
