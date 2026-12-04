-- Replace role activation with direct, least-privilege grants to the Core login.
-- Does not alter RLS policies, ownership, or role attributes.
DO $migration$
DECLARE
  function_row record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'permission_core_app' AND rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls) THEN
    RAISE EXCEPTION 'permission_core_app is missing or has unsafe role attributes';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'duct_rental_runtime' AND NOT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls) THEN
    RAISE EXCEPTION 'duct_rental_runtime is missing or has unsafe role attributes';
  END IF;
  IF pg_has_role('permission_core_app', 'duct_rental_policy_worker', 'MEMBER') THEN
    RAISE EXCEPTION 'permission_core_app must not be a member of duct_rental_policy_worker';
  END IF;

  EXECUTE 'REVOKE duct_rental_runtime FROM permission_core_app';

  GRANT SELECT, INSERT, UPDATE ON TABLE
    public.duct_rental_requests,
    public.duct_rental_rates,
    public.duct_rental_documents,
    public.duct_rental_sign_tasks,
    public.duct_rental_signature_assets,
    public.duct_rental_renewals,
    public.duct_rental_renewal_routes,
    public.duct_rental_cancellations,
    public.duct_rental_signoff_configs
    TO permission_core_app;
  GRANT SELECT, INSERT ON TABLE public.duct_rental_mutation_receipts TO permission_core_app;
  GRANT SELECT, UPDATE ON TABLE public.duct_rental_settings TO permission_core_app;

  -- Mirror only functions explicitly executable by duct_rental_runtime. This
  -- deliberately excludes the 13 guard/signal functions withheld by its ACL.
  FOR function_row IN
    SELECT p.oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'duct_rental_%'
      AND EXISTS (
        SELECT 1
        FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
        JOIN pg_roles runtime_role ON runtime_role.oid = acl.grantee
        WHERE runtime_role.rolname = 'duct_rental_runtime'
          AND acl.privilege_type = 'EXECUTE'
      )
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO permission_core_app', function_row.oid::regprocedure);
  END LOOP;
END
$migration$;
