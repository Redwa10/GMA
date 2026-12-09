-- Harden member-photos Storage RLS policies using safe PL/pgSQL helpers
-- so PostgreSQL never evaluates ::uuid casts on non-UUID object paths in other
-- buckets and never hits invoker-RLS issues inside storage.objects policies.

CREATE OR REPLACE FUNCTION private.is_own_member_photo_path(p_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_folders text[];
  v_gym_id uuid;
  v_member_id uuid;
BEGIN
  IF p_name IS NULL THEN
    RETURN false;
  END IF;

  v_folders := storage.foldername(p_name);
  IF coalesce(array_length(v_folders, 1), 0) < 2 THEN
    RETURN false;
  END IF;

  IF v_folders[1] !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
     OR v_folders[2] !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    RETURN false;
  END IF;

  v_gym_id := v_folders[1]::uuid;
  v_member_id := v_folders[2]::uuid;

  RETURN EXISTS (
    SELECT 1
    FROM public.members m
    WHERE m.id = v_member_id
      AND m.gym_id = v_gym_id
      AND m.user_id = (SELECT auth.uid())
      AND m.anonymized_at IS NULL
  );
END;
$$;

CREATE OR REPLACE FUNCTION private.is_staff_member_photo_path(p_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_folders text[];
  v_gym_id uuid;
BEGIN
  IF p_name IS NULL THEN
    RETURN false;
  END IF;

  v_folders := storage.foldername(p_name);
  IF coalesce(array_length(v_folders, 1), 0) < 1 THEN
    RETURN false;
  END IF;

  IF v_folders[1] !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    RETURN false;
  END IF;

  v_gym_id := v_folders[1]::uuid;
  RETURN private.is_gym_staff(v_gym_id);
END;
$$;

REVOKE ALL ON FUNCTION private.is_own_member_photo_path(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_staff_member_photo_path(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_own_member_photo_path(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_staff_member_photo_path(text) TO authenticated, service_role;

DROP POLICY IF EXISTS member_photos_staff_read ON storage.objects;
CREATE POLICY member_photos_staff_read
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND private.is_staff_member_photo_path(name)
  );

DROP POLICY IF EXISTS member_photos_own_select ON storage.objects;
CREATE POLICY member_photos_own_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND private.is_own_member_photo_path(name)
  );

DROP POLICY IF EXISTS member_photos_own_insert ON storage.objects;
CREATE POLICY member_photos_own_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'member-photos'
    AND private.is_own_member_photo_path(name)
  );

DROP POLICY IF EXISTS member_photos_own_update ON storage.objects;
CREATE POLICY member_photos_own_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND private.is_own_member_photo_path(name)
  )
  WITH CHECK (
    bucket_id = 'member-photos'
    AND private.is_own_member_photo_path(name)
  );

DROP POLICY IF EXISTS member_photos_own_delete ON storage.objects;
CREATE POLICY member_photos_own_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND private.is_own_member_photo_path(name)
  );

REVOKE ALL ON FUNCTION public.set_own_member_photo(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_own_member_photo(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
