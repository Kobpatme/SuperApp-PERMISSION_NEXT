-- 0086: protect append-only password reuse evidence with actor-scoped RLS.
-- Forward-only and re-runnable; no existing password history rows are changed.
ALTER TABLE public.password_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS password_history_insert_self ON public.password_history;
CREATE POLICY password_history_insert_self ON public.password_history
  FOR INSERT TO permission_core_runtime
  WITH CHECK (user_id = public.current_platform_user_id());

DROP POLICY IF EXISTS password_history_select_self_or_admin ON public.password_history;
CREATE POLICY password_history_select_self_or_admin ON public.password_history
  FOR SELECT TO permission_core_runtime
  USING (
    user_id = public.current_platform_user_id()
    OR public.is_platform_admin()
  );

COMMENT ON TABLE public.password_history IS
  'RLS-protected append-only history of previous password hashes. Users can insert/read their own rows; platform admins can read all rows.';
