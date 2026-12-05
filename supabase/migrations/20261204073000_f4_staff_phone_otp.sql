-- F4: Unified Phone OTP authentication for owners, staff, and members.
-- Adds phone + generated phone_digits to gym_staff, makes gym_staff.user_id nullable
-- so owners/staff can be pre-created by phone before first OTP sign-in, and adds
-- bidirectional phone-linking triggers between auth.users and gym_staff / members.

-- 1. Update gym_staff for Phone OTP pre-creation
ALTER TABLE public.gym_staff
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.gym_staff
  ADD COLUMN IF NOT EXISTS phone text;

-- Backfill any existing F2 seed rows before applying NOT NULL + CHECK constraints
UPDATE public.gym_staff
SET phone = CASE id
  WHEN '11111111-1111-4111-8111-111111111301' THEN '+251911000101'
  WHEN '11111111-1111-4111-8111-111111111302' THEN '+251911000102'
  WHEN '22222222-2222-4222-8222-222222222401' THEN '+251922000101'
  WHEN '22222222-2222-4222-8222-222222222402' THEN '+251922000102'
  ELSE phone
END
WHERE phone IS NULL;

ALTER TABLE public.gym_staff
  ALTER COLUMN phone SET NOT NULL;

ALTER TABLE public.gym_staff
  ADD CONSTRAINT gym_staff_phone_check CHECK (phone ~ '^\+251[79]\d{8}$');

ALTER TABLE public.gym_staff
  ADD COLUMN IF NOT EXISTS phone_digits text GENERATED ALWAYS AS (regexp_replace(phone, '[^0-9]', '', 'g')) STORED;

ALTER TABLE public.gym_staff
  ADD CONSTRAINT gym_staff_gym_phone_digits_key UNIQUE (gym_id, phone_digits);

CREATE INDEX IF NOT EXISTS gym_staff_phone_digits_idx
  ON public.gym_staff (phone_digits);

-- 2. Bidirectional phone-linking trigger functions
-- Direction A: when an auth.users row is confirmed with a phone number,
-- link matching gym_staff and non-anonymized members rows that have user_id IS NULL.
CREATE OR REPLACE FUNCTION private.link_user_by_confirmed_phone()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_digits text;
BEGIN
  IF NEW.phone IS NULL OR NEW.phone_confirmed_at IS NULL THEN
    RETURN NEW;
  END IF;

  v_digits := regexp_replace(NEW.phone, '[^0-9]', '', 'g');
  IF length(v_digits) = 0 THEN
    RETURN NEW;
  END IF;

  UPDATE public.gym_staff
  SET user_id = NEW.id
  WHERE phone_digits = v_digits
    AND user_id IS NULL;

  UPDATE public.members
  SET user_id = NEW.id
  WHERE phone_digits = v_digits
    AND anonymized_at IS NULL
    AND user_id IS NULL;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.link_user_by_confirmed_phone() FROM PUBLIC;

DROP TRIGGER IF EXISTS on_auth_user_phone_confirmed ON auth.users;
CREATE TRIGGER on_auth_user_phone_confirmed
  AFTER INSERT OR UPDATE OF phone, phone_confirmed_at ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.link_user_by_confirmed_phone();

-- Direction B1: when a gym_staff row is inserted or its phone changes, link any
-- already-confirmed auth.users row with matching digits.
CREATE OR REPLACE FUNCTION private.link_gym_staff_to_existing_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_digits text;
  v_uid uuid;
BEGIN
  IF NEW.phone IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.phone IS DISTINCT FROM NEW.phone THEN
    NEW.user_id := NULL;
  END IF;

  IF NEW.user_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  v_digits := regexp_replace(NEW.phone, '[^0-9]', '', 'g');
  IF length(v_digits) = 0 THEN
    RETURN NEW;
  END IF;

  SELECT u.id
  INTO v_uid
  FROM auth.users u
  WHERE regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g') = v_digits
    AND u.phone_confirmed_at IS NOT NULL
  ORDER BY u.created_at ASC
  LIMIT 1;

  IF v_uid IS NOT NULL THEN
    NEW.user_id := v_uid;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.link_gym_staff_to_existing_user() FROM PUBLIC;

DROP TRIGGER IF EXISTS on_gym_staff_phone_link ON public.gym_staff;
CREATE TRIGGER on_gym_staff_phone_link
  BEFORE INSERT OR UPDATE OF phone ON public.gym_staff
  FOR EACH ROW
  EXECUTE FUNCTION private.link_gym_staff_to_existing_user();

-- Direction B2: when a non-anonymized members row is inserted or its phone changes,
-- link any already-confirmed auth.users row with matching digits.
CREATE OR REPLACE FUNCTION private.link_member_to_existing_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_digits text;
  v_uid uuid;
BEGIN
  IF NEW.anonymized_at IS NOT NULL OR NEW.phone IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.phone IS DISTINCT FROM NEW.phone THEN
    NEW.user_id := NULL;
  END IF;

  IF NEW.user_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  v_digits := regexp_replace(NEW.phone, '[^0-9]', '', 'g');
  IF length(v_digits) = 0 THEN
    RETURN NEW;
  END IF;

  SELECT u.id
  INTO v_uid
  FROM auth.users u
  WHERE regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g') = v_digits
    AND u.phone_confirmed_at IS NOT NULL
  ORDER BY u.created_at ASC
  LIMIT 1;

  IF v_uid IS NOT NULL THEN
    NEW.user_id := v_uid;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.link_member_to_existing_user() FROM PUBLIC;

DROP TRIGGER IF EXISTS on_member_phone_link ON public.members;
CREATE TRIGGER on_member_phone_link
  BEFORE INSERT OR UPDATE OF phone ON public.members
  FOR EACH ROW
  EXECUTE FUNCTION private.link_member_to_existing_user();
