BEGIN;

SET search_path TO public, extensions;

SELECT plan(3);

SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'check_ins'
  ),
  'public.check_ins is published in supabase_realtime'
);

SELECT ok(
  (
    SELECT c.relrowsecurity
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'check_ins'
  ),
  'public.check_ins has RLS enabled for Realtime filtering'
);

SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'check_ins'
      AND policyname = 'check_ins_select_scoped'
      AND cmd = 'SELECT'
  ),
  'public.check_ins has scoped SELECT RLS policy'
);

SELECT * FROM finish(true);

ROLLBACK;
