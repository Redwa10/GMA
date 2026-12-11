-- F26: Member Progress — height_cm on members, private member_weight_logs table,
-- strict own-member RLS, and SECURITY DEFINER RPCs (log_member_weight,
-- get_member_progress, delete_member_weight_log).

-- 1. Optional persistent height_cm on public.members (entered once for BMI)
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS height_cm numeric(5, 1);

ALTER TABLE public.members
  DROP CONSTRAINT IF EXISTS members_height_cm_check;
ALTER TABLE public.members
  ADD CONSTRAINT members_height_cm_check
  CHECK (height_cm IS NULL OR (height_cm >= 100 AND height_cm <= 250));

-- 2. Private per-member body weight log (unique per member + gym-local date)
CREATE TABLE IF NOT EXISTS public.member_weight_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  weight_kg numeric(5, 2) NOT NULL CHECK (weight_kg BETWEEN 25 AND 350),
  height_cm numeric(5, 1) CHECK (height_cm IS NULL OR (height_cm BETWEEN 100 AND 250)),
  recorded_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (gym_id, member_id) REFERENCES public.members(gym_id, id) ON DELETE CASCADE,
  UNIQUE (member_id, recorded_on)
);

CREATE INDEX IF NOT EXISTS member_weight_logs_member_date_idx
  ON public.member_weight_logs (member_id, recorded_on DESC);

ALTER TABLE public.member_weight_logs ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.member_weight_logs FROM anon, authenticated;
GRANT SELECT ON public.member_weight_logs TO authenticated;

DROP POLICY IF EXISTS member_weight_logs_select_own ON public.member_weight_logs;
CREATE POLICY member_weight_logs_select_own
  ON public.member_weight_logs
  FOR SELECT
  TO authenticated
  USING (private.is_own_member(member_id));

-- 3. Upsert a member's daily body weight (and optionally persist height_cm on members)
CREATE OR REPLACE FUNCTION public.log_member_weight(
  p_member_id uuid,
  p_weight_kg numeric,
  p_height_cm numeric DEFAULT NULL,
  p_recorded_on date DEFAULT NULL
)
RETURNS public.member_weight_logs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_gym_id uuid;
  v_timezone text;
  v_recorded_on date;
  v_weight numeric(5, 2);
  v_height numeric(5, 1);
  v_row public.member_weight_logs;
BEGIN
  IF NOT private.is_own_member(p_member_id) THEN
    RAISE EXCEPTION 'Only the member themselves can log their body weight'
      USING ERRCODE = '42501';
  END IF;

  IF p_weight_kg IS NULL OR p_weight_kg < 25 OR p_weight_kg > 350 THEN
    RAISE EXCEPTION 'weight_kg must be between 25 and 350'
      USING ERRCODE = '22023';
  END IF;

  IF p_height_cm IS NOT NULL AND (p_height_cm < 100 OR p_height_cm > 250) THEN
    RAISE EXCEPTION 'height_cm must be between 100 and 250'
      USING ERRCODE = '22023';
  END IF;

  SELECT m.gym_id, coalesce(g.timezone, 'Africa/Addis_Ababa')
  INTO v_gym_id, v_timezone
  FROM public.members m
  JOIN public.gyms g ON g.id = m.gym_id
  WHERE m.id = p_member_id
    AND m.anonymized_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found'
      USING ERRCODE = 'P0002';
  END IF;

  v_weight := round(p_weight_kg, 2);
  v_height := CASE WHEN p_height_cm IS NOT NULL THEN round(p_height_cm, 1) ELSE NULL END;
  v_recorded_on := coalesce(p_recorded_on, (now() AT TIME ZONE v_timezone)::date);

  IF v_height IS NOT NULL THEN
    UPDATE public.members
    SET height_cm = v_height
    WHERE id = p_member_id;
  END IF;

  INSERT INTO public.member_weight_logs (
    gym_id,
    member_id,
    weight_kg,
    height_cm,
    recorded_on
  )
  VALUES (
    v_gym_id,
    p_member_id,
    v_weight,
    v_height,
    v_recorded_on
  )
  ON CONFLICT (member_id, recorded_on) DO UPDATE
    SET weight_kg = EXCLUDED.weight_kg,
        height_cm = coalesce(EXCLUDED.height_cm, public.member_weight_logs.height_cm)
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.log_member_weight(uuid, numeric, numeric, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_member_weight(uuid, numeric, numeric, date) TO authenticated;

-- 4. Fetch member's saved height_cm and recent weight logs (strictly own member)
CREATE OR REPLACE FUNCTION public.get_member_progress(
  p_member_id uuid,
  p_limit integer DEFAULT 60
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit integer := greatest(1, least(coalesce(p_limit, 60), 180));
  v_height_cm numeric(5, 1);
  v_logs jsonb;
BEGIN
  IF NOT private.is_own_member(p_member_id) THEN
    RAISE EXCEPTION 'Only the member themselves can view their progress logs'
      USING ERRCODE = '42501';
  END IF;

  SELECT m.height_cm
  INTO v_height_cm
  FROM public.members m
  WHERE m.id = p_member_id
    AND m.anonymized_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', l.id,
        'weight_kg', l.weight_kg,
        'height_cm', l.height_cm,
        'recorded_on', l.recorded_on,
        'created_at', l.created_at
      )
      ORDER BY l.recorded_on DESC, l.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_logs
  FROM (
    SELECT id, weight_kg, height_cm, recorded_on, created_at
    FROM public.member_weight_logs
    WHERE member_id = p_member_id
    ORDER BY recorded_on DESC, created_at DESC
    LIMIT v_limit
  ) l;

  RETURN jsonb_build_object(
    'height_cm', v_height_cm,
    'logs', v_logs
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_member_progress(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_member_progress(uuid, integer) TO authenticated;

-- 5. Delete own weight log entry
CREATE OR REPLACE FUNCTION public.delete_member_weight_log(
  p_member_id uuid,
  p_log_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_own_member(p_member_id) THEN
    RAISE EXCEPTION 'Only the member themselves can delete their weight logs'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.member_weight_logs
  WHERE id = p_log_id
    AND member_id = p_member_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Weight log entry not found'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_member_weight_log(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_member_weight_log(uuid, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
