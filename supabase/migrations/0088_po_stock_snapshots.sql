-- 0088: immutable read-only Stock snapshots sourced exclusively from workbook sheet Data.
-- Forward-only. Import writes are intentionally not granted to the application runtime.

CREATE TABLE public.stock_import_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_system text NOT NULL CHECK (source_system = 'stock-workbook'),
  entity_type text NOT NULL CHECK (entity_type = 'stock_location_balance'),
  source_filename text NOT NULL,
  source_sheet text NOT NULL CHECK (source_sheet = 'Data'),
  file_hash text NOT NULL CHECK (file_hash ~ '^[0-9a-f]{64}$'),
  business_snapshot_date date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','reconciled','failed')),
  source_row_count integer NOT NULL DEFAULT 0 CHECK (source_row_count >= 0),
  imported_row_count integer NOT NULL DEFAULT 0 CHECK (imported_row_count >= 0),
  rejected_row_count integer NOT NULL DEFAULT 0 CHECK (rejected_row_count >= 0),
  duplicate_row_count integer NOT NULL DEFAULT 0 CHECK (duplicate_row_count >= 0),
  totals_by_unit jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Legacy column name retained for compatibility. This stores an approval reference to external evidence, not an authenticated or database-verified actor.
  approved_by text NOT NULL CHECK (approved_by = btrim(approved_by) AND char_length(approved_by) BETWEEN 1 AND 200),
  started_at timestamptz,
  imported_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_import_runs_identity_key UNIQUE(file_hash, source_sheet, business_snapshot_date),
  CONSTRAINT stock_import_runs_counts_check CHECK (imported_row_count + rejected_row_count = source_row_count OR status IN ('pending','running','failed'))
);

CREATE TABLE public.stock_location_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_run_id uuid NOT NULL REFERENCES public.stock_import_runs(id) ON DELETE RESTRICT,
  source_row_number integer NOT NULL CHECK (source_row_number > 1),
  source_id text NOT NULL,
  source_checksum text NOT NULL CHECK (source_checksum ~ '^[0-9a-f]{64}$'),
  material_code text NOT NULL,
  material_description text NOT NULL,
  plant text NOT NULL,
  unrestricted_qty numeric(18,4),
  unit text NOT NULL CHECK (unit IN ('PC','M','EA','SET','BD')),
  sloc text NOT NULL,
  location_description text,
  material_group text,
  type text,
  raw_payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_location_balances_source_key UNIQUE(import_run_id, source_row_number),
  CONSTRAINT stock_location_balances_natural_key UNIQUE(import_run_id, material_code, plant, sloc, unit)
);
CREATE INDEX stock_location_balances_list_idx ON public.stock_location_balances(import_run_id, material_code, unit);
CREATE INDEX stock_location_balances_plant_idx ON public.stock_location_balances(import_run_id, plant, sloc);
CREATE INDEX stock_location_balances_group_idx ON public.stock_location_balances(import_run_id, material_group);

CREATE FUNCTION public.guard_stock_import_run() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF tg_op = 'DELETE' OR old.status = 'reconciled' THEN RAISE EXCEPTION 'Reconciled Stock snapshots are immutable' USING errcode='23514'; END IF;
  IF new.id <> old.id OR new.source_system <> old.source_system OR new.entity_type <> old.entity_type
    OR new.source_filename <> old.source_filename OR new.source_sheet <> old.source_sheet
    OR new.file_hash <> old.file_hash OR new.business_snapshot_date <> old.business_snapshot_date
    OR new.source_row_count <> old.source_row_count OR new.approved_by <> old.approved_by
    OR new.created_at <> old.created_at THEN
    RAISE EXCEPTION 'Stock snapshot identity is immutable' USING errcode='23514';
  END IF;
  RETURN new;
END $$;
CREATE FUNCTION public.guard_stock_balance() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  RAISE EXCEPTION 'Stock balance rows are immutable' USING errcode='23514';
END $$;
CREATE TRIGGER guard_stock_import_runs BEFORE UPDATE OR DELETE ON public.stock_import_runs FOR EACH ROW EXECUTE FUNCTION public.guard_stock_import_run();
CREATE TRIGGER guard_stock_location_balances BEFORE UPDATE OR DELETE ON public.stock_location_balances FOR EACH ROW EXECUTE FUNCTION public.guard_stock_balance();

ALTER TABLE public.stock_import_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_import_runs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.stock_location_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_location_balances FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.stock_import_runs, public.stock_location_balances FROM PUBLIC;
GRANT SELECT ON public.stock_import_runs, public.stock_location_balances TO permission_core_runtime;
-- Stock is global PO data with no row scope. permission_core_runtime is a trusted backend role,
-- and All public Stock service entry points must call requireStockRead before querying these tables.
-- USING (true) is intentionally limited to that role; arbitrary SQL execution or compromise of that runtime can expose all Stock rows.
CREATE POLICY stock_import_runs_service_select ON public.stock_import_runs FOR SELECT TO permission_core_runtime USING (true);
CREATE POLICY stock_location_balances_service_select ON public.stock_location_balances FOR SELECT TO permission_core_runtime USING (true);

COMMENT ON TABLE public.stock_location_balances IS 'Immutable Data-sheet Stock snapshot; Unrestricted is an imported label, not a ready-to-issue assertion.';
