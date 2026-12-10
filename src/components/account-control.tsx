"use client";

import { useId, useRef, useState } from "react";
import { WorkspaceIcon } from "@/components/workspace-icon";
import { Dialog } from "@/components/ui/dialog";
import { logoutAction } from "@/app/login/actions";

export function AccountControl({ displayName }: { displayName: string }) {
  const [open, setOpen] = useState(false);
  const popoverId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);

  const initials = displayName.slice(0, 2).toUpperCase();

  return (
    <div className="account-control">
      <button
        ref={triggerRef}
        className="account-trigger"
        aria-label={`บัญชีผู้ใช้ ${displayName}`}
        aria-controls={popoverId}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        type="button"
      >
        <span className="avatar-circle" aria-hidden="true">
          {initials}
        </span>
        <span className="avatar-name">{displayName}</span>
        <WorkspaceIcon name="chevron" size={16} />
      </button>
      <Dialog open={open} onOpenChange={setOpen} returnFocusRef={triggerRef} title="บัญชีผู้ใช้" className="core-utility-popover" size="compact">
      <div id={popoverId}>
        <strong>{displayName}</strong>
        <p>แสดงข้อมูลตามสิทธิ์ของบัญชีคุณ</p>
        <form action={logoutAction}>
          <button className="btn-logout" type="submit">
            ออกจากระบบ
          </button>
        </form>
      </div>
      </Dialog>
    </div>
  );
}
