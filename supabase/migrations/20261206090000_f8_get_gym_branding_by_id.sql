-- F8 PWA icon fix: narrow public branding lookup by gym ID for /api/pwa-icon
-- (matches get_gym_branding(text) without requiring session cookies or service_role).

CREATE OR REPLACE FUNCTION public.get_gym_branding_by_id(p_gym_id uuid)
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  logo_url text,
  icon_paths jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT g.id, g.name, g.slug, g.logo_url, g.icon_paths
  FROM public.gyms g
  WHERE g.id = p_gym_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_gym_branding_by_id(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_gym_branding_by_id(uuid) TO anon, authenticated, service_role;
