import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/access-denied";
import { getAccessContext } from "@/lib/access";
import { getWorkReadModel, type WorkActivityFilters, type WorkReadModel } from "@/lib/work-read-model";
import { MyTasksScreen, MyWorkDashboard } from "@/features/work/screens/my-work";
import { TeamCommandScreen } from "@/features/work/screens/team-command";
import { AssignmentCenterScreen } from "@/features/work/screens/assignment-center";
import { PeopleOverviewScreen } from "@/features/work/screens/people-overview";
import { JobTrackerScreen } from "@/features/work/screens/job-tracker";
import { KpiWorkspaceScreen } from "@/features/work/screens/kpi-workspace";
import { WorkReportsScreen } from "@/features/work/screens/reports";
import { WorkEmpty, WorkScreenShell, WorkUnavailable } from "@/features/work/components/work-screen-shell";
import { TruncatedText } from "@/components/ui/truncated-text";
import { isWorkView, type WorkView } from "@/lib/work-view";

function ActivityScreen({ model, filters }: { model: WorkReadModel; filters: WorkActivityFilters }) {
  if (model.source.status !== "ready") return <WorkScreenShell title="กิจกรรมงาน" description="ตรวจสอบการเปลี่ยนแปลงที่เกี่ยวข้องกับงาน" appearance="workspace"><WorkUnavailable message="ยังโหลดกิจกรรมไม่ได้" detail={model.source.message} /></WorkScreenShell>;
  return <WorkScreenShell title="กิจกรรมงาน" description="ติดตามการสร้าง มอบหมาย เปลี่ยนสถานะ และบันทึกงานในขอบเขตสิทธิ์" parent={{ label: "งานของฉัน", href: "/work" }} appearance="workspace"><form method="get" className="work-panel"><input type="hidden" name="view" value="activity"/><label>ผู้รับผิดชอบ<select name="owner" defaultValue={filters.owner ?? ""}><option value="">ทั้งหมด</option>{(model.assignmentOptions ?? []).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label><label>ตั้งแต่<input type="date" name="from" defaultValue={filters.from ?? ""}/></label><label>ถึง<input type="date" name="to" defaultValue={filters.to ?? ""}/></label><button type="submit">กรอง</button></form>{model.activities.length ? <section className="work-panel"><ol className="work-activity-list work-activity-list-expanded">{model.activities.map((event) => <li key={event.id}><span className="work-activity-dot" aria-hidden="true"/><div><strong><TruncatedText text={event.eventLabel} lines={1}/></strong><span><TruncatedText text={event.ownerName} lines={1}/> · {event.sourceHref ? <a href={event.sourceHref}>เปิดรายการต้นทาง</a> : "รายการที่อยู่ในขอบเขตสิทธิ์"}</span><time dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })}</time></div></li>)}</ol></section> : <WorkEmpty title="ยังไม่มีกิจกรรมงาน" detail="กิจกรรมที่อยู่ในขอบเขตสิทธิ์ของคุณจะแสดงที่นี่เมื่อมีการเปลี่ยนแปลง" />}</WorkScreenShell>;
}

function DueScreen({ model, userId }: { model: WorkReadModel; userId: string }) {
  const now = Date.parse(model.generatedAt);
  const tasks = model.tasks.filter((task) => task.ownerId === userId && task.dueAt && Date.parse(task.dueAt) <= now + 86_400_000 && !["completed", "cancelled"].includes(task.status));
  return <WorkScreenShell title="งานที่ควรเร่ง" description="รวมงานของฉันที่ครบกำหนดวันนี้หรือเกินกำหนด" parent={{ label: "งานของฉัน", href: "/work" }} appearance="workspace">{tasks.length ? <section className="work-panel"><WorkTaskListForDue tasks={tasks}/></section> : <WorkEmpty title="ยังไม่มีงานที่ต้องเร่ง" detail="งานที่ครบกำหนดวันนี้หรือเกินกำหนดจะแสดงที่นี่" />}</WorkScreenShell>;
}

function WorkTaskListForDue({ tasks }: { tasks: WorkReadModel["tasks"] }) {
  return <div className="work-due-list">{tasks.map((task) => <div key={task.id}><div><strong><TruncatedText text={task.title} lines={1}/></strong><span><TruncatedText text={task.jobCode || "ยังไม่มีรหัสงาน"} lines={1}/></span></div><span className="work-danger-text">{task.dueAt ? new Date(task.dueAt).toLocaleDateString("th-TH") : "ไม่กำหนด"}</span></div>)}</div>;
}

export async function WorkRoutePage({ view, recordId, ownerId, activityFilters = {} }: { view: string; recordId?: string; ownerId?: string; activityFilters?: WorkActivityFilters }) {
  if (!isWorkView(view)) notFound();
  const currentView = view as WorkView;
  const access = await getAccessContext("work");
  if (!access.allowed) return <AccessDenied moduleName="งานและ KPI" />;
  const personalView = ["mine", "mine-list", "due"].includes(currentView);
  const canCreate = Boolean(access.subject?.grants.some((grant) => grant.permission === "work.task.create"));
  const hasPermission = (permission: string) => access.permissions.includes(permission);
  if (currentView === "assign" && !hasPermission("work.task.assign")) return <AccessDenied moduleName="งานและ KPI" />;
  if (currentView === "team" && !hasPermission("work.task.manage")) return <AccessDenied moduleName="งานและ KPI" />;
  if (currentView === "people" && !hasPermission("work.task.manage") && !hasPermission("kpi.team.read")) return <AccessDenied moduleName="งานและ KPI" />;
  if (currentView === "kpi" && !hasPermission("kpi.score.read")) return <AccessDenied moduleName="งานและ KPI" />;
  if (currentView === "reports" && !hasPermission("work.report.read")) return <AccessDenied moduleName="งานและ KPI" />;
  if (currentView === "activity" && !hasPermission("activity.event.read")) return <AccessDenied moduleName="งานและ KPI" />;
  const model = currentView === "activity"
    ? await getWorkReadModel(access, {}, undefined, undefined, activityFilters)
    : await getWorkReadModel(access, personalView ? { owner: access.userId } : {}, currentView === "reports" ? "work.report.read" : undefined);
  switch (currentView) {
    case "mine": return <MyWorkDashboard model={model} subject={access.subject} userId={access.userId} detailId={recordId} canCreate={canCreate} />;
    case "mine-list": return <MyTasksScreen model={model} subject={access.subject} userId={access.userId} canCreate={canCreate} />;
    case "team": return <TeamCommandScreen model={model} subject={access.subject} />;
    case "assign": return <AssignmentCenterScreen model={model} />;
    case "people": return <PeopleOverviewScreen model={model} subject={access.subject} />;
    case "tracker": return <JobTrackerScreen model={model} subject={access.subject} ownerId={ownerId} />;
    case "kpi": return <KpiWorkspaceScreen model={model} />;
    case "reports": return <WorkReportsScreen model={model} />;
    case "activity": return <ActivityScreen model={model} filters={activityFilters} />;
    case "due": return <DueScreen model={model} userId={access.userId} />;
  }
}
