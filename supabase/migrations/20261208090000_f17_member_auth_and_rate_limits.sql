-- F17: Member Auth Rate Limits + Public Gym Landing / Sitemap RPCs.

-- 1. SMS OTP rate-limit tracking (private schema, accessed only by service_role RPC)
CREATE TABLE IF NOT EXISTS private.sms_rate_limit_events (
  id bigserial PRIMARY KEY,
  phone_digits text NOT NULL,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sms_rate_limit_phone_created_idx
  ON private.sms_rate_limit_events (phone_digits, created_at DESC);

CREATE INDEX IF NOT EXISTS sms_rate_limit_ip_created_idx
  ON private.sms_rate_limit_events (ip_address, created_at DESC)
  WHERE ip_address IS NOT NULL;

CREATE OR REPLACE FUNCTION public.check_sms_rate_limit(
  p_phone_digits text,
  p_ip_address text DEFAULT NULL,
  p_max_per_phone integer DEFAULT 5,
  p_max_per_ip integer DEFAULT 20,
  p_window_minutes integer DEFAULT 15
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_digits text := regexp_replace(coalesce(p_phone_digits, ''), '[^0-9]', '', 'g');
  v_ip text := nullif(btrim(coalesce(p_ip_address, '')), '');
  v_window_start timestamptz := now() - make_interval(mins => greatest(1, p_window_minutes));
  v_phone_count integer;
  v_ip_count integer := 0;
BEGIN
  IF length(v_digits) = 0 THEN
    RAISE EXCEPTION 'phone_digits is required'
      USING ERRCODE = '22023';
  END IF;

  -- Prune old entries beyond 24h
  DELETE FROM private.sms_rate_limit_events
  WHERE created_at < now() - interval '24 hours';

  SELECT count(*)::integer
  INTO v_phone_count
  FROM private.sms_rate_limit_events e
  WHERE e.phone_digits = v_digits
    AND e.created_at >= v_window_start;

  IF v_phone_count >= p_max_per_phone THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'phone_rate_limit',
      'window_minutes', p_window_minutes
    );
  END IF;

  IF v_ip IS NOT NULL THEN
    SELECT count(*)::integer
    INTO v_ip_count
    FROM private.sms_rate_limit_events e
    WHERE e.ip_address = v_ip
      AND e.created_at >= v_window_start;

    IF v_ip_count >= p_max_per_ip THEN
      RETURN jsonb_build_object(
        'allowed', false,
        'reason', 'ip_rate_limit',
        'window_minutes', p_window_minutes
      );
    END IF;
  END IF;

  INSERT INTO private.sms_rate_limit_events (phone_digits, ip_address)
  VALUES (v_digits, v_ip);

  RETURN jsonb_build_object(
    'allowed', true,
    'phone_count', v_phone_count + 1,
    'ip_count', v_ip_count + 1
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_sms_rate_limit(text, text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_sms_rate_limit(text, text, integer, integer, integer) TO service_role;

-- 2. Public gym landing RPC for /m/[slug] and subdomain SEO metadata (no service_role in web)
CREATE OR REPLACE FUNCTION public.get_public_gym_landing(p_slug text)
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  logo_url text,
  opening_hours text,
  support_phone text,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT g.id, g.name, g.slug, g.logo_url, g.opening_hours, g.support_phone, g.updated_at
  FROM public.gyms g
  WHERE g.slug = lower(btrim(coalesce(p_slug, '')))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_gym_landing(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_gym_landing(text) TO anon, authenticated, service_role;

-- 3. Public gym slug list RPC for sitemap.xml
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
  ORDER BY g.name ASC;
$$;

REVOKE ALL ON FUNCTION public.list_public_gyms() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_gyms() TO anon, authenticated, service_role;
