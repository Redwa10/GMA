-- F6: idempotency_keys table, unique member_code generator, and atomic register_member RPC.

-- 1. idempotency_keys table (server-managed only; no direct client access)
CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  function_name text NOT NULL,
  request_id uuid NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gym_id, function_name, request_id)
);

ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.idempotency_keys FROM PUBLIC, anon, authenticated;

-- 2. Private member_code generator using 31-char unambiguous alphabet
CREATE OR REPLACE FUNCTION private.generate_member_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_byte integer;
  v_suffix text;
  v_code text;
  v_idx integer;
  v_attempts integer := 0;
BEGIN
  LOOP
    v_attempts := v_attempts + 1;
    IF v_attempts > 25 THEN
      RAISE EXCEPTION 'Unable to generate unique member_code after % attempts', v_attempts
        USING ERRCODE = '53000';
    END IF;

    v_suffix := '';
    WHILE length(v_suffix) < 7 LOOP
      v_bytes := extensions.gen_random_bytes(16);
      FOR v_idx IN 0..15 LOOP
        v_byte := get_byte(v_bytes, v_idx);
        IF v_byte < 248 THEN
          v_suffix := v_suffix || substr(v_alphabet, (v_byte % 31) + 1, 1);
          EXIT WHEN length(v_suffix) = 7;
        END IF;
      END LOOP;
    END LOOP;

    v_code := 'M-' || v_suffix;

    IF NOT EXISTS (
      SELECT 1 FROM public.members m WHERE m.member_code = v_code
    ) THEN
      RETURN v_code;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.generate_member_code() FROM PUBLIC, anon, authenticated;

-- 3. Atomic register_member RPC (staff or owner)
CREATE OR REPLACE FUNCTION public.register_member(
  p_gym_id uuid,
  p_request_id uuid,
  p_full_name text,
  p_phone text,
  p_photo_path text,
  p_plan_id uuid,
  p_amount_birr numeric,
  p_payment_method text,
  p_start_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing_result jsonb;
  v_full_name text := btrim(coalesce(p_full_name, ''));
  v_phone text := btrim(coalesce(p_phone, ''));
  v_photo_path text := nullif(btrim(coalesce(p_photo_path, '')), '');
  v_digits text;
  v_gym public.gyms;
  v_plan public.plans;
  v_existing_member_id uuid;
  v_today date;
  v_start_date date;
  v_end_date date;
  v_member_code text;
  v_member_id uuid;
  v_membership_id uuid;
  v_payment_id uuid;
  v_actor_id uuid := (SELECT auth.uid());
  v_result jsonb;
BEGIN
  IF NOT private.is_gym_staff(p_gym_id) THEN
    RAISE EXCEPTION 'Only active gym staff or owners can register members'
      USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'request_id is required'
      USING ERRCODE = '22023';
  END IF;

  -- Idempotency check
  SELECT ik.result
  INTO v_existing_result
  FROM public.idempotency_keys ik
  WHERE ik.gym_id = p_gym_id
    AND ik.function_name = 'register_member'
    AND ik.request_id = p_request_id;

  IF v_existing_result IS NOT NULL THEN
    RETURN v_existing_result;
  END IF;

  -- Validate inputs
  IF length(v_full_name) = 0 THEN
    RAISE EXCEPTION 'full_name is required'
      USING ERRCODE = '22023';
  END IF;

  IF v_phone !~ '^\+251[79]\d{8}$' THEN
    RAISE EXCEPTION 'phone must match +2517XXXXXXXX or +2519XXXXXXXX'
      USING ERRCODE = '22023';
  END IF;

  IF p_amount_birr IS NULL OR p_amount_birr <= 0 THEN
    RAISE EXCEPTION 'amount_birr must be greater than 0'
      USING ERRCODE = '22023';
  END IF;

  IF p_payment_method IS NULL OR p_payment_method NOT IN ('cash', 'mobile_money', 'bank_transfer') THEN
    RAISE EXCEPTION 'Invalid payment_method'
      USING ERRCODE = '22023';
  END IF;

  -- Load gym for timezone
  SELECT * INTO v_gym FROM public.gyms WHERE id = p_gym_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  v_digits := regexp_replace(v_phone, '[^0-9]', '', 'g');

  -- Duplicate phone check (non-anonymized members within this gym)
  SELECT m.id
  INTO v_existing_member_id
  FROM public.members m
  WHERE m.gym_id = p_gym_id
    AND m.phone_digits = v_digits
    AND m.anonymized_at IS NULL
  LIMIT 1;

  IF v_existing_member_id IS NOT NULL THEN
    v_result := jsonb_build_object(
      'result', 'exists',
      'member_id', v_existing_member_id
    );
    INSERT INTO public.idempotency_keys (gym_id, function_name, request_id, result)
    VALUES (p_gym_id, 'register_member', p_request_id, v_result)
    ON CONFLICT (gym_id, function_name, request_id) DO NOTHING;
    RETURN v_result;
  END IF;

  -- Load active plan belonging to this gym
  SELECT *
  INTO v_plan
  FROM public.plans p
  WHERE p.id = p_plan_id
    AND p.gym_id = p_gym_id
    AND p.is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active plan not found for this gym'
      USING ERRCODE = 'P0002';
  END IF;

  -- Compute today in gym timezone and validate start_date (+/- 30 days)
  v_today := (now() AT TIME ZONE v_gym.timezone)::date;
  v_start_date := coalesce(p_start_date, v_today);

  IF v_start_date < (v_today - 30) OR v_start_date > (v_today + 30) THEN
    RAISE EXCEPTION 'start_date must be within 30 days before or after today (%).', v_today
      USING ERRCODE = '22023';
  END IF;

  v_end_date := v_start_date + (v_plan.duration_days - 1);
  v_member_code := private.generate_member_code();

  -- Atomic inserts: member -> membership -> payment -> audit_logs
  INSERT INTO public.members (
    gym_id, member_code, full_name, phone, photo_path
  )
  VALUES (
    p_gym_id, v_member_code, v_full_name, v_phone, v_photo_path
  )
  RETURNING id INTO v_member_id;

  INSERT INTO public.memberships (
    gym_id, member_id, plan_id, start_date, end_date, status, created_by
  )
  VALUES (
    p_gym_id, v_member_id, v_plan.id, v_start_date, v_end_date, 'valid', v_actor_id
  )
  RETURNING id INTO v_membership_id;

  INSERT INTO public.payments (
    gym_id, member_id, membership_id, amount_birr, expected_amount_birr,
    payment_method, status, recorded_by
  )
  VALUES (
    p_gym_id, v_member_id, v_membership_id, round(p_amount_birr, 2),
    v_plan.price_birr, p_payment_method, 'valid', v_actor_id
  )
  RETURNING id INTO v_payment_id;

  INSERT INTO public.audit_logs (
    gym_id, actor_id, action, entity_type, entity_id, details
  )
  VALUES (
    p_gym_id,
    v_actor_id,
    'register_member',
    'member',
    v_member_id,
    jsonb_build_object(
      'member_code', v_member_code,
      'plan_id', v_plan.id,
      'membership_id', v_membership_id,
      'payment_id', v_payment_id,
      'start_date', v_start_date,
      'end_date', v_end_date,
      'amount_birr', round(p_amount_birr, 2),
      'expected_amount_birr', v_plan.price_birr,
      'payment_method', p_payment_method,
      'custom_start_date', p_start_date IS NOT NULL
    )
  );

  v_result := jsonb_build_object(
    'result', 'created',
    'member_id', v_member_id,
    'member_code', v_member_code,
    'membership_id', v_membership_id,
    'payment_id', v_payment_id,
    'start_date', v_start_date,
    'end_date', v_end_date,
    'plan_name', v_plan.name,
    'amount_birr', round(p_amount_birr, 2),
    'expected_amount_birr', v_plan.price_birr
  );

  INSERT INTO public.idempotency_keys (gym_id, function_name, request_id, result)
  VALUES (p_gym_id, 'register_member', p_request_id, v_result);

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.register_member(uuid, uuid, text, text, text, uuid, numeric, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_member(uuid, uuid, text, text, text, uuid, numeric, text, date) TO authenticated;
