-- F12: Scanner app member sync.
-- 1. Bump members.updated_at whenever a member's memberships or payments change
--    (photo_path changes already bump it via set_members_updated_at).
-- 2. public.get_scanner_sync(gym_id, since) for full / incremental scanner cache sync.
-- 3. Private `member-photos` storage bucket readable by active staff of the gym
--    (object path convention: `<gym_id>/<file>`).

-- 1. Touch parent member on memberships / payments changes
CREATE OR REPLACE FUNCTION private.touch_member_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    UPDATE public.members
    SET updated_at = now()
    WHERE id = NEW.member_id;
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    IF TG_OP = 'DELETE' OR OLD.member_id IS DISTINCT FROM NEW.member_id THEN
      UPDATE public.members
      SET updated_at = now()
      WHERE id = OLD.member_id;
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.touch_member_updated_at() FROM PUBLIC;

DROP TRIGGER IF EXISTS touch_member_on_memberships_change ON public.memberships;
CREATE TRIGGER touch_member_on_memberships_change
  AFTER INSERT OR UPDATE OR DELETE ON public.memberships
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_member_updated_at();

DROP TRIGGER IF EXISTS touch_member_on_payments_change ON public.payments;
CREATE TRIGGER touch_member_on_payments_change
  AFTER INSERT OR UPDATE OR DELETE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION private.touch_member_updated_at();

-- 2. get_scanner_sync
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
    'grace_days', g.grace_days,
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

REVOKE ALL ON FUNCTION public.get_scanner_sync(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_scanner_sync(uuid, timestamptz) TO authenticated;

-- 3. Private member photos bucket (staff read; uploads arrive with F16)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'member-photos',
  'member-photos',
  false,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS member_photos_staff_read ON storage.objects;
CREATE POLICY member_photos_staff_read
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND private.is_gym_staff(((storage.foldername(name))[1])::uuid)
  );
