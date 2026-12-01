import { getDb } from "@/db";
import { eq, and, or, isNull, lte, gt, count, sql } from "drizzle-orm";
import {
  profiles, userRoleAssignments, roles, rolePermissions, dataScopeGrants,
  userTeams, teams, buildings, tasks, guaranteeCases, notifications, auditLogs
} from "@/db/schema";

const db = getDb();
const now = new Date();

const emails = [
  "audit-admin@local.invalid",
  "audit-manager@local.invalid",
  "audit-staff@local.invalid",
  "audit-selected@local.invalid",
];

async function main() {
  console.log("PROFILES");
  const users: any[] = [];
  for (const email of emails) {
    const [u] = await db.select().from(profiles).where(eq(profiles.email, email));
    if (!u) { console.log(email, "NOT FOUND"); continue; }
    users.push(u);
    console.log(email, "| id:", u.id, "| status:", u.status);
  }

  console.log("\nGRANTS + TEAMS");
  for (const u of users) {
    const assignments = await db.select({
      assignmentId: userRoleAssignments.id,
      roleId: roles.id,
      roleCode: roles.code,
      roleName: roles.name,
      validFrom: userRoleAssignments.validFrom,
      validUntil: userRoleAssignments.validUntil,
    })
      .from(userRoleAssignments)
      .innerJoin(roles, eq(roles.id, userRoleAssignments.roleId))
      .innerJoin(profiles, eq(profiles.id, userRoleAssignments.userId))
      .where(and(
        eq(userRoleAssignments.userId, u.id),
        lte(userRoleAssignments.validFrom, now),
        or(isNull(userRoleAssignments.validUntil), gt(userRoleAssignments.validUntil, now))
      ));
    console.log(`\n-- ${u.email} assignments: ${assignments.length}`);
    for (const a of assignments) {
      const grants = await db.select({
        permission: rolePermissions.permissionCode,
        scope: dataScopeGrants.scopeType,
        selectedTeamId: dataScopeGrants.selectedTeamId,
      })
        .from(rolePermissions)
        .innerJoin(dataScopeGrants, and(
          eq(dataScopeGrants.assignmentId, a.assignmentId),
          or(isNull(dataScopeGrants.permissionCode), eq(dataScopeGrants.permissionCode, rolePermissions.permissionCode))
        ))
        .where(eq(rolePermissions.roleId, (await db.select({roleId: roles.id}).from(roles).where(eq(roles.code, a.roleCode))).at(0)!.roleId));
      console.log(`   role=${a.roleCode}(${a.roleName}) grants:`, JSON.stringify(grants.map(g => ({p: g.permission, s: g.scope, t: g.selectedTeamId}))));
    }
    const ut = await db.select({ teamId: userTeams.teamId, teamName: teams.name }).from(userTeams).innerJoin(teams, eq(teams.id, userTeams.teamId)).where(eq(userTeams.userId, u.id));
    console.log(`   teams:`, JSON.stringify(ut));
  }

  console.log("\nBUILDINGS distinct ownerTeamId");
  const dist = await db.select({ ownerTeamId: buildings.ownerTeamId, cnt: count() }).from(buildings).groupBy(buildings.ownerTeamId);
  for (const d of dist) console.log(`   team=${d.ownerTeamId} count=${d.cnt}`);
  console.log("\nBUILDINGS sample (first 10)");
  const allBuildings = await db.select({ id: buildings.id, code: buildings.code, ownerTeamId: buildings.ownerTeamId, nameTh: buildings.nameTh }).from(buildings).limit(10);
  for (const b of allBuildings) console.log(`   ${b.id} | ${b.code} | team=${b.ownerTeamId} | ${b.nameTh}`);

  console.log("\nTASKS sample (id, jobCode, title, teamId, ownerId)");
  const allTasks = await db.select({ id: tasks.id, jobCode: tasks.jobCode, title: tasks.title, teamId: tasks.teamId, ownerId: tasks.ownerId }).from(tasks).limit(30);
  for (const t of allTasks) console.log(`   ${t.id} | ${t.jobCode} | ${t.title} | team=${t.teamId} | owner=${t.ownerId}`);

  console.log("\nGUARANTEE CASES sample (id, caseNumber, teamId, ownerId, status)");
  const allGc = await db.select({ id: guaranteeCases.id, caseNumber: guaranteeCases.caseNumber, teamId: guaranteeCases.teamId, ownerId: guaranteeCases.ownerId, status: guaranteeCases.status }).from(guaranteeCases).limit(30);
  for (const g of allGc) console.log(`   ${g.id} | ${g.caseNumber} | team=${g.teamId} | owner=${g.ownerId} | ${g.status}`);



  console.log("\nNOTIFICATIONS by recipient");
  for (const u of users) {
    const n = await db.select({ id: notifications.id, title: notifications.title, recipientId: notifications.recipientId }).from(notifications).where(eq(notifications.recipientId, u.id)).limit(5);
    console.log(`   ${u.email}:`, JSON.stringify(n.map(x => ({id: x.id, title: x.title}))));
  }

  console.log("\nAUDIT_LOGS total:", (await db.select({c: count()}).from(auditLogs)).at(0)!.c);
}

main().catch((e) => { console.error("FATAL", e); process.exit(1); });
