// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminActionForm, captureAdminFormSnapshot, diffAdminFormSnapshots } from "./admin-action-form";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value() { this.setAttribute("open", ""); },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value() { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); },
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe("admin form diff preview", () => {
  it("describes only changed user-facing fields and masks secrets", () => {
    host.innerHTML = `<form>
      <label>ชื่อทีม<input name="name" value="ทีมเดิม"></label>
      <label>สถานะ<select name="status"><option value="active" selected>เปิดใช้งาน</option><option value="inactive">ระงับ</option></select></label>
      <label>รหัสผ่าน<input name="password" type="password"></label>
      <input type="hidden" name="teamId" value="internal-id">
    </form>`;
    const form = host.querySelector("form")!;
    const before = captureAdminFormSnapshot(form);
    (form.elements.namedItem("name") as HTMLInputElement).value = "ทีมใหม่";
    (form.elements.namedItem("status") as HTMLSelectElement).value = "inactive";
    (form.elements.namedItem("password") as HTMLInputElement).value = "not-shown";

    expect(diffAdminFormSnapshots(before, captureAdminFormSnapshot(form))).toEqual([
      { name: "name", label: "ชื่อทีม", before: "ทีมเดิม", after: "ทีมใหม่" },
      { name: "status", label: "สถานะ", before: "เปิดใช้งาน", after: "ระงับ" },
      { name: "password", label: "รหัสผ่าน", before: "ยังไม่ได้กำหนด", after: "••••••••" },
    ]);
  });

  it("reports a removed conditional field as cleared", () => {
    host.innerHTML = `<form><fieldset><legend>ทีมที่เข้าถึงได้</legend><label><input type="checkbox" name="selectedTeamId" value="team-1" checked>ทีมหนึ่ง</label></fieldset></form>`;
    const form = host.querySelector("form")!;
    const before = captureAdminFormSnapshot(form);
    form.querySelector("fieldset")!.remove();

    expect(diffAdminFormSnapshots(before, captureAdminFormSnapshot(form))).toEqual([
      { name: "selectedTeamId", label: "ทีมที่เข้าถึงได้", before: "ทีมหนึ่ง", after: "ยังไม่ได้กำหนด" },
    ]);
  });

  it("holds the action until the administrator reviews and confirms the diff", async () => {
    const action = vi.fn<(data: FormData) => void>();
    await act(async () => {
      root.render(<AdminActionForm action={action}>
        <label>ชื่อทีม<input name="name" defaultValue="ทีมเดิม"/></label>
        <button type="submit">บันทึก</button>
      </AdminActionForm>);
    });
    const input = host.querySelector<HTMLInputElement>('input[name="name"]')!;
    input.value = "ทีมใหม่";

    await act(async () => { host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click(); });

    expect(action).not.toHaveBeenCalled();
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')!;
    expect(dialog.textContent).toContain("ตรวจสอบการเปลี่ยนแปลงก่อนบันทึก");
    expect(dialog.textContent).toContain("ชื่อทีม");
    expect(dialog.textContent).toContain("ทีมเดิม");
    expect(dialog.textContent).toContain("ทีมใหม่");

    await act(async () => {
      [...dialog.querySelectorAll("button")].find((button) => button.textContent === "ยืนยันและบันทึก")!.click();
    });
    expect(action).toHaveBeenCalledTimes(1);
    expect(action.mock.calls[0][0].get("name")).toBe("ทีมใหม่");
  });

  it("shows one destructive confirmation without a second diff dialog", async () => {
    const action = vi.fn<(data: FormData) => void>();
    await act(async () => {
      root.render(<AdminActionForm action={action} skipReview confirmation={{ title: "ยืนยันรายการอันตราย", consequence: "มีผลทันที", label: "ดำเนินการ" }}>
        <label>เหตุผล<input name="reason" defaultValue=""/></label>
        <button type="submit">บันทึก</button>
      </AdminActionForm>);
    });
    host.querySelector<HTMLInputElement>('input[name="reason"]')!.value = "จำเป็นต้องแก้ไข";
    await act(async () => { host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click(); });
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')!;
    expect(dialog.textContent).toContain("ยืนยันรายการอันตราย");
    expect(dialog.textContent).not.toContain("ตรวจสอบการเปลี่ยนแปลงก่อนบันทึก");
    expect(document.querySelectorAll('dialog[open]')).toHaveLength(1);
    expect(action).not.toHaveBeenCalled();
    const ack = dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    const confirm = [...dialog.querySelectorAll("button")].find((button) => button.textContent === "ดำเนินการ")!;
    expect(ack.checked).toBe(false);
    expect(confirm.disabled).toBe(true);
    await act(async () => { ack.click(); });
    expect(confirm.disabled).toBe(false);
    await act(async () => { confirm.click(); });
    expect(action).toHaveBeenCalledTimes(1);
    expect(action.mock.calls[0][0].get("reason")).toBe("จำเป็นต้องแก้ไข");
  });
});
