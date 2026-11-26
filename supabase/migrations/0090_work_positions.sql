-- Bind the owner-approved work positions to roles created by migration 0089.
-- Missing roles are skipped; replay preserves existing positions unchanged.
insert into public.positions(code, name, role_id, scope_type)
select 'staff', 'Staff', id, 'OWN'
from public.roles
where code = 'work_staff'
on conflict (code) do nothing;

insert into public.positions(code, name, role_id, scope_type)
select 'section', 'Section', id, 'TEAM'
from public.roles
where code = 'work_section'
on conflict (code) do nothing;

insert into public.positions(code, name, role_id, scope_type)
select 'manager', 'Manager', id, 'SELECTED_TEAMS'
from public.roles
where code = 'work_manager'
on conflict (code) do nothing;
