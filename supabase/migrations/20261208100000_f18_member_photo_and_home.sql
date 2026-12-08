-- F18: Member-only profile photo Storage RLS and set_own_member_photo RPC (ASSUMPTION A18).

-- 1. Member-only Storage policies on private `member-photos` bucket.
--    Path convention: `<gym_id>/<member_id>/<filename>`
--    Staff read policy (`member_photos_staff_read` from F12) already checks foldername[1] = gym_id.
--    Staff and owners intentionally have NO INSERT/UPDATE policies on `member-photos`.

DROP POLICY IF EXISTS member_photos_own_select ON storage.objects;
CREATE POLICY member_photos_own_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND private.is_own_member(((storage.foldername(name))[2])::uuid)
    AND EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.id = ((storage.foldername(name))[2])::uuid
        AND m.gym_id = ((storage.foldername(name))[1])::uuid
        AND m.anonymized_at IS NULL
    )
  );

DROP POLICY IF EXISTS member_photos_own_insert ON storage.objects;
CREATE POLICY member_photos_own_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'member-photos'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND private.is_own_member(((storage.foldername(name))[2])::uuid)
    AND EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.id = ((storage.foldername(name))[2])::uuid
        AND m.gym_id = ((storage.foldername(name))[1])::uuid
        AND m.anonymized_at IS NULL
    )
  );

DROP POLICY IF EXISTS member_photos_own_update ON storage.objects;
CREATE POLICY member_photos_own_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND private.is_own_member(((storage.foldername(name))[2])::uuid)
  )
  WITH CHECK (
    bucket_id = 'member-photos'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND (storage.foldername(name))[2] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND private.is_own_member(((storage.foldername(name))[2])::uuid)
    AND EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.id = ((storage.foldername(name))[2])::uuid
        AND m.gym_id = ((storage.foldername(name))[1])::uuid
        AND m.anonymized_at IS NULL
    )
  );

-- 2. Member-only RPC to persist photo_path on their own member row
CREATE OR REPLACE FUNCTION public.set_own_member_photo(
  p_member_id uuid,
  p_photo_path text
)
RETURNS public.members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_path text := btrim(coalesce(p_photo_path, ''));
  v_member public.members;
  v_expected_prefix text;
  v_updated public.members;
BEGIN
  IF NOT private.is_own_member(p_member_id) THEN
    RAISE EXCEPTION 'Only the member themselves can set their profile photo'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_member
  FROM public.members m
  WHERE m.id = p_member_id
    AND m.anonymized_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member record not found'
      USING ERRCODE = 'P0002';
  END IF;

  v_expected_prefix := v_member.gym_id::text || '/' || v_member.id::text || '/';

  IF length(v_path) <= length(v_expected_prefix)
     OR left(v_path, length(v_expected_prefix)) <> v_expected_prefix
     OR position('..' IN v_path) > 0 THEN
    RAISE EXCEPTION 'Invalid photo_path for this member'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.members
  SET photo_path = v_path
  WHERE id = p_member_id
  RETURNING * INTO v_updated;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    v_updated.gym_id,
    (SELECT auth.uid()),
    'set_own_member_photo',
    'member',
    v_updated.id,
    jsonb_build_object('photo_path', v_updated.photo_path)
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.set_own_member_photo(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_own_member_photo(uuid, text) TO authenticated;
