-- Explicit canonical links only. Existing free-text places are not matched/backfilled.
alter table public.guarantee_work_items
  add column building_id uuid references public.buildings(id) on delete restrict;
create index guarantee_work_items_building_idx
  on public.guarantee_work_items(building_id, updated_at);
