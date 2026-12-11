-- F24 Upgrade: Extend get_gym_busyness(p_gym_id) with current_dow (0..6) and
-- 7-day weekly_profiles ("0".."6") while preserving hourly_profile and strict
-- aggregate-only privacy (zero member PII).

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
  v_weekly jsonb;
  v_today_hourly jsonb;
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

  -- 7-day (dow 0=Sun..6=Sat) hourly profiles (06:00..22:00 in gym timezone)
  -- averaged over the trailing 28 days (4 occurrences per weekday).
  WITH raw_agg AS (
    SELECT
      extract(dow FROM (ci.checked_in_at AT TIME ZONE v_timezone)::date)::integer AS dow,
      extract(hour FROM (ci.checked_in_at AT TIME ZONE v_timezone))::integer AS hr,
      round(count(*)::numeric / 4.0, 1) AS avg_count
    FROM public.check_ins ci
    WHERE ci.gym_id = p_gym_id
      AND ci.status = 'valid'
      AND ci.voided_at IS NULL
      AND ci.outcome IN ('admitted', 'override')
      AND (ci.checked_in_at AT TIME ZONE v_timezone)::date >= (v_today_local - 28)
      AND (ci.checked_in_at AT TIME ZONE v_timezone)::date < v_today_local
      AND extract(hour FROM (ci.checked_in_at AT TIME ZONE v_timezone))::integer BETWEEN 6 AND 22
    GROUP BY 1, 2
  ),
  per_day AS (
    SELECT
      d.dow,
      jsonb_agg(
        jsonb_build_object(
          'hour', h.hr,
          'avg_count', coalesce(ra.avg_count, 0.0)
        )
        ORDER BY h.hr
      ) AS hours_json
    FROM generate_series(0, 6) AS d(dow)
    CROSS JOIN generate_series(6, 22) AS h(hr)
    LEFT JOIN raw_agg ra ON ra.dow = d.dow AND ra.hr = h.hr
    GROUP BY d.dow
  )
  SELECT jsonb_object_agg(dow::text, hours_json)
  INTO v_weekly
  FROM per_day;

  v_today_hourly := coalesce(v_weekly -> (v_dow::text), '[]'::jsonb);

  RETURN jsonb_build_object(
    'active_count', v_active_count,
    'busy_threshold', v_threshold,
    'level', v_level,
    'current_dow', v_dow,
    'current_hour', v_current_hour,
    'hourly_profile', v_today_hourly,
    'weekly_profiles', coalesce(v_weekly, '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_gym_busyness(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_gym_busyness(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
