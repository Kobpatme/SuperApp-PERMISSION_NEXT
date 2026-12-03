-- Allow the existing Core application login to use only the Duct runtime
-- privilege bundle for same-database Duct requests. This does not change
-- Duct RLS policies, ownership, or the policy-worker role.
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'permission_core_app') THEN
    RAISE EXCEPTION 'Required login role permission_core_app is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'duct_rental_runtime'
      AND NOT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb
      AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls
  ) THEN
    RAISE EXCEPTION 'duct_rental_runtime is missing or has unsafe role attributes';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'permission_core_app'
      AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'permission_core_app has unsafe role attributes';
  END IF;
  IF pg_has_role('permission_core_app', 'duct_rental_policy_worker', 'MEMBER') THEN
    RAISE EXCEPTION 'permission_core_app must not be a member of duct_rental_policy_worker';
  END IF;
END
$migration$;

GRANT duct_rental_runtime TO permission_core_app;
