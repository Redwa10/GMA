-- F2: Core schema, constraints, indexes, and append-only audit protection.
-- No business RPCs (register_member, record_check_in, etc.) are included here;
-- those are deferred to later feature milestones.

-- Ensure pgTAP is available for database RLS verification tests.
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

-- Private schema for SECURITY DEFINER RLS helpers and internal triggers.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- Shared updated_at trigger function.
CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- 1. gyms
CREATE TABLE public.gyms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  logo_url text,
  icon_paths jsonb NOT NULL DEFAULT '{}'::jsonb,
  opening_hours text,
  support_phone text,
  timezone text NOT NULL DEFAULT 'Africa/Addis_Ababa',
  clock_style text NOT NULL DEFAULT 'standard' CHECK (clock_style IN ('standard', 'ethiopian')),
  expiring_threshold_days integer NOT NULL DEFAULT 3 CHECK (expiring_threshold_days >= 0),
  grace_days integer NOT NULL DEFAULT 0 CHECK (grace_days >= 0),
  duplicate_scan_window_mins integer NOT NULL DEFAULT 60 CHECK (duplicate_scan_window_mins >= 0),
  billing_rate_birr numeric(10, 2) NOT NULL DEFAULT 100.00 CHECK (billing_rate_birr >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER set_gyms_updated_at
  BEFORE UPDATE ON public.gyms
  FOR EACH ROW
  EXECUTE FUNCTION private.set_updated_at();

-- 2. gym_staff
CREATE TABLE public.gym_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (length(btrim(full_name)) > 0),
  role text NOT NULL CHECK (role IN ('owner', 'staff')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gym_id, user_id)
);

CREATE INDEX gym_staff_user_id_idx ON public.gym_staff (user_id);
CREATE INDEX gym_staff_gym_active_idx ON public.gym_staff (gym_id, is_active);

CREATE TRIGGER set_gym_staff_updated_at
  BEFORE UPDATE ON public.gym_staff
  FOR EACH ROW
  EXECUTE FUNCTION private.set_updated_at();

-- 3. plans
CREATE TABLE public.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  duration_days integer NOT NULL CHECK (duration_days > 0),
  price_birr numeric(10, 2) NOT NULL CHECK (price_birr >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gym_id, id)
);

CREATE INDEX plans_gym_active_idx ON public.plans (gym_id, is_active);

CREATE TRIGGER set_plans_updated_at
  BEFORE UPDATE ON public.plans
  FOR EACH ROW
  EXECUTE FUNCTION private.set_updated_at();

-- 4. members
CREATE TABLE public.members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  member_code text NOT NULL UNIQUE CHECK (member_code ~ '^M-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{7}$'),
  full_name text NOT NULL CHECK (length(btrim(full_name)) > 0),
  -- ASSUMPTION A1: Ethiopian mobile numbering plan ^\+251[79]\d{8}$
  phone text CHECK (phone IS NULL OR phone ~ '^\+251[79]\d{8}$'),
  phone_digits text GENERATED ALWAYS AS (regexp_replace(phone, '[^0-9]', '', 'g')) STORED,
  photo_path text,
  weekly_goal integer NOT NULL DEFAULT 3 CHECK (weekly_goal BETWEEN 1 AND 7),
  deletion_requested_at timestamptz,
  anonymized_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gym_id, id),
  CHECK (anonymized_at IS NOT NULL OR phone IS NOT NULL)
);

CREATE UNIQUE INDEX members_gym_phone_digits_active_uidx
  ON public.members (gym_id, phone_digits)
  WHERE anonymized_at IS NULL;

CREATE INDEX members_gym_updated_idx ON public.members (gym_id, updated_at);
CREATE INDEX members_user_id_idx ON public.members (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX members_phone_digits_active_idx ON public.members (phone_digits) WHERE anonymized_at IS NULL;

CREATE TRIGGER set_members_updated_at
  BEFORE UPDATE ON public.members
  FOR EACH ROW
  EXECUTE FUNCTION private.set_updated_at();

-- 5. memberships
CREATE TABLE public.memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'voided')),
  void_reason text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gym_id, id),
  FOREIGN KEY (gym_id, member_id) REFERENCES public.members(gym_id, id) ON DELETE CASCADE,
  FOREIGN KEY (gym_id, plan_id) REFERENCES public.plans(gym_id, id) ON DELETE RESTRICT,
  CHECK (end_date >= start_date),
  CHECK (status <> 'voided' OR (void_reason IS NOT NULL AND length(btrim(void_reason)) > 0))
);

CREATE INDEX memberships_gym_member_status_end_idx
  ON public.memberships (gym_id, member_id, status, end_date DESC);
CREATE INDEX memberships_gym_dates_idx
  ON public.memberships (gym_id, start_date, end_date)
  WHERE status = 'valid';

-- 6. payments
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  amount_birr numeric(10, 2) NOT NULL CHECK (amount_birr >= 0),
  expected_amount_birr numeric(10, 2) NOT NULL CHECK (expected_amount_birr >= 0),
  payment_method text NOT NULL CHECK (payment_method IN ('cash', 'mobile_money', 'bank_transfer')),
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'voided')),
  void_reason text,
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (gym_id, member_id) REFERENCES public.members(gym_id, id) ON DELETE CASCADE,
  FOREIGN KEY (gym_id, membership_id) REFERENCES public.memberships(gym_id, id) ON DELETE CASCADE,
  CHECK (status <> 'voided' OR (void_reason IS NOT NULL AND length(btrim(void_reason)) > 0))
);

CREATE INDEX payments_gym_recorded_at_idx ON public.payments (gym_id, recorded_at DESC);
CREATE INDEX payments_member_id_idx ON public.payments (member_id);
CREATE INDEX payments_membership_id_idx ON public.payments (membership_id);

-- 7. check_ins
CREATE TABLE public.check_ins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  checked_in_at timestamptz NOT NULL,
  source text NOT NULL CHECK (source IN ('scanner_app', 'usb_scanner', 'manual')),
  section text,
  outcome text NOT NULL CHECK (outcome IN ('admitted', 'override', 'denied')),
  override_reason text,
  status_at_scan text NOT NULL CHECK (status_at_scan IN ('active', 'expiring', 'grace', 'expired')),
  days_left_at_scan integer,
  client_status text CHECK (client_status IS NULL OR client_status IN ('active', 'expiring', 'grace', 'expired')),
  device_id text,
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'voided')),
  void_reason text,
  voided_at timestamptz,
  voided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  synced_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (gym_id, member_id) REFERENCES public.members(gym_id, id) ON DELETE CASCADE,
  CHECK (outcome <> 'override' OR (override_reason IS NOT NULL AND length(btrim(override_reason)) > 0)),
  CHECK (status <> 'voided' OR (void_reason IS NOT NULL AND length(btrim(void_reason)) > 0))
);

CREATE INDEX check_ins_gym_checked_in_at_idx ON public.check_ins (gym_id, checked_in_at DESC);
CREATE INDEX check_ins_gym_member_checked_in_at_idx ON public.check_ins (gym_id, member_id, checked_in_at DESC);

-- Expose check_ins to Supabase Realtime (filtered by RLS on subscribers).
ALTER PUBLICATION supabase_realtime ADD TABLE public.check_ins;

-- 8. billing_periods
CREATE TABLE public.billing_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  eth_year integer NOT NULL CHECK (eth_year >= 2000),
  eth_month integer NOT NULL CHECK (eth_month BETWEEN 1 AND 12),
  period_start date NOT NULL,
  period_end date NOT NULL,
  member_count integer NOT NULL DEFAULT 0 CHECK (member_count >= 0),
  rate_birr numeric(10, 2) NOT NULL CHECK (rate_birr >= 0),
  amount_birr numeric(10, 2) NOT NULL CHECK (amount_birr >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'paid')),
  finalized_at timestamptz,
  UNIQUE (gym_id, eth_year, eth_month),
  CHECK (period_end >= period_start)
);

CREATE INDEX billing_periods_gym_year_month_idx ON public.billing_periods (gym_id, eth_year DESC, eth_month DESC);

-- 9. platform_admins
CREATE TABLE public.platform_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 10. app_config
CREATE TABLE public.app_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  min_scanner_version text NOT NULL DEFAULT '1.0.0',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER set_app_config_updated_at
  BEFORE UPDATE ON public.app_config
  FOR EACH ROW
  EXECUTE FUNCTION private.set_updated_at();

INSERT INTO public.app_config (id, min_scanner_version)
VALUES (true, '1.0.0')
ON CONFLICT (id) DO NOTHING;

-- 11. audit_logs (append-only)
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid REFERENCES public.gyms(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (length(btrim(action)) > 0),
  entity_type text NOT NULL CHECK (length(btrim(entity_type)) > 0),
  entity_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_logs_gym_created_at_idx ON public.audit_logs (gym_id, created_at DESC);
CREATE INDEX audit_logs_entity_idx ON public.audit_logs (entity_type, entity_id);

-- Enforce append-only on audit_logs via privilege revocation + trigger.
REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; % is not permitted', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_audit_log_mutation();
