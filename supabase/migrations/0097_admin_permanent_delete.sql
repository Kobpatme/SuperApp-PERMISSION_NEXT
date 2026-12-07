-- Allow the trusted Core service role to execute guarded hard deletes.
-- Application capabilities, containment and typed confirmation remain authoritative.
GRANT DELETE ON TABLE public.profiles, public.teams, public.positions TO permission_core_app;

CREATE POLICY core_service_delete ON public.profiles
  FOR DELETE TO permission_core_runtime USING (true);

CREATE POLICY core_service_delete ON public.teams
  FOR DELETE TO permission_core_runtime USING (true);
