import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const sql=readFileSync("supabase/migrations/0088_po_stock_snapshots.sql","utf8");
describe("stock migration contract",()=>{
  it("references the existing runtime role and grants read only",()=>{expect(sql).toContain("TO permission_core_runtime");expect(sql).toMatch(/GRANT SELECT ON public\.stock_import_runs, public\.stock_location_balances TO permission_core_runtime/);expect(sql).not.toMatch(/GRANT (?:INSERT|UPDATE|DELETE)/)});
  it("forces RLS and keeps reconciled snapshots immutable",()=>{expect(sql.match(/FORCE ROW LEVEL SECURITY/g)).toHaveLength(2);expect(sql).toContain("old.status = 'reconciled'");expect(sql).toContain("REPLACED".replace("REPLACED","Stock balance rows are immutable"))});
  it("does not add or grant a new capability",()=>{expect(sql).not.toContain("permissions (");expect(sql).not.toContain("po_tracking.stock.read")});
  it("records bounded external approval evidence without claiming an authenticated actor",()=>{
    expect(sql).toContain("approval reference to external evidence, not an authenticated or database-verified actor");
    expect(sql).toMatch(/CHECK \(approved_by = btrim\(approved_by\) AND char_length\(approved_by\) BETWEEN 1 AND 200\)/);
  });
  it("documents the trusted-runtime boundary for global stock reads",()=>{
    expect(sql).toContain("global PO data with no row scope");
    expect(sql).toContain("All public Stock service entry points must call requireStockRead");
    expect(sql).toContain("compromise of that runtime can expose all Stock rows");
    expect(sql).not.toContain("has_scoped_permission");
  });
});
