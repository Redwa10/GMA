-- F8: Add clock skew metadata columns to check_ins and implement record_check_in RPC.

ALTER TABLE public.check_ins
  ADD COLUMN IF NOT EXISTS server_received_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS clock_skew_seconds integer,
  ADD COLUMN IF NOT EXISTS clock_suspect boolean NOT NULL DEFAULT false;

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

  IF p_client_status IS NOT NULL AND p_client_status NOT IN ('active', 'expiring', 'grace', 'expired') THEN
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

  -- Load gym settings
  SELECT * INTO v_gym FROM public.gyms WHERE id = p_gym_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  -- Resolve member within this gym only (never leak another gym's member)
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

  -- Clock skew detection and adjustment (ASSUMPTION: > 600s)
  v_skew := round(extract(epoch FROM (v_server_now - coalesce(p_device_now, v_server_now))))::integer;
  IF abs(v_skew) > 600 THEN
    v_clock_suspect := true;
    v_corrected_checked_in_at := p_checked_in_at + make_interval(secs => v_skew);
  ELSE
    v_clock_suspect := false;
    v_corrected_checked_in_at := p_checked_in_at;
  END IF;

  -- Authoritative status_at_scan and days_left_at_scan in gym timezone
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
    ELSIF v_gym.grace_days > 0 AND v_days_left >= -v_gym.grace_days THEN
      v_status_at_scan := 'grace';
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

  -- Reject admitted for expired members (grace is allowed)
  IF p_outcome = 'admitted' AND v_status_at_scan = 'expired' THEN
    RETURN jsonb_build_object(
      'result', 'rejected',
      'reason', 'expired',
      'status_at_scan', v_status_at_scan,
      'days_left_at_scan', v_days_left
    );
  END IF;

  -- Insert check_in and audit log in the same transaction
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
      'status_at_scan', v_status_at_scan,
      'days_left_at_scan', v_days_left,
      'override_reason', v_override_reason,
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

REVOKE ALL ON FUNCTION public.record_check_in(uuid, uuid, text, timestamptz, timestamptz, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_check_in(uuid, uuid, text, timestamptz, timestamptz, text, text, text, text, text, text) TO authenticated;
