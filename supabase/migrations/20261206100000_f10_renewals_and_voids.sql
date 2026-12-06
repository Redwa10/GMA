-- F10: Renewals and corrections (record_renewal, void_check_in, void_payment).

-- 1. record_renewal (staff or owner, idempotent on request_id)
CREATE OR REPLACE FUNCTION public.record_renewal(
  p_gym_id uuid,
  p_request_id uuid,
  p_member_id uuid,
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
  v_actor_id uuid := (SELECT auth.uid());
  v_existing_result jsonb;
  v_gym public.gyms;
  v_member public.members;
  v_plan public.plans;
  v_today date;
  v_effective_end_date date;
  v_start_date date;
  v_end_date date;
  v_membership_id uuid;
  v_payment_id uuid;
  v_result jsonb;
BEGIN
  IF NOT private.is_gym_staff(p_gym_id) THEN
    RAISE EXCEPTION 'Only active gym staff or owners can record renewals'
      USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'request_id is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT ik.result
  INTO v_existing_result
  FROM public.idempotency_keys ik
  WHERE ik.gym_id = p_gym_id
    AND ik.function_name = 'record_renewal'
    AND ik.request_id = p_request_id;

  IF v_existing_result IS NOT NULL THEN
    RETURN v_existing_result;
  END IF;

  IF p_amount_birr IS NULL OR p_amount_birr <= 0 THEN
    RAISE EXCEPTION 'amount_birr must be greater than 0'
      USING ERRCODE = '22023';
  END IF;

  IF p_payment_method IS NULL OR p_payment_method NOT IN ('cash', 'mobile_money', 'bank_transfer') THEN
    RAISE EXCEPTION 'Invalid payment_method'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_gym FROM public.gyms WHERE id = p_gym_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT *
  INTO v_member
  FROM public.members m
  WHERE m.id = p_member_id
    AND m.gym_id = p_gym_id
    AND m.anonymized_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found for this gym'
      USING ERRCODE = 'P0002';
  END IF;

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

  v_today := (now() AT TIME ZONE v_gym.timezone)::date;

  SELECT max(ms.end_date)
  INTO v_effective_end_date
  FROM public.memberships ms
  WHERE ms.gym_id = p_gym_id
    AND ms.member_id = v_member.id
    AND ms.status = 'valid';

  IF p_start_date IS NOT NULL THEN
    IF p_start_date < (v_today - 30) OR p_start_date > (v_today + 30) THEN
      RAISE EXCEPTION 'start_date must be within 30 days before or after today (%).', v_today
        USING ERRCODE = '22023';
    END IF;
    v_start_date := p_start_date;
  ELSE
    -- Renewal rule: stack after effective_end_date if still active/expiring, else today.
    IF v_effective_end_date IS NOT NULL AND v_effective_end_date >= v_today THEN
      v_start_date := v_effective_end_date + 1;
    ELSE
      v_start_date := v_today;
    END IF;
  END IF;

  v_end_date := v_start_date + (v_plan.duration_days - 1);

  INSERT INTO public.memberships (
    gym_id, member_id, plan_id, start_date, end_date, status, created_by
  )
  VALUES (
    p_gym_id, v_member.id, v_plan.id, v_start_date, v_end_date, 'valid', v_actor_id
  )
  RETURNING id INTO v_membership_id;

  INSERT INTO public.payments (
    gym_id, member_id, membership_id, amount_birr, expected_amount_birr,
    payment_method, status, recorded_by
  )
  VALUES (
    p_gym_id, v_member.id, v_membership_id, round(p_amount_birr, 2),
    v_plan.price_birr, p_payment_method, 'valid', v_actor_id
  )
  RETURNING id INTO v_payment_id;

  INSERT INTO public.audit_logs (
    gym_id, actor_id, action, entity_type, entity_id, details
  )
  VALUES (
    p_gym_id,
    v_actor_id,
    'record_renewal',
    'member',
    v_member.id,
    jsonb_build_object(
      'membership_id', v_membership_id,
      'payment_id', v_payment_id,
      'plan_id', v_plan.id,
      'start_date', v_start_date,
      'end_date', v_end_date,
      'amount_birr', round(p_amount_birr, 2),
      'expected_amount_birr', v_plan.price_birr,
      'amount_mismatch', round(p_amount_birr, 2) <> v_plan.price_birr,
      'payment_method', p_payment_method,
      'custom_start_date', p_start_date IS NOT NULL
    )
  );

  v_result := jsonb_build_object(
    'result', 'recorded',
    'member_id', v_member.id,
    'membership_id', v_membership_id,
    'payment_id', v_payment_id,
    'start_date', v_start_date,
    'end_date', v_end_date,
    'amount_birr', round(p_amount_birr, 2),
    'expected_amount_birr', v_plan.price_birr
  );

  INSERT INTO public.idempotency_keys (gym_id, function_name, request_id, result)
  VALUES (p_gym_id, 'record_renewal', p_request_id, v_result);

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.record_renewal(uuid, uuid, uuid, uuid, numeric, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_renewal(uuid, uuid, uuid, uuid, numeric, text, date) TO authenticated;

-- 2. void_check_in (staff within 10 minutes of checked_in_at, owner anytime)
CREATE OR REPLACE FUNCTION public.void_check_in(
  p_gym_id uuid,
  p_request_id uuid,
  p_check_in_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := (SELECT auth.uid());
  v_reason text := btrim(coalesce(p_reason, ''));
  v_existing_result jsonb;
  v_ci public.check_ins;
  v_result jsonb;
BEGIN
  IF NOT private.is_gym_staff(p_gym_id) THEN
    RAISE EXCEPTION 'Only active gym staff or owners can void check-ins'
      USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'request_id is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT ik.result
  INTO v_existing_result
  FROM public.idempotency_keys ik
  WHERE ik.gym_id = p_gym_id
    AND ik.function_name = 'void_check_in'
    AND ik.request_id = p_request_id;

  IF v_existing_result IS NOT NULL THEN
    RETURN v_existing_result;
  END IF;

  IF length(v_reason) = 0 THEN
    RAISE EXCEPTION 'Void reason is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_ci
  FROM public.check_ins ci
  WHERE ci.id = p_check_in_id
    AND ci.gym_id = p_gym_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Check-in not found for this gym'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_ci.status = 'voided' THEN
    RAISE EXCEPTION 'Check-in is already voided'
      USING ERRCODE = '22023';
  END IF;

  IF NOT private.is_gym_owner(p_gym_id) THEN
    IF now() > (v_ci.checked_in_at + interval '10 minutes') THEN
      RAISE EXCEPTION 'Staff can only void check-ins within 10 minutes'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE public.check_ins
  SET
    status = 'voided',
    void_reason = v_reason,
    voided_at = now(),
    voided_by = v_actor_id
  WHERE id = v_ci.id
    AND gym_id = p_gym_id;

  INSERT INTO public.audit_logs (
    gym_id, actor_id, action, entity_type, entity_id, details
  )
  VALUES (
    p_gym_id,
    v_actor_id,
    'void_check_in',
    'check_in',
    v_ci.id,
    jsonb_build_object(
      'member_id', v_ci.member_id,
      'reason', v_reason,
      'checked_in_at', v_ci.checked_in_at
    )
  );

  v_result := jsonb_build_object(
    'result', 'voided',
    'check_in_id', v_ci.id
  );

  INSERT INTO public.idempotency_keys (gym_id, function_name, request_id, result)
  VALUES (p_gym_id, 'void_check_in', p_request_id, v_result);

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.void_check_in(uuid, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_check_in(uuid, uuid, uuid, text) TO authenticated;

-- 3. void_payment (staff or owner; voids both payment and linked membership)
CREATE OR REPLACE FUNCTION public.void_payment(
  p_gym_id uuid,
  p_request_id uuid,
  p_payment_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := (SELECT auth.uid());
  v_reason text := btrim(coalesce(p_reason, ''));
  v_existing_result jsonb;
  v_payment public.payments;
  v_result jsonb;
BEGIN
  IF NOT private.is_gym_staff(p_gym_id) THEN
    RAISE EXCEPTION 'Only active gym staff or owners can void payments'
      USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'request_id is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT ik.result
  INTO v_existing_result
  FROM public.idempotency_keys ik
  WHERE ik.gym_id = p_gym_id
    AND ik.function_name = 'void_payment'
    AND ik.request_id = p_request_id;

  IF v_existing_result IS NOT NULL THEN
    RETURN v_existing_result;
  END IF;

  IF length(v_reason) = 0 THEN
    RAISE EXCEPTION 'Void reason is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_payment
  FROM public.payments p
  WHERE p.id = p_payment_id
    AND p.gym_id = p_gym_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found for this gym'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_payment.status = 'voided' THEN
    RAISE EXCEPTION 'Payment is already voided'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.payments
  SET
    status = 'voided',
    void_reason = v_reason
  WHERE id = v_payment.id
    AND gym_id = p_gym_id;

  UPDATE public.memberships
  SET
    status = 'voided',
    void_reason = v_reason
  WHERE id = v_payment.membership_id
    AND gym_id = p_gym_id
    AND status = 'valid';

  INSERT INTO public.audit_logs (
    gym_id, actor_id, action, entity_type, entity_id, details
  )
  VALUES (
    p_gym_id,
    v_actor_id,
    'void_payment',
    'payment',
    v_payment.id,
    jsonb_build_object(
      'member_id', v_payment.member_id,
      'membership_id', v_payment.membership_id,
      'amount_birr', v_payment.amount_birr,
      'reason', v_reason
    )
  );

  v_result := jsonb_build_object(
    'result', 'voided',
    'payment_id', v_payment.id,
    'membership_id', v_payment.membership_id
  );

  INSERT INTO public.idempotency_keys (gym_id, function_name, request_id, result)
  VALUES (p_gym_id, 'void_payment', p_request_id, v_result);

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.void_payment(uuid, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_payment(uuid, uuid, uuid, text) TO authenticated;
