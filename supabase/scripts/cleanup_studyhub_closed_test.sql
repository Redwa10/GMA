-- =============================================================================
-- StudyHub Access — Google Play Closed Test Cleanup Script (IDEMPOTENT)
-- =============================================================================
-- Run manually in Supabase SQL Editor once Google Play approves production.
-- Removes the dummy "Block B Study Lab" organization (cascading its plans,
-- gym_staff, members, memberships, payments, check_ins, and billing rows)
-- and deletes the dedicated test receptionist auth.users account.
--
-- Remember to also remove `251900000088=123456` from:
--   Supabase Dashboard -> Authentication -> Providers -> Phone -> Test Phone Numbers
-- =============================================================================

BEGIN;

-- Delete dummy organization (cascades to plans, gym_staff, members, memberships, payments, check_ins, pass_billing_events, settlements)
DELETE FROM public.gyms
WHERE slug = 'block-b-study-lab';

-- Delete dedicated test receptionist auth user
DELETE FROM auth.users
WHERE phone IN ('251900000088', '+251900000088');

COMMIT;
