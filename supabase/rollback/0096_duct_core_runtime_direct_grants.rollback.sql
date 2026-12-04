-- Reverse only the direct grants introduced by 0096. RLS is unchanged.
DO $rollback$
DECLARE
  function_row record;
BEGIN
  FOR function_row IN
    SELECT p.oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'duct_rental_%'
      AND EXISTS (
        SELECT 1 FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
        JOIN pg_roles runtime_role ON runtime_role.oid = acl.grantee
        WHERE runtime_role.rolname = 'duct_rental_runtime'
          AND acl.privilege_type = 'EXECUTE'
      )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM permission_core_app', function_row.oid::regprocedure);
  END LOOP;
END
$rollback$;
REVOKE SELECT, INSERT, UPDATE ON TABLE
  public.duct_rental_requests,
  public.duct_rental_rates,
  public.duct_rental_documents,
  public.duct_rental_sign_tasks,
  public.duct_rental_signature_assets,
  public.duct_rental_renewals,
  public.duct_rental_renewal_routes,
  public.duct_rental_cancellations,
  public.duct_rental_signoff_configs
  FROM permission_core_app;
REVOKE SELECT, INSERT ON TABLE public.duct_rental_mutation_receipts FROM permission_core_app;
REVOKE SELECT, UPDATE ON TABLE public.duct_rental_settings FROM permission_core_app;
