import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { adminCapabilityCatalog } from "@/lib/admin-access-contract";

const guardMigration = readFileSync(join(process.cwd(), "supabase/migrations/0077_platform_admin_assignment_guard.sql"), "utf8").toLowerCase();
const capabilityMigration = readFileSync(join(process.cwd(), "supabase/migrations/0076_access_request_approve_capability.sql"), "utf8").toLowerCase();
const bootstrapScript = readFileSync(join(process.cwd(), "scripts/bootstrap-admin.mjs"), "utf8").toLowerCase();

describe("database invariant: platform_admin assignments", () => {
  it("guards inserts and every update with a trigger on user_role_assignments", () => {
    for (const part of [
      "create or replace function public.guard_platform_admin_assignment()",
      "current_setting('app.user_id', true)",
      "select r.code into assigned_role_code",
      "assigned_role_code <> 'platform_admin'",
      "public.is_platform_admin()",
      "drop trigger if exists user_role_assignments_platform_admin_guard",
      "raise exception",
      "errcode = '42501'",
    ]) expect(guardMigration).toContain(part);
    // Firing only on UPDATE OF role_id missed writes that keep the role and move the
    // row to another user or extend valid_until.
    expect(guardMigration).toContain("before insert or update on public.user_role_assignments");
    expect(guardMigration).not.toContain("update of role_id");
  });

  it("is idempotent, least-privileged and never rewrites existing rows", () => {
    expect(guardMigration).toContain("revoke all on function public.guard_platform_admin_assignment() from public");
    expect(guardMigration).toContain("grant execute on function public.guard_platform_admin_assignment() to permission_core_runtime");
    expect(guardMigration).not.toContain("update public.user_role_assignments");
    expect(guardMigration).not.toContain("delete from public.");
    expect(guardMigration).not.toContain("insert into public.");
    expect(guardMigration).not.toContain("current_setting('role'");
  });

  it("fails closed for every application runtime role that can write the table", () => {
    // car_booking_access_manager holds INSERT/UPDATE on user_role_assignments (0026)
    // and is_platform_admin() trusts duct_rental_runtime (0062), so exempting only
    // permission_core_runtime left two open doors.
    expect(guardMigration).not.toContain("pg_has_role(session_user, 'permission_core_runtime', 'member')");
    expect(guardMigration).toContain("platform_admin_assignment_requires_actor");
    expect(guardMigration).toContain("grant execute on function public.guard_platform_admin_assignment() to car_booking_access_manager");
    expect(guardMigration).toContain("grant execute on function public.guard_platform_admin_assignment() to duct_rental_runtime");
  });

  it("documents exactly one bootstrap path for the first administrator", () => {
    expect(guardMigration).toContain("current_setting('app.bootstrap', true)");
    expect(guardMigration).toContain("pg_get_userbyid(c.relowner)");
    expect(guardMigration.match(/app\.bootstrap/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe("database invariant: reserved role code", () => {
  it("refuses to rename another role to platform_admin", () => {
    for (const part of [
      "create or replace function public.guard_reserved_role_code()",
      "new.code = 'platform_admin'",
      "old.code <> 'platform_admin'",
      "drop trigger if exists roles_reserved_code_guard on public.roles",
      "before insert or update on public.roles",
      "errcode = '42501'",
      "revoke all on function public.guard_reserved_role_code() from public",
    ]) expect(guardMigration).toContain(part);
  });

  it("also guards the INSERT of the reserved code, which was unguarded", () => {
    expect(guardMigration).toContain("if tg_op = 'insert' then");
    expect(guardMigration).toContain("coalesce(new.is_system, false) is false");
    // Firing only on UPDATE left a direct insert of the code wide open.
    expect(guardMigration).not.toContain("before update on public.roles");
  });

  it("refuses to rename the platform_admin role away, which was irreversible", () => {
    // Renaming the system row away deprived every administrator of root and the guard
    // above then blocked the code from coming back.
    expect(guardMigration).toContain("old.code = 'platform_admin' and new.code <> 'platform_admin'");
    expect(guardMigration).toContain("reserved_role_code_released");
  });

  it("confines the reserved code to a system row with an idempotent constraint", () => {
    expect(guardMigration).toContain("alter table public.roles drop constraint if exists roles_reserved_code_system_check");
    expect(guardMigration).toContain("check (code <> 'platform_admin' or is_system)");
    // Forward-only: no row is rewritten or re-scanned by this migration.
    expect(guardMigration).not.toContain("update public.roles set");
  });
});

describe("bootstrap path: the first administrator states its identity", () => {
  it("sets the documented app.bootstrap GUC inside the transaction", () => {
    // It used to work only because the migrate login happened to own the tables.
    expect(bootstrapScript).toContain("set_config('app.bootstrap','1',true)");
    const begin = bootstrapScript.indexOf("sql.begin");
    const guc = bootstrapScript.indexOf("set_config('app.bootstrap'");
    const assignment = bootstrapScript.indexOf("insert into public.user_role_assignments");
    expect(begin).toBeGreaterThanOrEqual(0);
    expect(guc).toBeGreaterThan(begin);
    expect(assignment).toBeGreaterThan(guc);
  });
});

describe("access-request approval capability", () => {
  it("registers the capability and grants it to today's approvers only", () => {
    expect(adminCapabilityCatalog.some((item) => item.code === "core.access_request.approve")).toBe(true);
    expect(capabilityMigration).toContain("'core.access_request.approve'");
    expect(capabilityMigration).toContain("on conflict (code) do nothing");
    expect(capabilityMigration).toContain("where rp.permission_code = 'core.role.manage'");
    expect(capabilityMigration).toContain("on conflict do nothing");
    expect(capabilityMigration).not.toContain("delete from");
    expect(capabilityMigration).not.toContain("update public.role_permissions");
  });
});
