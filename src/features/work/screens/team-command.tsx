import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import type { AuthorizationSubject } from "@/lib/authorization";
import type { WorkReadModel } from "@/lib/work-read-model";
import { WorkEmpty, WorkMetricStrip, WorkScreenShell, WorkUnavailable } from "@/features/work/components/work-screen-shell";
import { WorkTaskTable } from "@/features/work/components/task-table";
import { copy } from "@/lib/copy";

export function TeamCommandScreen({ model, subject, filters }: { model: WorkReadModel; subject?: AuthorizationSubject; filters?: ReactNode }) {
  const appearance = "workspace";
  if (model.source.status !== "ready") return <WorkScreenShell title={copy.pages.work_team} description="ติดตามภาระงานและความเสี่ยงของทีม" appearance={appearance}><WorkUnavailable message="ยังโหลดข้อมูลทีมไม่ได้" detail={model.source.message} /></WorkScreenShell>;
  const teamTasks = model.tasks;
  const now = Date.parse(model.generatedAt);
  return <WorkScreenShell title={copy.pages.work_team} description="ดูภาระงาน กำหนด และจุดที่ต้องช่วยแก้ของทีม" action={<ButtonLink variant="primary" href="/work/assign">มอบหมายงาน</ButtonLink>} appearance={appearance}>
    {filters ? <section className="work-rollout-filter-panel">{filters}</section> : null}
    <WorkMetricStrip metrics={[{ label: "งานทีม", value: model.taskSummary?.total ?? teamTasks.length, detail: "รายการในทีมที่เข้าถึงได้" }, { label: "รอเริ่ม", value: model.taskSummary?.queued ?? teamTasks.filter((task) => task.status === "queued").length, detail: "รอรับงาน", tone: "info" }, { label: "พักงาน", value: model.taskSummary?.blocked ?? teamTasks.filter((task) => task.status === "blocked").length, detail: "ต้องติดตาม", tone: "warning" }, { label: "เกินกำหนด", value: model.taskSummary?.overdue ?? teamTasks.filter((task) => task.dueAt && Date.parse(task.dueAt) < now && !["completed", "cancelled"].includes(task.status)).length, detail: "ควรเร่งดำเนินการ", tone: "danger" }]} />
    {teamTasks.length ? <section className="work-panel work-premium-card"><div className="work-section-head"><div><h2>งานที่ทีมต้องติดตาม</h2><p>ใช้ตัวกรอง People และ Job Tracker เพื่อเจาะรายละเอียด</p></div><div className="work-inline-links"><ButtonLink variant="ghost" href="/work/people">ดูบุคลากร</ButtonLink><ButtonLink variant="ghost" href="/work/tracker">ดู Job Tracker</ButtonLink></div></div><WorkTaskTable tasks={teamTasks} subject={subject} showNotes appearance="workspace"/></section> : <WorkEmpty title="ยังไม่มีงานในทีมที่เข้าถึงได้" detail="เมื่อมีงานที่อยู่ในขอบเขตทีม รายการและภาระงานจะแสดงที่นี่" />}
  </WorkScreenShell>;
}

