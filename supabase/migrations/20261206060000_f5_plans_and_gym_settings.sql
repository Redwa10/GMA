-- F5: Owner-only SECURITY DEFINER RPCs for Plans and Gym Settings,
-- plus Supabase Storage bucket & RLS policies for gym logos.

-- 1. Create Plan (Owner only)
CREATE OR REPLACE FUNCTION public.create_plan(
  p_gym_id uuid,
  p_name text,
  p_duration_days integer,
  p_price_birr numeric
)
RETURNS public.plans
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text := btrim(coalesce(p_name, ''));
  v_plan public.plans;
BEGIN
  IF NOT private.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Only gym owners can create plans'
      USING ERRCODE = '42501';
  END IF;

  IF length(v_name) = 0 THEN
    RAISE EXCEPTION 'Plan name is required'
      USING ERRCODE = '22023';
  END IF;

  IF p_duration_days IS NULL OR p_duration_days <= 0 THEN
    RAISE EXCEPTION 'Plan duration_days must be greater than 0'
      USING ERRCODE = '22023';
  END IF;

  IF p_price_birr IS NULL OR p_price_birr < 0 THEN
    RAISE EXCEPTION 'Plan price_birr must be >= 0'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.plans (gym_id, name, duration_days, price_birr, is_active)
  VALUES (p_gym_id, v_name, p_duration_days, round(p_price_birr, 2), true)
  RETURNING * INTO v_plan;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    p_gym_id,
    (SELECT auth.uid()),
    'create_plan',
    'plan',
    v_plan.id,
    jsonb_build_object(
      'name', v_plan.name,
      'duration_days', v_plan.duration_days,
      'price_birr', v_plan.price_birr
    )
  );

  RETURN v_plan;
END;
$$;

REVOKE ALL ON FUNCTION public.create_plan(uuid, text, integer, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_plan(uuid, text, integer, numeric) TO authenticated;

-- 2. Update Plan (Owner only)
CREATE OR REPLACE FUNCTION public.update_plan(
  p_gym_id uuid,
  p_plan_id uuid,
  p_name text,
  p_duration_days integer,
  p_price_birr numeric
)
RETURNS public.plans
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text := btrim(coalesce(p_name, ''));
  v_plan public.plans;
BEGIN
  IF NOT private.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Only gym owners can update plans'
      USING ERRCODE = '42501';
  END IF;

  IF length(v_name) = 0 THEN
    RAISE EXCEPTION 'Plan name is required'
      USING ERRCODE = '22023';
  END IF;

  IF p_duration_days IS NULL OR p_duration_days <= 0 THEN
    RAISE EXCEPTION 'Plan duration_days must be greater than 0'
      USING ERRCODE = '22023';
  END IF;

  IF p_price_birr IS NULL OR p_price_birr < 0 THEN
    RAISE EXCEPTION 'Plan price_birr must be >= 0'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.plans
  SET
    name = v_name,
    duration_days = p_duration_days,
    price_birr = round(p_price_birr, 2)
  WHERE id = p_plan_id
    AND gym_id = p_gym_id
  RETURNING * INTO v_plan;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Plan not found for this gym'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    p_gym_id,
    (SELECT auth.uid()),
    'update_plan',
    'plan',
    v_plan.id,
    jsonb_build_object(
      'name', v_plan.name,
      'duration_days', v_plan.duration_days,
      'price_birr', v_plan.price_birr
    )
  );

  RETURN v_plan;
END;
$$;

REVOKE ALL ON FUNCTION public.update_plan(uuid, uuid, text, integer, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_plan(uuid, uuid, text, integer, numeric) TO authenticated;

-- 3. Pause / Activate Plan (Owner only, no hard delete)
CREATE OR REPLACE FUNCTION public.set_plan_active(
  p_gym_id uuid,
  p_plan_id uuid,
  p_is_active boolean
)
RETURNS public.plans
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_plan public.plans;
BEGIN
  IF NOT private.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Only gym owners can change plan status'
      USING ERRCODE = '42501';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'is_active is required'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.plans
  SET is_active = p_is_active
  WHERE id = p_plan_id
    AND gym_id = p_gym_id
  RETURNING * INTO v_plan;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Plan not found for this gym'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    p_gym_id,
    (SELECT auth.uid()),
    CASE WHEN p_is_active THEN 'activate_plan' ELSE 'pause_plan' END,
    'plan',
    v_plan.id,
    jsonb_build_object('is_active', v_plan.is_active)
  );

  RETURN v_plan;
END;
$$;

REVOKE ALL ON FUNCTION public.set_plan_active(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_plan_active(uuid, uuid, boolean) TO authenticated;

-- 4. Update Gym Settings (Owner only)
CREATE OR REPLACE FUNCTION public.update_gym_settings(
  p_gym_id uuid,
  p_logo_url text,
  p_opening_hours text,
  p_support_phone text,
  p_expiring_threshold_days integer,
  p_grace_days integer,
  p_duplicate_scan_window_mins integer
)
RETURNS public.gyms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_logo_url text := nullif(btrim(coalesce(p_logo_url, '')), '');
  v_opening_hours text := nullif(btrim(coalesce(p_opening_hours, '')), '');
  v_support_phone text := nullif(btrim(coalesce(p_support_phone, '')), '');
  v_gym public.gyms;
BEGIN
  IF NOT private.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Only gym owners can update gym settings'
      USING ERRCODE = '42501';
  END IF;

  IF v_support_phone IS NOT NULL AND v_support_phone !~ '^\+251[79]\d{8}$' THEN
    RAISE EXCEPTION 'support_phone must match +2517XXXXXXXX or +2519XXXXXXXX'
      USING ERRCODE = '22023';
  END IF;

  IF p_expiring_threshold_days IS NULL OR p_expiring_threshold_days < 0 THEN
    RAISE EXCEPTION 'expiring_threshold_days must be >= 0'
      USING ERRCODE = '22023';
  END IF;

  IF p_grace_days IS NULL OR p_grace_days < 0 THEN
    RAISE EXCEPTION 'grace_days must be >= 0'
      USING ERRCODE = '22023';
  END IF;

  IF p_duplicate_scan_window_mins IS NULL OR p_duplicate_scan_window_mins <= 0 THEN
    RAISE EXCEPTION 'duplicate_scan_window_mins must be > 0'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.gyms
  SET
    logo_url = v_logo_url,
    opening_hours = v_opening_hours,
    support_phone = v_support_phone,
    expiring_threshold_days = p_expiring_threshold_days,
    grace_days = p_grace_days,
    duplicate_scan_window_mins = p_duplicate_scan_window_mins
  WHERE id = p_gym_id
  RETURNING * INTO v_gym;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    p_gym_id,
    (SELECT auth.uid()),
    'update_gym_settings',
    'gym',
    v_gym.id,
    jsonb_build_object(
      'logo_url', v_gym.logo_url,
      'opening_hours', v_gym.opening_hours,
      'support_phone', v_gym.support_phone,
      'expiring_threshold_days', v_gym.expiring_threshold_days,
      'grace_days', v_gym.grace_days,
      'duplicate_scan_window_mins', v_gym.duplicate_scan_window_mins
    )
  );

  RETURN v_gym;
END;
$$;

REVOKE ALL ON FUNCTION public.update_gym_settings(uuid, text, text, text, integer, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_gym_settings(uuid, text, text, text, integer, integer, integer) TO authenticated;

-- 5. Storage bucket & RLS for gym logos (public read for pre-login PWA, owner-only write)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'gym-logos',
  'gym-logos',
  true,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS gym_logos_public_read ON storage.objects;
CREATE POLICY gym_logos_public_read
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'gym-logos');

DROP POLICY IF EXISTS gym_logos_owner_insert ON storage.objects;
CREATE POLICY gym_logos_owner_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'gym-logos'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND private.is_gym_owner(((storage.foldername(name))[1])::uuid)
  );

DROP POLICY IF EXISTS gym_logos_owner_update ON storage.objects;
CREATE POLICY gym_logos_owner_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'gym-logos'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND private.is_gym_owner(((storage.foldername(name))[1])::uuid)
  )
  WITH CHECK (
    bucket_id = 'gym-logos'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND private.is_gym_owner(((storage.foldername(name))[1])::uuid)
  );

DROP POLICY IF EXISTS gym_logos_owner_delete ON storage.objects;
CREATE POLICY gym_logos_owner_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'gym-logos'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND private.is_gym_owner(((storage.foldername(name))[1])::uuid)
  );
