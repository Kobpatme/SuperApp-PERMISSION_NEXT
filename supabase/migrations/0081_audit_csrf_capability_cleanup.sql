-- 0081: audit integrity, canonical Site Facility grants, and legacy ACL cleanup.
-- Forward-only and intentionally unapplied by this change.

-- Logout retains the session tombstone instead of deleting security evidence.
ALTER TABLE public.auth_sessions DROP CONSTRAINT IF EXISTS auth_sessions_revocation_check;
ALTER TABLE public.auth_sessions ADD CONSTRAINT auth_sessions_revocation_check CHECK (
  (revoked_at IS NULL AND revoked_reason IS NULL)
  OR (revoked_at IS NOT NULL AND revoked_reason IN ('superseded', 'admin_revoked', 'password_changed', 'signed_out'))
);

-- MOD2 owns site capabilities. Copy only the four historical site-only aliases;
-- MOD1 report/dataset grants remain isolated and are not promoted to MOD2.
WITH site_facility_capability_aliases(legacy_code, canonical_code) AS (
  VALUES
    ('permission_out.site.read', 'site_facility.site.read'),
    ('permission_out.site.update', 'site_facility.site.update'),
    ('permission_out.comment.create', 'site_facility.comment.create'),
    ('permission_out.opex.read', 'site_facility.opex.read')
)
INSERT INTO public.role_permissions(role_id, permission_code)
SELECT rp.role_id, aliases.canonical_code
FROM public.role_permissions rp
JOIN site_facility_capability_aliases aliases ON aliases.legacy_code = rp.permission_code
ON CONFLICT DO NOTHING;

UPDATE public.permissions
SET description = 'DEPRECATED alias; use the corresponding site_facility.* capability. Grant copied by migration 0081.'
WHERE code IN ('permission_out.site.read', 'permission_out.site.update', 'permission_out.comment.create', 'permission_out.opex.read');

-- Preserve permission-specific data scopes as well as the role-level grant.
WITH site_facility_capability_aliases(legacy_code, canonical_code) AS (
  VALUES
    ('permission_out.site.read', 'site_facility.site.read'),
    ('permission_out.site.update', 'site_facility.site.update'),
    ('permission_out.comment.create', 'site_facility.comment.create'),
    ('permission_out.opex.read', 'site_facility.opex.read')
)
INSERT INTO public.data_scope_grants(assignment_id, permission_code, scope_type, selected_team_id)
SELECT grant_row.assignment_id, aliases.canonical_code, grant_row.scope_type, grant_row.selected_team_id
FROM public.data_scope_grants grant_row
JOIN site_facility_capability_aliases aliases ON aliases.legacy_code = grant_row.permission_code
WHERE NOT EXISTS (
  SELECT 1 FROM public.data_scope_grants existing
  WHERE existing.assignment_id = grant_row.assignment_id
    AND existing.permission_code = aliases.canonical_code
    AND existing.scope_type = grant_row.scope_type
    AND existing.selected_team_id IS NOT DISTINCT FROM grant_row.selected_team_id
);

-- Runtime authorization is canonical after the compatibility copy.
CREATE OR REPLACE FUNCTION public.pout_access(permission text, owner_id uuid DEFAULT NULL, team_id uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT CASE
    WHEN permission LIKE 'site_facility.%' THEN public.pout_domain_access('site-facility', substr(permission, 15), owner_id, team_id)
    WHEN permission IN ('permission_out.site.read', 'permission_out.site.update', 'permission_out.comment.create', 'permission_out.opex.read') THEN false
    WHEN permission LIKE 'permission_out.%' THEN public.pout_domain_access('permission-out', substr(permission, 16), owner_id, team_id)
    ELSE false
  END
$$;

DROP POLICY pout_edits_read ON public.pout_site_edits;
CREATE POLICY pout_edits_read ON public.pout_site_edits FOR SELECT TO permission_core_runtime USING (
  EXISTS (SELECT 1 FROM public.pout_datasets d WHERE d.id=dataset_id AND public.pout_access('site_facility.site.read', d.owner_id, d.team_id))
);
DROP POLICY pout_edits_write ON public.pout_site_edits;
CREATE POLICY pout_edits_write ON public.pout_site_edits FOR ALL TO permission_core_runtime USING (
  EXISTS (SELECT 1 FROM public.pout_datasets d WHERE d.id=dataset_id AND public.pout_access('site_facility.site.update', d.owner_id, d.team_id))
) WITH CHECK (
  changed_by=public.current_platform_user_id()
  AND EXISTS (SELECT 1 FROM public.pout_datasets d WHERE d.id=dataset_id AND public.pout_access('site_facility.site.update', d.owner_id, d.team_id))
);

DROP POLICY pout_finance_read ON public.pout_site_finance_edits;
CREATE POLICY pout_finance_read ON public.pout_site_finance_edits FOR SELECT TO permission_core_runtime USING (public.pout_access('site_facility.opex.read'));
DROP POLICY pout_finance_insert ON public.pout_site_finance_edits;
CREATE POLICY pout_finance_insert ON public.pout_site_finance_edits FOR INSERT TO permission_core_runtime WITH CHECK (
  changed_by=public.current_platform_user_id() AND public.pout_access('site_facility.opex.read')
  AND EXISTS (SELECT 1 FROM public.pout_datasets d WHERE d.id=dataset_id AND public.pout_access('site_facility.site.update', d.owner_id, d.team_id))
);
DROP POLICY pout_finance_update ON public.pout_site_finance_edits;
CREATE POLICY pout_finance_update ON public.pout_site_finance_edits FOR UPDATE TO permission_core_runtime USING (public.pout_access('site_facility.opex.read')) WITH CHECK (
  changed_by=public.current_platform_user_id() AND public.pout_access('site_facility.opex.read')
  AND EXISTS (SELECT 1 FROM public.pout_datasets d WHERE d.id=dataset_id AND public.pout_access('site_facility.site.update', d.owner_id, d.team_id))
);

DROP POLICY pout_comments_read ON public.pout_comments;
CREATE POLICY pout_comments_read ON public.pout_comments FOR SELECT TO permission_core_runtime USING (
  EXISTS (SELECT 1 FROM public.pout_datasets d WHERE d.id=dataset_id AND public.pout_access('site_facility.site.read', d.owner_id, d.team_id))
);
DROP POLICY pout_comments_insert ON public.pout_comments;
CREATE POLICY pout_comments_insert ON public.pout_comments FOR INSERT TO permission_core_runtime WITH CHECK (
  actor_id=public.current_platform_user_id()
  AND EXISTS (SELECT 1 FROM public.pout_datasets d WHERE d.id=dataset_id AND public.pout_access('site_facility.comment.create', d.owner_id, d.team_id))
);

-- Deprecated legacy table: retain data/schema for a later removal step, but the
-- application runtime no longer reads it and must not retain direct privileges.
COMMENT ON TABLE public.user_roles IS 'DEPRECATED: legacy pre-normalized RBAC assignments; retained for migration history only. Runtime access revoked in 0081.';
REVOKE ALL PRIVILEGES ON TABLE public.user_roles FROM permission_core_runtime;
