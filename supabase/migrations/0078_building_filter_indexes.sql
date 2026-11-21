CREATE INDEX IF NOT EXISTS building_condition_versions_building_version_desc_idx
  ON public.building_condition_versions (building_id, version DESC);

CREATE INDEX IF NOT EXISTS building_condition_versions_status_idx
  ON public.building_condition_versions ((conditions ->> 'status'));

CREATE INDEX IF NOT EXISTS building_condition_versions_group_idx
  ON public.building_condition_versions ((conditions ->> 'group'));

CREATE INDEX IF NOT EXISTS building_condition_versions_type_idx
  ON public.building_condition_versions ((conditions ->> 'type'));

CREATE INDEX IF NOT EXISTS building_condition_versions_install_type_idx
  ON public.building_condition_versions ((conditions ->> 'install_type'));

CREATE INDEX IF NOT EXISTS building_condition_versions_survey_type_idx
  ON public.building_condition_versions ((conditions ->> 'survey_type'));

CREATE INDEX IF NOT EXISTS building_condition_versions_area_idx
  ON public.building_condition_versions ((conditions ->> 'area'));
