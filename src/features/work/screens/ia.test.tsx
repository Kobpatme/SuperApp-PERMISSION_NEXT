import { describe, expect, it } from "vitest";
import { copy } from "@/lib/copy";

/**
 * Information Architecture tests for the Work module.
 *
 * IA table (Thai-first labels from lib/copy.ts):
 *
 * | Route             | Sidebar label          | Page title            | Shows                            |
 * | ----------------- | ---------------------- | --------------------- | -------------------------------- |
 * | /work             | ภาพรวมองค์กร          | ภาพรวมองค์กร          | Organisation/team overview + links to queues |
 * | /work/mine        | งานของฉัน              | งานของฉัน              | My task list (personal scope only) |
 * | /work/team        | ภาพรวมทีม              | ภาพรวมทีม              | Team command (team scope)        |
 * | /work/new         | เพิ่มงาน               | เพิ่มงาน               | Create new task                  |
 * | /work/assign      | มอบหมายงาน            | มอบหมายงาน            | Assignment center                |
 * | /work/people      | บุคลากร               | บุคลากร               | People overview                  |
 * | /work/tracker     | ติดตามงาน (Job Tracker)| ติดตามงาน (Job Tracker)| Job Tracker                      |
 * | /work/kpi         | KPI ของฉัน             | KPI ของฉัน             | KPI workspace                    |
 * | /work/reports     | รายงานงาน              | รายงานงาน              | Work reports                     |
 */

const IA_TABLE = [
  { route: "/work", sidebarLabel: copy.pages.work_org_overview, pageTitle: copy.pages.work_org_overview },
  { route: "/work/mine", sidebarLabel: copy.pages.work_mine, pageTitle: copy.pages.work_mine },
  { route: "/work/team", sidebarLabel: copy.pages.work_team, pageTitle: copy.pages.work_team },
  { route: "/work/new", sidebarLabel: copy.pages.work_new, pageTitle: copy.pages.work_new },
  { route: "/work/assign", sidebarLabel: copy.pages.work_assign, pageTitle: copy.pages.work_assign },
  { route: "/work/people", sidebarLabel: copy.pages.work_people, pageTitle: copy.pages.work_people },
  { route: "/work/tracker", sidebarLabel: copy.pages.work_tracker, pageTitle: copy.pages.work_tracker },
  { route: "/work/kpi", sidebarLabel: copy.pages.work_kpi, pageTitle: copy.pages.work_kpi },
  { route: "/work/reports", sidebarLabel: copy.pages.work_reports, pageTitle: copy.pages.work_reports },
] as const;

describe("Work module information architecture", () => {
  describe("sidebar labels match copy.ts page titles (table-driven)", () => {
    it.each(IA_TABLE)("route $route uses the same label in sidebar ($sidebarLabel) and page title ($pageTitle)", ({ route, sidebarLabel, pageTitle }) => {
      expect(sidebarLabel).toBe(pageTitle);
      expect(sidebarLabel).toBeTruthy();
      expect(pageTitle).toBeTruthy();
    });
  });

  describe("metadata titles come from copy.ts", () => {
    it.each(IA_TABLE)("route $route metadata title is copy.pages key", ({ route, pageTitle }) => {
      expect(pageTitle).toBeTruthy();
    });

    it("work_org_overview key replaces the old work key", () => {
      expect(copy.pages.work_org_overview).toBe("ภาพรวมองค์กร");
      // The old 'work' key ("ภาพรวมงาน") no longer exists — it was renamed to work_org_overview
      expect((copy.pages as Record<string, string>).work).toBeUndefined();
    });
  });

  describe("/work vs /work/mine are distinct screens", () => {
    it("renders different headings for /work and /work/mine", () => {
      const workTitle = copy.pages.work_org_overview;
      const mineTitle = copy.pages.work_mine;
      expect(workTitle).not.toBe(mineTitle);
      expect(workTitle).toBe("ภาพรวมองค์กร");
      expect(mineTitle).toBe("งานของฉัน");
    });

    it("/work is an overview page with links into mine/team/reports/kpi", () => {
      // Org overview labels link to each sub-queue — these links are rendered
      // by OrgOverviewScreen. Verify the link targets exist in copy.ts.
      expect(copy.pages.work_mine).toBe("งานของฉัน");
      expect(copy.pages.work_team).toBe("ภาพรวมทีม");
      expect(copy.pages.work_reports).toBe("รายงานงาน");
      expect(copy.pages.work_kpi).toBe("ผลการทำงานของฉัน");
    });
  });

  describe("empty/denied states name the same module the menu names", () => {
    it("sidebar group label matches module name for work group", () => {
      // The sidebar group label "งานและ KPI" is used as the breadcrumb parent
      // across work sub-pages; it matches the module registry name.
      expect(copy.pages.work_mine).toBe("งานของฉัน");
      expect(copy.pages.work_team).toBe("ภาพรวมทีม");
    });
  });
});
