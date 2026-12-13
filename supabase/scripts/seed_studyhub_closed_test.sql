-- =============================================================================
-- StudyHub Access — Google Play 14-Day Closed Test Seed Script (IDEMPOTENT)
-- =============================================================================
-- Run manually in Supabase SQL Editor (NOT a migration).
--
-- IMPORTANT BEFORE TESTING:
-- In Supabase Dashboard -> Authentication -> Providers -> Phone -> Test Phone Numbers,
-- add:
--   251900000088=123456
--
-- Testers sign into "StudyHub Access" with:
--   Phone: +251900000088
--   OTP:   123456
--
-- Sample QR codes testers can scan or search in Lookup:
--   Active Pass Holder:  M-SH23456  (Selamawit Bekele, +251900000081)
--   Expired Pass Holder: M-SH78923  (Dawit Tesfaye,    +251900000082)
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_gym_id uuid;
  v_plan_30_id uuid;
  v_plan_90_id uuid;
  v_staff_user_id uuid;
  v_active_member_id uuid;
  v_expired_member_id uuid;
BEGIN
  -- 1. Idempotently create dummy org (is_active = false so it NEVER appears on public directories/sitemaps)
  SELECT id INTO v_gym_id
  FROM public.gyms
  WHERE slug = 'block-b-study-lab';

  IF v_gym_id IS NULL THEN
    INSERT INTO public.gyms (
      name,
      slug,
      is_active,
      timezone,
      billing_rate_birr,
      pass_fee_etb,
      billing_grace_members
    )
    VALUES (
      'Block B Study Lab',
      'block-b-study-lab',
      false,
      'Africa/Addis_Ababa',
      0.00,
      0.00,
      100
    )
    RETURNING id INTO v_gym_id;
  ELSE
    UPDATE public.gyms
    SET name = 'Block B Study Lab',
        is_active = false,
        billing_rate_birr = 0.00,
        pass_fee_etb = 0.00
    WHERE id = v_gym_id;
  END IF;

  -- 2. Idempotently create two access plans
  SELECT id INTO v_plan_30_id
  FROM public.plans
  WHERE gym_id = v_gym_id AND name = '30-Day Desk Pass'
  LIMIT 1;

  IF v_plan_30_id IS NULL THEN
    INSERT INTO public.plans (gym_id, name, duration_days, price_birr, is_active)
    VALUES (v_gym_id, '30-Day Desk Pass', 30, 500.00, true)
    RETURNING id INTO v_plan_30_id;
  END IF;

  SELECT id INTO v_plan_90_id
  FROM public.plans
  WHERE gym_id = v_gym_id AND name = '90-Day Semester Pass'
  LIMIT 1;

  IF v_plan_90_id IS NULL THEN
    INSERT INTO public.plans (gym_id, name, duration_days, price_birr, is_active)
    VALUES (v_gym_id, '90-Day Semester Pass', 90, 1200.00, true)
    RETURNING id INTO v_plan_90_id;
  END IF;

  -- 3. Idempotently create test desk receptionist in auth.users (phone = 251900000088)
  SELECT id INTO v_staff_user_id
  FROM auth.users
  WHERE phone IN ('251900000088', '+251900000088')
  LIMIT 1;

  IF v_staff_user_id IS NULL THEN
    v_staff_user_id := gen_random_uuid();
    INSERT INTO auth.users (
      id,
      instance_id,
      aud,
      role,
      phone,
      phone_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at
    )
    VALUES (
      v_staff_user_id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      '251900000088',
      now(),
      '{"provider":"phone","providers":["phone"]}'::jsonb,
      '{}'::jsonb,
      now(),
      now()
    );
  END IF;

  -- Link receptionist to Block B Study Lab in public.gym_staff (role = 'staff' per schema CHECK constraint)
  IF NOT EXISTS (
    SELECT 1
    FROM public.gym_staff
    WHERE gym_id = v_gym_id
      AND (user_id = v_staff_user_id OR phone = '+251900000088')
  ) THEN
    INSERT INTO public.gym_staff (gym_id, user_id, full_name, phone, role, is_active)
    VALUES (
      v_gym_id,
      v_staff_user_id,
      'StudyHub Desk Staff',
      '+251900000088',
      'staff',
      true
    );
  ELSE
    UPDATE public.gym_staff
    SET user_id = v_staff_user_id,
        full_name = 'StudyHub Desk Staff',
        phone = '+251900000088',
        role = 'staff',
        is_active = true
    WHERE gym_id = v_gym_id
      AND (user_id = v_staff_user_id OR phone = '+251900000088');
  END IF;

  -- 4a. Active sample pass holder (M-SH23456)
  SELECT id INTO v_active_member_id
  FROM public.members
  WHERE gym_id = v_gym_id AND member_code = 'M-SH23456'
  LIMIT 1;

  IF v_active_member_id IS NULL THEN
    INSERT INTO public.members (gym_id, member_code, full_name, phone)
    VALUES (v_gym_id, 'M-SH23456', 'Selamawit Bekele', '+251900000081')
    RETURNING id INTO v_active_member_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.memberships
    WHERE gym_id = v_gym_id
      AND member_id = v_active_member_id
      AND status = 'valid'
      AND end_date >= current_date
  ) THEN
    INSERT INTO public.memberships (gym_id, member_id, plan_id, start_date, end_date, status)
    VALUES (
      v_gym_id,
      v_active_member_id,
      v_plan_30_id,
      current_date - 5,
      current_date + 24,
      'valid'
    );
  END IF;

  -- 4b. Expired sample pass holder (M-SH78923)
  SELECT id INTO v_expired_member_id
  FROM public.members
  WHERE gym_id = v_gym_id AND member_code = 'M-SH78923'
  LIMIT 1;

  IF v_expired_member_id IS NULL THEN
    INSERT INTO public.members (gym_id, member_code, full_name, phone)
    VALUES (v_gym_id, 'M-SH78923', 'Dawit Tesfaye', '+251900000082')
    RETURNING id INTO v_expired_member_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.memberships
    WHERE gym_id = v_gym_id
      AND member_id = v_expired_member_id
      AND status = 'valid'
  ) THEN
    INSERT INTO public.memberships (gym_id, member_id, plan_id, start_date, end_date, status)
    VALUES (
      v_gym_id,
      v_expired_member_id,
      v_plan_30_id,
      current_date - 40,
      current_date - 11,
      'valid'
    );
  END IF;

  RAISE NOTICE 'Seeded StudyHub closed test org "%" (id=%).', 'Block B Study Lab', v_gym_id;
END $$;

COMMIT;
