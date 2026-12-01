import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const quotation = readFileSync("src/components/quotation-form.tsx", "utf8");
const action = readFileSync("src/app/(platform)/buildings/quotation-actions.ts", "utf8");
const site = readFileSync("src/modules/site-facility/workspace.tsx", "utf8");

describe("W3a draft-loss protections", () => {
  it("keeps quotation draft values controlled while showing server field errors", () => {
    expect(quotation).toContain("value={draft[name] ?? \"\"}");
    expect(quotation).not.toContain("defaultValue={values?.[name]");
    expect(quotation).toContain("state.fieldErrors?.[name]");
    expect(action).toContain("fieldErrors: Record<string, string>");
    expect(action).toContain("parseFloorInput(input.wmFloor)");
  });

  it("requires confirmation before quotation cancellation mutation", () => {
    expect(quotation).toContain('title="ยกเลิกใบเสนอราคาหรือไม่"');
    expect(quotation).toContain("การยกเลิกกู้คืนไม่ได้");
    expect(quotation).toContain('value="cancelled" type="submit" hidden');
    expect(quotation).toContain('onClick={() => setConfirmCancel(true)}');
  });

  it("does not close the site dialog from the data-loading effect cleanup", () => {
    expect(site).toContain("element?.showModal()");
    expect(site).not.toContain("if(element?.open)element.close()");
    expect(site).toContain("onCancel={(event)=>{event.preventDefault();requestClose();}}");
  });

  it("guards dirty site drafts before close and offers a Thai discard consequence", () => {
    expect(site).toContain("useUnsavedGuard({ dirty, busy");
    expect(site).toContain('title="ทิ้งการแก้ไขไซต์หรือไม่"');
    expect(site).toContain("หากออกตอนนี้จะต้องกรอกใหม่");
    expect(site).toContain("guard.confirmLeave");
  });
});
