-- F11: Owner-only SECURITY DEFINER RPCs for Staff Accounts management.

-- 1. Create Staff Member (Owner only)
CREATE OR REPLACE FUNCTION public.create_staff_member(
  p_gym_id uuid,
  p_full_name text,
  p_phone text,
  p_role text DEFAULT 'staff'
)
RETURNS public.gym_staff
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text := btrim(coalesce(p_full_name, ''));
  v_phone text := btrim(coalesce(p_phone, ''));
  v_role text := lower(btrim(coalesce(p_role, 'staff')));
  v_digits text;
  v_staff public.gym_staff;
BEGIN
  IF NOT private.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Only gym owners can add staff accounts'
      USING ERRCODE = '42501';
  END IF;

  IF length(v_name) = 0 THEN
    RAISE EXCEPTION 'Staff full name is required'
      USING ERRCODE = '22023';
  END IF;

  IF v_phone !~ '^\+251[79]\d{8}$' THEN
    RAISE EXCEPTION 'Phone must match +2519XXXXXXXX or +2517XXXXXXXX'
      USING ERRCODE = '22023';
  END IF;

  IF v_role NOT IN ('owner', 'staff') THEN
    RAISE EXCEPTION 'Role must be owner or staff'
      USING ERRCODE = '22023';
  END IF;

  v_digits := regexp_replace(v_phone, '[^0-9]', '', 'g');

  IF EXISTS (
    SELECT 1
    FROM public.gym_staff gs
    WHERE gs.gym_id = p_gym_id
      AND gs.phone_digits = v_digits
  ) THEN
    RAISE EXCEPTION 'A staff account with this phone already exists in this gym'
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.gym_staff (gym_id, full_name, phone, role, is_active)
  VALUES (p_gym_id, v_name, v_phone, v_role, true)
  RETURNING * INTO v_staff;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    p_gym_id,
    (SELECT auth.uid()),
    'create_staff_member',
    'gym_staff',
    v_staff.id,
    jsonb_build_object(
      'full_name', v_staff.full_name,
      'phone', v_staff.phone,
      'role', v_staff.role,
      'linked_user_id', v_staff.user_id
    )
  );

  RETURN v_staff;
END;
$$;

REVOKE ALL ON FUNCTION public.create_staff_member(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_staff_member(uuid, text, text, text) TO authenticated;

-- 2. Update Staff Member (Owner only)
CREATE OR REPLACE FUNCTION public.update_staff_member(
  p_gym_id uuid,
  p_staff_id uuid,
  p_full_name text,
  p_role text
)
RETURNS public.gym_staff
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text := btrim(coalesce(p_full_name, ''));
  v_role text := lower(btrim(coalesce(p_role, '')));
  v_existing public.gym_staff;
  v_updated public.gym_staff;
  v_other_owners integer;
BEGIN
  IF NOT private.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Only gym owners can update staff accounts'
      USING ERRCODE = '42501';
  END IF;

  IF length(v_name) = 0 THEN
    RAISE EXCEPTION 'Staff full name is required'
      USING ERRCODE = '22023';
  END IF;

  IF v_role NOT IN ('owner', 'staff') THEN
    RAISE EXCEPTION 'Role must be owner or staff'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.gym_staff gs
  WHERE gs.id = p_staff_id
    AND gs.gym_id = p_gym_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff account not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.role = 'owner' AND v_role = 'staff' AND v_existing.is_active THEN
    SELECT count(*)
    INTO v_other_owners
    FROM public.gym_staff gs
    WHERE gs.gym_id = p_gym_id
      AND gs.id <> p_staff_id
      AND gs.role = 'owner'
      AND gs.is_active = true;

    IF v_other_owners = 0 THEN
      RAISE EXCEPTION 'Cannot demote the last active owner of this gym'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.gym_staff
  SET full_name = v_name,
      role = v_role
  WHERE id = p_staff_id
    AND gym_id = p_gym_id
  RETURNING * INTO v_updated;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    p_gym_id,
    (SELECT auth.uid()),
    'update_staff_member',
    'gym_staff',
    v_updated.id,
    jsonb_build_object(
      'full_name', v_updated.full_name,
      'role', v_updated.role,
      'previous_role', v_existing.role
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.update_staff_member(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_staff_member(uuid, uuid, text, text) TO authenticated;

-- 3. Set Staff Active Status (Owner only)
-- Revokes auth.sessions for user_id on deactivation only when the user has no other
-- active gym_staff rows and no non-anonymized members rows.
CREATE OR REPLACE FUNCTION public.set_staff_active(
  p_gym_id uuid,
  p_staff_id uuid,
  p_is_active boolean
)
RETURNS public.gym_staff
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing public.gym_staff;
  v_updated public.gym_staff;
  v_other_owners integer;
  v_has_other_context boolean := false;
  v_sessions_revoked boolean := false;
BEGIN
  IF NOT private.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Only gym owners can activate or deactivate staff accounts'
      USING ERRCODE = '42501';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'is_active is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.gym_staff gs
  WHERE gs.id = p_staff_id
    AND gs.gym_id = p_gym_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff account not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT p_is_active THEN
    IF v_existing.user_id IS NOT NULL AND v_existing.user_id = (SELECT auth.uid()) THEN
      RAISE EXCEPTION 'You cannot deactivate your own account'
        USING ERRCODE = '22023';
    END IF;

    IF v_existing.role = 'owner' AND v_existing.is_active THEN
      SELECT count(*)
      INTO v_other_owners
      FROM public.gym_staff gs
      WHERE gs.gym_id = p_gym_id
        AND gs.id <> p_staff_id
        AND gs.role = 'owner'
        AND gs.is_active = true;

      IF v_other_owners = 0 THEN
        RAISE EXCEPTION 'Cannot deactivate the last active owner of this gym'
          USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;

  UPDATE public.gym_staff
  SET is_active = p_is_active
  WHERE id = p_staff_id
    AND gym_id = p_gym_id
  RETURNING * INTO v_updated;

  IF NOT p_is_active AND v_updated.user_id IS NOT NULL THEN
    SELECT (
      EXISTS (
        SELECT 1
        FROM public.gym_staff gs
        WHERE gs.user_id = v_updated.user_id
          AND gs.is_active = true
      )
      OR EXISTS (
        SELECT 1
        FROM public.members m
        WHERE m.user_id = v_updated.user_id
          AND m.anonymized_at IS NULL
      )
    )
    INTO v_has_other_context;

    IF NOT v_has_other_context THEN
      DELETE FROM auth.sessions WHERE user_id = v_updated.user_id;
      v_sessions_revoked := true;
    END IF;
  END IF;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    p_gym_id,
    (SELECT auth.uid()),
    'set_staff_active',
    'gym_staff',
    v_updated.id,
    jsonb_build_object(
      'is_active', v_updated.is_active,
      'sessions_revoked', v_sessions_revoked
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.set_staff_active(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_staff_active(uuid, uuid, boolean) TO authenticated;
