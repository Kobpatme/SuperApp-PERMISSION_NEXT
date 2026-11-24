"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function StockError({ reset }: { error: Error; reset: () => void }) {
  return <EmptyState
    error
    title="เปิดข้อมูลสต็อกวัสดุไม่สำเร็จ"
    description="กรุณาลองอีกครั้ง หากยังพบปัญหาให้ติดต่อผู้ดูแล"
    action={<Button type="button" variant="primary" onClick={reset}>ลองอีกครั้ง</Button>}
  />;
}
