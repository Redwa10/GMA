-- Remove grace days across the database: memberships are strictly active through
-- end_date and immediately expired once today > end_date (zero grace buffer).

-- 1. Lock gyms.grace_days to 0 for all rows
UPDATE public.gyms
SET grace_days = 0
WHERE grace_days <> 0;

ALTER TABLE public.gyms
  ALTER COLUMN grace_days SET DEFAULT 0;

ALTER TABLE public.gyms
  DROP CONSTRAINT IF EXISTS gyms_grace_days_check;
ALTER TABLE public.gyms
  DROP CONSTRAINT IF EXISTS gyms_grace_days_zero_check;
ALTER TABLE public.gyms
  ADD CONSTRAINT gyms_grace_days_zero_check CHECK (grace_days = 0);

-- 2. Update record_check_in so status_at_scan is strictly active | expiring | expired
CREATE OR REPLACE FUNCTION public.record_check_in(
  p_gym_id uuid,
  p_client_id uuid,
  p_member_code text,
  p_checked_in_at timestamptz,
  p_device_now timestamptz,
  p_source text,
  p_section text,
  p_outcome text,
  p_override_reason text,
  p_client_status text,
  p_device_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := (SELECT auth.uid());
  v_existing public.check_ins;
  v_gym public.gyms;
  v_member public.members;
  v_code text := upper(btrim(coalesce(p_member_code, '')));
  v_override_reason text := nullif(btrim(coalesce(p_override_reason, '')), '');
  v_section text := nullif(btrim(coalesce(p_section, '')), '');
  v_device_id text := nullif(btrim(coalesce(p_device_id, '')), '');
  v_server_now timestamptz := now();
  v_skew integer;
  v_clock_suspect boolean := false;
  v_corrected_checked_in_at timestamptz;
  v_scan_date date;
  v_effective_end_date date;
  v_days_left integer;
  v_status_at_scan text;
  v_dup_at timestamptz;
BEGIN
  IF NOT private.is_gym_staff(p_gym_id) THEN
    RAISE EXCEPTION 'Only active gym staff or owners can record check-ins'
      USING ERRCODE = '42501';
  END IF;

  IF p_client_id IS NULL THEN
    RAISE EXCEPTION 'client_id is required'
      USING ERRCODE = '22023';
  END IF;

  IF p_checked_in_at IS NULL THEN
    RAISE EXCEPTION 'checked_in_at is required'
      USING ERRCODE = '22023';
  END IF;

  IF p_source IS NULL OR p_source NOT IN ('scanner_app', 'usb_scanner', 'manual') THEN
    RAISE EXCEPTION 'Invalid check-in source'
      USING ERRCODE = '22023';
  END IF;

  IF p_outcome IS NULL OR p_outcome NOT IN ('admitted', 'override', 'denied') THEN
    RAISE EXCEPTION 'Invalid check-in outcome'
      USING ERRCODE = '22023';
  END IF;

  IF p_client_status IS NOT NULL AND p_client_status NOT IN ('active', 'expiring', 'expired') THEN
    RAISE EXCEPTION 'Invalid client_status'
      USING ERRCODE = '22023';
  END IF;

  IF p_outcome = 'override' AND v_override_reason IS NULL THEN
    RAISE EXCEPTION 'override_reason is required for override outcome'
      USING ERRCODE = '22023';
  END IF;

  -- Idempotency check on client_id
  SELECT *
  INTO v_existing
  FROM public.check_ins ci
  WHERE ci.id = p_client_id;

  IF FOUND THEN
    IF v_existing.gym_id <> p_gym_id THEN
      RAISE EXCEPTION 'client_id belongs to another gym'
        USING ERRCODE = '42501';
    END IF;
    RETURN jsonb_build_object(
      'result', 'recorded',
      'check_in_id', v_existing.id,
      'status_at_scan', v_existing.status_at_scan,
      'days_left_at_scan', v_existing.days_left_at_scan,
      'outcome', v_existing.outcome,
      'checked_in_at', v_existing.checked_in_at
    );
  END IF;

  SELECT * INTO v_gym FROM public.gyms WHERE id = p_gym_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT *
  INTO v_member
  FROM public.members m
  WHERE m.gym_id = p_gym_id
    AND m.member_code = v_code
    AND m.anonymized_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('result', 'unknown');
  END IF;

  -- Clock skew detection and adjustment (> 600s)
  v_skew := round(extract(epoch FROM (v_server_now - coalesce(p_device_now, v_server_now))))::integer;
  IF abs(v_skew) > 600 THEN
    v_clock_suspect := true;
    v_corrected_checked_in_at := p_checked_in_at + make_interval(secs => v_skew);
  ELSE
    v_clock_suspect := false;
    v_corrected_checked_in_at := p_checked_in_at;
  END IF;

  -- Authoritative status_at_scan and days_left_at_scan in gym timezone (strict expiry: today > end_date)
  v_scan_date := (v_corrected_checked_in_at AT TIME ZONE v_gym.timezone)::date;

  SELECT max(ms.end_date)
  INTO v_effective_end_date
  FROM public.memberships ms
  WHERE ms.gym_id = p_gym_id
    AND ms.member_id = v_member.id
    AND ms.status = 'valid';

  IF v_effective_end_date IS NULL THEN
    v_days_left := NULL;
    v_status_at_scan := 'expired';
  ELSE
    v_days_left := v_effective_end_date - v_scan_date;
    IF v_days_left > v_gym.expiring_threshold_days THEN
      v_status_at_scan := 'active';
    ELSIF v_days_left >= 0 THEN
      v_status_at_scan := 'expiring';
    ELSE
      v_status_at_scan := 'expired';
    END IF;
  END IF;

  -- Server-side duplicate scan window (applies to admitted/override; denied ignores window)
  IF p_outcome IN ('admitted', 'override') AND v_gym.duplicate_scan_window_mins > 0 THEN
    SELECT ci.checked_in_at
    INTO v_dup_at
    FROM public.check_ins ci
    WHERE ci.gym_id = p_gym_id
      AND ci.member_id = v_member.id
      AND ci.status = 'valid'
      AND ci.outcome IN ('admitted', 'override')
      AND ci.checked_in_at >= (v_corrected_checked_in_at - make_interval(mins => v_gym.duplicate_scan_window_mins))
      AND ci.checked_in_at <= v_corrected_checked_in_at
    ORDER BY ci.checked_in_at DESC
    LIMIT 1;

    IF v_dup_at IS NOT NULL THEN
      RETURN jsonb_build_object(
        'result', 'duplicate',
        'checked_in_at', v_dup_at
      );
    END IF;
  END IF;

  -- Reject admitted for expired members
  IF p_outcome = 'admitted' AND v_status_at_scan = 'expired' THEN
    RETURN jsonb_build_object(
      'result', 'rejected',
      'reason', 'expired',
      'status_at_scan', v_status_at_scan,
      'days_left_at_scan', v_days_left
    );
  END IF;

  INSERT INTO public.check_ins (
    id, gym_id, member_id, checked_in_at, source, section, outcome,
    override_reason, status_at_scan, days_left_at_scan, client_status,
    device_id, recorded_by, status, synced_at, server_received_at,
    clock_skew_seconds, clock_suspect
  )
  VALUES (
    p_client_id, p_gym_id, v_member.id, v_corrected_checked_in_at, p_source, v_section, p_outcome,
    v_override_reason, v_status_at_scan, v_days_left, p_client_status,
    v_device_id, v_actor_id, 'valid', v_server_now, v_server_now,
    v_skew, v_clock_suspect
  );

  INSERT INTO public.audit_logs (
    gym_id, actor_id, action, entity_type, entity_id, details
  )
  VALUES (
    p_gym_id,
    v_actor_id,
    'record_check_in',
    'check_in',
    p_client_id,
    jsonb_build_object(
      'member_id', v_member.id,
      'member_code', v_member.member_code,
      'source', p_source,
      'outcome', p_outcome,
      'override_reason', v_override_reason,
      'status_at_scan', v_status_at_scan,
      'days_left_at_scan', v_days_left,
      'clock_skew_seconds', v_skew,
      'clock_suspect', v_clock_suspect
    )
  );

  RETURN jsonb_build_object(
    'result', 'recorded',
    'check_in_id', p_client_id,
    'status_at_scan', v_status_at_scan,
    'days_left_at_scan', v_days_left,
    'outcome', p_outcome,
    'checked_in_at', v_corrected_checked_in_at
  );
END;
$$;

-- 3. Update get_scanner_sync to omit grace_days from gym payload
CREATE OR REPLACE FUNCTION public.get_scanner_sync(
  p_gym_id uuid,
  p_since timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_gym jsonb;
  v_plans jsonb;
  v_members jsonb;
  v_removed jsonb;
BEGIN
  IF NOT private.is_gym_staff(p_gym_id) THEN
    RAISE EXCEPTION 'Only active staff of this gym can sync scanner data'
      USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'id', g.id,
    'name', g.name,
    'slug', g.slug,
    'logo_url', g.logo_url,
    'timezone', g.timezone,
    'clock_style', g.clock_style,
    'expiring_threshold_days', g.expiring_threshold_days,
    'duplicate_scan_window_mins', g.duplicate_scan_window_mins
  )
  INTO v_gym
  FROM public.gyms g
  WHERE g.id = p_gym_id;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'duration_days', p.duration_days,
        'price_birr', p.price_birr
      )
      ORDER BY p.name
    ),
    '[]'::jsonb
  )
  INTO v_plans
  FROM public.plans p
  WHERE p.gym_id = p_gym_id
    AND p.is_active = true;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'member_code', m.member_code,
        'full_name', m.full_name,
        'phone', m.phone,
        'photo_path', m.photo_path,
        'plan_name', latest.plan_name,
        'effective_end_date', latest.end_date,
        'updated_at', m.updated_at
      )
      ORDER BY m.updated_at
    ),
    '[]'::jsonb
  )
  INTO v_members
  FROM public.members m
  LEFT JOIN LATERAL (
    SELECT ms.end_date, pl.name AS plan_name
    FROM public.memberships ms
    JOIN public.plans pl ON pl.id = ms.plan_id
    WHERE ms.member_id = m.id
      AND ms.gym_id = p_gym_id
      AND ms.status = 'valid'
    ORDER BY ms.end_date DESC, ms.created_at DESC
    LIMIT 1
  ) latest ON true
  WHERE m.gym_id = p_gym_id
    AND m.anonymized_at IS NULL
    AND (p_since IS NULL OR m.updated_at >= p_since);

  IF p_since IS NULL THEN
    v_removed := '[]'::jsonb;
  ELSE
    SELECT coalesce(jsonb_agg(m.id), '[]'::jsonb)
    INTO v_removed
    FROM public.members m
    WHERE m.gym_id = p_gym_id
      AND m.anonymized_at IS NOT NULL
      AND (m.updated_at >= p_since OR m.anonymized_at >= p_since);
  END IF;

  RETURN jsonb_build_object(
    'server_now', now(),
    'gym', v_gym,
    'plans', v_plans,
    'members', v_members,
    'removed_member_ids', v_removed
  );
END;
$$;

-- 4. Update update_gym_settings to reject any non-zero grace_days (always 0)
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
  p_apply_theme_to_dashboard boolean DEFAULT NULL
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
    apply_theme_to_dashboard = coalesce(p_apply_theme_to_dashboard, apply_theme_to_dashboard)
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
      'apply_theme_to_dashboard', v_gym.apply_theme_to_dashboard
    )
  );

  RETURN v_gym;
END;
$$;

NOTIFY pgrst, 'reload schema';
