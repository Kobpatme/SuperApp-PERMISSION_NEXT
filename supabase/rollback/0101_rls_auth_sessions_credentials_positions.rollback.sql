-- Rollback for 0101_rls_auth_sessions_credentials_positions.sql
-- Run in this exact order to reverse the migration.

REVOKE ALL ON FUNCTION public.authenticate_session(text) FROM permission_core_app;
DROP FUNCTION IF EXISTS public.authenticate_session(text);

REVOKE ALL ON FUNCTION public.auth_credential_by_email(text) FROM permission_core_app;
DROP FUNCTION IF EXISTS public.auth_credential_by_email(text);

REVOKE ALL ON FUNCTION public.session_failure_reason(text) FROM permission_core_app;
DROP FUNCTION IF EXISTS public.session_failure_reason(text);

DROP POLICY IF EXISTS positions_owner_or_platform_admin_select ON public.positions;
DROP POLICY IF EXISTS positions_service_all ON public.positions;
DROP POLICY IF EXISTS local_credentials_insert_service ON public.local_credentials;
DROP POLICY IF EXISTS local_credentials_owner_or_platform_admin_select ON public.local_credentials;
DROP POLICY IF EXISTS local_credentials_owner_or_platform_admin_update ON public.local_credentials;
DROP POLICY IF EXISTS local_credentials_owner_or_platform_admin_delete ON public.local_credentials;
DROP POLICY IF EXISTS local_credentials_owner_or_platform_admin ON public.local_credentials;
DROP POLICY IF EXISTS auth_sessions_owner_or_platform_admin ON public.auth_sessions;

ALTER TABLE public.positions DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.local_credentials DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_sessions DISABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.auth_sessions FROM permission_core_app;
REVOKE ALL ON public.local_credentials FROM permission_core_app;
REVOKE ALL ON public.positions FROM permission_core_app;