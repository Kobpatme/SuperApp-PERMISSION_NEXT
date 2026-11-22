-- Optional system processor only. No login, user assignment, ownership or BYPASSRLS.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='permission_kpi_worker') then
    create role permission_kpi_worker nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
  end if;
end $$;
grant usage on schema public to permission_kpi_worker;
create table public.kpi_event_jobs (
  id uuid primary key default gen_random_uuid(),
  outbox_message_id uuid not null references public.outbox_messages(id) on delete restrict,
  activity_event_id uuid not null references public.activity_events(id) on delete restrict,
  status text not null default 'pending' constraint kpi_event_jobs_status_check check(status in ('pending','failed','completed')),
  attempt_count integer not null default 0 constraint kpi_event_jobs_attempt_count_check check(attempt_count>=0),
  available_at timestamptz not null default now(),last_error text,completed_at timestamptz,
  created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index kpi_event_jobs_pending_idx on public.kpi_event_jobs(status,available_at);
create unique index kpi_event_jobs_outbox_idx on public.kpi_event_jobs(outbox_message_id);
create unique index kpi_event_jobs_event_idx on public.kpi_event_jobs(activity_event_id);
alter table public.kpi_event_jobs enable row level security;
alter table public.kpi_event_jobs force row level security;
grant select on public.kpi_event_jobs to permission_core_runtime;
grant select,insert on public.kpi_event_jobs to permission_kpi_worker;
grant update(status,attempt_count,available_at,last_error,completed_at,updated_at) on public.kpi_event_jobs to permission_kpi_worker;
create policy kpi_jobs_core_read on public.kpi_event_jobs for select to permission_core_runtime using(true);
create policy kpi_jobs_worker_read on public.kpi_event_jobs for select to permission_kpi_worker using(true);
create policy kpi_jobs_worker_append on public.kpi_event_jobs for insert to permission_kpi_worker with check(
  status='pending' and attempt_count=0 and completed_at is null and exists(
    select 1 from public.activity_events e join public.outbox_messages o on o.payload->>'activityEventId'=e.id::text
    where e.id=kpi_event_jobs.activity_event_id and o.id=kpi_event_jobs.outbox_message_id and e.kpi_eligible and e.event_type='work.task.completed.v1' and o.topic=e.event_type));
create policy kpi_jobs_worker_update on public.kpi_event_jobs for update to permission_kpi_worker using(true) with check(true);
-- Existing PUBLIC RLS predicates are evaluated even alongside the worker policy.
grant execute on function public.current_platform_user_id(),public.has_scoped_permission(text,uuid,uuid),public.is_platform_admin() to permission_kpi_worker;
grant select on public.activity_events,public.kpi_rule_versions,public.kpi_facts,public.kpi_score_snapshots,public.outbox_messages to permission_kpi_worker;
grant insert on public.kpi_facts,public.kpi_score_snapshots,public.kpi_calculation_runs,public.audit_logs to permission_kpi_worker;
-- ON CONFLICT(trace_id) needs read access to the conflict key, not error payloads.
grant select(trace_id) on public.kpi_calculation_runs to permission_kpi_worker;
grant update(score,fact_count,calculated_at,team_id) on public.kpi_score_snapshots to permission_kpi_worker;

create policy kpi_worker_events on public.activity_events for select to permission_kpi_worker
  using(event_type='work.task.completed.v1' and kpi_eligible);
create policy kpi_worker_rules on public.kpi_rule_versions for select to permission_kpi_worker
  using(event_type='work.task.completed.v1' and status='active');
create policy kpi_worker_facts_read on public.kpi_facts for select to permission_kpi_worker using(true);
create policy kpi_worker_facts_append on public.kpi_facts for insert to permission_kpi_worker with check(
  exists(select 1 from public.activity_events e where e.id=kpi_facts.activity_event_id and e.owner_id=kpi_facts.owner_id and e.kpi_eligible and e.event_type='work.task.completed.v1')
  and exists(select 1 from public.kpi_rule_versions r where r.id=kpi_facts.rule_version_id and r.metric_id=kpi_facts.metric_id and r.calculation_version=kpi_facts.calculation_version and r.status='active'));
create policy kpi_worker_snapshot_read on public.kpi_score_snapshots for select to permission_kpi_worker using(true);
create policy kpi_worker_snapshot_append on public.kpi_score_snapshots for insert to permission_kpi_worker with check(true);
create policy kpi_worker_snapshot_update on public.kpi_score_snapshots for update to permission_kpi_worker using(true) with check(true);
create policy kpi_worker_runs_append on public.kpi_calculation_runs for insert to permission_kpi_worker with check(status='completed');
create policy kpi_worker_runs_read on public.kpi_calculation_runs for select to permission_kpi_worker using(status='completed');
create policy kpi_worker_audit_append on public.audit_logs for insert to permission_kpi_worker
  with check(actor_id is null and module_id='work' and action='kpi.event.processed' and entity_type='activity_event');
create policy kpi_worker_outbox_read on public.outbox_messages for select to permission_kpi_worker
  using(topic='work.task.completed.v1' and payload ? 'activityEventId');
