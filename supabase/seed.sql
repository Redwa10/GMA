-- F2: Idempotent seed data for 2 gyms with ~40 members each in mixed statuses
-- (active, expiring, expired), plus owners, staff, plans, memberships,
-- payments, check-ins, billing_periods, and audit_logs.

DO $$
DECLARE
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  v_platform_admin_id constant uuid := '00000000-0000-4000-8000-000000000001';

  v_gym_a_id constant uuid := '11111111-1111-4111-8111-111111111100';
  v_owner_a_id constant uuid := '11111111-1111-4111-8111-111111111101';
  v_staff_a_id constant uuid := '11111111-1111-4111-8111-111111111102';
  v_member_a1_user_id constant uuid := '11111111-1111-4111-8111-111111111111';
  v_member_a2_user_id constant uuid := '11111111-1111-4111-8111-111111111112';
  v_plan_a_monthly_id constant uuid := '11111111-1111-4111-8111-111111111201';
  v_plan_a_quarterly_id constant uuid := '11111111-1111-4111-8111-111111111202';

  v_gym_b_id constant uuid := '22222222-2222-4222-8222-222222222200';
  v_owner_b_id constant uuid := '22222222-2222-4222-8222-222222222201';
  v_staff_b_id constant uuid := '22222222-2222-4222-8222-222222222202';
  v_member_b1_user_id constant uuid := '22222222-2222-4222-8222-222222222211';
  v_plan_b_monthly_id constant uuid := '22222222-2222-4222-8222-222222222301';
  v_plan_b_annual_id constant uuid := '22222222-2222-4222-8222-222222222302';

  i integer;
  v_member_id uuid;
  v_membership_id uuid;
  v_payment_id uuid;
  v_checkin_id uuid;
  v_code text;
  v_phone text;
  v_user_id uuid;
  v_plan_id uuid;
  v_start_date date;
  v_end_date date;
  v_status text;
  v_void_reason text;
  v_price numeric(10, 2);
  v_today date := (now() AT TIME ZONE 'Africa/Addis_Ababa')::date;
BEGIN
  -- 1. Seed auth.users (idempotent)
  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  )
  VALUES
    (
      '00000000-0000-0000-0000-000000000000', v_platform_admin_id, 'authenticated', 'authenticated',
      'admin@gympass.test', '$2a$10$7EqJtq98hPqEX7fNZaFWoO5f7N1zF1h1wR4mU1p1R2G4G2G2G2G2G',
      now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_owner_a_id, 'authenticated', 'authenticated',
      'owner-a@gympass.test', '$2a$10$7EqJtq98hPqEX7fNZaFWoO5f7N1zF1h1wR4mU1p1R2G4G2G2G2G2G',
      now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_staff_a_id, 'authenticated', 'authenticated',
      'staff-a@gympass.test', '$2a$10$7EqJtq98hPqEX7fNZaFWoO5f7N1zF1h1wR4mU1p1R2G4G2G2G2G2G',
      now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_owner_b_id, 'authenticated', 'authenticated',
      'owner-b@gympass.test', '$2a$10$7EqJtq98hPqEX7fNZaFWoO5f7N1zF1h1wR4mU1p1R2G4G2G2G2G2G',
      now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_staff_b_id, 'authenticated', 'authenticated',
      'staff-b@gympass.test', '$2a$10$7EqJtq98hPqEX7fNZaFWoO5f7N1zF1h1wR4mU1p1R2G4G2G2G2G2G',
      now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO auth.users (
    instance_id, id, aud, role, phone, phone_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES
    (
      '00000000-0000-0000-0000-000000000000', v_member_a1_user_id, 'authenticated', 'authenticated',
      '251911000001', now(), '{"provider":"phone","providers":["phone"]}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_member_a2_user_id, 'authenticated', 'authenticated',
      '251911000002', now(), '{"provider":"phone","providers":["phone"]}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_member_b1_user_id, 'authenticated', 'authenticated',
      '251922000001', now(), '{"provider":"phone","providers":["phone"]}'::jsonb, '{}'::jsonb, now(), now()
    )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.platform_admins (user_id)
  VALUES (v_platform_admin_id)
  ON CONFLICT (user_id) DO NOTHING;

  -- 2. Seed gyms
  INSERT INTO public.gyms (
    id, name, slug, logo_url, icon_paths, opening_hours, support_phone,
    timezone, clock_style, expiring_threshold_days, grace_days,
    duplicate_scan_window_mins, billing_rate_birr
  )
  VALUES
    (
      v_gym_a_id, 'Addis Iron Gym', 'addis-iron',
      'https://example.invalid/addis-iron/logo.png',
      '{"192":"addis-iron/192.png","512":"addis-iron/512.png","180":"addis-iron/180.png"}'::jsonb,
      'Mon-Sat 06:00-21:00, Sun 08:00-14:00',
      '+251911000000',
      'Africa/Addis_Ababa', 'standard', 3, 0, 60, 100.00
    ),
    (
      v_gym_b_id, 'Bole Fit Club', 'bole-fit',
      'https://example.invalid/bole-fit/logo.png',
      '{"192":"bole-fit/192.png","512":"bole-fit/512.png","180":"bole-fit/180.png"}'::jsonb,
      'Daily 05:30-22:00',
      '+251922000000',
      'Africa/Addis_Ababa', 'standard', 3, 2, 60, 100.00
    )
  ON CONFLICT (id) DO NOTHING;

  -- 3. Seed gym_staff
  INSERT INTO public.gym_staff (id, gym_id, user_id, full_name, role, is_active)
  VALUES
    ('11111111-1111-4111-8111-111111111301', v_gym_a_id, v_owner_a_id, 'Abebe Bikila (Owner A)', 'owner', true),
    ('11111111-1111-4111-8111-111111111302', v_gym_a_id, v_staff_a_id, 'Tigist Tufa (Staff A)', 'staff', true),
    ('22222222-2222-4222-8222-222222222401', v_gym_b_id, v_owner_b_id, 'Haile Gebrselassie (Owner B)', 'owner', true),
    ('22222222-2222-4222-8222-222222222402', v_gym_b_id, v_staff_b_id, 'Derartu Tulu (Staff B)', 'staff', true)
  ON CONFLICT (id) DO NOTHING;

  -- 4. Seed plans
  INSERT INTO public.plans (id, gym_id, name, duration_days, price_birr, is_active)
  VALUES
    (v_plan_a_monthly_id, v_gym_a_id, 'Monthly', 30, 1500.00, true),
    (v_plan_a_quarterly_id, v_gym_a_id, 'Quarterly', 90, 4000.00, true),
    (v_plan_b_monthly_id, v_gym_b_id, 'Monthly', 30, 1800.00, true),
    (v_plan_b_annual_id, v_gym_b_id, 'Annual', 365, 18000.00, true)
  ON CONFLICT (id) DO NOTHING;

  -- 5. Seed 40 members for Gym A in mixed statuses (20 active, 10 expiring, 10 expired)
  FOR i IN 1..40 LOOP
    v_member_id := ('11111111-1111-4111-8111-11111112' || lpad(i::text, 4, '0'))::uuid;
    v_membership_id := ('11111111-1111-4111-8111-11111113' || lpad(i::text, 4, '0'))::uuid;
    v_payment_id := ('11111111-1111-4111-8111-11111114' || lpad(i::text, 4, '0'))::uuid;
    v_checkin_id := ('11111111-1111-4111-8111-11111115' || lpad(i::text, 4, '0'))::uuid;

    v_code := 'M-AA'
      || substr(v_alphabet, ((i - 1) / 31) + 1, 1)
      || substr(v_alphabet, ((i - 1) % 31) + 1, 1)
      || 'AAA';
    v_phone := '+25191100' || lpad(i::text, 4, '0');
    v_user_id := CASE
      WHEN i = 1 THEN v_member_a1_user_id
      WHEN i = 2 THEN v_member_a2_user_id
      ELSE NULL
    END;

    INSERT INTO public.members (id, gym_id, user_id, member_code, full_name, phone, weekly_goal)
    VALUES (
      v_member_id,
      v_gym_a_id,
      v_user_id,
      v_code,
      'Gym A Member ' || i,
      v_phone,
      CASE WHEN i % 2 = 0 THEN 4 ELSE 3 END
    )
    ON CONFLICT (id) DO NOTHING;

    -- Member 40 has no membership (expired status)
    IF i <= 39 THEN
      IF i <= 20 THEN
        -- Active (days_left 10..29)
        v_plan_id := CASE WHEN i <= 15 THEN v_plan_a_monthly_id ELSE v_plan_a_quarterly_id END;
        v_price := CASE WHEN i <= 15 THEN 1500.00 ELSE 4000.00 END;
        v_end_date := v_today + (9 + i);
        v_start_date := v_end_date - (CASE WHEN i <= 15 THEN 29 ELSE 89 END);
        v_status := 'valid';
        v_void_reason := NULL;
      ELSIF i <= 30 THEN
        -- Expiring (days_left 0..3)
        v_plan_id := v_plan_a_monthly_id;
        v_price := 1500.00;
        v_end_date := v_today + ((i - 21) % 4);
        v_start_date := v_end_date - 29;
        v_status := 'valid';
        v_void_reason := NULL;
      ELSIF i <= 38 THEN
        -- Expired (days_left -1..-8)
        v_plan_id := v_plan_a_monthly_id;
        v_price := 1500.00;
        v_end_date := v_today - (i - 30);
        v_start_date := v_end_date - 29;
        v_status := 'valid';
        v_void_reason := NULL;
      ELSE
        -- Member 39: voided membership -> expired
        v_plan_id := v_plan_a_monthly_id;
        v_price := 1500.00;
        v_end_date := v_today + 15;
        v_start_date := v_end_date - 29;
        v_status := 'voided';
        v_void_reason := 'Seed voided test entry';
      END IF;

      INSERT INTO public.memberships (id, gym_id, member_id, plan_id, start_date, end_date, status, void_reason, created_by)
      VALUES (v_membership_id, v_gym_a_id, v_member_id, v_plan_id, v_start_date, v_end_date, v_status, v_void_reason, v_staff_a_id)
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.payments (
        id, gym_id, member_id, membership_id, amount_birr, expected_amount_birr,
        payment_method, status, void_reason, recorded_by
      )
      VALUES (
        v_payment_id, v_gym_a_id, v_member_id, v_membership_id, v_price, v_price,
        CASE WHEN i % 3 = 0 THEN 'mobile_money' WHEN i % 3 = 1 THEN 'cash' ELSE 'bank_transfer' END,
        v_status, v_void_reason, v_staff_a_id
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;

    -- Sample check-ins for first 10 + member 21 (expiring) + member 31 (expired)
    IF i <= 10 OR i IN (21, 31) THEN
      INSERT INTO public.check_ins (
        id, gym_id, member_id, checked_in_at, source, outcome,
        override_reason, status_at_scan, days_left_at_scan, recorded_by
      )
      VALUES (
        v_checkin_id,
        v_gym_a_id,
        v_member_id,
        now() - interval '2 hours',
        'usb_scanner',
        CASE WHEN i = 31 THEN 'denied' ELSE 'admitted' END,
        NULL,
        CASE WHEN i <= 20 THEN 'active' WHEN i <= 30 THEN 'expiring' ELSE 'expired' END,
        CASE WHEN i <= 20 THEN 9 + i WHEN i <= 30 THEN (i - 21) % 4 ELSE -(i - 30) END,
        v_staff_a_id
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;
  END LOOP;

  -- 6. Seed 40 members for Gym B in mixed statuses (20 active, 10 expiring, 10 expired)
  FOR i IN 1..40 LOOP
    v_member_id := ('22222222-2222-4222-8222-22222222' || lpad(i::text, 4, '0'))::uuid;
    v_membership_id := ('22222222-2222-4222-8222-22222223' || lpad(i::text, 4, '0'))::uuid;
    v_payment_id := ('22222222-2222-4222-8222-22222224' || lpad(i::text, 4, '0'))::uuid;
    v_checkin_id := ('22222222-2222-4222-8222-22222225' || lpad(i::text, 4, '0'))::uuid;

    v_code := 'M-BB'
      || substr(v_alphabet, ((i - 1) / 31) + 1, 1)
      || substr(v_alphabet, ((i - 1) % 31) + 1, 1)
      || 'BBB';
    v_phone := '+25192200' || lpad(i::text, 4, '0');
    v_user_id := CASE WHEN i = 1 THEN v_member_b1_user_id ELSE NULL END;

    INSERT INTO public.members (id, gym_id, user_id, member_code, full_name, phone, weekly_goal)
    VALUES (
      v_member_id,
      v_gym_b_id,
      v_user_id,
      v_code,
      'Gym B Member ' || i,
      v_phone,
      3
    )
    ON CONFLICT (id) DO NOTHING;

    IF i <= 39 THEN
      IF i <= 20 THEN
        v_plan_id := CASE WHEN i <= 15 THEN v_plan_b_monthly_id ELSE v_plan_b_annual_id END;
        v_price := CASE WHEN i <= 15 THEN 1800.00 ELSE 18000.00 END;
        v_end_date := v_today + (9 + i);
        v_start_date := v_end_date - (CASE WHEN i <= 15 THEN 29 ELSE 364 END);
        v_status := 'valid';
        v_void_reason := NULL;
      ELSIF i <= 30 THEN
        v_plan_id := v_plan_b_monthly_id;
        v_price := 1800.00;
        v_end_date := v_today + ((i - 21) % 4);
        v_start_date := v_end_date - 29;
        v_status := 'valid';
        v_void_reason := NULL;
      ELSIF i <= 38 THEN
        v_plan_id := v_plan_b_monthly_id;
        v_price := 1800.00;
        v_end_date := v_today - (i - 30);
        v_start_date := v_end_date - 29;
        v_status := 'valid';
        v_void_reason := NULL;
      ELSE
        v_plan_id := v_plan_b_monthly_id;
        v_price := 1800.00;
        v_end_date := v_today + 15;
        v_start_date := v_end_date - 29;
        v_status := 'voided';
        v_void_reason := 'Seed voided test entry';
      END IF;

      INSERT INTO public.memberships (id, gym_id, member_id, plan_id, start_date, end_date, status, void_reason, created_by)
      VALUES (v_membership_id, v_gym_b_id, v_member_id, v_plan_id, v_start_date, v_end_date, v_status, v_void_reason, v_staff_b_id)
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.payments (
        id, gym_id, member_id, membership_id, amount_birr, expected_amount_birr,
        payment_method, status, void_reason, recorded_by
      )
      VALUES (
        v_payment_id, v_gym_b_id, v_member_id, v_membership_id, v_price, v_price,
        CASE WHEN i % 3 = 0 THEN 'mobile_money' WHEN i % 3 = 1 THEN 'cash' ELSE 'bank_transfer' END,
        v_status, v_void_reason, v_staff_b_id
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;

    IF i <= 5 THEN
      INSERT INTO public.check_ins (
        id, gym_id, member_id, checked_in_at, source, outcome,
        status_at_scan, days_left_at_scan, recorded_by
      )
      VALUES (
        v_checkin_id, v_gym_b_id, v_member_id, now() - interval '3 hours',
        'scanner_app', 'admitted', 'active', 9 + i, v_staff_b_id
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;
  END LOOP;

  -- 7. Seed sample billing_periods and audit_logs for both gyms (for RLS tests)
  INSERT INTO public.billing_periods (
    id, gym_id, eth_year, eth_month, period_start, period_end,
    member_count, rate_birr, amount_birr, status, finalized_at
  )
  VALUES
    (
      '11111111-1111-4111-8111-111111160001', v_gym_a_id, 2019, 1,
      DATE '2026-09-11', DATE '2026-10-10', 30, 100.00, 3000.00, 'sent', now()
    ),
    (
      '22222222-2222-4222-8222-222222260001', v_gym_b_id, 2019, 1,
      DATE '2026-09-11', DATE '2026-10-10', 30, 100.00, 3000.00, 'sent', now()
    )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.audit_logs (id, gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES
    (
      '11111111-1111-4111-8111-111111170001', v_gym_a_id, v_owner_a_id,
      'seed_gym', 'gym', v_gym_a_id, '{"note":"Gym A seeded"}'::jsonb
    ),
    (
      '22222222-2222-4222-8222-222222270001', v_gym_b_id, v_owner_b_id,
      'seed_gym', 'gym', v_gym_b_id, '{"note":"Gym B seeded"}'::jsonb
    )
  ON CONFLICT (id) DO NOTHING;
END $$;
