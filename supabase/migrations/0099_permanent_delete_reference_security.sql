-- Keep position DELETE contained by server-side authorization in the application.
-- positions has no RLS today; enabling it would alter worker/other-role behavior without
-- a complete role-by-role policy inventory. This decision preserves current containment.
REVOKE DELETE ON TABLE public.profiles, public.teams, public.positions FROM PUBLIC;

-- Attribution counts must ignore caller RLS and SELECT grants. Keep this allowlist in sync
-- with src/lib/deletion-reference-guard.ts; missing columns fail migration/test rather than
-- being silently ignored.
CREATE OR REPLACE FUNCTION public.permanent_delete_attribution_references(p_parent text, p_id uuid)
RETURNS TABLE(table_name text, column_name text, ref_count bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  ref record;
BEGIN
  IF p_parent = 'profiles' THEN
    FOR ref IN SELECT * FROM (VALUES
      ('attachments','uploaded_by'), ('buildings','location_verified_by'),
      ('building_condition_versions','created_by'), ('building_source_mappings','verified_by'),
      ('access_requests','decided_by'), ('guarantee_work_items','tl_assignee_id'),
      ('user_role_assignments','created_by')
    ) AS refs(table_name,column_name)
    LOOP
      EXECUTE format('SELECT count(*) FROM public.%I WHERE %I = $1', ref.table_name, ref.column_name) INTO ref_count USING p_id;
      table_name := ref.table_name; column_name := ref.column_name; RETURN NEXT;
    END LOOP;
  ELSIF p_parent = 'teams' THEN
    FOR ref IN SELECT * FROM (VALUES
      ('user_teams','team_id'), ('user_role_assignments','team_id'),
      ('data_scope_grants','selected_team_id'), ('position_selected_teams','team_id'),
      ('buildings','owner_team_id'), ('activity_events','team_id'), ('kpi_targets','team_id'),
      ('tasks','team_id'), ('kpi_facts','team_id'), ('price_estimates','team_id'),
      ('guarantee_cases','team_id'), ('guarantee_work_items','team_id'),
      ('system_link_teams','team_id'), ('kpi_score_snapshots','team_id'),
      ('manual_work_entries','team_id'), ('projects','owner_team_id')
    ) AS refs(table_name,column_name)
    LOOP
      EXECUTE format('SELECT count(*) FROM public.%I WHERE %I = $1', ref.table_name, ref.column_name) INTO ref_count USING p_id;
      table_name := ref.table_name; column_name := ref.column_name; RETURN NEXT;
    END LOOP;
  ELSIF p_parent = 'positions' THEN
    table_name := 'profiles'; column_name := 'position_id';
    SELECT count(*) INTO ref_count FROM public.profiles WHERE position_id = p_id;
    RETURN NEXT;
  ELSE
    RAISE EXCEPTION 'Unsupported permanent-delete parent: %', p_parent USING ERRCODE = '22023';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.permanent_delete_attribution_references(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.permanent_delete_attribution_references(text, uuid) TO permission_core_app;

-- Existing 0097 policy targets permission_core_runtime, while the application login is
-- permission_core_app. The live integration gate proves effective policy access separately.
-- No policy is broadened here until disposable DB membership evidence confirms necessity.
