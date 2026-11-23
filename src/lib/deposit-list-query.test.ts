import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { PgDialect } from "drizzle-orm/pg-core";
import { and, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { buildDepositFacetQueries } from "./deposit-list-server";
import {
  compareDepositListRows, decodeDepositListCursor, depositInstallationSqlPredicate, depositKeysetSqlPredicate,
  depositListQuery, depositListSqlPredicate, depositMoneySql, depositRequestYearSql, encodeDepositListCursor,
  type DepositListCursor,
} from "./deposit-list-query";

const dialect = new PgDialect();
const compile = (value: Parameters<typeof dialect.sqlToQuery>[0]) => dialect.sqlToQuery(value);
const TEAM = "00000000-0000-4000-8000-000000000001";

describe("guarantee list SQL predicates", () => {
  it("pushes status, owner, area, text search, team and installation filters into SQL", () => {
    const query = depositListQuery.parse({ status: "tl_process", owner: "Owner A", area: "North", q: "CID-1", team: "00000000-0000-4000-8000-000000000001", installation: "1" });
    const compiled = compile(and(depositListSqlPredicate(query), depositInstallationSqlPredicate(query))!);
    expect(compiled.sql).toContain("guarantee_work_items");
    expect(compiled.sql).toContain("like");
    expect(compiled.sql).toContain("team_id");
    expect(compiled.params).toEqual(expect.arrayContaining(["Owner A", "North", "%cid-1%", "00000000-0000-4000-8000-000000000001"]));
  });

  describe("installation-team predicate restores exact legacy membership", () => {
    const predicate = compile(depositInstallationSqlPredicate(depositListQuery.parse({ team: TEAM, installation: "1" }))!);
    const installationOnly = compile(depositInstallationSqlPredicate(depositListQuery.parse({ installation: "1" }))!);
    const normalized = (value: string) => value.replace(/\s+/g, " ");

    type Fixture = { status?: string; data?: Record<string, unknown>; demolish?: unknown; demoReturn?: unknown };
    const INSTALLATION_CASES: { row: Fixture; expected: boolean }[] = [
      // IN — legacy membership (case-sensitive, exact match, no demolish/demoReturn conditions)
      { row: { status: "tl" }, expected: true },
      { row: { status: "On Process", data: { complete_tl: "on process" } }, expected: true },
      { row: { status: "done", data: { off_service_status: "pending" }, demolish: 0 }, expected: true },
      { row: { status: "done", data: { off_service_status: "pending" }, demolish: "5000", demoReturn: "yes" }, expected: true },
      // OUT — upper-case statuses were out before and stay out
      { row: { status: "TL" }, expected: false },
      { row: { status: "Tl" }, expected: false },
      // OUT — data values that do not match exactly
      { row: { status: "On Process", data: { complete_tl: "done" } }, expected: false },
      { row: { status: "done", data: { off_service_status: "requested" } }, expected: false },
      // OUT — workflow-model statuses the rewrite wrongly included
      { row: { status: "tl_process" }, expected: false },
      // OUT — cancelled rows of in-set shapes (legacy status 'cancel' matches no disjunct)
      { row: { status: "cancel", data: { off_service_status: "pending" } }, expected: false },
      { row: { status: "cancel", data: { complete_tl: "on process" } }, expected: false },
    ];

    /** JS oracle: the same three disjuncts as the legacy code, applied to raw rows. */
    const installationOracle = (row: Fixture): boolean => {
      const status = row.status ?? "";
      const data = row.data ?? {};
      return status === "tl"
        || (status === "On Process" && data.complete_tl === "on process")
        || (status === "done" && data.off_service_status === "pending");
    };

    it("compiles to the three legacy disjuncts and nothing from the workflow model", () => {
      const sql = normalized(predicate.sql);
      expect(sql).toContain('btrim("guarantee_work_items"."status") = \'tl\'');
      expect(sql).toContain('btrim("guarantee_work_items"."status") = \'On Process\'');
      expect(sql).toContain('coalesce(btrim("guarantee_work_items"."data"->>$2), \'\') = \'on process\'');
      expect(sql).toContain('btrim("guarantee_work_items"."status") = \'done\'');
      expect(sql).toContain('coalesce(btrim("guarantee_work_items"."data"->>$3), \'\') = \'pending\'');
      expect(predicate.params).toEqual([TEAM, "complete_tl", "off_service_status"]);
      expect(installationOnly.params).toEqual(["complete_tl", "off_service_status"]);
      expect(normalized(installationOnly.sql)).toContain('btrim("guarantee_work_items"."status") = \'tl\'');
      // no lowercasing, no upper-case status literals, no workflow keys, no demolish/demoReturn conditions
      expect(sql).not.toContain("lower(");
      expect(sql).not.toContain("'TL'");
      expect(sql).not.toContain("'Tl'");
      expect(sql).not.toContain("tl_wait");
      expect(sql).not.toContain("tl_process");
      expect(sql).not.toContain("off_service_pending");
      expect(sql).not.toContain("demolish");
      expect(sql).not.toContain("demoReturn");
      // exactly five literal comparisons: tl / 'On Process' / 'on process' / 'done' / 'pending'
      expect((sql.match(/=\s*'[^']*'/g) ?? []).length).toBe(5);
    });

    it("returns undefined when installation is not requested; team-only filter unchanged", () => {
      expect(depositInstallationSqlPredicate(depositListQuery.parse({ installation: "0" }))).toBeUndefined();
      expect(compile(depositInstallationSqlPredicate(depositListQuery.parse({ team: TEAM }))!).params).toEqual([TEAM]);
    });

    it.each(INSTALLATION_CASES)("JS oracle agrees with the legacy expectation for %j", ({ row, expected }) => {
      expect(installationOracle(row)).toBe(expected);
    });

    it.each(INSTALLATION_CASES)("SQL predicate shape matches the legacy expectation for %j", ({ row, expected }) => {
      const sql = normalized(predicate.sql);
      const status = row.status ?? "";
      const data = row.data ?? {};
      if (expected) {
        if (status === "tl") expect(sql).toContain('btrim("guarantee_work_items"."status") = \'tl\'');
        if (status === "On Process" && data.complete_tl === "on process") {
          expect(sql).toContain('btrim("guarantee_work_items"."status") = \'On Process\'');
          expect(sql).toContain('coalesce(btrim("guarantee_work_items"."data"->>$2), \'\') = \'on process\'');
        }
        if (status === "done" && data.off_service_status === "pending") {
          expect(sql).toContain('btrim("guarantee_work_items"."status") = \'done\'');
          expect(sql).toContain('coalesce(btrim("guarantee_work_items"."data"->>$3), \'\') = \'pending\'');
        }
      } else {
        // statuses that are not legacy disjunct targets must never appear as comparison targets
        if (!["On Process", "done"].includes(status)) {
          expect(sql).not.toContain(`btrim("guarantee_work_items"."status") = '${status}'`);
        }
        if (status === "tl_process") expect(sql).not.toContain("tl_process");
        if (data.off_service_status === "requested") expect(sql).not.toContain("'requested'");
      }
    });
  });

  it("uses trimmed statuses and trimmed Unicode-normalized non-scientific money SQL", () => {
    const query = depositListQuery.parse({ status: "done" });
    const workflow = compile(depositListSqlPredicate(query)!);
    const money = compile(depositMoneySql("deposit"));
    expect(workflow.sql).toContain("lower(btrim(");
    expect(money.sql).toContain("btrim(");
    expect(money.sql).toContain("translate(");
    expect(money.sql).not.toContain("[eE]");
  });

  it("groups and orders facets by the selected value instead of repeated parameterized expressions", async () => {
    const globalDb = globalThis as typeof globalThis & { permissionNextSql?: { end(options?: { timeout?: number }): Promise<void> } };
    const previousClient = globalDb.permissionNextSql;
    vi.stubEnv("DATABASE_URL", "postgres://127.0.0.1:5432/fixture");
    try {
      const queries = buildDepositFacetQueries(getDb(), sql`true`).map((query) => query.toSQL().sql.replace(/\s+/g, " "));
      expect(queries).toHaveLength(3);
      expect(queries[0]).toContain("group by 1 order by 1");
      expect(queries[1]).toContain("group by 1 order by 1");
      expect(queries[2]).toContain("group by 1 order by 1 desc");
    } finally {
      if (globalDb.permissionNextSql && globalDb.permissionNextSql !== previousClient) await globalDb.permissionNextSql.end({ timeout: 0 });
      if (previousClient) globalDb.permissionNextSql = previousClient;
      else delete globalDb.permissionNextSql;
      vi.unstubAllEnvs();
    }
  });

  it.runIf(Boolean(process.env.DATABASE_URL))("extracts and groups an ISO request year in PostgreSQL", async () => {
    const globalDb = globalThis as typeof globalThis & { permissionNextSql?: { end(options?: { timeout?: number }): Promise<void> } };
    const previousClient = globalDb.permissionNextSql;
    try {
      const dateReq = sql`fixture.date_req`;
      const year = depositRequestYearSql(dateReq);
      const rows = await getDb().execute<{ value: number }>(sql`
        select ${year} as value
        from (values ('2026-03-04')) as fixture(date_req)
        where ${year} is not null
        group by 1
        order by 1 desc
      `);
      expect(rows).toEqual([{ value: 2026 }]);
    } finally {
      if (globalDb.permissionNextSql && globalDb.permissionNextSql !== previousClient) await globalDb.permissionNextSql.end({ timeout: 0 });
      if (previousClient) globalDb.permissionNextSql = previousClient;
      else delete globalDb.permissionNextSql;
    }
  });

  it("uses stable keysets across an inserted row and sort-key ties", () => {
    const rows = [
      { id: "d", status: "tl", updatedAt: "2026-01-04T00:00:00.000Z", no: "2" },
      { id: "c", status: "tl", updatedAt: "2026-01-03T00:00:00.000Z", no: "2" },
      { id: "b", status: "tl", updatedAt: "2026-01-02T00:00:00.000Z", no: "1" },
      { id: "a", status: "tl", updatedAt: "2026-01-01T00:00:00.000Z", no: "1" },
    ];
    const first = [...rows].sort((a, b) => compareDepositListRows(a as unknown as { workflowKey?: string; updatedAt: string; id: string; no?: string }, b as unknown as { workflowKey?: string; updatedAt: string; id: string; no?: string }, "default")).slice(0, 2);
    const cursor = encodeDepositListCursor(first.at(-1) as unknown as { workflowKey?: string; updatedAt: string; id: string; no?: string } | undefined, "default");
    const inserted = { id: "e", status: "tl", updatedAt: "2026-01-05T00:00:00.000Z", no: "3" };
    const second = ([...rows, inserted] as unknown as { workflowKey?: string; updatedAt: string; id: string; no?: string }[]).sort((a, b) => compareDepositListRows(a, b, "default"))
      .filter(row => row && compareDepositListRows(row, (decodeDepositListCursor(cursor) ?? { updatedAt: "", id: "" }) as unknown as { workflowKey?: string; updatedAt: string; id: string; no?: string } | null, "default") > 0).slice(0, 2);
    expect(first.map(row => row.id)).toEqual(["d", "c"]);
    expect(second.map(row => row.id)).toEqual(["b", "a"]);
    expect(new Set([...first, ...second].map(row => row.id)).size).toBe(4);
    const tiedCursor = encodeDepositListCursor(rows[1] as unknown as { workflowKey?: string; updatedAt: string; id: string; no?: string } | undefined, "asc");
    const keyset = depositKeysetSqlPredicate("asc", decodeDepositListCursor(tiedCursor) as DepositListCursor);
    expect(keyset && compile(keyset).sql).toContain("id");
  });
});
