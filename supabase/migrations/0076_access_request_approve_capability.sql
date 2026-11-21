-- Forward-only: give access-request decisions their own capability.
-- Until now any holder of core.role.manage could decide requests, including their
-- own. Approval is now gated by core.access_request.approve so it can be granted
-- (and revoked) independently of role editing.
-- No rows are deleted or updated; the new grant is additive and idempotent.

insert into public.permissions(code, module_id, resource, action, description)
values ('core.access_request.approve', 'core', 'access_request', 'approve', 'พิจารณาคำขอสิทธิ์')
on conflict (code) do nothing;

-- Grant exactly the roles that approve today: every role holding core.role.manage.
insert into public.role_permissions(role_id, permission_code)
select distinct rp.role_id, 'core.access_request.approve'
from public.role_permissions rp
where rp.permission_code = 'core.role.manage'
on conflict do nothing;

comment on column public.permissions.action is 'Capability action segment; core.access_request.approve gates access-request decisions.';
