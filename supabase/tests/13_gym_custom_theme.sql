BEGIN;

SET search_path TO public, extensions;

SELECT plan(8);

-- 1. Existing seeded gym defaults to emerald / #006a63 / apply_theme_to_dashboard = true
SELECT is(
  (SELECT theme_preset || '|' || primary_color || '|' || apply_theme_to_dashboard::text
   FROM public.gyms
   WHERE id = '11111111-1111-4111-8111-111111111100'),
  'emerald|#006a63|true',
  'Seeded gym defaults to emerald / #006a63 / apply_theme_to_dashboard=true'
);

-- 2. Anon can read theme_preset and primary_color via get_public_gym_landing
SET LOCAL ROLE anon;
SELECT is(
  (SELECT theme_preset || '|' || primary_color
   FROM public.get_public_gym_landing('addis-iron')),
  'emerald|#006a63',
  'get_public_gym_landing returns theme_preset and primary_color for anon'
);

-- 3. Gym owner can update theme_preset, primary_color (uppercase normalized), and apply_theme_to_dashboard
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);

SELECT is(
  (SELECT (g).theme_preset || '|' || (g).primary_color || '|' || (g).apply_theme_to_dashboard::text
   FROM (
     SELECT public.update_gym_settings(
       '11111111-1111-4111-8111-111111111100',
       NULL,
       'Mon-Sun 6am-9pm',
       '+251911223344',
       3,
       0,
       10,
       'cobalt',
       '#1D4ED8',
       false
     ) AS g
   ) s),
  'cobalt|#1d4ed8|false',
  'Owner can update gym theme and apply_theme_to_dashboard via update_gym_settings'
);

SELECT is(
  (SELECT count(*)::integer
   FROM public.audit_logs
   WHERE gym_id = '11111111-1111-4111-8111-111111111100'
     AND action = 'update_gym_settings'
     AND details->>'theme_preset' = 'cobalt'
     AND details->>'primary_color' = '#1d4ed8'
     AND details->>'apply_theme_to_dashboard' = 'false'),
  1,
  'update_gym_settings records theme fields in audit_logs'
);

-- 4. Invalid hex color is rejected with 22023
SELECT throws_ok(
  $$SELECT public.update_gym_settings('11111111-1111-4111-8111-111111111100', NULL, NULL, NULL, 3, 0, 10, 'custom', 'not-a-hex', true)$$,
  '22023',
  NULL,
  'update_gym_settings rejects invalid hex primary_color'
);

-- 5. Invalid preset name is rejected with 22023
SELECT throws_ok(
  $$SELECT public.update_gym_settings('11111111-1111-4111-8111-111111111100', NULL, NULL, NULL, 3, 0, 10, 'neon-pink', '#ff00aa', true)$$,
  '22023',
  NULL,
  'update_gym_settings rejects unknown theme_preset'
);

-- 6. Existing 7-argument call preserves theme fields
SELECT is(
  (SELECT (g).theme_preset || '|' || (g).primary_color || '|' || (g).apply_theme_to_dashboard::text
   FROM (
     SELECT public.update_gym_settings(
       '11111111-1111-4111-8111-111111111100',
       NULL,
       'Mon-Sun 6am-9pm',
       '+251911223344',
       3,
       0,
       10
     ) AS g
   ) s),
  'cobalt|#1d4ed8|false',
  '7-argument update_gym_settings call preserves existing theme settings'
);

-- 7. Non-owner staff cannot update gym theme
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111102","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111102', true);

SELECT throws_ok(
  $$SELECT public.update_gym_settings('11111111-1111-4111-8111-111111111100', NULL, NULL, NULL, 3, 0, 10, 'crimson', '#b91c1c', true)$$,
  '42501',
  NULL,
  'Non-owner staff cannot update gym theme'
);

SELECT * FROM finish(true);

ROLLBACK;
