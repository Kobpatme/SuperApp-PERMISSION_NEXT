-- Guarantee CSV imports use the shared durable lineage tables with full
-- reconciliation counters. This migration is intentionally not applied by this task.
alter table public.source_import_runs
  add column if not exists updated_count integer not null default 0,
  add column if not exists skipped_count integer not null default 0,
  add column if not exists rejected_count integer not null default 0,
  add column if not exists duplicate_count integer not null default 0,
  add column if not exists source_total numeric(18,2) not null default 0,
  add column if not exists target_total numeric(18,2) not null default 0;

alter table public.source_import_rows drop constraint if exists source_import_rows_status_check;
alter table public.source_import_rows add constraint source_import_rows_status_check
  check(status in ('pending','imported','updated','skipped','duplicate','rejected','anomaly','failed'));
alter table public.source_import_rows drop constraint if exists source_import_rows_imported_target_check;
alter table public.source_import_rows drop constraint if exists source_import_rows_check;
alter table public.source_import_rows drop constraint if exists source_import_rows_check1;
alter table public.source_import_rows add constraint source_import_rows_target_check
  check((status in ('imported','updated','skipped','duplicate')) = (target_entity_id is not null));
