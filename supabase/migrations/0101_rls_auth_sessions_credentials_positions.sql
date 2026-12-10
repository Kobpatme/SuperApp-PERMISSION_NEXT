-- 0101: RLS for auth_sessions, local_credentials, positions + SECURITY DEFINER
-- authenticate_session() so login/session validation works before app.user_id is known.
--
-- Threat model (regression from the first attempt): the old migration enabled RLS
-- with policy `user_id = current_platform_user_id()` but getCurrentUser() never set
-- GUC app.user_id before reading the session, so current_platform_user_id() = NULL,
-- the policy matched zero rows, and login/session validation broke for everyone.
--
-- Fix: authenticate_session() runs SECURITY DEFINER (migration owner = table owner,
-- therefore RLS-bypassing), joins auth_sessions + profiles + local_credentials,
-- validates expires_at, revoked_at and the idle window (last_seen_at), and returns
-- only the columns the app needs. The app still sets app.user_id inside every write
-- transaction so owner policies pass for direct table access.
--
-- Security notes:
--   * authenticate_session() deliberately does NOT return password_hash. Session
--     validation does not need the credential; materializing it on every validation
--     would widen blast radius if a row is ever logged or serialized.
--   * The idle window is hardcoded to 30 minutes here because a migration cannot
--     read process.env. It mirrors getIdleDurationMs()'s default
--     (AUTH_IDLE_TIMEOUT_MINUTES, 30 minutes). If an operator changes that env var
--     without re-applying this migration, the DB-level idle cutoff stays at 30 min.
--   * SECURITY DEFINER functions bypass RLS because their owner owns the tables.
--     The role applying this migration must own public.auth_sessions,
--     public.local_credentials and public.positions (true when one applier runs the
--     full migration sequence, e.g. superapp_migrate in production / postgres in
--     disposable test databases). Do NOT re-apply as a role that does not own them.
--
-- RLS policies:
--   auth_sessions / local_credentials: owner-or-platform-admin for direct access.
--   positions: service-role all-rows (app-enforced RBAC via requireAdmin + scope
--     containment), plus owner-or-platform-admin SELECT derived through profiles.
--   No `using(true)` for PUBLIC; the SECURITY DEFINER path needs no policy bypass.
--
-- ROLLBACK (reverse, run in this order): see the commented DOWN section at the end.

-- Guard: required roles exist and are safe (idempotent, re-runnable).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'permission_core_app'
      AND rolcanlogin AND NOT rolsuper AND NOT rolcreatedb
      AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls
  ) THEN
    RAISE EXCEPTION 'Required login role permission_core_app is missing or has unsafe attributes';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 1. SECURITY DEFINER entry points (definition and grant in the SAME migration)
-- ---------------------------------------------------------------------------

-- Look up a session by token hash before the caller identity is known.
-- Returns one valid session row; expired / revoked / idle / inactive rows match nothing.
CREATE OR REPLACE FUNCTION public.authenticate_session(p_token_hash text)
RETURNS TABLE (
  session_id uuid, user_id uuid, email text, display_name text,
  must_change_password boolean,
  expires_at timestamptz, last_seen_at timestamptz, revoked_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_idle_window timestamptz;
BEGIN
  IF p_token_hash IS NULL OR length(p_token_hash) < 40 THEN
    RETURN;
  END IF;
  -- Mirrors getIdleDurationMs() default: AUTH_IDLE_TIMEOUT_MINUTES, 30 minutes.
  v_idle_window := now() - interval '30 minutes';
  RETURN QUERY
  SELECT s.id, p.id, p.email, p.display_name, c.must_change_password,
       s.expires_at, s.last_seen_at, s.revoked_at
    FROM public.auth_sessions s
    JOIN public.profiles p ON p.id = s.user_id
    JOIN public.local_credentials c ON c.user_id = p.id
   WHERE s.token_hash = p_token_hash
     AND s.revoked_at IS NULL
     AND s.expires_at > now()
     AND s.last_seen_at > v_idle_window
     AND p.status = 'active';
END;
$$;

REVOKE ALL ON FUNCTION public.authenticate_session(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.authenticate_session(text) TO permission_core_app;

-- Look up login credentials by email before the caller identity is known.
CREATE OR REPLACE FUNCTION public.auth_credential_by_email(p_email text)
RETURNS TABLE (
  user_id uuid, password_hash text, status text, must_change_password boolean,
  failed_attempts integer, locked_until timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF p_email IS NULL OR length(p_email) = 0 THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT p.id, c.password_hash, p.status, c.must_change_password,
         c.failed_attempts, c.locked_until
    FROM public.profiles p
    JOIN public.local_credentials c ON c.user_id = p.id
   WHERE lower(p.email) = lower(p_email);
END;
$$;

REVOKE ALL ON FUNCTION public.auth_credential_by_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_credential_by_email(text) TO permission_core_app;

-- Failure reason shown after a failed login: 'superseded' when a superseded token
-- still exists and has not absolutely expired, otherwise 'expired' (handled by app).
CREATE OR REPLACE FUNCTION public.session_failure_reason(p_token_hash text)
RETURNS TABLE (reason text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF p_token_hash IS NULL OR length(p_token_hash) < 40 THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT s.revoked_reason
    FROM public.auth_sessions s
   WHERE s.token_hash = p_token_hash
     AND s.revoked_reason = 'superseded'
     AND s.expires_at > now()
   LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.session_failure_reason(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.session_failure_reason(text) TO permission_core_app;

-- Policies below call these predicates; the app role needs EXECUTE on them.
GRANT EXECUTE ON FUNCTION public.current_platform_user_id() TO permission_core_app;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO permission_core_app;

-- ---------------------------------------------------------------------------
-- 2. Row-level security (enable idempotently)
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relname = 'auth_sessions') THEN
    ALTER TABLE public.auth_sessions ENABLE ROW LEVEL SECURITY;
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relname = 'local_credentials') THEN
    ALTER TABLE public.local_credentials ENABLE ROW LEVEL SECURITY;
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relname = 'positions') THEN
    ALTER TABLE public.positions ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

-- Revoke blanket public access; permission_core_app is the only direct caller.
REVOKE ALL ON public.auth_sessions FROM PUBLIC;
REVOKE ALL ON public.local_credentials FROM PUBLIC;
REVOKE ALL ON public.positions FROM PUBLIC;

-- auth_sessions: owner-or-platform-admin for all ops.
DROP POLICY IF EXISTS auth_sessions_owner_or_platform_admin ON public.auth_sessions;
CREATE POLICY auth_sessions_owner_or_platform_admin ON public.auth_sessions
  FOR ALL TO permission_core_app
  USING (user_id = public.current_platform_user_id() OR public.is_platform_admin())
  WITH CHECK (user_id = public.current_platform_user_id() OR public.is_platform_admin());

-- local_credentials: owner-or-platform-admin for read/update/delete (one statement
-- per command: PostgreSQL does not allow multiple commands in one CREATE POLICY FOR clause).
-- INSERT is intentionally permissive for the service role: new-user creation is
-- authorised server-side (requireAdmin core.user.manage + passwordReset guards);
-- the row carries user_id of the created account, not the actor.
DROP POLICY IF EXISTS local_credentials_owner_or_platform_admin ON public.local_credentials;
DROP POLICY IF EXISTS local_credentials_owner_or_platform_admin_select ON public.local_credentials;
DROP POLICY IF EXISTS local_credentials_owner_or_platform_admin_update ON public.local_credentials;
DROP POLICY IF EXISTS local_credentials_owner_or_platform_admin_delete ON public.local_credentials;
CREATE POLICY local_credentials_owner_or_platform_admin_select ON public.local_credentials
  FOR SELECT TO permission_core_app
  USING (user_id = public.current_platform_user_id() OR public.is_platform_admin());
CREATE POLICY local_credentials_owner_or_platform_admin_update ON public.local_credentials
  FOR UPDATE TO permission_core_app
  USING (user_id = public.current_platform_user_id() OR public.is_platform_admin())
  WITH CHECK (user_id = public.current_platform_user_id() OR public.is_platform_admin());
CREATE POLICY local_credentials_owner_or_platform_admin_delete ON public.local_credentials
  FOR DELETE TO permission_core_app
  USING (user_id = public.current_platform_user_id() OR public.is_platform_admin());

DROP POLICY IF EXISTS local_credentials_insert_service ON public.local_credentials;
CREATE POLICY local_credentials_insert_service ON public.local_credentials
  FOR INSERT TO permission_core_app
  WITH CHECK (true);

-- positions: no owner column on the row itself; ownership is derived through
-- profiles.position_id = positions.id. Position rows are written only by the trusted
-- application service (requireAdmin('core.position.manage') plus server-enforced
-- scope containment), so RLS using(true) adds no row-level control for end users --
-- all end-user authorisation is server-enforced. using(true) is kept for the four
-- ops but ONLY for permission_core_app (the trusted service role); it is not PUBLIC.
DROP POLICY IF EXISTS positions_service_all ON public.positions;
CREATE POLICY positions_service_all ON public.positions
  FOR ALL TO permission_core_app
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS positions_owner_or_platform_admin_select ON public.positions;
CREATE POLICY positions_owner_or_platform_admin_select ON public.positions
  FOR SELECT TO permission_core_app
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.position_id = public.positions.id
        AND p.id = public.current_platform_user_id()
    )
    OR public.is_platform_admin()
  );

-- ---------------------------------------------------------------------------
-- 3. Least-privilege grants on the RLS-protected tables
-- ---------------------------------------------------------------------------

GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_sessions TO permission_core_app;
GRANT SELECT, INSERT, UPDATE ON public.local_credentials TO permission_core_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.positions TO permission_core_app;

COMMENT ON FUNCTION public.authenticate_session(text) IS
  'Validates a session token hash before app.user_id is known. SECURITY DEFINER so login/session validation works under RLS. Does not return password_hash.';
COMMENT ON FUNCTION public.auth_credential_by_email(text) IS
  'Looks up login credentials by email before app.user_id is known. SECURITY DEFINER.';
COMMENT ON Function public.session_failure_reason(text) IS
  'Returns revoked_reason for a superseded-but-not-expired token, else NULL.';
COMMENT ON TABLE public.positions IS
  'RLS: service-role all-rows for permission_core_app (app-enforced RBAC), plus owner-or-platform-admin SELECT derived through profiles.';

-- ---------------------------------------------------------------------------
-- ROLLBACK (DOWN): reverse every change above, in reverse order.
-- ---------------------------------------------------------------------------
/*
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
*/