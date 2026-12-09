import { useId } from "react";
import { AdminActionForm } from "@/components/admin-action-form";
import { Button } from "@/components/ui/button";
import { PRIVILEGED_REASON_MIN_LENGTH } from "@/lib/admin-privilege-guard";

type Props = {
  action: (data: FormData) => void;
  pending: boolean;
  field: "userId" | "positionId" | "teamId";
  targetId: string;
  title: string;
  consequence: string;
  children?: React.ReactNode;
};

export function AdminPermanentDelete({ action, pending, field, targetId, title, consequence, children }: Props) {
  const heading = useId();
  const email = field === "userId";

  return (
    <section className="admin-drawer-danger" aria-labelledby={heading}>
      <h3 id={heading}>{title}</h3>
      <p>{consequence}</p>
      <AdminActionForm action={action} skipReview confirmation={{ title, consequence, label: "ลบถาวร" }}>
        <input type="hidden" name={field} value={targetId} />
        <label>
          {email ? "พิมพ์อีเมลยืนยัน" : field === "teamId" ? "พิมพ์รหัสทีมยืนยัน" : "พิมพ์รหัสตำแหน่งยืนยัน"}
          <input name="confirmEmail" type={email ? "email" : "text"} required autoComplete="off" />
        </label>
        <label>
          เหตุผล
          <input name="reason" minLength={PRIVILEGED_REASON_MIN_LENGTH} maxLength={500} required />
          <small>อย่างน้อย {PRIVILEGED_REASON_MIN_LENGTH} ตัวอักษร</small>
        </label>
        <Button type="submit" variant="danger" disabled={pending}>ลบถาวร</Button>
      </AdminActionForm>
      {children}
    </section>
  );
}
