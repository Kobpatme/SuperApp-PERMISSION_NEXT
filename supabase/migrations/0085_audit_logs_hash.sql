-- Existing audit rows remain valid without a hash; new application writes populate it when configured.
alter table public.audit_logs add column if not exists hash text;
