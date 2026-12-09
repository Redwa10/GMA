-- Per-gym custom theme & color palette (A20).
-- Adds theme_preset, primary_color, and apply_theme_to_dashboard on public.gyms,
-- exposes theme fields in get_public_gym_landing(slug), and extends update_gym_settings.

ALTER TABLE public.gyms
  ADD COLUMN IF NOT EXISTS theme_preset text NOT NULL DEFAULT 'emerald',
  ADD COLUMN IF NOT EXISTS primary_color text NOT NULL DEFAULT '#006a63',
  ADD COLUMN IF NOT EXISTS apply_theme_to_dashboard boolean NOT NULL DEFAULT true;

ALTER TABLE public.gyms
  DROP CONSTRAINT IF EXISTS gyms_theme_preset_check;
ALTER TABLE public.gyms
  ADD CONSTRAINT gyms_theme_preset_check
  CHECK (theme_preset IN ('emerald', 'cobalt', 'crimson', 'amber', 'violet', 'obsidian', 'custom'));

ALTER TABLE public.gyms
  DROP CONSTRAINT IF EXISTS gyms_primary_color_check;
ALTER TABLE public.gyms
  ADD CONSTRAINT gyms_primary_color_check
  CHECK (primary_color ~ '^#[0-9a-f]{6}$');

-- Update public gym landing RPC to expose theme_preset and primary_color
DROP FUNCTION IF EXISTS public.get_public_gym_landing(text);

CREATE FUNCTION public.get_public_gym_landing(p_slug text)
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  logo_url text,
  opening_hours text,
  support_phone text,
  theme_preset text,
  primary_color text,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    g.id,
    g.name,
    g.slug,
    g.logo_url,
    g.opening_hours,
    g.support_phone,
    g.theme_preset,
    g.primary_color,
    g.updated_at
  FROM public.gyms g
  WHERE g.slug = lower(btrim(coalesce(p_slug, '')))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_gym_landing(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_gym_landing(text) TO anon, authenticated, service_role;

-- Extend update_gym_settings with optional defaulted theme parameters
DROP FUNCTION IF EXISTS public.update_gym_settings(uuid, text, text, text, integer, integer, integer);

CREATE OR REPLACE FUNCTION public.update_gym_settings(
  p_gym_id uuid,
  p_logo_url text,
  p_opening_hours text,
  p_support_phone text,
  p_expiring_threshold_days integer,
  p_grace_days integer,
  p_duplicate_scan_window_mins integer,
  p_theme_preset text DEFAULT NULL,
  p_primary_color text DEFAULT NULL,
  p_apply_theme_to_dashboard boolean DEFAULT NULL
)
RETURNS public.gyms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_logo_url text := nullif(btrim(coalesce(p_logo_url, '')), '');
  v_opening_hours text := nullif(btrim(coalesce(p_opening_hours, '')), '');
  v_support_phone text := nullif(btrim(coalesce(p_support_phone, '')), '');
  v_theme_preset text := nullif(lower(btrim(coalesce(p_theme_preset, ''))), '');
  v_primary_color text := nullif(lower(btrim(coalesce(p_primary_color, ''))), '');
  v_gym public.gyms;
BEGIN
  IF NOT private.is_gym_owner(p_gym_id) THEN
    RAISE EXCEPTION 'Only gym owners can update gym settings'
      USING ERRCODE = '42501';
  END IF;

  IF v_support_phone IS NOT NULL AND v_support_phone !~ '^\+251[79]\d{8}$' THEN
    RAISE EXCEPTION 'support_phone must match +2517XXXXXXXX or +2519XXXXXXXX'
      USING ERRCODE = '22023';
  END IF;

  IF p_expiring_threshold_days IS NULL OR p_expiring_threshold_days < 0 THEN
    RAISE EXCEPTION 'expiring_threshold_days must be >= 0'
      USING ERRCODE = '22023';
  END IF;

  IF p_grace_days IS NULL OR p_grace_days < 0 THEN
    RAISE EXCEPTION 'grace_days must be >= 0'
      USING ERRCODE = '22023';
  END IF;

  IF p_duplicate_scan_window_mins IS NULL OR p_duplicate_scan_window_mins <= 0 THEN
    RAISE EXCEPTION 'duplicate_scan_window_mins must be > 0'
      USING ERRCODE = '22023';
  END IF;

  IF v_theme_preset IS NOT NULL
     AND v_theme_preset NOT IN ('emerald', 'cobalt', 'crimson', 'amber', 'violet', 'obsidian', 'custom') THEN
    RAISE EXCEPTION 'Invalid theme_preset: %', v_theme_preset
      USING ERRCODE = '22023';
  END IF;

  IF v_primary_color IS NOT NULL AND v_primary_color !~ '^#[0-9a-f]{6}$' THEN
    RAISE EXCEPTION 'primary_color must be a 6-digit hex color (#rrggbb)'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.gyms
  SET
    logo_url = v_logo_url,
    opening_hours = v_opening_hours,
    support_phone = v_support_phone,
    expiring_threshold_days = p_expiring_threshold_days,
    grace_days = p_grace_days,
    duplicate_scan_window_mins = p_duplicate_scan_window_mins,
    theme_preset = coalesce(v_theme_preset, theme_preset),
    primary_color = coalesce(v_primary_color, primary_color),
    apply_theme_to_dashboard = coalesce(p_apply_theme_to_dashboard, apply_theme_to_dashboard)
  WHERE id = p_gym_id
  RETURNING * INTO v_gym;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    p_gym_id,
    (SELECT auth.uid()),
    'update_gym_settings',
    'gym',
    v_gym.id,
    jsonb_build_object(
      'logo_url', v_gym.logo_url,
      'opening_hours', v_gym.opening_hours,
      'support_phone', v_gym.support_phone,
      'expiring_threshold_days', v_gym.expiring_threshold_days,
      'grace_days', v_gym.grace_days,
      'duplicate_scan_window_mins', v_gym.duplicate_scan_window_mins,
      'theme_preset', v_gym.theme_preset,
      'primary_color', v_gym.primary_color,
      'apply_theme_to_dashboard', v_gym.apply_theme_to_dashboard
    )
  );

  RETURN v_gym;
END;
$$;

REVOKE ALL ON FUNCTION public.update_gym_settings(uuid, text, text, text, integer, integer, integer, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_gym_settings(uuid, text, text, text, integer, integer, integer, text, text, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
