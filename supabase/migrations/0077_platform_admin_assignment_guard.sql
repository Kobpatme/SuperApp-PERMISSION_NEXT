-- Forward-only defence in depth for the highest privilege in the system.
-- Application code already refuses to assign platform_admin unless the actor is an
-- active platform_admin; this trigger makes the invariant true in the database so a
-- future code path (or a direct DML connection) cannot silently promote anyone.
--
-- Acting identity comes from the same GUC the rest of Core uses: app.user_id, set
-- per transaction by trusted backend code (`select set_config('app.user_id', ...)`).
--   * actor asserted      -> must be an active platform_admin (public.is_platform_admin()).
--   * actor not asserted   -> rejected on every application connection. Every backend
--                            role that can write this table (permission_core_runtime,
--                            car_booking_access_manager, duct_rental_runtime) is the
--                            application itself and must state who is acting; leaving
--                            any of them exempt let a bug in that path bypass the guard.
--
-- The single documented bootstrap path for the very first administrator is the
-- explicit `app.bootstrap` GUC (`select set_config('app.bootstrap', '1', false)`) on an
-- operator/migration connection. Table owners are also allowed through, so the seeding
-- migration keeps working; nothing else is.
--
-- The trigger fires on every INSERT and every UPDATE, not only when role_id changes: a
-- row that keeps role_id while changing user_id or valid_until is still a write to a
-- platform_admin assignment and must be re-validated.
--
-- Idempotent, additive, and it never rewrites existing rows.

create or replace function public.guard_platform_admin_assignment()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  actor_id uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  bootstrap boolean := coalesce(nullif(current_setting('app.bootstrap', true), ''), 'off') in ('1', 'on', 'true');
  assigned_role_code text;
  table_owner name;
begin
  select r.code into assigned_role_code from public.roles r where r.id = new.role_id;
  if assigned_role_code is null then
    raise exception 'ROLE_ASSIGNMENT_UNKNOWN_ROLE' using errcode = '23503';
  end if;
  if assigned_role_code <> 'platform_admin' then
    return new;
  end if;
  if actor_id is null then
    if bootstrap then
      return new;
    end if;
    select pg_get_userbyid(c.relowner) into table_owner
      from pg_class c where c.oid = 'public.user_role_assignments'::regclass;
    if table_owner = session_user then
      return new;
    end if;
    raise exception 'PLATFORM_ADMIN_ASSIGNMENT_REQUIRES_ACTOR'
      using errcode = '42501',
            hint = 'set app.user_id to the acting platform_admin before writing user_role_assignments (app.bootstrap=1 only for the first administrator)';
  end if;
  if not public.is_platform_admin() then
    raise exception 'PLATFORM_ADMIN_ASSIGNMENT_FORBIDDEN'
      using errcode = '42501',
            hint = 'only an active platform_admin may create or change a platform_admin assignment';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_platform_admin_assignment() from public;
grant execute on function public.guard_platform_admin_assignment() to permission_core_runtime;
grant execute on function public.guard_platform_admin_assignment() to car_booking_access_manager;
grant execute on function public.guard_platform_admin_assignment() to duct_rental_runtime;

drop trigger if exists user_role_assignments_platform_admin_guard on public.user_role_assignments;
create trigger user_role_assignments_platform_admin_guard
  before insert or update on public.user_role_assignments
  for each row execute function public.guard_platform_admin_assignment();

comment on function public.guard_platform_admin_assignment() is
  'Rejects a platform_admin role assignment unless app.user_id names an active platform_admin.';

-- `roles.code` is the only thing that decides whether a role is root, so renaming an
-- existing role to the reserved code would promote every holder without a single
-- assignment being written (and therefore without the assignment trigger above firing).
-- The reverse is just as dangerous: renaming the platform_admin row away silently
-- deprives every administrator of root and the guard below would refuse to let the code
-- come back, so the transition out is blocked too.
--
-- INSERT is guarded as well: a direct insert of a row carrying the reserved code is the
-- same escalation as a rename, and firing only on UPDATE left it open. Only the system
-- role (is_system) may hold the code, which the CHECK constraint at the end makes true
-- for every write path, including ones that bypass the trigger.
create or replace function public.guard_reserved_role_code()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    if new.code = 'platform_admin' and coalesce(new.is_system, false) is false then
      raise exception 'RESERVED_ROLE_CODE'
        using errcode = '42501',
              hint = 'the platform_admin role code is reserved for the system role (is_system = true)';
    end if;
    return new;
  end if;
  if new.code = 'platform_admin' and old.code <> 'platform_admin' then
    raise exception 'RESERVED_ROLE_CODE'
      using errcode = '42501',
            hint = 'the platform_admin role code is reserved and cannot be taken by another role';
  end if;
  if old.code = 'platform_admin' and new.code <> 'platform_admin' then
    raise exception 'RESERVED_ROLE_CODE_RELEASED'
      using errcode = '42501',
            hint = 'the platform_admin role code cannot be changed; create a new role instead';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_reserved_role_code() from public;
grant execute on function public.guard_reserved_role_code() to permission_core_runtime;
grant execute on function public.guard_reserved_role_code() to car_booking_access_manager;
grant execute on function public.guard_reserved_role_code() to duct_rental_runtime;

drop trigger if exists roles_reserved_code_guard on public.roles;
create trigger roles_reserved_code_guard
  before insert or update on public.roles
  for each row execute function public.guard_reserved_role_code();

-- Defence in depth for paths the trigger cannot see (a direct DML connection without
-- the function grants). NOT VALID keeps the migration forward-only: existing rows are
-- not rewritten or re-scanned, the constraint applies to every new write.
alter table public.roles drop constraint if exists roles_reserved_code_system_check;
alter table public.roles add constraint roles_reserved_code_system_check
  check (code <> 'platform_admin' or is_system) not valid;

comment on function public.guard_reserved_role_code() is
  'Rejects taking or releasing the reserved platform_admin code, and only lets a system role hold it on insert.';
