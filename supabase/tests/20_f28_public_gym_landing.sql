BEGIN;
SELECT plan(8);

-- Setup: Platform Admin, Owner A, Owner B, Active Gym A (with 1 active + 1 inactive plan), Inactive Gym B
INSERT INTO auth.users (id, aud, role, email, phone)
VALUES
  ('00000000-0000-0000-0000-00000000f280', 'authenticated', 'authenticated', 'admin-f28@test.local', '+251911280000'),
  ('00000000-0000-0000-0000-00000000f281', 'authenticated', 'authenticated', 'owner-a-f28@test.local', '+251911280001'),
  ('00000000-0000-0000-0000-00000000f282', 'authenticated', 'authenticated', 'owner-b-f28@test.local', '+251911280002');

INSERT INTO public.platform_admins (user_id)
VALUES ('00000000-0000-0000-0000-00000000f280');

INSERT INTO public.gyms (id, name, slug, is_active, tagline, address_text, amenities)
VALUES
  ('10000000-0000-0000-0000-00000000f281', 'Adama Iron Lab', 'adama-iron-lab', true, 'Stronger Every Day', 'Franko, Adama', ARRAY['Strength Zone', 'Steam / Sauna']),
  ('10000000-0000-0000-0000-00000000f282', 'Closed Gym', 'closed-gym-f28', false, 'Archived', 'Adama', '{}'::text[]);

INSERT INTO public.gym_staff (gym_id, user_id, role, full_name, phone, is_active)
VALUES
  ('10000000-0000-0000-0000-00000000f281', '00000000-0000-0000-0000-00000000f281', 'owner', 'Owner A', '+251911280001', true),
  ('10000000-0000-0000-0000-00000000f282', '00000000-0000-0000-0000-00000000f282', 'owner', 'Owner B', '+251911280002', true);

INSERT INTO public.plans (gym_id, name, duration_days, price_birr, is_active)
VALUES
  ('10000000-0000-0000-0000-00000000f281', 'Monthly Pass', 30, 1800.00, true),
  ('10000000-0000-0000-0000-00000000f281', 'Hidden Legacy Plan', 30, 999.00, false);

-- 1. Anon can fetch active gym landing data + only active plans
SET LOCAL ROLE anon;

SELECT is(
  (SELECT tagline || '|' || jsonb_array_length(plans)::text
   FROM public.get_public_gym_landing('adama-iron-lab')),
  'Stronger Every Day|1',
  'anon fetches active gym landing profile and only active plans'
);

-- 2. Anon receives 0 rows for inactive gym
SELECT is(
  (SELECT count(*)::integer FROM public.get_public_gym_landing('closed-gym-f28')),
  0,
  'anon receives 0 rows for inactive gym'
);

-- 3. list_public_gyms excludes inactive gym
SELECT is(
  (SELECT count(*)::integer FROM public.list_public_gyms() WHERE slug = 'closed-gym-f28'),
  0,
  'list_public_gyms excludes inactive gyms'
);

-- 4. Anon cannot directly query private tables (public.gyms returns 0 rows under RLS)
SELECT is(
  (SELECT count(*)::integer FROM public.gyms),
  0,
  'anon cannot directly read public.gyms rows'
);

-- 5. Owner A can update own gym public profile (and handles are normalized)
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000f281', true);

SELECT is(
  (SELECT (public.update_gym_public_profile(
    '10000000-0000-0000-0000-00000000f281',
    'Adama''s #1 Strength Club',
    'Modern equipment and digital QR check-in.',
    'Bole Road, Adama',
    'https://maps.google.com/?q=Adama',
    '+251911280001',
    'https://t.me/adamaironlab',
    '@adamaironlab',
    '{"weekdays":"05:30 - 21:00","weekends":"06:30 - 19:00"}'::jsonb,
    ARRAY['Strength Zone', 'Ladies-Only Hours', 'Steam / Sauna'],
    NULL
  ))->>'telegram_handle'),
  'adamaironlab',
  'Owner can update own gym public profile and telegram_handle is normalized'
);

-- 6. Invalid google_maps_url is rejected (22023)
SELECT throws_ok(
  $$SELECT public.update_gym_public_profile(
    '10000000-0000-0000-0000-00000000f281',
    NULL, NULL, NULL, 'javascript:alert(1)'
  )$$,
  '22023',
  NULL,
  'Non-http(s) google_maps_url is rejected'
);

-- 7. Owner B cannot update Gym A public profile (42501)
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000f282', true);
SELECT throws_ok(
  $$SELECT public.update_gym_public_profile(
    '10000000-0000-0000-0000-00000000f281',
    'Hacked Tagline'
  )$$,
  '42501',
  NULL,
  'Other gym owner cannot update Gym A public profile'
);

-- 8. Platform admin can update any gym public profile
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000f280', true);
SELECT is(
  (SELECT (public.update_gym_public_profile(
    '10000000-0000-0000-0000-00000000f281',
    'Updated by Platform Admin'
  ))->>'tagline'),
  'Updated by Platform Admin',
  'Platform admin can update any gym public profile'
);

SELECT * FROM finish();
ROLLBACK;
