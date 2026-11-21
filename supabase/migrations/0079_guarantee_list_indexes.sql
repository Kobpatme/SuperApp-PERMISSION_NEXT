-- Guarantee list predicates and stable page ordering. Forward-only; do not apply automatically.
create index if not exists guarantee_work_items_owner_updated_idx
  on public.guarantee_work_items (owner_id, updated_at desc, id desc);
create index if not exists guarantee_work_items_data_owner_idx
  on public.guarantee_work_items ((btrim(data->>'owner')));
create index if not exists guarantee_work_items_effective_area_idx
  on public.guarantee_work_items ((coalesce(nullif(btrim(area), ''), btrim(data->>'area'))));
create index if not exists guarantee_work_items_status_updated_idx
  on public.guarantee_work_items (status, updated_at desc, id desc);
create index if not exists guarantee_work_items_date_req_year_idx
  on public.guarantee_work_items ((left(btrim(data->>'dateReq'), 4)));
create index if not exists guarantee_work_items_no_idx
  on public.guarantee_work_items ((btrim(data->>'no')), id desc);
