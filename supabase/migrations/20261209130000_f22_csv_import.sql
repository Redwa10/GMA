-- F22: Atomic CSV Member Import (import_members_csv).
-- Owner-only, idempotent via idempotency_keys, validates every row before
-- committing any writes, optionally creates payment rows only when both
-- amount_birr and payment_method are explicitly provided, and writes a single
-- audit_logs entry on success.

CREATE OR REPLACE FUNCTION public.import_members_csv(
  p_gym_id uuid,
  p_request_id uuid,
  p_rows jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing_result jsonb;
  v_actor_id uuid := (SELECT auth.uid());
  v_row_count integer;
  v_idx integer;
  v_item jsonb;
  v_full_name text;
  v_phone text;
  v_phone_digits text;
  v_plan_id_text text;
  v_plan_id uuid;
  v_plan public.plans;
  v_start_text text;
  v_end_text text;
  v_start_date date;
  v_end_date date;
  v_amount_text text;
  v_amount_birr numeric(10, 2);
  v_payment_method text;
  v_seen_phones text[] := ARRAY[]::text[];
  v_errors jsonb := '[]'::jsonb;
  v_member_code text;
  v_member_id uuid;
  v_membership_id uuid;
  v_imported_count integer := 0;
  v_payments_count integer := 0;
  v_result jsonb;
BEGIN
  IF NOT private.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Only gym owners can import members via CSV'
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
    AND ik.function_name = 'import_members_csv'
    AND ik.request_id = p_request_id;

  IF v_existing_result IS NOT NULL THEN
    RETURN v_existing_result;
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'p_rows must be a JSON array'
      USING ERRCODE = '22023';
  END IF;

  v_row_count := jsonb_array_length(p_rows);
  IF v_row_count = 0 THEN
    RAISE EXCEPTION 'CSV import must contain at least one row'
      USING ERRCODE = '22023';
  END IF;

  IF v_row_count > 1000 THEN
    RAISE EXCEPTION 'CSV import is limited to 1000 rows per batch'
      USING ERRCODE = '22023';
  END IF;

  -- Pass 1: Validate every row before touching any tables
  FOR v_idx IN 1..v_row_count LOOP
    v_item := p_rows -> (v_idx - 1);
    v_full_name := btrim(coalesce(v_item->>'full_name', ''));
    v_phone := btrim(coalesce(v_item->>'phone', ''));
    v_plan_id_text := btrim(coalesce(v_item->>'plan_id', ''));
    v_start_text := btrim(coalesce(v_item->>'start_date', ''));
    v_end_text := nullif(btrim(coalesce(v_item->>'end_date', '')), '');
    v_amount_text := nullif(btrim(coalesce(v_item->>'amount_birr', '')), '');
    v_payment_method := nullif(lower(btrim(coalesce(v_item->>'payment_method', ''))), '');

    IF v_full_name = '' THEN
      v_errors := v_errors || jsonb_build_object(
        'row_number', v_idx,
        'field', 'full_name',
        'message', 'Full name is required'
      );
    END IF;

    IF v_phone !~ '^\+251[79]\d{8}$' THEN
      v_errors := v_errors || jsonb_build_object(
        'row_number', v_idx,
        'field', 'phone',
        'message', 'Phone must match +2519XXXXXXXX or +2517XXXXXXXX'
      );
    ELSE
      v_phone_digits := regexp_replace(v_phone, '\D', '', 'g');
      IF v_phone_digits = ANY(v_seen_phones) THEN
        v_errors := v_errors || jsonb_build_object(
          'row_number', v_idx,
          'field', 'phone',
          'message', 'Duplicate phone number within CSV file'
        );
      ELSE
        v_seen_phones := array_append(v_seen_phones, v_phone_digits);
        IF EXISTS (
          SELECT 1
          FROM public.members m
          WHERE m.gym_id = p_gym_id
            AND m.phone_digits = v_phone_digits
            AND m.anonymized_at IS NULL
        ) THEN
          v_errors := v_errors || jsonb_build_object(
            'row_number', v_idx,
            'field', 'phone',
            'message', 'A member with this phone number already exists in this gym'
          );
        END IF;
      END IF;
    END IF;

    v_plan := NULL;
    IF v_plan_id_text !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
      v_errors := v_errors || jsonb_build_object(
        'row_number', v_idx,
        'field', 'plan_id',
        'message', 'Valid active plan is required'
      );
    ELSE
      v_plan_id := v_plan_id_text::uuid;
      SELECT *
      INTO v_plan
      FROM public.plans p
      WHERE p.id = v_plan_id
        AND p.gym_id = p_gym_id
        AND p.is_active = true;

      IF NOT FOUND THEN
        v_errors := v_errors || jsonb_build_object(
          'row_number', v_idx,
          'field', 'plan_id',
          'message', 'Active plan not found in this gym'
        );
      END IF;
    END IF;

    v_start_date := NULL;
    IF v_start_text !~ '^\d{4}-\d{2}-\d{2}$' THEN
      v_errors := v_errors || jsonb_build_object(
        'row_number', v_idx,
        'field', 'start_date',
        'message', 'Valid start_date (YYYY-MM-DD) is required'
      );
    ELSE
      BEGIN
        v_start_date := v_start_text::date;
      EXCEPTION WHEN OTHERS THEN
        v_errors := v_errors || jsonb_build_object(
          'row_number', v_idx,
          'field', 'start_date',
          'message', 'Invalid start_date calendar date'
        );
      END;
    END IF;

    IF v_end_text IS NOT NULL THEN
      IF v_end_text !~ '^\d{4}-\d{2}-\d{2}$' THEN
        v_errors := v_errors || jsonb_build_object(
          'row_number', v_idx,
          'field', 'end_date',
          'message', 'end_date must be YYYY-MM-DD'
        );
      ELSE
        BEGIN
          v_end_date := v_end_text::date;
          IF v_start_date IS NOT NULL AND v_end_date < v_start_date THEN
            v_errors := v_errors || jsonb_build_object(
              'row_number', v_idx,
              'field', 'end_date',
              'message', 'end_date cannot be before start_date'
            );
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_errors := v_errors || jsonb_build_object(
            'row_number', v_idx,
            'field', 'end_date',
            'message', 'Invalid end_date calendar date'
          );
        END;
      END IF;
    END IF;

    IF (v_amount_text IS NOT NULL AND v_payment_method IS NULL)
       OR (v_amount_text IS NULL AND v_payment_method IS NOT NULL) THEN
      v_errors := v_errors || jsonb_build_object(
        'row_number', v_idx,
        'field', 'payment',
        'message', 'Provide both amount_birr and payment_method, or leave both blank'
      );
    ELSIF v_amount_text IS NOT NULL AND v_payment_method IS NOT NULL THEN
      BEGIN
        v_amount_birr := v_amount_text::numeric(10, 2);
        IF v_amount_birr <= 0 THEN
          v_errors := v_errors || jsonb_build_object(
            'row_number', v_idx,
            'field', 'amount_birr',
            'message', 'amount_birr must be greater than 0'
          );
        END IF;
      EXCEPTION WHEN OTHERS THEN
        v_errors := v_errors || jsonb_build_object(
          'row_number', v_idx,
          'field', 'amount_birr',
          'message', 'amount_birr must be a valid number'
        );
      END;

      IF v_payment_method NOT IN ('cash', 'mobile_money', 'bank_transfer') THEN
        v_errors := v_errors || jsonb_build_object(
          'row_number', v_idx,
          'field', 'payment_method',
          'message', 'payment_method must be cash, mobile_money, or bank_transfer'
        );
      END IF;
    END IF;
  END LOOP;

  -- Abort cleanly with zero writes if any row has an error
  IF jsonb_array_length(v_errors) > 0 THEN
    RETURN jsonb_build_object(
      'result', 'validation_failed',
      'imported_count', 0,
      'payments_count', 0,
      'errors', v_errors
    );
  END IF;

  -- Pass 2: Atomic insert of all validated rows
  FOR v_idx IN 1..v_row_count LOOP
    v_item := p_rows -> (v_idx - 1);
    v_full_name := btrim(v_item->>'full_name');
    v_phone := btrim(v_item->>'phone');
    v_plan_id := (btrim(v_item->>'plan_id'))::uuid;
    v_start_date := (btrim(v_item->>'start_date'))::date;
    v_end_text := nullif(btrim(coalesce(v_item->>'end_date', '')), '');
    v_amount_text := nullif(btrim(coalesce(v_item->>'amount_birr', '')), '');
    v_payment_method := nullif(lower(btrim(coalesce(v_item->>'payment_method', ''))), '');

    SELECT *
    INTO v_plan
    FROM public.plans p
    WHERE p.id = v_plan_id
      AND p.gym_id = p_gym_id;

    v_end_date := coalesce(
      v_end_text::date,
      v_start_date + (v_plan.duration_days - 1)
    );

    v_member_code := private.generate_member_code();

    INSERT INTO public.members (gym_id, member_code, full_name, phone)
    VALUES (p_gym_id, v_member_code, v_full_name, v_phone)
    RETURNING id INTO v_member_id;

    INSERT INTO public.memberships (
      gym_id,
      member_id,
      plan_id,
      start_date,
      end_date,
      status,
      created_by
    )
    VALUES (
      p_gym_id,
      v_member_id,
      v_plan.id,
      v_start_date,
      v_end_date,
      'valid',
      v_actor_id
    )
    RETURNING id INTO v_membership_id;

    IF v_amount_text IS NOT NULL AND v_payment_method IS NOT NULL THEN
      v_amount_birr := v_amount_text::numeric(10, 2);
      INSERT INTO public.payments (
        gym_id,
        member_id,
        membership_id,
        amount_birr,
        expected_amount_birr,
        payment_method,
        status,
        recorded_by
      )
      VALUES (
        p_gym_id,
        v_member_id,
        v_membership_id,
        v_amount_birr,
        v_plan.price_birr,
        v_payment_method,
        'valid',
        v_actor_id
      );
      v_payments_count := v_payments_count + 1;
    END IF;

    v_imported_count := v_imported_count + 1;
  END LOOP;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    p_gym_id,
    v_actor_id,
    'import_members_csv',
    'gym',
    p_gym_id,
    jsonb_build_object(
      'request_id', p_request_id,
      'imported_count', v_imported_count,
      'payments_count', v_payments_count
    )
  );

  v_result := jsonb_build_object(
    'result', 'imported',
    'imported_count', v_imported_count,
    'payments_count', v_payments_count,
    'errors', '[]'::jsonb
  );

  INSERT INTO public.idempotency_keys (gym_id, function_name, request_id, result)
  VALUES (p_gym_id, 'import_members_csv', p_request_id, v_result);

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.import_members_csv(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_members_csv(uuid, uuid, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
