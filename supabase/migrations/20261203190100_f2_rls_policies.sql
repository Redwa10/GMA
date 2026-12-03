-- F2: Private RLS helper functions, row-level security policies, and narrow branding lookup.
-- Clients get scoped SELECT only on tenant tables; all writes will go through
-- SECURITY DEFINER business functions added in later milestones.

-- 1. Private helper functions
CREATE OR REPLACE FUNCTION private.is_gym_staff(p_gym_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gym_staff gs
    WHERE gs.gym_id = p_gym_id
      AND gs.user_id = (SELECT auth.uid())
      AND gs.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION private.is_gym_owner(p_gym_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gym_staff gs
    WHERE gs.gym_id = p_gym_id
      AND gs.user_id = (SELECT auth.uid())
      AND gs.role = 'owner'
      AND gs.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION private.is_own_member(p_member_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.members m
    WHERE m.id = p_member_id
      AND m.user_id = (SELECT auth.uid())
      AND m.anonymized_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION private.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_admins pa
    WHERE pa.user_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION private.is_gym_staff(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_gym_owner(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_own_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_platform_admin() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION private.is_gym_staff(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_gym_owner(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_own_member(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_platform_admin() TO authenticated, service_role;

-- 2. Enable RLS on every table and revoke direct client writes
ALTER TABLE public.gyms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.check_ins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON
  public.gyms,
  public.gym_staff,
  public.plans,
  public.members,
  public.memberships,
  public.payments,
  public.check_ins,
  public.billing_periods,
  public.platform_admins,
  public.app_config,
  public.audit_logs
FROM anon, authenticated;

-- 3. Scoped SELECT policies

-- gyms: authenticated staff of the gym, linked non-anonymized members of the gym, or platform admins
CREATE POLICY gyms_select_scoped
  ON public.gyms
  FOR SELECT
  TO authenticated
  USING (
    private.is_gym_staff(id)
    OR EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.gym_id = gyms.id
        AND m.user_id = (SELECT auth.uid())
        AND m.anonymized_at IS NULL
    )
    OR private.is_platform_admin()
  );

-- Narrow pre-login PWA branding lookup by slug for /g/[slug]
CREATE OR REPLACE FUNCTION public.get_gym_branding(p_slug text)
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
  WHERE g.slug = p_slug
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_gym_branding(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_gym_branding(text) TO anon, authenticated, service_role;

-- gym_staff: own row, active staff of same gym, or platform admins
CREATE POLICY gym_staff_select_scoped
  ON public.gym_staff
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR private.is_gym_staff(gym_id)
    OR private.is_platform_admin()
  );

-- plans: active staff of the gym, linked non-anonymized members of the gym, or platform admins
CREATE POLICY plans_select_scoped
  ON public.plans
  FOR SELECT
  TO authenticated
  USING (
    private.is_gym_staff(gym_id)
    OR EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.gym_id = plans.gym_id
        AND m.user_id = (SELECT auth.uid())
        AND m.anonymized_at IS NULL
    )
    OR private.is_platform_admin()
  );

-- members: active staff of the gym, own linked member row, or platform admins
CREATE POLICY members_select_scoped
  ON public.members
  FOR SELECT
  TO authenticated
  USING (
    private.is_gym_staff(gym_id)
    OR private.is_own_member(id)
    OR private.is_platform_admin()
  );

-- memberships: active staff of the gym, own member's memberships, or platform admins
CREATE POLICY memberships_select_scoped
  ON public.memberships
  FOR SELECT
  TO authenticated
  USING (
    private.is_gym_staff(gym_id)
    OR private.is_own_member(member_id)
    OR private.is_platform_admin()
  );

-- payments: active staff of the gym, own member's payments, or platform admins
CREATE POLICY payments_select_scoped
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (
    private.is_gym_staff(gym_id)
    OR private.is_own_member(member_id)
    OR private.is_platform_admin()
  );

-- check_ins: active staff of the gym, own member's check-ins, or platform admins
CREATE POLICY check_ins_select_scoped
  ON public.check_ins
  FOR SELECT
  TO authenticated
  USING (
    private.is_gym_staff(gym_id)
    OR private.is_own_member(member_id)
    OR private.is_platform_admin()
  );

-- billing_periods: gym owner or platform admins only
CREATE POLICY billing_periods_select_owner_or_admin
  ON public.billing_periods
  FOR SELECT
  TO authenticated
  USING (
    private.is_gym_owner(gym_id)
    OR private.is_platform_admin()
  );

-- audit_logs: gym owner (for that gym) or platform admins only
CREATE POLICY audit_logs_select_owner_or_admin
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (
    (gym_id IS NOT NULL AND private.is_gym_owner(gym_id))
    OR private.is_platform_admin()
  );

-- platform_admins: own row or platform admins
CREATE POLICY platform_admins_select_scoped
  ON public.platform_admins
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR private.is_platform_admin()
  );

-- app_config: readable by anon and authenticated clients (min_scanner_version check)
CREATE POLICY app_config_select_all
  ON public.app_config
  FOR SELECT
  TO anon, authenticated
  USING (true);
