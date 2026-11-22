"use client";

import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { AuthorizationSubject } from "@/lib/authorization";
import type { WorkReadModel } from "@/lib/work-read-model";
import { PageHeader } from "@/components/ui/page-header";
import { WorkspaceIcon } from "@/components/workspace-icon";
import { WorkEmpty, WorkUnavailable } from "@/features/work/components/work-screen-shell";
import { WorkTaskTable } from "@/features/work/components/task-table";
import { SavedViews } from "@/components/ui/saved-views";
import { sortWorkItems, type WorkListSort } from "@/features/work/components/work-list-presentation";
import { copy } from "@/lib/copy";
import styles from "./work-list.module.css";
import composition from "./work-composition.module.css";

const MINE_PAGE_SIZE = 50;
const SAVED_VIEW_STORAGE_KEY = "permission-next:views:work-mine:live";

type MineSavedSettings = { q: string; status: string; year: string; month: string; team: string; source: string; sort: WorkListSort };

const isMineSavedSettings = (value: unknown): value is MineSavedSettings =>
  Boolean(value && typeof value === "object" && ["q", "status", "year", "month", "team", "source", "sort"].every((key) => typeof (value as Record<string, unknown>)[key] === "string"));

const VALID_SORTS: WorkListSort[] = ["recent", "due", "title"];

type Props = {
  model: WorkReadModel;
  subject?: AuthorizationSubject;
  userId: string;
  canCreate?: boolean;
  filters?: ReactNode;
  /** Opt in: default-denied. The parent route passes this explicitly. */
  savedViewsEnabled?: boolean;
  /** Opt in: default-denied bulk actions. The parent route passes this explicitly. */
  bulkCapabilities?: { copy: boolean };
};

/** Actual /work/mine presentation. Query, permissions and task mutations stay with their existing owners. */
export function MyTasksWorkspace({ model, subject, userId, canCreate, filters, savedViewsEnabled = false, bulkCapabilities = { copy: false } }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const number = (value: number) => value.toLocaleString("th-TH");
  const total = Number(model.total ?? 0);
  const pageSize = Math.max(1, Number(model.pageSize ?? MINE_PAGE_SIZE));
  const page = Math.max(1, Number(model.page ?? 1));
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(pages, page);
  const start = total ? (currentPage - 1) * pageSize + 1 : 0;
  const end = Math.min(start + pageSize - 1, total);

  const sort = VALID_SORTS.includes(searchParams.get("sort") as WorkListSort) ? (searchParams.get("sort") as WorkListSort) : "recent";

  const applySavedView = (next: MineSavedSettings): void => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(next)) { if (value === "" || value == null) params.delete(key); else params.set(key, value); }
    params.set("page", "1");
    router.replace(`${pathname}?${params.toString()}`);
  };

  const mine = useMemo(() => model.tasks.filter((task) => task.ownerId === userId), [model.tasks, userId]);
  const sorted = useMemo(() => sortWorkItems(mine, sort), [mine, sort]);

  function navigateTo(update: { page?: number; sort?: WorkListSort }): void {
    const params = new URLSearchParams(searchParams.toString());
    if (update.sort !== undefined) {
      params.set("sort", update.sort);
      params.set("page", "1");
    }
    if (update.page !== undefined) params.set("page", String(update.page));
    router.replace(`${pathname}?${params.toString()}`);
  }

  return <div className={`${styles.workspace} ${composition.workspace} work-native work-rollout`} data-ui-screen data-work-appearance="workspace" data-work-mine-prototype>
    <PageHeader className={styles.pageHeader} title={copy.pages.work_mine} description="จัดลำดับงาน ติดตามกำหนด และทำงานต่อจากจุดที่ค้างไว้" parent={{ label: "งานและ KPI", href: "/work" }} actions={canCreate ? <Link className="btn-primary" href="/work/new"><WorkspaceIcon name="info" size={18}/>เพิ่มงานใหม่</Link> : undefined}/>
    {model.source.status !== "ready" ? <WorkUnavailable message="ยังโหลดรายการงานไม่ได้" detail={model.source.message}/> : <>
      <section className={styles.summary} aria-label="สรุปงานในผลลัพธ์ปัจจุบัน">
        <span><i className={styles.summaryDot}/><strong>{number(total)}</strong> งานในรายการนี้</span>
        <span><i className={styles.infoDot}/><strong>{number(mine.filter((task) => task.status === "in_progress").length)}</strong> กำลังทำ</span>
        <span><i className={styles.warningDot}/><strong>{number(mine.filter((task) => task.status === "blocked").length)}</strong> พักงาน</span>
        <span><i className={styles.successDot}/><strong>{number(mine.filter((task) => task.status === "completed").length)}</strong> เสร็จสิ้น</span>
      </section>
      <section className={styles.panel} aria-label="พื้นที่รายการงานของฉัน">
        <div className={styles.panelHeading}><div className={styles.panelTitle}><WorkspaceIcon name="work" size={20}/><h2>รายการงาน</h2><span className={styles.count}>{number(total)}</span></div><span className={styles.scope}>เฉพาะงานของคุณ · ตามสิทธิ์เดิม</span></div>
        {filters}
        {savedViewsEnabled && <SavedViews storageKey={SAVED_VIEW_STORAGE_KEY} settings={{ q: searchParams.get("q") ?? "", status: searchParams.get("status") ?? "", year: searchParams.get("year") ?? "", month: searchParams.get("month") ?? "", team: searchParams.get("team") ?? "", source: searchParams.get("source") ?? "", sort }} isValidSettings={isMineSavedSettings} inputId="work-mine-saved-view-name" apply={applySavedView} />}
        <div className={styles.listMeta}><p role="status">{total ? `แสดง ${number(start)}–${number(end)} จาก ${number(total)} งานในรายการนี้` : "ยังไม่มีงานที่ตรงกับเงื่อนไข"}</p><label>เรียงตาม<select value={sort} onChange={(event) => { navigateTo({ sort: event.target.value as WorkListSort }); }}><option value="recent">ลำดับจากระบบ</option><option value="due">กำหนดส่งใกล้ที่สุด</option><option value="title">ชื่องาน ก–ฮ</option></select></label></div>
        {sorted.length ? <WorkTaskTable tasks={sorted} subject={subject} showNotes appearance="workspace" bulkCapabilities={bulkCapabilities}/> : <WorkEmpty title="ยังไม่มีงานในรายการนี้" detail="ลองปรับตัวกรอง หรือเพิ่มงานใหม่เมื่อคุณพร้อม งานที่ได้รับมอบหมายจะแสดงที่นี่ตามสิทธิ์เดิม" action={canCreate ? <Link className="btn-primary" href="/work/new">เพิ่มงานใหม่</Link> : undefined}/>}
        <footer className={styles.footer}><nav aria-label="หน้ารายการงาน" className={styles.pagination}><button type="button" disabled={currentPage <= 1} onClick={() => navigateTo({ page: currentPage - 1 })} aria-label="หน้าก่อนหน้า"><span aria-hidden="true">‹</span></button><span aria-live="polite">หน้า <strong>{number(currentPage)}</strong> / {number(pages)}</span><button type="button" disabled={currentPage >= pages} onClick={() => navigateTo({ page: currentPage + 1 })} aria-label="หน้าถัดไป"><span aria-hidden="true">›</span></button></nav></footer>
      </section>
      <p className={styles.footnote}>ค้นหาและตัวกรองใช้ข้อมูลจากระบบเดิม · แบ่งหน้าและเรียงลำดับจากผลลัพธ์ทั้งหมดในขอบเขตสิทธิ์ของคุณ</p>
    </>}
  </div>;
}
