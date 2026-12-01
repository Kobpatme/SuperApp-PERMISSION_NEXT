"use client";

import Link from "next/link";
import type { AuthorizationSubject } from "@/lib/authorization";
import type { WorkReadModel } from "@/lib/work-read-model";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { WorkEmpty, WorkMetricStrip, WorkScreenShell, WorkUnavailable } from "@/features/work/components/work-screen-shell";
import { WorkTaskDetail, WorkTaskTable } from "@/features/work/components/task-table";
import { copy } from "@/lib/copy";
import { WorkspaceIcon } from "@/components/workspace-icon";

export function OrgOverviewScreen({ model, subject, userId, detailId }: { model: WorkReadModel; subject?: AuthorizationSubject; userId: string; detailId?: string }) {
  if (model.source.status !== "ready") {
    return (
      <WorkScreenShell
        title={copy.pages.work_org_overview}
        description="ภาพรวมภาระงาน ทีม และตัวชี้วัดขององค์กร"
        appearance="workspace"
      >
        <WorkUnavailable message="ยังโหลดข้อมูลองค์กรไม่ได้" detail={model.source.message} />
      </WorkScreenShell>
    );
  }

  const allTasks = model.tasks;
  const now = Date.parse(model.generatedAt);
  const totalTasks = model.taskSummary?.total ?? allTasks.length;
  const queuedTasks = model.taskSummary?.queued ?? allTasks.filter((t) => t.status === "queued").length;
  const inProgressTasks = allTasks.filter((t) => t.status === "in_progress").length;
  const blockedTasks = model.taskSummary?.blocked ?? allTasks.filter((t) => t.status === "blocked").length;
  const overdueTasks = model.taskSummary?.overdue ?? allTasks.filter((t) => t.dueAt && Date.parse(t.dueAt) < now && !["completed", "cancelled"].includes(t.status)).length;
  const completedTasks = allTasks.filter((t) => t.status === "completed").length;

  // Team breakdown - group by team if available
  const teamMap = new Map<string, { name: string; tasks: typeof allTasks; queued: number; inProgress: number; blocked: number; overdue: number }>();
  for (const task of allTasks) {
    const teamKey = task.teamId ?? "unassigned";
    const teamName = task.teamName ?? (teamKey === "unassigned" ? "ยังไม่ได้กำหนดทีม" : teamKey);
    if (!teamMap.has(teamKey)) {
      teamMap.set(teamKey, { name: teamName, tasks: [], queued: 0, inProgress: 0, blocked: 0, overdue: 0 });
    }
    const team = teamMap.get(teamKey)!;
    team.tasks.push(task);
    if (task.status === "queued") team.queued++;
    else if (task.status === "in_progress") team.inProgress++;
    else if (task.status === "blocked") team.blocked++;
    if (task.dueAt && Date.parse(task.dueAt) < now && !["completed", "cancelled"].includes(task.status)) team.overdue++;
  }

  const teams = Array.from(teamMap.values()).sort((a, b) => b.tasks.length - a.tasks.length);
  const selectedTask = detailId ? allTasks.find((task) => task.id === detailId) : undefined;

  // Org-wide overdue tasks (top 10)
  const orgOverdue = allTasks
    .filter((t) => t.dueAt && Date.parse(t.dueAt) < now && !["completed", "cancelled"].includes(t.status))
    .slice(0, 10);

  return (
    <WorkScreenShell
      title={copy.pages.work_org_overview}
      description="ภาพรวมภาระงาน ทีม และตัวชี้วัดขององค์กร — จุดเริ่มต้นสำหรับผู้จัดการ"
      appearance="workspace"
    >
      {detailId ? (selectedTask ? <section className="work-panel work-premium-card" aria-label="รายละเอียดงาน"><div className="work-section-head"><div><h2>รายละเอียดงาน</h2><p>เปิดจากรายการงานในภาพรวมองค์กร</p></div><ButtonLink variant="ghost" href="/work">กลับภาพรวม</ButtonLink></div><WorkTaskDetail task={selectedTask} subject={subject} /></section> : <WorkEmpty title="ไม่พบงานรายการนี้" detail="งานอาจไม่อยู่ในขอบเขตสิทธิ์หรือถูกลบแล้ว" action={<ButtonLink variant="ghost" href="/work">กลับภาพรวม</ButtonLink>} />) : null}
      {!detailId && <>
      <WorkMetricStrip
        metrics={[
          { label: "งานทั้งหมด", value: totalTasks, detail: "ในขอบเขตองค์กร" },
          { label: "รอเริ่ม", value: queuedTasks, detail: "รอรับหรือเริ่มงาน", tone: "info" as const },
          { label: "กำลังดำเนินการ", value: inProgressTasks, detail: "อยู่ระหว่างทำ", tone: "success" as const },
          { label: "พักงาน/เสี่ยง", value: blockedTasks, detail: "ต้องติดตามใกล้ชิด", tone: "warning" as const },
          { label: "เกินกำหนด", value: overdueTasks, detail: "ควรเร่งดำเนินการ", tone: "danger" as const },
          { label: "เสร็จสิ้น", value: completedTasks, detail: "งานที่ปิดแล้ว", tone: "neutral" as const },
        ]}
      />

      {/* Quick navigation to sub-queues */}
      <section className="work-panel work-premium-card" aria-labelledby="quick-nav-heading">
        <div className="work-section-head">
          <div>
            <h2 id="quick-nav-heading">เข้าสู่แต่ละมุมมอง</h2>
            <p>เลือกมุมมองงานที่ต้องการจัดการ</p>
          </div>
        </div>
        <div className="work-quick-nav-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "var(--space-4)" }}>
          <Link className="work-quick-nav-card" href="/work/mine">
            <WorkspaceIcon name="check" size={28} style={{ color: "var(--color-brand)" }} />
            <h3>งานของฉัน</h3>
            <p>รายการงานส่วนตัว จัดลำดับ และอัปเดตสถานะ</p>
          </Link>
          <Link className="work-quick-nav-card" href="/work/team">
            <WorkspaceIcon name="team" size={28} style={{ color: "var(--color-brand)" }} />
            <h3>ภาพรวมทีม</h3>
            <p>ภาระงาน กำหนด และจุดเสี่ยงของทีมทั้งหมด</p>
          </Link>
          <Link className="work-quick-nav-card" href="/work/reports">
            <WorkspaceIcon name="info" size={28} style={{ color: "var(--color-brand)" }} />
            <h3>รายงานงาน</h3>
            <p>สรุปผลการทำงาน SLA และตัวชี้วัดทีม</p>
          </Link>
          <Link className="work-quick-nav-card" href="/work/kpi">
            <WorkspaceIcon name="check" size={28} style={{ color: "var(--color-brand)" }} />
            <h3>KPI ของฉัน</h3>
            <p>ผลการทำงานและคะแนน KPI ตามเกณฑ์</p>
          </Link>
          <Link className="work-quick-nav-card" href="/work/assign">
            <WorkspaceIcon name="filter" size={28} style={{ color: "var(--color-brand)" }} />
            <h3>มอบหมายงาน</h3>
            <p>สร้างและมอบหมายงานให้สมาชิกทีม</p>
          </Link>
          <Link className="work-quick-nav-card" href="/work/tracker">
            <WorkspaceIcon name="search" size={28} style={{ color: "var(--color-brand)" }} />
            <h3>ติดตามงาน (Job Tracker)</h3>
            <p>ค้นหาและติดตามงานตามรหัสโครงการ</p>
          </Link>
          <Link className="work-quick-nav-card" href="/work/people">
            <WorkspaceIcon name="team" size={28} style={{ color: "var(--color-brand)" }} />
            <h3>บุคลากร</h3>
            <p>ภาพรวมภาระงานต่อคนในทีม</p>
          </Link>
        </div>
      </section>

      {/* Team breakdown */}
      {teams.length > 0 && (
        <section className="work-panel work-premium-card" aria-labelledby="teams-heading">
          <div className="work-section-head">
            <div>
              <h2 id="teams-heading">ทีมในองค์กร</h2>
              <p>{teams.length} ทีม · ใช้ลิงก์เพื่อดูรายละเอียดภาระงานแต่ละทีม</p>
            </div>
          </div>
          <div className="work-team-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "var(--space-4)" }}>
            {teams.map((team) => (
              <Link key={team.name} href="/work/team" className="work-team-card" style={{ display: "block", textDecoration: "none", color: "inherit" }}>
                <div style={{ fontWeight: 700, fontSize: "var(--text-body-strong)", marginBottom: "var(--space-2)" }}>{team.name}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-3)", fontSize: "var(--text-body)", color: "var(--color-text-muted)" }}>
                  <span><strong>{team.tasks.length}</strong> งาน</span>
                  <span style={{ color: "var(--color-info)" }}><strong>{team.queued}</strong> รอเริ่ม</span>
                  <span style={{ color: "var(--color-success)" }}><strong>{team.inProgress}</strong> กำลังทำ</span>
                  {team.blocked > 0 && <span style={{ color: "var(--color-warning)" }}><strong>{team.blocked}</strong> พักงาน</span>}
                  {team.overdue > 0 && <span style={{ color: "var(--color-danger)" }}><strong>{team.overdue}</strong> เกินกำหนด</span>}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Recent overdue/high-priority tasks across org */}
      {orgOverdue.length > 0 && (
        <section className="work-panel work-premium-card" aria-labelledby="overdue-heading">
          <div className="work-section-head">
            <div>
              <h2 id="overdue-heading">งานที่เกินกำหนด (ทั่วองค์กร)</h2>
              <p>รายการ 10 อันดับแรกที่ต้องให้ความสนใจด่วน</p>
            </div>
            <ButtonLink variant="ghost" href="/work/team?sort=due">ดูทั้งหมด</ButtonLink>
          </div>
          <WorkTaskTable tasks={orgOverdue} subject={subject} showNotes appearance="workspace" />
        </section>
      )}

      {orgOverdue.length === 0 && teams.length === 0 && (
        <WorkEmpty title="ยังไม่มีงานในองค์กร" detail="เมื่อมีงานที่อยู่ในขอบเขตองค์กร ภาพรวมและตัวชี้วัดจะแสดงที่นี่" />
      )}
      </>}
    </WorkScreenShell>
  );
}