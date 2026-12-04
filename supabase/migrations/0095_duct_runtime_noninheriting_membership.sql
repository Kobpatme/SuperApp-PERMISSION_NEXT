-- Keep the privilege edge available for explicit Duct role activation only.
-- Migration 0094 may already be applied, so GRANT updates the existing edge's
-- per-membership INHERIT option instead of relying on a fresh-install edit.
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

GRANT duct_rental_runtime TO permission_core_app WITH INHERIT FALSE;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_auth_members m
    JOIN pg_roles member_role ON member_role.oid = m.member
    JOIN pg_roles granted_role ON granted_role.oid = m.roleid
    WHERE member_role.rolname = 'permission_core_app'
      AND granted_role.rolname = 'duct_rental_runtime'
      AND NOT m.inherit_option
      AND m.set_option
  ) THEN
    RAISE EXCEPTION 'permission_core_app must be able to SET ROLE duct_rental_runtime without inheriting it';
  END IF;
END
$migration$;