-- F27: B2B2C Monthly Pass Billing & Gym Settlement Ledger (100 ETB/Member Bundled Model)
-- Also hardens /admin SELECT grants and keeps gyms.billing_rate_birr synced with gyms.pass_fee_etb.

-- 0. Ensure /admin base SELECT grants are intact for authenticated platform admins (RLS still enforces row scope)
GRANT SELECT ON public.platform_admins, public.billing_periods, public.app_config TO authenticated;

-- 1. Per-gym commercial terms on public.gyms
ALTER TABLE public.gyms
  ADD COLUMN IF NOT EXISTS pass_fee_etb numeric(10, 2) NOT NULL DEFAULT 100.00
    CHECK (pass_fee_etb >= 0);

ALTER TABLE public.gyms
  ADD COLUMN IF NOT EXISTS billing_grace_members integer NOT NULL DEFAULT 0
    CHECK (billing_grace_members >= 0);

-- Backfill pass_fee_etb from existing billing_rate_birr so custom per-gym rates stay consistent
UPDATE public.gyms
SET pass_fee_etb = billing_rate_birr
WHERE billing_rate_birr IS NOT NULL
  AND pass_fee_etb IS DISTINCT FROM billing_rate_birr;

-- 2. Immutable pass billing ledger: public.pass_billing_events
CREATE TABLE IF NOT EXISTS public.pass_billing_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  membership_id uuid NULL REFERENCES public.memberships(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('activation', 'renewal', 'complimentary')),
  billing_period_ym text NOT NULL CHECK (billing_period_ym ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  unit_fee_etb numeric(10, 2) NOT NULL CHECK (unit_fee_etb >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_pass_billing_events_member
    FOREIGN KEY (gym_id, member_id)
    REFERENCES public.members(gym_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pass_billing_events_gym_period
  ON public.pass_billing_events (gym_id, billing_period_ym, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pass_billing_events_gym_member
  ON public.pass_billing_events (gym_id, member_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pass_billing_events_membership
  ON public.pass_billing_events (membership_id)
  WHERE membership_id IS NOT NULL;

-- 3. Monthly settlement snapshots: public.gym_monthly_settlements
CREATE TABLE IF NOT EXISTS public.gym_monthly_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  billing_period_ym text NOT NULL CHECK (billing_period_ym ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  billable_passes integer NOT NULL CHECK (billable_passes >= 0),
  complimentary_passes integer NOT NULL DEFAULT 0 CHECK (complimentary_passes >= 0),
  total_due_etb numeric(12, 2) NOT NULL CHECK (total_due_etb >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'invoiced', 'paid')),
  payment_reference text NULL,
  paid_at timestamptz NULL,
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gym_id, billing_period_ym)
);

CREATE INDEX IF NOT EXISTS idx_gym_monthly_settlements_period
  ON public.gym_monthly_settlements (billing_period_ym, gym_id);

-- 4. RLS & strict table privileges (append-only via trigger / audited RPCs)
ALTER TABLE public.pass_billing_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_monthly_settlements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.pass_billing_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.gym_monthly_settlements FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.pass_billing_events TO authenticated;
GRANT SELECT ON public.gym_monthly_settlements TO authenticated;

DROP POLICY IF EXISTS pass_billing_events_select_owner_or_admin ON public.pass_billing_events;
CREATE POLICY pass_billing_events_select_owner_or_admin
  ON public.pass_billing_events
  FOR SELECT
  TO authenticated
  USING (
    private.is_gym_owner(gym_id)
    OR private.is_platform_admin()
  );

DROP POLICY IF EXISTS gym_monthly_settlements_select_owner_or_admin ON public.gym_monthly_settlements;
CREATE POLICY gym_monthly_settlements_select_owner_or_admin
  ON public.gym_monthly_settlements
  FOR SELECT
  TO authenticated
  USING (
    private.is_gym_owner(gym_id)
    OR private.is_platform_admin()
  );

-- 5. Automatic ledger trigger on public.memberships INSERT (covers register_member, record_renewal, import_members_csv)
CREATE OR REPLACE FUNCTION private.record_pass_billing_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_gym_tz text;
  v_pass_fee numeric(10, 2);
  v_grace_limit integer;
  v_period_ym text;
  v_has_prior_event boolean := false;
  v_complimentary_used integer := 0;
  v_event_type text;
  v_unit_fee numeric(10, 2);
BEGIN
  IF NEW.status <> 'valid' THEN
    RETURN NEW;
  END IF;

  SELECT
    coalesce(g.timezone, 'Africa/Addis_Ababa'),
    coalesce(g.pass_fee_etb, 100.00),
    coalesce(g.billing_grace_members, 0)
  INTO v_gym_tz, v_pass_fee, v_grace_limit
  FROM public.gyms g
  WHERE g.id = NEW.gym_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  v_period_ym := to_char(now() AT TIME ZONE v_gym_tz, 'YYYY-MM');

  -- Check whether this member already has a non-voided pass billing event in this gym
  SELECT EXISTS (
    SELECT 1
    FROM public.pass_billing_events e
    LEFT JOIN public.memberships ms ON ms.id = e.membership_id
    WHERE e.gym_id = NEW.gym_id
      AND e.member_id = NEW.member_id
      AND (ms.id IS NULL OR ms.status = 'valid')
  )
  INTO v_has_prior_event;

  IF v_has_prior_event THEN
    v_event_type := 'renewal';
    v_unit_fee := v_pass_fee;
  ELSE
    -- First activation for this member: check remaining Day-1 grace quota
    IF v_grace_limit > 0 THEN
      SELECT count(*)::integer
      INTO v_complimentary_used
      FROM public.pass_billing_events e
      LEFT JOIN public.memberships ms ON ms.id = e.membership_id
      WHERE e.gym_id = NEW.gym_id
        AND e.event_type = 'complimentary'
        AND (ms.id IS NULL OR ms.status = 'valid');
    END IF;

    IF v_grace_limit > 0 AND v_complimentary_used < v_grace_limit THEN
      v_event_type := 'complimentary';
      v_unit_fee := 0.00;
    ELSE
      v_event_type := 'activation';
      v_unit_fee := v_pass_fee;
    END IF;
  END IF;

  INSERT INTO public.pass_billing_events (
    gym_id,
    member_id,
    membership_id,
    event_type,
    billing_period_ym,
    unit_fee_etb
  )
  VALUES (
    NEW.gym_id,
    NEW.member_id,
    NEW.id,
    v_event_type,
    v_period_ym,
    v_unit_fee
  )
  ON CONFLICT (membership_id) WHERE membership_id IS NOT NULL DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.record_pass_billing_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_memberships_record_pass_billing ON public.memberships;
CREATE TRIGGER trg_memberships_record_pass_billing
  AFTER INSERT ON public.memberships
  FOR EACH ROW
  WHEN (NEW.status = 'valid')
  EXECUTE FUNCTION private.record_pass_billing_event();

-- 6. Keep legacy platform_update_gym_billing_rate synced with pass_fee_etb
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
  SET billing_rate_birr = round(p_billing_rate_birr, 2),
      pass_fee_etb = round(p_billing_rate_birr, 2)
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

-- 7. RPC: update_gym_billing_terms (Platform Admin only; syncs pass_fee_etb & billing_rate_birr)
CREATE OR REPLACE FUNCTION public.update_gym_billing_terms(
  p_gym_id uuid,
  p_pass_fee_etb numeric,
  p_billing_grace_members integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_prev_fee numeric(10, 2);
  v_prev_grace integer;
  v_new_fee numeric(10, 2);
  v_updated public.gyms;
BEGIN
  IF NOT private.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can update gym billing terms'
      USING ERRCODE = '42501';
  END IF;

  IF p_pass_fee_etb IS NULL OR p_pass_fee_etb < 0 THEN
    RAISE EXCEPTION 'pass_fee_etb must be >= 0'
      USING ERRCODE = '22023';
  END IF;

  IF p_billing_grace_members IS NULL OR p_billing_grace_members < 0 THEN
    RAISE EXCEPTION 'billing_grace_members must be >= 0'
      USING ERRCODE = '22023';
  END IF;

  SELECT g.pass_fee_etb, g.billing_grace_members
  INTO v_prev_fee, v_prev_grace
  FROM public.gyms g
  WHERE g.id = p_gym_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  v_new_fee := round(p_pass_fee_etb, 2);

  UPDATE public.gyms
  SET pass_fee_etb = v_new_fee,
      billing_rate_birr = v_new_fee,
      billing_grace_members = p_billing_grace_members
  WHERE id = p_gym_id
  RETURNING * INTO v_updated;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    v_updated.id,
    (SELECT auth.uid()),
    'update_gym_billing_terms',
    'gym',
    v_updated.id,
    jsonb_build_object(
      'previous_pass_fee_etb', v_prev_fee,
      'new_pass_fee_etb', v_updated.pass_fee_etb,
      'previous_billing_grace_members', v_prev_grace,
      'new_billing_grace_members', v_updated.billing_grace_members
    )
  );

  RETURN jsonb_build_object(
    'gym_id', v_updated.id,
    'pass_fee_etb', v_updated.pass_fee_etb,
    'billing_rate_birr', v_updated.billing_rate_birr,
    'billing_grace_members', v_updated.billing_grace_members
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_gym_billing_terms(uuid, numeric, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_gym_billing_terms(uuid, numeric, integer) TO authenticated;

-- 8. RPC: get_platform_billing_summary (Platform Admin only)
-- Excludes events whose linked membership was voided from billable_passes & total_due_etb.
CREATE OR REPLACE FUNCTION public.get_platform_billing_summary(
  p_billing_period_ym text
)
RETURNS TABLE (
  gym_id uuid,
  gym_name text,
  gym_slug text,
  timezone text,
  active_member_count integer,
  pass_fee_etb numeric(10, 2),
  billing_grace_members integer,
  billable_passes integer,
  complimentary_passes integer,
  voided_passes integer,
  total_due_etb numeric(12, 2),
  settlement_id uuid,
  settlement_status text,
  settlement_billable_passes integer,
  settlement_complimentary_passes integer,
  settlement_total_due_etb numeric(12, 2),
  payment_reference text,
  paid_at timestamptz,
  notes text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can view platform billing summary'
      USING ERRCODE = '42501';
  END IF;

  IF p_billing_period_ym IS NULL OR p_billing_period_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'billing_period_ym must follow YYYY-MM format'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    g.id AS gym_id,
    g.name AS gym_name,
    g.slug AS gym_slug,
    g.timezone,
    coalesce(mc.active_count, 0)::integer AS active_member_count,
    g.pass_fee_etb,
    g.billing_grace_members,
    coalesce(ev.billable_count, 0)::integer AS billable_passes,
    coalesce(ev.complimentary_count, 0)::integer AS complimentary_passes,
    coalesce(ev.voided_count, 0)::integer AS voided_passes,
    round(coalesce(ev.total_due, 0)::numeric, 2)::numeric(12, 2) AS total_due_etb,
    s.id AS settlement_id,
    coalesce(s.status, 'draft') AS settlement_status,
    s.billable_passes AS settlement_billable_passes,
    s.complimentary_passes AS settlement_complimentary_passes,
    s.total_due_etb AS settlement_total_due_etb,
    s.payment_reference,
    s.paid_at,
    s.notes
  FROM public.gyms g
  LEFT JOIN LATERAL (
    SELECT count(DISTINCT CASE WHEN ms.id IS NOT NULL THEN m.id ELSE NULL END) AS active_count
    FROM public.members m
    LEFT JOIN public.memberships ms
      ON ms.member_id = m.id
     AND ms.gym_id = g.id
     AND ms.status = 'valid'
     AND ms.end_date >= (now() AT TIME ZONE coalesce(g.timezone, 'Africa/Addis_Ababa'))::date
    WHERE m.gym_id = g.id
      AND m.anonymized_at IS NULL
  ) mc ON true
  LEFT JOIN LATERAL (
    SELECT
      count(*) FILTER (
        WHERE e.event_type IN ('activation', 'renewal')
          AND (ms.id IS NULL OR ms.status = 'valid')
      ) AS billable_count,
      count(*) FILTER (
        WHERE e.event_type = 'complimentary'
          AND (ms.id IS NULL OR ms.status = 'valid')
      ) AS complimentary_count,
      count(*) FILTER (
        WHERE ms.id IS NOT NULL AND ms.status = 'voided'
      ) AS voided_count,
      coalesce(sum(e.unit_fee_etb) FILTER (
        WHERE e.event_type IN ('activation', 'renewal')
          AND (ms.id IS NULL OR ms.status = 'valid')
      ), 0) AS total_due
    FROM public.pass_billing_events e
    LEFT JOIN public.memberships ms ON ms.id = e.membership_id
    WHERE e.gym_id = g.id
      AND e.billing_period_ym = p_billing_period_ym
  ) ev ON true
  LEFT JOIN public.gym_monthly_settlements s
    ON s.gym_id = g.id
   AND s.billing_period_ym = p_billing_period_ym
  ORDER BY g.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_platform_billing_summary(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_billing_summary(text) TO authenticated;

-- 9. RPC: upsert_gym_settlement_status (Platform Admin only)
CREATE OR REPLACE FUNCTION public.upsert_gym_settlement_status(
  p_gym_id uuid,
  p_billing_period_ym text,
  p_status text,
  p_payment_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS public.gym_monthly_settlements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_billable integer := 0;
  v_complimentary integer := 0;
  v_total_due numeric(12, 2) := 0.00;
  v_ref text := nullif(btrim(coalesce(p_payment_reference, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_existing public.gym_monthly_settlements;
  v_result public.gym_monthly_settlements;
BEGIN
  IF NOT private.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can update gym settlement status'
      USING ERRCODE = '42501';
  END IF;

  IF p_billing_period_ym IS NULL OR p_billing_period_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'billing_period_ym must follow YYYY-MM format'
      USING ERRCODE = '22023';
  END IF;

  IF p_status IS NULL OR p_status NOT IN ('draft', 'invoiced', 'paid') THEN
    RAISE EXCEPTION 'status must be draft, invoiced, or paid'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.gyms g WHERE g.id = p_gym_id) THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT
    count(*) FILTER (
      WHERE e.event_type IN ('activation', 'renewal')
        AND (ms.id IS NULL OR ms.status = 'valid')
    )::integer,
    count(*) FILTER (
      WHERE e.event_type = 'complimentary'
        AND (ms.id IS NULL OR ms.status = 'valid')
    )::integer,
    round(coalesce(sum(e.unit_fee_etb) FILTER (
      WHERE e.event_type IN ('activation', 'renewal')
        AND (ms.id IS NULL OR ms.status = 'valid')
    ), 0)::numeric, 2)::numeric(12, 2)
  INTO v_billable, v_complimentary, v_total_due
  FROM public.pass_billing_events e
  LEFT JOIN public.memberships ms ON ms.id = e.membership_id
  WHERE e.gym_id = p_gym_id
    AND e.billing_period_ym = p_billing_period_ym;

  SELECT *
  INTO v_existing
  FROM public.gym_monthly_settlements s
  WHERE s.gym_id = p_gym_id
    AND s.billing_period_ym = p_billing_period_ym
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.gym_monthly_settlements (
      gym_id,
      billing_period_ym,
      billable_passes,
      complimentary_passes,
      total_due_etb,
      status,
      payment_reference,
      paid_at,
      notes,
      updated_at
    )
    VALUES (
      p_gym_id,
      p_billing_period_ym,
      v_billable,
      v_complimentary,
      v_total_due,
      p_status,
      v_ref,
      CASE WHEN p_status = 'paid' THEN now() ELSE NULL END,
      v_notes,
      now()
    )
    RETURNING * INTO v_result;
  ELSE
    UPDATE public.gym_monthly_settlements
    SET
      -- Refresh counts while still in draft; once invoiced/paid, preserve the locked snapshot totals
      billable_passes = CASE WHEN v_existing.status = 'draft' THEN v_billable ELSE v_existing.billable_passes END,
      complimentary_passes = CASE WHEN v_existing.status = 'draft' THEN v_complimentary ELSE v_existing.complimentary_passes END,
      total_due_etb = CASE WHEN v_existing.status = 'draft' THEN v_total_due ELSE v_existing.total_due_etb END,
      status = p_status,
      payment_reference = coalesce(v_ref, v_existing.payment_reference),
      paid_at = CASE
        WHEN p_status = 'paid' THEN coalesce(v_existing.paid_at, now())
        ELSE NULL
      END,
      notes = coalesce(v_notes, v_existing.notes),
      updated_at = now()
    WHERE id = v_existing.id
    RETURNING * INTO v_result;
  END IF;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    p_gym_id,
    (SELECT auth.uid()),
    'upsert_gym_settlement_status',
    'gym_monthly_settlement',
    v_result.id,
    jsonb_build_object(
      'billing_period_ym', p_billing_period_ym,
      'previous_status', v_existing.status,
      'new_status', v_result.status,
      'billable_passes', v_result.billable_passes,
      'complimentary_passes', v_result.complimentary_passes,
      'total_due_etb', v_result.total_due_etb,
      'payment_reference', v_result.payment_reference
    )
  );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_gym_settlement_status(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_gym_settlement_status(uuid, text, text, text, text) TO authenticated;

-- 10. RPC: get_gym_billing_statement (Gym Owner of p_gym_id OR Platform Admin)
CREATE OR REPLACE FUNCTION public.get_gym_billing_statement(
  p_gym_id uuid,
  p_billing_period_ym text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_gym public.gyms;
  v_billable integer := 0;
  v_complimentary integer := 0;
  v_voided integer := 0;
  v_total_due numeric(12, 2) := 0.00;
  v_settlement jsonb := NULL;
  v_events jsonb := '[]'::jsonb;
BEGIN
  IF NOT (private.is_gym_owner(p_gym_id) OR private.is_platform_admin()) THEN
    RAISE EXCEPTION 'Only gym owners or platform admins can view gym billing statements'
      USING ERRCODE = '42501';
  END IF;

  IF p_billing_period_ym IS NULL OR p_billing_period_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'billing_period_ym must follow YYYY-MM format'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_gym FROM public.gyms g WHERE g.id = p_gym_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT
    count(*) FILTER (
      WHERE e.event_type IN ('activation', 'renewal')
        AND (ms.id IS NULL OR ms.status = 'valid')
    )::integer,
    count(*) FILTER (
      WHERE e.event_type = 'complimentary'
        AND (ms.id IS NULL OR ms.status = 'valid')
    )::integer,
    count(*) FILTER (
      WHERE ms.id IS NOT NULL AND ms.status = 'voided'
    )::integer,
    round(coalesce(sum(e.unit_fee_etb) FILTER (
      WHERE e.event_type IN ('activation', 'renewal')
        AND (ms.id IS NULL OR ms.status = 'valid')
    ), 0)::numeric, 2)::numeric(12, 2)
  INTO v_billable, v_complimentary, v_voided, v_total_due
  FROM public.pass_billing_events e
  LEFT JOIN public.memberships ms ON ms.id = e.membership_id
  WHERE e.gym_id = p_gym_id
    AND e.billing_period_ym = p_billing_period_ym;

  SELECT jsonb_build_object(
    'id', s.id,
    'status', s.status,
    'billable_passes', s.billable_passes,
    'complimentary_passes', s.complimentary_passes,
    'total_due_etb', s.total_due_etb,
    'payment_reference', s.payment_reference,
    'paid_at', s.paid_at,
    'notes', s.notes
  )
  INTO v_settlement
  FROM public.gym_monthly_settlements s
  WHERE s.gym_id = p_gym_id
    AND s.billing_period_ym = p_billing_period_ym;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'member_id', e.member_id,
      'member_name', coalesce(m.full_name, 'Anonymized Member'),
      'member_code', coalesce(m.member_code, '—'),
      'membership_id', e.membership_id,
      'event_type', e.event_type,
      'unit_fee_etb', e.unit_fee_etb,
      'is_voided', (ms.id IS NOT NULL AND ms.status = 'voided'),
      'created_at', e.created_at
    )
    ORDER BY e.created_at DESC
  ), '[]'::jsonb)
  INTO v_events
  FROM public.pass_billing_events e
  LEFT JOIN public.members m ON m.id = e.member_id AND m.gym_id = e.gym_id
  LEFT JOIN public.memberships ms ON ms.id = e.membership_id
  WHERE e.gym_id = p_gym_id
    AND e.billing_period_ym = p_billing_period_ym;

  RETURN jsonb_build_object(
    'gym_id', v_gym.id,
    'gym_name', v_gym.name,
    'gym_slug', v_gym.slug,
    'billing_period_ym', p_billing_period_ym,
    'pass_fee_etb', v_gym.pass_fee_etb,
    'billing_grace_members', v_gym.billing_grace_members,
    'billable_passes', v_billable,
    'complimentary_passes', v_complimentary,
    'voided_passes', v_voided,
    'total_due_etb', v_total_due,
    'settlement', v_settlement,
    'events', v_events
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_gym_billing_statement(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_gym_billing_statement(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
