"use client";
import { useEffect, useState } from "react";
import { FormField } from "./ui/form";

type Choice = { id: string; code: string; nameTh: string };
export function DepositBuildingLink({ initialId = "", initialChoice, onChange }: { initialId?: string | null; initialChoice?: Choice | null; onChange: () => void }) {
  const [selected, setSelected] = useState(initialId || "");
  const [query, setQuery] = useState("");
  const [choices, setChoices] = useState<Choice[]>([]);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    if (query.trim().length < 2) return () => controller.abort();
    const timer = setTimeout(async () => {
      setMessage("กำลังค้นหาอาคาร…");
      try {
        const response = await fetch(`/api/buildings/list?${new URLSearchParams({ q: query.trim(), limit: "20" })}`, { signal: controller.signal });
        if (!response.ok) throw new Error("unavailable");
        const data = await response.json() as { items: Choice[]; state: string };
        if (controller.signal.aborted) return;
        if (data.state !== "ready") throw new Error("unavailable");
        setChoices(data.items); setMessage(data.items.length ? "เลือกอาคารที่ต้องการเชื่อม" : "ไม่พบอาคารในขอบเขตสิทธิ์");
      } catch { if (!controller.signal.aborted) { setChoices([]); setMessage("ค้นหาอาคารไม่ได้ กรุณาตรวจสิทธิ์หรือลองอีกครั้ง"); } }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);
  const current = choices.find(row => row.id === selected) ?? (initialChoice?.id === selected ? initialChoice : null);
  return <div className="ui-field-full">
    <input type="hidden" name="buildingId" value={selected}/>
    <FormField label="เชื่อมกับทะเบียนอาคารกลาง" controlId="deposit-building-search" hint="ไม่จำเป็น · ค้นหาตามสิทธิ์อย่างน้อย 2 ตัวอักษร แล้วกดเชื่อมอาคาร ชื่ออาคารในรายการเงินประกันยังแก้ไขได้">
      <input id="deposit-building-search" className="ui-building-field" value={query} onChange={event => { setQuery(event.target.value); setChoices([]); setMessage(""); }} maxLength={120} autoComplete="off"/>
    </FormField>
    <p role="status">{message}</p>
    {selected && <p>เชื่อมแล้ว: {current ? `${current.code} · ${current.nameTh}` : "อาคารกลางที่เชื่อมไว้"} <button type="button" onClick={() => { setSelected(""); onChange(); }}>ยกเลิกการเชื่อม</button></p>}
    {!!choices.length && <ul>{choices.map(row => <li key={row.id}>{row.code} · {row.nameTh} <button type="button" disabled={selected === row.id} onClick={() => { setSelected(row.id); onChange(); }}>{selected === row.id ? "เชื่อมแล้ว" : "เชื่อมอาคาร"}</button></li>)}</ul>}
  </div>;
}
