import type { BulkOperationResult } from "@/lib/bulk-operations";

export function DepositBulkResults({ result }: { result: BulkOperationResult | null }) {
  if (!result) return null;
  const failures = result.rows.filter((row) => row.outcome === "failed");
  return <section className="deposit-bulk-results" role="status" aria-label="ผลการดำเนินการหลายรายการ">
    <strong>{result.message}</strong>
    {failures.length > 0 && <ul>{failures.map((row) => <li key={row.id}><b>{row.key}</b><span>{row.reason || "ดำเนินการไม่สำเร็จ"}</span></li>)}</ul>}
  </section>;
}
