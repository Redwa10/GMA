-- F24: Live Gym Busyness & Peak-Hours Indicator (ASSUMPTION A21).
-- Adds gyms.busy_threshold (default 25, min 5), extends update_gym_settings,
-- and provides SECURITY DEFINER get_gym_busyness(p_gym_id) returning aggregate
-- floor traffic and same-weekday 28-day hourly averages with zero member PII.

-- 1. Add busy_threshold to public.gyms
ALTER TABLE public.gyms
  ADD COLUMN IF NOT EXISTS busy_threshold integer NOT NULL DEFAULT 25;

ALTER TABLE public.gyms
  DROP CONSTRAINT IF EXISTS gyms_busy_threshold_check;
ALTER TABLE public.gyms
  ADD CONSTRAINT gyms_busy_threshold_check CHECK (busy_threshold >= 5);

-- 2. Extend update_gym_settings with optional defaulted p_busy_threshold
DROP FUNCTION IF EXISTS public.update_gym_settings(uuid, text, text, text, integer, integer, integer, text, text, boolean);

CREATE OR REPLACE FUNCTION public.update_gym_settings(
  p_gym_id uuid,
  p_logo_url text,
  p_opening_hours text,
  p_support_phone text,
  p_expiring_threshold_days integer,
  p_grace_days integer DEFAULT 0,
  p_duplicate_scan_window_mins integer DEFAULT 60,
  p_theme_preset text DEFAULT NULL,
  p_primary_color text DEFAULT NULL,
  p_apply_theme_to_dashboard boolean DEFAULT NULL,
  p_busy_threshold integer DEFAULT NULL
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
  v_theme_preset text := nullif(lower(btrim(coalesce(p_theme_preset, ''))), '');
  v_primary_color text := nullif(lower(btrim(coalesce(p_primary_color, ''))), '');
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

  IF p_duplicate_scan_window_mins IS NULL OR p_duplicate_scan_window_mins <= 0 THEN
    RAISE EXCEPTION 'duplicate_scan_window_mins must be > 0'
      USING ERRCODE = '22023';
  END IF;

  IF p_busy_threshold IS NOT NULL AND p_busy_threshold < 5 THEN
    RAISE EXCEPTION 'busy_threshold must be >= 5'
      USING ERRCODE = '22023';
  END IF;

  IF v_theme_preset IS NOT NULL
     AND v_theme_preset NOT IN ('emerald', 'cobalt', 'crimson', 'amber', 'violet', 'obsidian', 'custom') THEN
    RAISE EXCEPTION 'Invalid theme_preset: %', v_theme_preset
      USING ERRCODE = '22023';
  END IF;

  IF v_primary_color IS NOT NULL AND v_primary_color !~ '^#[0-9a-f]{6}$' THEN
    RAISE EXCEPTION 'primary_color must be a 6-digit hex color (#rrggbb)'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.gyms
  SET
    logo_url = v_logo_url,
    opening_hours = v_opening_hours,
    support_phone = v_support_phone,
    expiring_threshold_days = p_expiring_threshold_days,
    grace_days = 0,
    duplicate_scan_window_mins = p_duplicate_scan_window_mins,
    theme_preset = coalesce(v_theme_preset, theme_preset),
    primary_color = coalesce(v_primary_color, primary_color),
    apply_theme_to_dashboard = coalesce(p_apply_theme_to_dashboard, apply_theme_to_dashboard),
    busy_threshold = coalesce(p_busy_threshold, busy_threshold)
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
      'duplicate_scan_window_mins', v_gym.duplicate_scan_window_mins,
      'theme_preset', v_gym.theme_preset,
      'primary_color', v_gym.primary_color,
      'apply_theme_to_dashboard', v_gym.apply_theme_to_dashboard,
      'busy_threshold', v_gym.busy_threshold
    )
  );

  RETURN v_gym;
END;
$$;

REVOKE ALL ON FUNCTION public.update_gym_settings(uuid, text, text, text, integer, integer, integer, text, text, boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_gym_settings(uuid, text, text, text, integer, integer, integer, text, text, boolean, integer) TO authenticated;

-- 3. Aggregate-only live gym busyness & peak-hours RPC (zero member PII)
CREATE OR REPLACE FUNCTION public.get_gym_busyness(p_gym_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_timezone text;
  v_threshold integer;
  v_now_local timestamp;
  v_today_local date;
  v_dow integer;
  v_current_hour integer;
  v_active_count integer;
  v_ratio numeric;
  v_level text;
  v_hourly jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (
    private.is_gym_staff(p_gym_id)
    OR private.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.gym_id = p_gym_id
        AND m.user_id = v_uid
        AND m.anonymized_at IS NULL
    )
  ) THEN
    RAISE EXCEPTION 'Only members or staff of this gym can view gym busyness'
      USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(g.timezone, 'Africa/Addis_Ababa'), g.busy_threshold
  INTO v_timezone, v_threshold
  FROM public.gyms g
  WHERE g.id = p_gym_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  v_now_local := now() AT TIME ZONE v_timezone;
  v_today_local := v_now_local::date;
  v_dow := extract(dow FROM v_today_local)::integer;
  v_current_hour := extract(hour FROM v_now_local)::integer;

  -- Trailing 90-minute distinct active floor count (non-voided, admitted/override only)
  SELECT count(DISTINCT ci.member_id)::integer
  INTO v_active_count
  FROM public.check_ins ci
  WHERE ci.gym_id = p_gym_id
    AND ci.status = 'valid'
    AND ci.voided_at IS NULL
    AND ci.outcome IN ('admitted', 'override')
    AND ci.checked_in_at >= now() - interval '90 minutes';

  v_active_count := coalesce(v_active_count, 0);
  v_ratio := v_active_count::numeric / v_threshold::numeric;

  IF v_ratio < 0.40 THEN
    v_level := 'quiet';
  ELSIF v_ratio < 0.80 THEN
    v_level := 'moderate';
  ELSE
    v_level := 'busy';
  END IF;

  -- Average hourly check-ins (06:00..22:00 in gym timezone) for same weekday over trailing 28 days (4 occurrences)
  SELECT jsonb_agg(
    jsonb_build_object(
      'hour', h.hr,
      'avg_count', coalesce(agg.avg_count, 0.0)
    )
    ORDER BY h.hr
  )
  INTO v_hourly
  FROM generate_series(6, 22) AS h(hr)
  LEFT JOIN (
    SELECT
      extract(hour FROM (ci.checked_in_at AT TIME ZONE v_timezone))::integer AS hr,
      round(count(*)::numeric / 4.0, 1) AS avg_count
    FROM public.check_ins ci
    WHERE ci.gym_id = p_gym_id
      AND ci.status = 'valid'
      AND ci.voided_at IS NULL
      AND ci.outcome IN ('admitted', 'override')
      AND (ci.checked_in_at AT TIME ZONE v_timezone)::date >= (v_today_local - 28)
      AND (ci.checked_in_at AT TIME ZONE v_timezone)::date < v_today_local
      AND extract(dow FROM (ci.checked_in_at AT TIME ZONE v_timezone)::date)::integer = v_dow
      AND extract(hour FROM (ci.checked_in_at AT TIME ZONE v_timezone))::integer BETWEEN 6 AND 22
    GROUP BY 1
  ) agg ON agg.hr = h.hr;

  RETURN jsonb_build_object(
    'active_count', v_active_count,
    'busy_threshold', v_threshold,
    'level', v_level,
    'current_hour', v_current_hour,
    'hourly_profile', coalesce(v_hourly, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_gym_busyness(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_gym_busyness(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
