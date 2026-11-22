-- No tax or rounding configuration is seeded. Only an explicit admin approval creates one.
create table public.pricing_policies (
  id uuid primary key default gen_random_uuid(), config jsonb not null,
  approved_by uuid not null references public.profiles(id) on delete restrict,
  approved_at timestamptz not null default now()
);
alter table public.pricing_policies enable row level security;
alter table public.pricing_policies force row level security;
grant select,insert on public.pricing_policies to permission_core_runtime;
create policy core_service_select on public.pricing_policies for select to permission_core_runtime using(true);
create policy core_service_insert on public.pricing_policies for insert to permission_core_runtime with check(true);
create trigger pricing_policies_immutable before update or delete on public.pricing_policies
  for each row execute function public.reject_immutable_change();

alter table public.price_estimates add column submitted_by uuid references public.profiles(id) on delete restrict;
alter table public.price_estimate_versions add column policy_id uuid references public.pricing_policies(id) on delete restrict;
alter table public.price_estimate_versions alter column subtotal drop not null;
alter table public.price_estimate_versions alter column tax drop not null;
alter table public.price_estimate_versions alter column total drop not null;
alter table public.price_estimate_versions add constraint price_estimate_versions_known_totals
  check(num_nonnulls(subtotal,tax,total) in (0,3));
alter table public.price_estimate_versions add constraint price_estimate_versions_policy_totals
  check(policy_id is null or num_nonnulls(subtotal,tax,total)=3);

-- The existing Core service is trusted to bind verified identity/scope. No end-user grants.
grant insert,update on public.price_estimates to permission_core_runtime;
grant insert on public.price_estimate_versions,public.price_approvals to permission_core_runtime;
create policy core_service_insert on public.price_estimates for insert to permission_core_runtime with check(true);
create policy core_service_update on public.price_estimates for update to permission_core_runtime using(true) with check(true);
create policy core_service_insert on public.price_estimate_versions for insert to permission_core_runtime with check(true);
create policy core_service_insert on public.price_approvals for insert to permission_core_runtime with check(true);

create function public.validate_quotation_submission() returns trigger language plpgsql set search_path=public as $$
begin
  if new.status in ('submitted','approved') then
    if new.submitted_by is null or not exists (
      select 1 from public.price_estimate_versions v join public.pricing_policies p on p.id=v.policy_id
      where v.estimate_id=new.id and v.version=new.current_version and v.total is not null
    ) then raise exception 'QUOTATION_APPROVED_POLICY_REQUIRED' using errcode='23514'; end if;
  end if;
  return new;
end $$;
create constraint trigger quotation_submission_policy after insert or update on public.price_estimates
  deferrable initially deferred for each row execute function public.validate_quotation_submission();
