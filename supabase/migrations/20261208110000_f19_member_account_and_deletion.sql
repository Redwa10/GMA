-- F19: Member weekly_goal update, own photo delete policy, and request_account_deletion RPC.

-- 0. Drop FK ON DELETE SET NULL on append-only audit_logs.actor_id so deleting an auth.users
--    account preserves the immutable historical actor_id without triggering UPDATE on audit_logs.
ALTER TABLE public.audit_logs
  DROP CONSTRAINT IF EXISTS audit_logs_actor_id_fkey;

-- 1. Allow members to delete their own photo object in `member-photos` via Storage API
--    (used when replacing a photo or cleaning up during account deletion).
DROP POLICY IF EXISTS member_photos_own_delete ON storage.objects;
CREATE POLICY member_photos_own_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND private.is_own_member(((storage.foldername(name))[2])::uuid)
  );

-- 2. Member-only RPC to update own weekly_goal (1..7 visits per week)
CREATE OR REPLACE FUNCTION public.update_own_weekly_goal(
  p_member_id uuid,
  p_weekly_goal integer
)
RETURNS public.members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_updated public.members;
BEGIN
  IF NOT private.is_own_member(p_member_id) THEN
    RAISE EXCEPTION 'Only the member themselves can update their weekly goal'
      USING ERRCODE = '42501';
  END IF;

  IF p_weekly_goal IS NULL OR p_weekly_goal < 1 OR p_weekly_goal > 7 THEN
    RAISE EXCEPTION 'weekly_goal must be between 1 and 7'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.members
  SET weekly_goal = p_weekly_goal
  WHERE id = p_member_id
    AND anonymized_at IS NULL
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member record not found'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    v_updated.gym_id,
    (SELECT auth.uid()),
    'update_own_weekly_goal',
    'member',
    v_updated.id,
    jsonb_build_object('weekly_goal', v_updated.weekly_goal)
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.update_own_weekly_goal(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_own_weekly_goal(uuid, integer) TO authenticated;

-- 3. Member self-serve account deletion (SPEC §6C)
--    - Unlinks user_id and marks deletion_requested_at on all linked member rows.
--    - Anonymizes immediately if no valid active/future membership remains; otherwise leaves
--      anonymized_at NULL until membership ends or owner approves.
--    - Deletes auth.users when the caller is NOT an active gym_staff row; preserves staff login
--      if they are also active gym_staff.
CREATE OR REPLACE FUNCTION public.request_account_deletion(
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_rec record;
  v_today date;
  v_has_active_membership boolean;
  v_anonymized_count integer := 0;
  v_pending_count integer := 0;
  v_is_active_staff boolean := false;
  v_auth_deleted boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  FOR v_rec IN
    SELECT m.id, m.gym_id, m.photo_path, coalesce(g.timezone, 'Africa/Addis_Ababa') AS timezone
    FROM public.members m
    JOIN public.gyms g ON g.id = m.gym_id
    WHERE m.user_id = v_uid
      AND m.anonymized_at IS NULL
    FOR UPDATE OF m
  LOOP
    v_today := (now() AT TIME ZONE v_rec.timezone)::date;

    SELECT EXISTS (
      SELECT 1
      FROM public.memberships ms
      WHERE ms.gym_id = v_rec.gym_id
        AND ms.member_id = v_rec.id
        AND ms.status = 'valid'
        AND ms.end_date >= v_today
    )
    INTO v_has_active_membership;

    IF v_has_active_membership THEN
      UPDATE public.members
      SET user_id = NULL,
          deletion_requested_at = now()
      WHERE id = v_rec.id;

      v_pending_count := v_pending_count + 1;
    ELSE
      UPDATE public.members
      SET user_id = NULL,
          deletion_requested_at = now(),
          anonymized_at = now(),
          full_name = 'Deleted Member',
          phone = '+251900000000',
          photo_path = NULL
      WHERE id = v_rec.id;

      v_anonymized_count := v_anonymized_count + 1;
    END IF;

    INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
    VALUES (
      v_rec.gym_id,
      v_uid,
      'request_account_deletion',
      'member',
      v_rec.id,
      jsonb_build_object(
        'anonymized_immediately', NOT v_has_active_membership,
        'reason', v_reason
      )
    );
  END LOOP;

  SELECT EXISTS (
    SELECT 1
    FROM public.gym_staff gs
    WHERE gs.user_id = v_uid
      AND gs.is_active = true
  )
  INTO v_is_active_staff;

  IF NOT v_is_active_staff THEN
    DELETE FROM auth.sessions WHERE user_id = v_uid;
    DELETE FROM auth.users WHERE id = v_uid;
    v_auth_deleted := true;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'anonymized_count', v_anonymized_count,
    'pending_count', v_pending_count,
    'auth_deleted', v_auth_deleted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.request_account_deletion(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_account_deletion(text) TO authenticated;
