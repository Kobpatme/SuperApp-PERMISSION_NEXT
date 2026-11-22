-- Keep the oldest intent for request IDs duplicated before this constraint.
with duplicate_rows as (
  select id, row_number() over (partition by request_id order by created_at, id) as position
  from public.pending_audit_logs
)
delete from public.pending_audit_logs
where id in (select id from duplicate_rows where position > 1);

-- Remove the partial index name used by pre-release versions of this migration.
drop index if exists public.pending_audit_logs_open_request_idx;

create unique index if not exists pending_audit_logs_request_id_uidx
  on public.pending_audit_logs(request_id);

-- Cleanup interval: every 24 hours, delete resolved rows older than 30 days.
-- The cleanup job should use pending_audit_logs_cleanup_idx, for example:
-- delete from public.pending_audit_logs
-- where resolved_at is not null and created_at < now() - interval '30 days';
create index if not exists pending_audit_logs_cleanup_idx
  on public.pending_audit_logs(resolved_at, created_at)
  where resolved_at is not null;
