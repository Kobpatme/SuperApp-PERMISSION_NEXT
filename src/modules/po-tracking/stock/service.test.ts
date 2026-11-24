import { describe, expect, it, vi } from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/db",()=>({getDb:vi.fn(()=>{throw new Error("database must not be reached")})}));
import { listStock, requireStockRead, StockAccessError } from "./service";

const denied={userId:"u",subject:{userId:"u",teamIds:[],grants:[]}};
const allowed={userId:"u",subject:{userId:"u",teamIds:[],grants:[{permission:"po_tracking.po.read",scope:"ALL" as const}]}};
describe("stock authorization",()=>{
  it("denies reads before any database access",async()=>{expect(()=>requireStockRead(denied)).toThrow(StockAccessError);await expect(listStock(denied,{})).rejects.toBeInstanceOf(StockAccessError)});
  it("reuses the approved PO read capability",()=>{expect(()=>requireStockRead(allowed)).not.toThrow()});
});
