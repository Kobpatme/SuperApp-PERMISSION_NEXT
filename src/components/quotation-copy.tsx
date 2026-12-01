"use client";
import { useState } from "react";
import { Button } from "./ui/button";
export function QuotationCopy({ text }: { text: string }) {
  const [message, setMessage] = useState("");
  return <div><Button type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); setMessage("คัดลอกสรุปแล้ว"); } catch { setMessage("คัดลอกอัตโนมัติไม่ได้ กรุณาเลือกข้อความสรุปด้านล่าง"); } }}>คัดลอกสรุป</Button><details><summary>ข้อความสรุป</summary><pre style={{ whiteSpace: "pre-wrap" }}>{text}</pre></details><p role="status">{message}</p></div>;
}
