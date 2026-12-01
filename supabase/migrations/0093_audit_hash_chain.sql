-- Audit chain metadata. Existing rows are retained as legacy evidence; new writes are
-- serialized by the application and must populate sequence, prev_hash and hash together.
alter table public.audit_logs add column if not exists sequence integer;
alter table public.audit_logs add column if not exists prev_hash text;

create sequence if not exists public.audit_logs_sequence_seq;
do $$
begin
  if exists (select 1 from public.audit_logs where sequence is not null) then
    perform setval(
      'public.audit_logs_sequence_seq',
      (select max(sequence) from public.audit_logs where sequence is not null),
      true
    );
  else
    perform setval('public.audit_logs_sequence_seq', 1, false);
  end if;
end;
$$;

-- Existing audit rows remain legacy evidence with NULL sequence. They are append-only,
-- so this migration deliberately does not UPDATE them. New rows start the chain at 1.
create unique index if not exists audit_logs_sequence_uidx on public.audit_logs(sequence) where sequence is not null;
create index if not exists audit_logs_chain_idx on public.audit_logs(sequence, id);

comment on column public.audit_logs.sequence is 'Monotonic chain position; assigned inside the audit transaction';
comment on column public.audit_logs.prev_hash is 'HMAC of the immediately preceding audit row';
