-- F23: Platform Operator Tooling (platform_create_gym, billing rate, app_config, overview).
-- All RPCs are SECURITY DEFINER and strictly gated by private.is_platform_admin().

-- 1. Create a new gym + initial owner (+ optional starter plans)
CREATE OR REPLACE FUNCTION public.platform_create_gym(
  p_name text,
  p_slug text,
  p_owner_full_name text,
  p_owner_phone text,
  p_timezone text DEFAULT 'Africa/Addis_Ababa',
  p_billing_rate_birr numeric DEFAULT 100.00,
  p_seed_default_plans boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text := btrim(coalesce(p_name, ''));
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_owner_name text := btrim(coalesce(p_owner_full_name, ''));
  v_owner_phone text := btrim(coalesce(p_owner_phone, ''));
  v_timezone text := coalesce(nullif(btrim(coalesce(p_timezone, '')), ''), 'Africa/Addis_Ababa');
  v_rate numeric(10, 2) := coalesce(p_billing_rate_birr, 100.00);
  v_gym public.gyms;
  v_staff public.gym_staff;
  v_plans_created integer := 0;
BEGIN
  IF NOT private.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can create gyms'
      USING ERRCODE = '42501';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'Gym name is required'
      USING ERRCODE = '22023';
  END IF;

  IF length(v_slug) < 2 OR length(v_slug) > 64 OR v_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' THEN
    RAISE EXCEPTION 'Slug must be 2-64 lowercase letters, digits, or hyphens'
      USING ERRCODE = '22023';
  END IF;

  IF v_owner_name = '' THEN
    RAISE EXCEPTION 'Owner full name is required'
      USING ERRCODE = '22023';
  END IF;

  IF v_owner_phone !~ '^\+251[79]\d{8}$' THEN
    RAISE EXCEPTION 'Owner phone must match +2517XXXXXXXX or +2519XXXXXXXX'
      USING ERRCODE = '22023';
  END IF;

  IF v_rate < 0 THEN
    RAISE EXCEPTION 'billing_rate_birr must be >= 0'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM public.gyms g WHERE g.slug = v_slug) THEN
    RAISE EXCEPTION 'Gym slug "%" is already taken', v_slug
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.gyms (name, slug, timezone, billing_rate_birr)
  VALUES (v_name, v_slug, v_timezone, v_rate)
  RETURNING * INTO v_gym;

  -- Existing trigger link_staff_to_auth_user_on_staff_change auto-links user_id
  -- if an auth.users row with matching phone digits already exists.
  INSERT INTO public.gym_staff (gym_id, full_name, phone, role, is_active)
  VALUES (v_gym.id, v_owner_name, v_owner_phone, 'owner', true)
  RETURNING * INTO v_staff;

  IF coalesce(p_seed_default_plans, true) THEN
    INSERT INTO public.plans (gym_id, name, duration_days, price_birr, is_active)
    VALUES
      (v_gym.id, 'Monthly', 30, 1500.00, true),
      (v_gym.id, 'Quarterly (3 Months)', 90, 4200.00, true),
      (v_gym.id, 'Annual (12 Months)', 365, 15000.00, true);
    v_plans_created := 3;
  END IF;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    v_gym.id,
    (SELECT auth.uid()),
    'platform_create_gym',
    'gym',
    v_gym.id,
    jsonb_build_object(
      'name', v_gym.name,
      'slug', v_gym.slug,
      'timezone', v_gym.timezone,
      'billing_rate_birr', v_gym.billing_rate_birr,
      'owner_staff_id', v_staff.id,
      'owner_phone', v_staff.phone,
      'owner_user_id', v_staff.user_id,
      'plans_created', v_plans_created
    )
  );

  RETURN jsonb_build_object(
    'gym_id', v_gym.id,
    'name', v_gym.name,
    'slug', v_gym.slug,
    'billing_rate_birr', v_gym.billing_rate_birr,
    'owner_staff_id', v_staff.id,
    'owner_user_id', v_staff.user_id,
    'owner_phone', v_staff.phone,
    'plans_created', v_plans_created
  );
END;
$$;

REVOKE ALL ON FUNCTION public.platform_create_gym(text, text, text, text, text, numeric, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_create_gym(text, text, text, text, text, numeric, boolean) TO authenticated;

-- 2. Update gym billing rate (Platform Admin only, audited)
CREATE OR REPLACE FUNCTION public.platform_update_gym_billing_rate(
  p_gym_id uuid,
  p_billing_rate_birr numeric
)
RETURNS public.gyms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_prev_rate numeric(10, 2);
  v_updated public.gyms;
BEGIN
  IF NOT private.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can update gym billing rates'
      USING ERRCODE = '42501';
  END IF;

  IF p_billing_rate_birr IS NULL OR p_billing_rate_birr < 0 THEN
    RAISE EXCEPTION 'billing_rate_birr must be >= 0'
      USING ERRCODE = '22023';
  END IF;

  SELECT g.billing_rate_birr
  INTO v_prev_rate
  FROM public.gyms g
  WHERE g.id = p_gym_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.gyms
  SET billing_rate_birr = round(p_billing_rate_birr, 2)
  WHERE id = p_gym_id
  RETURNING * INTO v_updated;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    v_updated.id,
    (SELECT auth.uid()),
    'platform_update_gym_billing_rate',
    'gym',
    v_updated.id,
    jsonb_build_object(
      'previous_rate_birr', v_prev_rate,
      'new_rate_birr', v_updated.billing_rate_birr
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.platform_update_gym_billing_rate(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_update_gym_billing_rate(uuid, numeric) TO authenticated;

-- 3. Update app_config.min_scanner_version (Platform Admin only)
CREATE OR REPLACE FUNCTION public.platform_update_app_config(
  p_min_scanner_version text
)
RETURNS public.app_config
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_version text := btrim(coalesce(p_min_scanner_version, ''));
  v_updated public.app_config;
BEGIN
  IF NOT private.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can update app_config'
      USING ERRCODE = '42501';
  END IF;

  IF v_version !~ '^\d+\.\d+\.\d+$' THEN
    RAISE EXCEPTION 'min_scanner_version must follow semantic versioning (e.g. 1.0.0)'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.app_config (id, min_scanner_version, updated_at)
  VALUES (true, v_version, now())
  ON CONFLICT (id) DO UPDATE
    SET min_scanner_version = EXCLUDED.min_scanner_version,
        updated_at = now()
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.platform_update_app_config(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_update_app_config(text) TO authenticated;

-- 4. Platform-wide gym overview (Platform Admin only)
CREATE OR REPLACE FUNCTION public.platform_list_gyms_overview()
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  timezone text,
  billing_rate_birr numeric(10, 2),
  created_at timestamptz,
  active_member_count integer,
  total_member_count integer,
  owner_name text,
  owner_phone text,
  owner_linked boolean,
  latest_billing_eth_year integer,
  latest_billing_eth_month integer,
  latest_billing_status text,
  latest_billing_amount_birr numeric(10, 2)
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can view platform gyms overview'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    g.id,
    g.name,
    g.slug,
    g.timezone,
    g.billing_rate_birr,
    g.created_at,
    coalesce(mc.active_count, 0)::integer AS active_member_count,
    coalesce(mc.total_count, 0)::integer AS total_member_count,
    ow.full_name AS owner_name,
    ow.phone AS owner_phone,
    coalesce(ow.user_id IS NOT NULL, false) AS owner_linked,
    bp.eth_year AS latest_billing_eth_year,
    bp.eth_month AS latest_billing_eth_month,
    bp.status AS latest_billing_status,
    bp.amount_birr AS latest_billing_amount_birr
  FROM public.gyms g
  LEFT JOIN LATERAL (
    SELECT
      count(*) FILTER (WHERE m.anonymized_at IS NULL) AS total_count,
      count(DISTINCT m.id) FILTER (
        WHERE m.anonymized_at IS NULL
          AND EXISTS (
            SELECT 1
            FROM public.memberships ms
            WHERE ms.member_id = m.id
              AND ms.gym_id = g.id
              AND ms.status = 'valid'
              AND ms.end_date >= (now() AT TIME ZONE coalesce(g.timezone, 'Africa/Addis_Ababa'))::date
          )
      ) AS active_count
    FROM public.members m
    WHERE m.gym_id = g.id
  ) mc ON true
  LEFT JOIN LATERAL (
    SELECT gs.full_name, gs.phone, gs.user_id
    FROM public.gym_staff gs
    WHERE gs.gym_id = g.id
      AND gs.role = 'owner'
      AND gs.is_active = true
    ORDER BY gs.created_at ASC
    LIMIT 1
  ) ow ON true
  LEFT JOIN LATERAL (
    SELECT b.eth_year, b.eth_month, b.status, b.amount_birr
    FROM public.billing_periods b
    WHERE b.gym_id = g.id
    ORDER BY b.eth_year DESC, b.eth_month DESC
    LIMIT 1
  ) bp ON true
  ORDER BY g.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.platform_list_gyms_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_list_gyms_overview() TO authenticated;

NOTIFY pgrst, 'reload schema';
