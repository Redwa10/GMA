-- F21: Billing Report & Immutable Snapshots (finalize_billing_period).
-- Implements Ethiopian billing period date math (ASSUMPTION A2: month 12 Nehase
-- extends through Pagume 5/6 days), owner/admin live billing preview, and
-- platform_admin-only finalize_billing_period & update_billing_period_status RPCs.

-- 1. Pure integer Ethiopian -> Gregorian date conversion (matches packages/shared/src/calendar.ts)
--    Meskerem 1, Year 1 E.C. = JDN 1724221; 1970-01-01 = JDN 2440588.
CREATE OR REPLACE FUNCTION private.ethiopian_to_gregorian(
  p_eth_year integer,
  p_eth_month integer,
  p_eth_day integer
)
RETURNS date
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_max_days integer;
  v_jdn integer;
BEGIN
  IF p_eth_year IS NULL OR p_eth_month IS NULL OR p_eth_day IS NULL THEN
    RAISE EXCEPTION 'Ethiopian year, month, and day are required'
      USING ERRCODE = '22023';
  END IF;

  IF p_eth_month < 1 OR p_eth_month > 13 THEN
    RAISE EXCEPTION 'Ethiopian month must be between 1 and 13'
      USING ERRCODE = '22023';
  END IF;

  IF p_eth_month <= 12 THEN
    v_max_days := 30;
  ELSE
    v_max_days := CASE WHEN ((p_eth_year % 4) + 4) % 4 = 3 THEN 6 ELSE 5 END;
  END IF;

  IF p_eth_day < 1 OR p_eth_day > v_max_days THEN
    RAISE EXCEPTION 'Invalid Ethiopian day % for %-% (1..%)', p_eth_day, p_eth_year, p_eth_month, v_max_days
      USING ERRCODE = '22023';
  END IF;

  v_jdn :=
    1724221
    + 365 * (p_eth_year - 1)
    + floor(p_eth_year::numeric / 4)::integer
    + 30 * (p_eth_month - 1)
    + (p_eth_day - 1);

  RETURN (DATE '1970-01-01' + (v_jdn - 2440588));
END;
$$;

-- 2. Ethiopian billing period range (months 1..12; month 12 extends through Pagume per A2)
CREATE OR REPLACE FUNCTION private.billing_period_range(
  p_eth_year integer,
  p_eth_month integer
)
RETURNS TABLE (
  period_start date,
  period_end date
)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_pagume_days integer;
BEGIN
  IF p_eth_year IS NULL OR p_eth_year < 2000 THEN
    RAISE EXCEPTION 'eth_year must be >= 2000'
      USING ERRCODE = '22023';
  END IF;

  IF p_eth_month IS NULL OR p_eth_month < 1 OR p_eth_month > 12 THEN
    RAISE EXCEPTION 'Billing eth_month must be between 1 and 12'
      USING ERRCODE = '22023';
  END IF;

  period_start := private.ethiopian_to_gregorian(p_eth_year, p_eth_month, 1);

  IF p_eth_month = 12 THEN
    v_pagume_days := CASE WHEN ((p_eth_year % 4) + 4) % 4 = 3 THEN 6 ELSE 5 END;
    period_end := private.ethiopian_to_gregorian(p_eth_year, 13, v_pagume_days);
  ELSE
    period_end := private.ethiopian_to_gregorian(p_eth_year, p_eth_month, 30);
  END IF;

  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION private.ethiopian_to_gregorian(integer, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.billing_period_range(integer, integer) FROM PUBLIC;

-- 3. Live billing preview + snapshot lookup (Owner of the gym or Platform Admin)
CREATE OR REPLACE FUNCTION public.get_billing_preview(
  p_gym_id uuid,
  p_eth_year integer,
  p_eth_month integer
)
RETURNS TABLE (
  gym_id uuid,
  eth_year integer,
  eth_month integer,
  period_start date,
  period_end date,
  live_member_count integer,
  live_rate_birr numeric(10, 2),
  live_amount_birr numeric(10, 2),
  billing_period_id uuid,
  snapshot_status text,
  snapshot_member_count integer,
  snapshot_rate_birr numeric(10, 2),
  snapshot_amount_birr numeric(10, 2),
  finalized_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_start date;
  v_end date;
  v_rate numeric(10, 2);
  v_count integer;
  v_bp public.billing_periods;
BEGIN
  IF NOT (private.is_gym_owner(p_gym_id) OR private.is_platform_admin()) THEN
    RAISE EXCEPTION 'Only gym owners or platform admins can view billing reports'
      USING ERRCODE = '42501';
  END IF;

  SELECT r.period_start, r.period_end
  INTO v_start, v_end
  FROM private.billing_period_range(p_eth_year, p_eth_month) r;

  SELECT g.billing_rate_birr
  INTO v_rate
  FROM public.gyms g
  WHERE g.id = p_gym_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  -- Count DISTINCT members (including anonymized ones) with >= 1 valid membership day overlapping [v_start, v_end].
  SELECT count(DISTINCT ms.member_id)::integer
  INTO v_count
  FROM public.memberships ms
  WHERE ms.gym_id = p_gym_id
    AND ms.status = 'valid'
    AND ms.start_date <= v_end
    AND ms.end_date >= v_start;

  SELECT *
  INTO v_bp
  FROM public.billing_periods bp
  WHERE bp.gym_id = p_gym_id
    AND bp.eth_year = p_eth_year
    AND bp.eth_month = p_eth_month
  LIMIT 1;

  gym_id := p_gym_id;
  eth_year := p_eth_year;
  eth_month := p_eth_month;
  period_start := v_start;
  period_end := v_end;
  live_member_count := coalesce(v_count, 0);
  live_rate_birr := v_rate;
  live_amount_birr := round(coalesce(v_count, 0) * v_rate, 2);
  billing_period_id := v_bp.id;
  snapshot_status := v_bp.status;
  snapshot_member_count := v_bp.member_count;
  snapshot_rate_birr := v_bp.rate_birr;
  snapshot_amount_birr := v_bp.amount_birr;
  finalized_at := v_bp.finalized_at;

  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.get_billing_preview(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_billing_preview(uuid, integer, integer) TO authenticated;

-- 4. Finalize billing period snapshot (Platform Admin ONLY; immutable once finalized)
CREATE OR REPLACE FUNCTION public.finalize_billing_period(
  p_gym_id uuid,
  p_eth_year integer,
  p_eth_month integer
)
RETURNS public.billing_periods
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_start date;
  v_end date;
  v_rate numeric(10, 2);
  v_count integer;
  v_amount numeric(10, 2);
  v_bp public.billing_periods;
BEGIN
  IF NOT private.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can finalize billing periods'
      USING ERRCODE = '42501';
  END IF;

  SELECT r.period_start, r.period_end
  INTO v_start, v_end
  FROM private.billing_period_range(p_eth_year, p_eth_month) r;

  SELECT g.billing_rate_birr
  INTO v_rate
  FROM public.gyms g
  WHERE g.id = p_gym_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.billing_periods bp
    WHERE bp.gym_id = p_gym_id
      AND bp.eth_year = p_eth_year
      AND bp.eth_month = p_eth_month
  ) THEN
    RAISE EXCEPTION 'Billing period already finalized for %-%', p_eth_year, p_eth_month
      USING ERRCODE = '23505';
  END IF;

  SELECT count(DISTINCT ms.member_id)::integer
  INTO v_count
  FROM public.memberships ms
  WHERE ms.gym_id = p_gym_id
    AND ms.status = 'valid'
    AND ms.start_date <= v_end
    AND ms.end_date >= v_start;

  v_count := coalesce(v_count, 0);
  v_amount := round(v_count * v_rate, 2);

  INSERT INTO public.billing_periods (
    gym_id,
    eth_year,
    eth_month,
    period_start,
    period_end,
    member_count,
    rate_birr,
    amount_birr,
    status,
    finalized_at
  )
  VALUES (
    p_gym_id,
    p_eth_year,
    p_eth_month,
    v_start,
    v_end,
    v_count,
    v_rate,
    v_amount,
    'draft',
    now()
  )
  RETURNING * INTO v_bp;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    p_gym_id,
    (SELECT auth.uid()),
    'finalize_billing_period',
    'billing_period',
    v_bp.id,
    jsonb_build_object(
      'eth_year', v_bp.eth_year,
      'eth_month', v_bp.eth_month,
      'period_start', v_bp.period_start,
      'period_end', v_bp.period_end,
      'member_count', v_bp.member_count,
      'rate_birr', v_bp.rate_birr,
      'amount_birr', v_bp.amount_birr,
      'status', v_bp.status
    )
  );

  RETURN v_bp;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_billing_period(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_billing_period(uuid, integer, integer) TO authenticated;

-- 5. Advance billing period status (draft -> sent -> paid; Platform Admin ONLY)
CREATE OR REPLACE FUNCTION public.update_billing_period_status(
  p_billing_period_id uuid,
  p_status text
)
RETURNS public.billing_periods
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_next_status text := lower(btrim(coalesce(p_status, '')));
  v_existing public.billing_periods;
  v_updated public.billing_periods;
BEGIN
  IF NOT private.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can update billing period status'
      USING ERRCODE = '42501';
  END IF;

  IF v_next_status NOT IN ('draft', 'sent', 'paid') THEN
    RAISE EXCEPTION 'Invalid billing period status: %', p_status
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.billing_periods bp
  WHERE bp.id = p_billing_period_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Billing period not found'
      USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.billing_periods
  SET status = v_next_status
  WHERE id = p_billing_period_id
  RETURNING * INTO v_updated;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    v_updated.gym_id,
    (SELECT auth.uid()),
    'update_billing_period_status',
    'billing_period',
    v_updated.id,
    jsonb_build_object(
      'previous_status', v_existing.status,
      'new_status', v_updated.status,
      'eth_year', v_updated.eth_year,
      'eth_month', v_updated.eth_month
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.update_billing_period_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_billing_period_status(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
