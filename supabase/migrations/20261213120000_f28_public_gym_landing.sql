-- F28: Free Public Gym Landing Page (/[slug]) & Owner/Admin Public Profile Editor
-- Adds public landing profile fields + is_active flag on public.gyms,
-- backward-compatibly extends public.get_public_gym_landing(p_slug) with public plans,
-- updates public.list_public_gyms() to filter is_active = true, and adds audited
-- public.update_gym_public_profile(...) RPC for gym owners & platform admins.

-- 1. Add missing public landing columns on public.gyms (all safe defaults / nullable)
ALTER TABLE public.gyms
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS tagline text NULL,
  ADD COLUMN IF NOT EXISTS description text NULL,
  ADD COLUMN IF NOT EXISTS address_text text NULL,
  ADD COLUMN IF NOT EXISTS google_maps_url text NULL,
  ADD COLUMN IF NOT EXISTS phone_public text NULL,
  ADD COLUMN IF NOT EXISTS telegram_handle text NULL,
  ADD COLUMN IF NOT EXISTS tiktok_handle text NULL,
  ADD COLUMN IF NOT EXISTS operating_hours jsonb NULL,
  ADD COLUMN IF NOT EXISTS amenities text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS hero_image_url text NULL;

ALTER TABLE public.gyms
  DROP CONSTRAINT IF EXISTS gyms_google_maps_url_check;
ALTER TABLE public.gyms
  ADD CONSTRAINT gyms_google_maps_url_check
  CHECK (google_maps_url IS NULL OR google_maps_url ~ '^https?://');

ALTER TABLE public.gyms
  DROP CONSTRAINT IF EXISTS gyms_hero_image_url_check;
ALTER TABLE public.gyms
  ADD CONSTRAINT gyms_hero_image_url_check
  CHECK (hero_image_url IS NULL OR hero_image_url ~ '^https?://');

-- 2. Backward-compatibly extend public.get_public_gym_landing(p_slug)
-- Preserves all 9 existing output columns in the same order for /m/[slug] & manifest,
-- appends the F28 public landing fields + active plans JSON, and filters is_active = true.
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
  updated_at timestamptz,
  tagline text,
  description text,
  address_text text,
  google_maps_url text,
  phone_public text,
  telegram_handle text,
  tiktok_handle text,
  operating_hours jsonb,
  amenities text[],
  hero_image_url text,
  plans jsonb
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
    g.updated_at,
    g.tagline,
    g.description,
    g.address_text,
    g.google_maps_url,
    g.phone_public,
    g.telegram_handle,
    g.tiktok_handle,
    g.operating_hours,
    g.amenities,
    g.hero_image_url,
    coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'name', p.name,
            'duration_days', p.duration_days,
            'price_birr', p.price_birr
          )
          ORDER BY p.price_birr ASC, p.duration_days ASC, p.name ASC
        )
        FROM public.plans p
        WHERE p.gym_id = g.id
          AND p.is_active = true
      ),
      '[]'::jsonb
    ) AS plans
  FROM public.gyms g
  WHERE g.slug = lower(btrim(coalesce(p_slug, '')))
    AND g.is_active = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_gym_landing(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_gym_landing(text) TO anon, authenticated, service_role;

-- 3. Update list_public_gyms() for sitemap.xml to include only active gyms
CREATE OR REPLACE FUNCTION public.list_public_gyms()
RETURNS TABLE (
  slug text,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT g.slug, g.updated_at
  FROM public.gyms g
  WHERE g.is_active = true
  ORDER BY g.name ASC;
$$;

REVOKE ALL ON FUNCTION public.list_public_gyms() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_gyms() TO anon, authenticated, service_role;

-- 4. Audited RPC for gym owners & platform admins to update public landing profile
CREATE OR REPLACE FUNCTION public.update_gym_public_profile(
  p_gym_id uuid,
  p_tagline text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_address_text text DEFAULT NULL,
  p_google_maps_url text DEFAULT NULL,
  p_phone_public text DEFAULT NULL,
  p_telegram_handle text DEFAULT NULL,
  p_tiktok_handle text DEFAULT NULL,
  p_operating_hours jsonb DEFAULT NULL,
  p_amenities text[] DEFAULT NULL,
  p_hero_image_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tagline text := nullif(btrim(coalesce(p_tagline, '')), '');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_address_text text := nullif(btrim(coalesce(p_address_text, '')), '');
  v_maps_url text := nullif(btrim(coalesce(p_google_maps_url, '')), '');
  v_phone text := nullif(btrim(coalesce(p_phone_public, '')), '');
  v_telegram text := nullif(regexp_replace(btrim(coalesce(p_telegram_handle, '')), '^(https?://(t\.me|telegram\.me)/|@)+', '', 'i'), '');
  v_tiktok text := nullif(regexp_replace(btrim(coalesce(p_tiktok_handle, '')), '^(https?://(www\.)?tiktok\.com/@|@)+', '', 'i'), '');
  v_hero_url text := nullif(btrim(coalesce(p_hero_image_url, '')), '');
  v_amenities text[] := '{}'::text[];
  v_hours jsonb := NULL;
  v_updated public.gyms;
BEGIN
  IF NOT (private.is_gym_owner(p_gym_id) OR private.is_platform_admin()) THEN
    RAISE EXCEPTION 'Only gym owners or platform admins can update gym public profile'
      USING ERRCODE = '42501';
  END IF;

  IF v_maps_url IS NOT NULL AND v_maps_url !~ '^https?://' THEN
    RAISE EXCEPTION 'google_maps_url must start with http:// or https://'
      USING ERRCODE = '22023';
  END IF;

  IF v_hero_url IS NOT NULL AND v_hero_url !~ '^https?://' THEN
    RAISE EXCEPTION 'hero_image_url must start with http:// or https://'
      USING ERRCODE = '22023';
  END IF;

  IF p_operating_hours IS NOT NULL AND jsonb_typeof(p_operating_hours) = 'object' THEN
    v_hours := jsonb_strip_nulls(
      jsonb_build_object(
        'weekdays', nullif(btrim(coalesce(p_operating_hours->>'weekdays', '')), ''),
        'weekends', nullif(btrim(coalesce(p_operating_hours->>'weekends', '')), '')
      )
    );
    IF v_hours = '{}'::jsonb THEN
      v_hours := NULL;
    END IF;
  END IF;

  IF p_amenities IS NOT NULL THEN
    SELECT coalesce(array_agg(DISTINCT btrim(item)), '{}'::text[])
    INTO v_amenities
    FROM unnest(p_amenities) AS item
    WHERE length(btrim(coalesce(item, ''))) > 0;
  END IF;

  UPDATE public.gyms
  SET
    tagline = v_tagline,
    description = v_description,
    address_text = v_address_text,
    google_maps_url = v_maps_url,
    phone_public = v_phone,
    telegram_handle = v_telegram,
    tiktok_handle = v_tiktok,
    operating_hours = v_hours,
    amenities = v_amenities,
    hero_image_url = v_hero_url
  WHERE id = p_gym_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gym not found'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (gym_id, actor_id, action, entity_type, entity_id, details)
  VALUES (
    v_updated.id,
    (SELECT auth.uid()),
    'update_gym_public_profile',
    'gym',
    v_updated.id,
    jsonb_build_object(
      'tagline', v_updated.tagline,
      'address_text', v_updated.address_text,
      'phone_public', v_updated.phone_public,
      'telegram_handle', v_updated.telegram_handle,
      'tiktok_handle', v_updated.tiktok_handle,
      'amenities_count', coalesce(array_length(v_updated.amenities, 1), 0)
    )
  );

  RETURN jsonb_build_object(
    'gym_id', v_updated.id,
    'slug', v_updated.slug,
    'tagline', v_updated.tagline,
    'description', v_updated.description,
    'address_text', v_updated.address_text,
    'google_maps_url', v_updated.google_maps_url,
    'phone_public', v_updated.phone_public,
    'telegram_handle', v_updated.telegram_handle,
    'tiktok_handle', v_updated.tiktok_handle,
    'operating_hours', v_updated.operating_hours,
    'amenities', v_updated.amenities,
    'hero_image_url', v_updated.hero_image_url
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_gym_public_profile(uuid, text, text, text, text, text, text, text, jsonb, text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_gym_public_profile(uuid, text, text, text, text, text, text, text, jsonb, text[], text) TO authenticated;

NOTIFY pgrst, 'reload schema';
