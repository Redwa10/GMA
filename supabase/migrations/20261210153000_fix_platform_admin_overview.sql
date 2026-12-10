-- Fix platform_list_gyms_overview() runtime error (PostgreSQL forbids EXISTS
-- subqueries inside aggregate FILTER clauses) and add SECURITY DEFINER
-- public.check_is_platform_admin() helper for /admin route gating.

CREATE OR REPLACE FUNCTION public.check_is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.is_platform_admin();
$$;

REVOKE ALL ON FUNCTION public.check_is_platform_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_is_platform_admin() TO authenticated;

GRANT SELECT ON public.platform_admins TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_list_gyms_overview()
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  timezone text,
  billing_rate_birr numeric(10, 2),
  created_at timestamptz,
  active_member_count integer,
  total_member_count integer,
  owner_name text,
  owner_phone text,
  owner_linked boolean,
  latest_billing_eth_year integer,
  latest_billing_eth_month integer,
  latest_billing_status text,
  latest_billing_amount_birr numeric(10, 2)
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can view platform gyms overview'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    g.id,
    g.name,
    g.slug,
    g.timezone,
    g.billing_rate_birr,
    g.created_at,
    coalesce(mc.active_count, 0)::integer AS active_member_count,
    coalesce(mc.total_count, 0)::integer AS total_member_count,
    ow.full_name AS owner_name,
    ow.phone AS owner_phone,
    coalesce(ow.user_id IS NOT NULL, false) AS owner_linked,
    bp.eth_year AS latest_billing_eth_year,
    bp.eth_month AS latest_billing_eth_month,
    bp.status AS latest_billing_status,
    bp.amount_birr AS latest_billing_amount_birr
  FROM public.gyms g
  LEFT JOIN LATERAL (
    SELECT
      count(DISTINCT m.id) AS total_count,
      count(DISTINCT CASE
        WHEN ms.id IS NOT NULL THEN m.id
        ELSE NULL
      END) AS active_count
    FROM public.members m
    LEFT JOIN public.memberships ms
      ON ms.member_id = m.id
     AND ms.gym_id = g.id
     AND ms.status = 'valid'
     AND ms.end_date >= (now() AT TIME ZONE coalesce(g.timezone, 'Africa/Addis_Ababa'))::date
    WHERE m.gym_id = g.id
      AND m.anonymized_at IS NULL
  ) mc ON true
  LEFT JOIN LATERAL (
    SELECT gs.full_name, gs.phone, gs.user_id
    FROM public.gym_staff gs
    WHERE gs.gym_id = g.id
      AND gs.role = 'owner'
      AND gs.is_active = true
    ORDER BY gs.created_at ASC
    LIMIT 1
  ) ow ON true
  LEFT JOIN LATERAL (
    SELECT b.eth_year, b.eth_month, b.status, b.amount_birr
    FROM public.billing_periods b
    WHERE b.gym_id = g.id
    ORDER BY b.eth_year DESC, b.eth_month DESC
    LIMIT 1
  ) bp ON true
  ORDER BY g.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.platform_list_gyms_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_list_gyms_overview() TO authenticated;

NOTIFY pgrst, 'reload schema';
