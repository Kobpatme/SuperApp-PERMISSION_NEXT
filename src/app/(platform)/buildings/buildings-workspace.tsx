"use client";
import { sessionFetch } from "@/lib/session-fetch";

import { copy } from "@/lib/copy";
import Decimal from "decimal.js";
import { summarizeBuildingMapFees, buildingMapHeatWeight, type BuildingMapExpenseCategory } from "@/lib/building-map-domain";
import { applyBuildingMapUrlState, parseBuildingMapUrl } from "@/lib/building-map-url";
import { LongdoMapCanvas, type MapPoint } from "@/features/buildings/map/longdo-map-canvas";

import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { statusLabel, statusTone } from "@/lib/building-status";
import type { BuildingAggregateCounts, PermissionBuildingRow } from "@/lib/permission-building-server";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { TruncatedText } from "@/components/ui/truncated-text";
import { Dialog } from "@/components/ui/dialog";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { SavedViews } from "@/components/ui/saved-views";
import { BulkBar } from "@/components/ui/bulk-bar";
import type { BulkOperationInput, BulkOperationResult } from "@/lib/bulk-operations";
import "./buildings-presentation.css";

type FilterKey = "status" | "group" | "type" | "installType" | "surveyType" | "area";
type Filters = Record<FilterKey, string>;
type BuildingSavedSettings = Filters & { query: string };
const isBuildingSavedSettings = (value: unknown): value is BuildingSavedSettings => {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<BuildingSavedSettings>;
  return [candidate.query, candidate.status, candidate.group, candidate.type, candidate.installType, candidate.surveyType, candidate.area].every((item) => typeof item === "string");
};
const emptyFilters: Filters = { status: "", group: "", type: "", installType: "", surveyType: "", area: "" };
const statuses = ["Permission Confirmed", "MOU", "Check Permission", "อาคารปิดถาวร"];
const number = (value: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 }).format(value);
const fieldLabels: Record<FilterKey, string> = { status: "สถานะ", group: "กลุ่ม", type: "ประเภท", installType: "รูปแบบ", surveyType: "การสำรวจ", area: "พื้นที่" };
const SEARCH_LISTBOX_ID = "permission-search-listbox";
const SEARCH_INPUT_ID = "permission-search-input";
const searchOptionId = (id: string) => `permission-search-option-${id}`;
const feeGroups = [
  { title: "ค่าใช้จ่ายครั้งแรก", type: "CAPEX" }, { title: "ค่าใช้จ่ายรายเดือน", type: "OPEX_MONTHLY" },
  { title: "ค่าใช้จ่ายรายปี", type: "OPEX_ANNUAL" }, { title: "เงินประกัน / เงินมัดจำ", type: "DEPOSIT" },
  { title: "รายการอื่นที่ต้องตรวจสอบ", type: "UNCLASSIFIED" },
];
type DocumentFile = { name: string; category: "dwg" | "pdf" | "image"; extension: string; size: number; modifiedAt: string; href: string };
type DocumentState = { key: string; status: "loading" | "ready" | "empty" | "error"; files: DocumentFile[]; message: string };
const categoryLabels: Record<DocumentFile["category"], string> = { dwg: "แบบ DWG", pdf: "เอกสาร PDF", image: "รูปภาพ" };
const detailTabs = [["general", "ภาพรวม"], ["contact", "ผู้ติดต่อ"], ["fee", "ค่าใช้จ่าย"], ["documents", "เอกสาร"]] as const;
const formatBytes = (size: number) => size < 1024 ? `${number(size)} B` : size < 1024 ** 2 ? `${number(size / 1024)} KB` : `${number(size / 1024 ** 2)} MB`;
const formatDate = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("th-TH"); };

function optionsFor(buildings: PermissionBuildingRow[], key: FilterKey) {
  return [...new Set(buildings.map((item) => item[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th"));
}

function matchesBuildingQuery(text: string, query: string) {
  return query.split(/\s+/).filter(Boolean).every((token) => text.includes(token));
}

export function BuildingsWorkspace({ buildings, total, aggregates, canCreate = false, canBulkUpdate = false, bulkAction, initialQuery = "", initialFilters = emptyFilters, apiKey = "", initialView = "map", initialSelectedId = "", initialProvince = "", initialMode = "buildings", initialCategory = "CAPEX", initialHeatMetric = "building_count", initialFromDate = "", initialToDate = "", truncated = false, loadedCount = buildings.length, scopeCap = 10000, initialFiltersOpen = false }: { buildings: PermissionBuildingRow[]; total: number; aggregates?: BuildingAggregateCounts | null; canCreate?: boolean; canBulkUpdate?: boolean; bulkAction?: (rows: BulkOperationInput[]) => Promise<BulkOperationResult>; initialQuery?: string; initialFilters?: Filters; apiKey?: string; initialView?: "map" | "list"; initialSelectedId?: string; initialProvince?: string; initialMode?: string; initialCategory?: string; initialHeatMetric?: string; initialFromDate?: string; initialToDate?: string; truncated?: boolean; loadedCount?: number; scopeCap?: number; initialFiltersOpen?: boolean }) {
  const router = useRouter();
  const hydrationRef = useRef(false);
  const suppressUrlWriteRef = useRef(false);
  const navigationVersionRef = useRef(0);
  const [view, setView] = useState<"map" | "list">(initialView);
  const [province, setProvince] = useState(initialProvince);
  const [mode, setMode] = useState<"buildings" | "status" | "expense" | "heatmap">((["buildings", "status", "expense", "heatmap"].includes(initialMode) ? initialMode : "buildings") as "buildings" | "status" | "expense" | "heatmap");
  const categories: BuildingMapExpenseCategory[] = ["CAPEX", "OPEX_MONTHLY", "OPEX_ANNUAL", "DEPOSIT", "UNCLASSIFIED"];
  const [category, setCategory] = useState<BuildingMapExpenseCategory>(categories.includes(initialCategory as BuildingMapExpenseCategory) ? initialCategory as BuildingMapExpenseCategory : "CAPEX");
  const [heatMetric, setHeatMetric] = useState<"building_count" | "fee_count" | "amount">((["building_count", "fee_count", "amount"].includes(initialHeatMetric) ? initialHeatMetric : "building_count") as "building_count" | "fee_count" | "amount");
  const [fromDate, setFromDate] = useState(initialFromDate);
  const [toDate, setToDate] = useState(initialToDate);
  const [query, setQuery] = useState(initialQuery);
  const [previousInitialQuery, setPreviousInitialQuery] = useState(initialQuery);
  const [filters, setFilters] = useState<Filters>({
    status: initialFilters.status ?? "",
    group: initialFilters.group ?? "",
    type: initialFilters.type ?? "",
    installType: initialFilters.installType ?? "",
    surveyType: initialFilters.surveyType ?? "",
    area: initialFilters.area ?? "",
  });
  const initialFilterSignature = [initialFilters.status, initialFilters.group, initialFilters.type, initialFilters.installType, initialFilters.surveyType, initialFilters.area].join("\u0000");
  const [previousInitialFilterSignature, setPreviousInitialFilterSignature] = useState(initialFilterSignature);
  if (initialQuery !== previousInitialQuery) {
    setPreviousInitialQuery(initialQuery);
    if (query !== initialQuery) setQuery(initialQuery);
  }
  if (initialFilterSignature !== previousInitialFilterSignature) {
    setPreviousInitialFilterSignature(initialFilterSignature);
    setFilters({ status: initialFilters.status ?? "", group: initialFilters.group ?? "", type: initialFilters.type ?? "",
      installType: initialFilters.installType ?? "", surveyType: initialFilters.surveyType ?? "", area: initialFilters.area ?? "" });
  }
  const [filtersOpen, setFiltersOpen] = useState(initialFiltersOpen);
  const [focused, setFocused] = useState(false);
  const [suggestionIndex, setSuggestionIndex] = useState(-1);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId || null);
  const [tab, setTab] = useState<"general" | "contact" | "fee" | "documents">("general");
  const [documentState, setDocumentState] = useState<DocumentState | null>(null);
  const [documentReload, setDocumentReload] = useState(0);
  const [copyMessage, setCopyMessage] = useState("");
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [bulkResult, setBulkResult] = useState<BulkOperationResult | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const dismiss = () => setSelectedId(null);
  const selected = buildings.find((item) => item.id === selectedId) ?? null;
  const deferredQuery = useDeferredValue(query);
  const normalizedQuery = deferredQuery.trim().normalize("NFC").toLocaleLowerCase("th-TH");
  const withoutStatus = useMemo(() => buildings.filter((item) => {
    const text = [item.nameTh, item.nameEn, item.location, item.code]
      .filter(Boolean).join(" ").normalize("NFC").toLocaleLowerCase("th-TH");
    return matchesBuildingQuery(text, normalizedQuery) &&
      (Object.keys(filters) as FilterKey[]).every((key) => key === "status" || !filters[key] || item[key] === filters[key]);
  }), [buildings, filters, normalizedQuery]);
  const visible = useMemo(() => withoutStatus.filter((item) => !filters.status || item.status === filters.status), [withoutStatus, filters.status]);
  const selectedVisible = visible.filter((item) => selection.has(item.id));
  const suggestions = normalizedQuery ? buildings.filter((item) => {
    const text = [item.nameTh, item.nameEn, item.code, item.location].filter(Boolean).join(" ").normalize("NFC").toLocaleLowerCase("th-TH");
    return matchesBuildingQuery(text, normalizedQuery);
  }).slice(0, 10) : [];
  const searchOpen = focused && Boolean(normalizedQuery);
  const activeSearchItem = suggestions[suggestionIndex];
  const activeSearchId = searchOpen && suggestionIndex >= 0 && activeSearchItem ? searchOptionId(activeSearchItem.id) : undefined;
  const activeFilterCount = (Object.keys(filters) as FilterKey[]).filter((key) => filters[key]).length;
  const mapVisible = useMemo(() => visible.filter((item) => {
    const matchesProvince = !province || item.province === province;
    const date = item.conditionEffectiveAt?.slice(0, 10) ?? "";
    return matchesProvince && (!fromDate || date >= fromDate) && (!toDate || date <= toDate);
  }), [fromDate, province, toDate, visible]);
  const weighted = useMemo(() => mapVisible.filter((item) => item.lat !== null && item.lng !== null).map((item) => ({ item, summary: summarizeBuildingMapFees(item.boq?.fees ?? [], category) })), [category, mapVisible]);
  const maxFeeCount = Math.max(0, ...weighted.map(({ summary }) => summary.count));
  const maxAmount = weighted.reduce((max, row) => row.summary.amount.greaterThan(max) ? row.summary.amount : max, new Decimal(0));
  const mapPoints: MapPoint[] = useMemo(() => weighted.filter(({ summary }) => mode !== "heatmap" || heatMetric === "building_count" || (heatMetric === "fee_count" ? summary.count > 0 : (category === "UNCLASSIFIED" ? summary.count > 0 : summary.amount.greaterThan(0)))).map(({ item, summary }) => ({
    id: item.id, name: item.nameTh, code: item.code, latitude: item.lat!, longitude: item.lng!, status: item.status,
    detail: [item.area, item.province, item.locationVerified ? "ยืนยันตำแหน่งแล้ว" : "ยังไม่ยืนยันตำแหน่ง"].filter(Boolean).join(" · "),
    weight: mode !== "heatmap" ? 1 : buildingMapHeatWeight(item.boq?.fees ?? [], category, heatMetric, maxFeeCount, maxAmount),
  })), [category, heatMetric, maxAmount, maxFeeCount, mode, weighted]);
  const mapProvinces = useMemo(() => [...new Set(buildings.map((item) => item.province).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th")), [buildings]);
  const selectedDetailFilters = (Object.keys(filters) as FilterKey[]).filter((key) => key !== "status" && filters[key]);
  const durationDays = selected && /^\d+(?:\.\d+)?$/.test(selected.duration) ? `${selected.duration} วัน` : "";
  const horizontalMeters = selected && /^\d+(?:\.\d+)?$/.test(selected.maxHorizontal) ? `${selected.maxHorizontal} เมตร` : "";
  const invalidDuration = Boolean(selected?.duration && !durationDays);
  const invalidHorizontal = Boolean(selected?.maxHorizontal && !horizontalMeters);

  useEffect(() => {
    const syncFromUrl = () => {
      navigationVersionRef.current += 1;
      suppressUrlWriteRef.current = true;
      const next = parseBuildingMapUrl(window.location.search);
      setView(next.view); setQuery(next.query); setFilters(next.filters); setProvince(next.province); setMode(next.mode);
      setCategory(next.category); setHeatMetric(next.heatMetric); setFromDate(next.fromDate); setToDate(next.toDate); setSelectedId(next.selectedId || null);
    };
    syncFromUrl(); hydrationRef.current = true;
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  useEffect(() => {
    if (!hydrationRef.current) return;
    if (suppressUrlWriteRef.current) { suppressUrlWriteRef.current = false; return; }
    const version = navigationVersionRef.current;
    const timer = window.setTimeout(() => {
      if (version !== navigationVersionRef.current) return;
      const params = new URLSearchParams(window.location.search);
      const current = params.toString();
      const next = applyBuildingMapUrlState(params, { view, query, filters, province, mode, category, heatMetric, fromDate, toDate, selectedId: selectedId ?? "" });
      if (next.toString() !== current && version === navigationVersionRef.current) {
        router.replace(`${window.location.pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [category, filters, fromDate, heatMetric, mode, province, query, router, selectedId, toDate, view]);


  useEffect(() => {
    if (tab !== "documents" || !selected) return;
    const building = selected;
    const controller = new AbortController();
    let timedOut = false;
    const timer = window.setTimeout(() => { timedOut = true; controller.abort(); }, 60000);
    const params = new URLSearchParams({ buildingId: building.id, nameTh: building.nameTh, nameEng: building.nameEn || "", area: building.area });
    sessionFetch(`/api/nas/building-documents?${params}`, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      if (response.status === 404) { setDocumentState({ key: building.id, status: "empty", files: [], message: copy.feedback.documentsEmpty }); return; }
      if (!response.ok) throw new Error(response.status === 403 ? "บัญชีนี้ไม่มีสิทธิ์ดูเอกสาร" : copy.feedback.documentsUnavailable);
      const raw: unknown = await response.json();
      const source = raw && typeof raw === "object" && "files" in raw && Array.isArray(raw.files) ? raw.files : [];
      const files: DocumentFile[] = source.flatMap((entry: unknown) => {
        if (!entry || typeof entry !== "object") return [];
        const file = entry as Record<string, unknown>;
        const category = String(file.category || "");
        const href = String(file.download_url || "");
        if (!Object.hasOwn(categoryLabels, category) || !String(file.name || "") || !href.startsWith("/api/nas/download?token=")) return [];
        return [{ name: String(file.name), category: category as DocumentFile["category"], extension: String(file.extension || ""),
          size: Number(file.size) || 0, modifiedAt: String(file.modified_at || ""), href: `${href}&buildingId=${encodeURIComponent(building.id)}` }];
      });
      setDocumentState({ key: building.id, status: files.length ? "ready" : "empty", files, message: files.length ? "" : "พบโฟลเดอร์แล้ว แต่ยังไม่มีเอกสารที่ระบบรองรับ" });
    }).catch((error: unknown) => { if (timedOut || !controller.signal.aborted) setDocumentState({ key: building.id, status: "error", files: [], message: timedOut ? copy.feedback.documentTimeout : error instanceof Error && error.message === "บัญชีนี้ไม่มีสิทธิ์ดูเอกสาร" ? "บัญชีนี้ไม่มีสิทธิ์ดูเอกสาร" : copy.feedback.documentsUnavailable });
    }).finally(() => window.clearTimeout(timer));
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [selected, tab, documentReload]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "/" && !selected && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLSelectElement)) {
        event.preventDefault(); searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected]);

  function openBuilding(item: PermissionBuildingRow) { setSelectedId(item.id); setTab("general"); setDocumentState(null); setFocused(false); }
  function selectTab(next: typeof tab) {
    if (next === "documents" && selected) setDocumentState({ key: selected.id, status: "loading", files: [], message: copy.feedback.documentLoading });
    setTab(next);
  }
  function retryDocuments() {
    if (selected) setDocumentState({ key: selected.id, status: "loading", files: [], message: copy.feedback.documentLoading });
    setDocumentReload((current) => current + 1);
  }
  function tabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, current: typeof tab) {
    const index = detailTabs.findIndex(([key]) => key === current);
    const next = event.key === "Home" ? 0 : event.key === "End" ? detailTabs.length - 1 : event.key === "ArrowRight" ? (index + 1) % detailTabs.length : event.key === "ArrowLeft" ? (index + detailTabs.length - 1) % detailTabs.length : -1;
    if (next < 0) return;
    event.preventDefault();
    const key = detailTabs[next][0];
    selectTab(key);
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#building-detail-tab-${key}`)?.focus();
  }
  async function copyValue(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyMessage(`คัดลอก${label}แล้ว`);
    } catch {
      setCopyMessage(`คัดลอก${label}ไม่ได้ กรุณาตรวจสิทธิ์การใช้คลิปบอร์ด`);
    }
    window.setTimeout(() => setCopyMessage(""), 2500);
  }
  function searchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && suggestions.length) { event.preventDefault(); setSuggestionIndex((current) => Math.min(current + 1, suggestions.length - 1)); }
    if (event.key === "ArrowUp" && suggestions.length) { event.preventDefault(); setSuggestionIndex((current) => Math.max(current - 1, 0)); }
    if (event.key === "Enter" && suggestionIndex >= 0 && suggestions[suggestionIndex]) { event.preventDefault(); const item = suggestions[suggestionIndex]; openBuilding(item); }
    if (event.key === "Escape") { setFocused(false); setSuggestionIndex(-1); searchRef.current?.blur(); }
  }
  function setFilter(key: FilterKey, value: string) { setFilters((current) => ({ ...current, [key]: value })); }
  // Search/filter reset intentionally preserves selection; drawer close owns dismissal and URL cleanup.
  function reset() { setQuery(""); setFilters(emptyFilters); setFocused(false); searchRef.current?.focus(); }

  return <section className="permission-workspace" data-ui-screen="buildings" data-view={view} aria-label="จัดการข้อมูลอาคาร">
    <div className="permission-toolbar permission-overview-toolbar">
      <PageHeader parent={{ label: "ภาพรวม", href: "/" }} breadcrumbMode="hidden" title="ข้อมูลอาคาร" description="ค้นหาอาคาร ตรวจสอบตำแหน่ง ค่าใช้จ่าย ใบเสนอราคา และเอกสารภายใน" actions={
        <div className="permission-commandbar" aria-label="เครื่องมือข้อมูลอาคาร">
        <div className="permission-search-actions ui-form-controls">
          <div className="permission-search">
            <span aria-hidden="true">⌕</span><input id={SEARCH_INPUT_ID} ref={searchRef} role="combobox" aria-expanded={searchOpen} aria-haspopup="listbox" aria-controls={searchOpen ? SEARCH_LISTBOX_ID : undefined} aria-activedescendant={activeSearchId} value={query} onChange={(event) => { setQuery(event.target.value.slice(0, 120)); setSuggestionIndex(-1); }} onFocus={() => setFocused(true)} onKeyDown={searchKeyDown}
              onBlur={() => window.setTimeout(() => setFocused(false), 130)} placeholder="ค้นหาอาคารด้วยชื่อภาษาไทยหรืออังกฤษ" aria-label="ค้นหาอาคาร" autoComplete="off" />
            {query && <button type="button" className="permission-search-clear" onClick={() => { setQuery(""); searchRef.current?.focus(); }} aria-label="ล้างการค้นหา">×</button>}
            {searchOpen && <div id={SEARCH_LISTBOX_ID} className="permission-autocomplete" role="listbox" aria-label="ผลการค้นหาอาคาร">{suggestions.length ? suggestions.map((item, index) => <button id={searchOptionId(item.id)} type="button" role="option" aria-selected={suggestionIndex === index} key={item.id} onMouseDown={(event) => event.preventDefault()} onClick={() => openBuilding(item)}><i className={`permission-status-dot ${statusClass(item.status)}`} /><span className="permission-autocomplete-copy"><TruncatedText text={item.nameTh} lines={1}/><TruncatedText text={[item.nameEn, item.area, item.status].filter(Boolean).join(" · ")} lines={1}/></span></button>) : <p>ไม่พบอาคารที่ตรงกับคำค้นหา</p>}</div>}
          </div>
        </div>
        <button ref={filterTriggerRef} type="button" className="permission-filter-toggle" aria-expanded={filtersOpen} aria-haspopup="dialog" aria-controls="permission-filters" onClick={() => setFiltersOpen((open) => !open)}>ตัวกรอง{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}<span aria-hidden="true">{filtersOpen ? "⌃" : "⌄"}</span></button>
        <div className="permission-view-toggle" role="group" aria-label="สลับมุมมอง"><button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>รายการ</button><button type="button" aria-pressed={view === "map"} onClick={() => setView("map")}>แผนที่</button></div>
        {canCreate && <Link className="btn-primary permission-create-action" href="/buildings/new">เพิ่มอาคาร</Link>}
        </div>
      } />
    </div>
    <details className="permission-overview-summary">
      <summary>
        <strong>สรุปอาคาร</strong>
        <span>{number(total)} อาคาร{aggregates ? ` · มีพิกัด ${number(aggregates.hasCoordinates)}` : " · เปิดดูรายละเอียดจากรายการที่โหลด"}</span>
      </summary>
      <div className="permission-overview-summary-values" aria-label="สรุปอาคารทั้งหมด">
        <div><strong>{number(total)}</strong><span>อาคารทั้งหมด</span></div>
        {statuses.map((status) => <div key={status}><strong>{aggregates ? number(aggregates.statuses[status] ?? 0) : `จาก ${number(loadedCount)} รายการที่โหลด`}</strong><StatusBadge label={statusLabel(status)} tone={statusTone(status)} /></div>)}
        <div><strong>{aggregates ? number(aggregates.hasCoordinates) : `จาก ${number(loadedCount)} รายการที่โหลด`}</strong><span>มีพิกัด</span></div>
      </div>
    </details>

    <Dialog open={filtersOpen} onOpenChange={setFiltersOpen} returnFocusRef={filterTriggerRef} title="ตัวกรองอาคาร" size="wide">
    {filtersOpen && <div id="permission-filters" className="permission-filterbar ui-form-controls" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", maxHeight: "60vh", overflowY: "auto" }}>
      {(Object.keys(fieldLabels) as FilterKey[]).map((key) => <label className="ui-field" key={key}>
        <span className="permission-filter-label ui-field-label">{fieldLabels[key]}</span>
        <select className="ui-building-field" value={filters[key]} onChange={(event) => setFilter(key, event.target.value)} aria-label={`กรองตาม${fieldLabels[key]}`}>
          <option value="">ทั้งหมด</option>
          {(key === "status" ? statuses : optionsFor(buildings, key)).map((value) => <option key={value} value={value}>{key === "status" ? statusLabel(value) : value}</option>)}
        </select>
      </label>)}
      <label className="permission-map-filter ui-field"><span className="permission-filter-label ui-field-label">จังหวัด</span><select className="ui-building-field" value={province} onChange={(event) => setProvince(event.target.value)} aria-label="กรองตามจังหวัด"><option value="">ทุกจังหวัด</option>{mapProvinces.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="permission-map-filter ui-field"><span className="permission-filter-label ui-field-label">มุมมอง</span><select className="ui-building-field" value={mode} onChange={(event) => setMode(event.target.value as typeof mode)} aria-label="เลือกมุมมองแผนที่"><option value="buildings">อาคาร</option><option value="status">สถานะอาคาร</option><option value="expense">ค่าใช้จ่ายตามเงื่อนไข</option><option value="heatmap">Heatmap</option></select></label>
      {(mode === "expense" || mode === "heatmap") && <label className="permission-map-filter ui-field"><span className="permission-filter-label ui-field-label">หมวดค่าใช้จ่าย</span><select className="ui-building-field" value={category} onChange={(event) => setCategory(event.target.value as BuildingMapExpenseCategory)} aria-label="กรองตามหมวดค่าใช้จ่าย">{categories.map((item) => <option key={item}>{item}</option>)}</select></label>}
      {mode === "heatmap" && <label className="permission-map-filter ui-field"><span className="permission-filter-label ui-field-label">ตัวชี้วัด</span><select className="ui-building-field" value={heatMetric} onChange={(event) => setHeatMetric(event.target.value as typeof heatMetric)} aria-label="เลือกตัวชี้วัดความหนาแน่น"><option value="building_count">จำนวนอาคาร</option><option value="fee_count">จำนวนรายการ</option><option value="amount">ยอดตามหมวด</option></select></label>}
      <label className="permission-map-filter ui-field"><span className="permission-filter-label ui-field-label">มีผลตั้งแต่</span><input className="ui-building-field" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} aria-label="กรองวันที่เริ่มต้น" /></label>
      <label className="permission-map-filter ui-field"><span className="permission-filter-label ui-field-label">ถึงวันที่</span><input className="ui-building-field" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} aria-label="กรองวันที่สิ้นสุด" /></label>
      <button type="button" className="permission-reset" onClick={reset} disabled={!query && activeFilterCount === 0}>รีเซ็ต</button>
      <div className="permission-saved-views-section"><SavedViews storageKey="permission-next:views:buildings:live" settings={{ query, ...filters }} isValidSettings={isBuildingSavedSettings} inputId="buildings-saved-view-name" apply={(next) => { const { query: nextQuery, ...nextFilters } = next; setQuery(nextQuery); setFilters(nextFilters); setView("list"); setSelection(new Set()); }}/></div>
    </div>}
    </Dialog>
    {selectedDetailFilters.length > 0 && <div className="permission-filter-chips" aria-label="ตัวกรองที่เลือก">
       {selectedDetailFilters.map((key) => <button type="button" key={key} onClick={() => setFilter(key, "")}>{fieldLabels[key]}: <TruncatedText text={filters[key]} lines={1}/> ×</button>)}
    </div>}


    {view === "map" && <section className="permission-unified-map" aria-label="แผนที่และรายการข้อมูลอาคาร">
      {truncated && <p className="permission-map-notice" role="status">โหลดแล้ว {number(loadedCount)} จาก {number(total)} อาคารในขอบเขต (สูงสุด {number(scopeCap)} อาคารต่อการโหลดแผนที่) โปรดจำกัดการค้นหาหรือจังหวัดเพื่อดูผลลัพธ์เฉพาะกลุ่ม; รายการที่เลือกอาจถูกโหลดเพิ่มเพื่อเปิดรายละเอียด</p>}
      <div className="permission-unified-map-grid"><div className="permission-unified-map-canvas"><LongdoMapCanvas apiKey={apiKey} points={mapPoints} selectedId={selectedId} heatmap={mode === "heatmap"} onSelect={(id) => { const item = mapVisible.find((building) => building.id === id); if (item) openBuilding(item); }} onFallbackToList={() => setView("list")} /></div></div>
    </section>}

    {view === "list" && <section className="permission-overview-list" aria-label="รายการอาคาร">
      <div className="permission-overview-list-head"><div><span>ข้อมูลอาคาร</span><h2>รายการอาคาร</h2></div><span>{number(visible.length)} รายการที่แสดง</span><label><input type="checkbox" aria-label="เลือกอาคารทุกแถวในหน้านี้" checked={visible.length > 0 && selectedVisible.length === visible.length} onChange={(event) => setSelection(event.target.checked ? new Set(visible.map((item) => item.id)) : new Set())}/> เลือกทั้งหมดในหน้านี้</label></div>
      <BulkBar selectedCount={selectedVisible.length} onClear={() => setSelection(new Set())} actions={canBulkUpdate && bulkAction ? [{ id: "permission-check", label: "ส่งตรวจ Permission", destructive: true, consequence: "สถานะของอาคารที่เลือกจะเปลี่ยนเป็น Check Permission", run: async () => { const result = await bulkAction(selectedVisible.map((item) => ({ id: item.id, key: item.code || item.nameTh }))); setBulkResult(result); setSelection(new Set(result.rows.filter((row) => row.outcome === "failed").map((row) => row.id))); if (result.successful) router.refresh(); return result; } }] : []}/>
      {bulkResult && <section className="permission-bulk-results" role="status" aria-label="ผลการเปลี่ยนสถานะอาคาร"><strong>{bulkResult.message}</strong>{bulkResult.rows.some((row) => row.outcome === "failed") && <ul>{bulkResult.rows.filter((row) => row.outcome === "failed").map((row) => <li key={row.id}><b>{row.key}</b><span>{row.reason || "ดำเนินการไม่สำเร็จ"}</span></li>)}</ul>}</section>}
      <div className="permission-overview-list-scroll">
        {visible.length ? <div className="permission-overview-grid">{visible.map((item) => <article className="permission-overview-card" key={item.id}>
          <input type="checkbox" aria-label={`เลือกอาคาร ${item.code || item.nameTh}`} checked={selection.has(item.id)} onChange={() => setSelection((current) => { const next = new Set(current); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; })}/>
          <button type="button" className="permission-overview-card-main" onClick={(event) => { returnFocusRef.current = event.currentTarget; openBuilding(item); }}><span className={`permission-status-dot ${statusClass(item.status)}`} /><span><strong><TruncatedText text={item.nameTh} lines={2}/></strong><small>{[item.code, item.nameEn, item.area].filter(Boolean).join(" · ")}</small></span></button>
          <div className="permission-overview-card-meta"><StatusBadge label={statusLabel(item.status)} tone={statusTone(item.status)} /><span>{item.boq?.fees.length ? `${item.boq.fees.length} รายการค่าใช้จ่าย` : "ยังไม่มีค่าใช้จ่าย"}</span></div>
          <div className="permission-overview-card-actions"><Link href={`/buildings/${item.id}`}>เปิดข้อมูล</Link>{item.canUpdateLocation && <Link href={`/buildings/${item.id}/edit`}>แก้ไข</Link>}</div>
        </article>)}</div> : <div className="permission-overview-empty" role="status"><strong>ไม่พบอาคารที่ตรงกับเงื่อนไข</strong><span>ลองเปลี่ยนคำค้นหาหรือล้างตัวกรอง</span><button type="button" onClick={reset}>ล้างการค้นหาและตัวกรอง</button></div>}
      </div>
    </section>}

    <Dialog open={Boolean(selected)} title={selected ? `รายละเอียด ${selected.nameTh}` : "รายละเอียดอาคาร"} className="permission-drawer" returnFocusRef={returnFocusRef} onOpenChange={open => { if (!open) dismiss(); }}>
       {selected && <><div className="permission-drawer-head"><div><small>รายละเอียดอาคาร</small><h2><TruncatedText text={selected.nameTh} lines={2}/></h2><TruncatedText className="permission-drawer-name-en" text={selected.nameEn || "ไม่มีชื่อภาษาอังกฤษ"} lines={2}/><div className="permission-list-tags">{[selected.group, selected.surveyType, selected.type, selected.installType].filter(Boolean).map((tag) => <em key={tag}><TruncatedText text={tag as string} lines={1}/></em>)}</div><Link className="secondary-action" href={`/buildings/${selected.id}`}>{copy.pages.buildings_id}</Link>{selected.canUpdateLocation && <Link className="secondary-action" href={`/buildings/${selected.id}/edit`}>{copy.buildingEditor.editTitle}</Link>}</div><button type="button" onClick={dismiss} aria-label="ปิดรายละเอียด">×</button></div>
         <div className="permission-drawer-summary"><div><span>สถานะ Permission</span><StatusBadge label={selected.status || "—"} tone={statusTone(selected.status)} /></div><div><span>พื้นที่ / จังหวัด</span><TruncatedText text={[selected.area, selected.province].filter(Boolean).join(" · ") || "—"} lines={2}/></div><div><span>ข้อมูลล่าสุด</span><TruncatedText text={selected.updateDate || "ไม่ระบุวันที่"} lines={1}/></div></div>
        {(!selected.wmPoint || selected.feeReviewRequired || invalidDuration || invalidHorizontal) && <div className="permission-drawer-alert" role="status"><strong>ข้อมูลที่ควรตรวจสอบ</strong>{!selected.wmPoint && <span>ยังไม่มีข้อมูลจุดเชื่อมต่อ WM</span>}{invalidDuration && <span>ระยะดำเนินการไม่ใช่จำนวนวัน</span>}{invalidHorizontal && <span>ระยะสายแนวนอนไม่ใช่จำนวนเมตร</span>}{selected.feeReviewRequired && <span>{copy.feedback.feeReview}</span>}</div>}
        <div className="permission-drawer-tabs" role="tablist" aria-label="รายละเอียดอาคาร">
          {detailTabs.map(([key, label]) => <button type="button" role="tab" id={`building-detail-tab-${key}`} aria-controls="building-detail-panel" tabIndex={tab === key ? 0 : -1} aria-selected={tab === key} key={key} onKeyDown={event => tabKeyDown(event, key)} onClick={() => selectTab(key)}>{label}{key === "documents" && documentState?.key === selected.id && documentState.status === "ready" ? ` (${documentState.files.length})` : ""}</button>)}
        </div>
        {copyMessage && <div className="permission-copy-status" role="status">{copyMessage}</div>}
        <div className="permission-drawer-content" role="tabpanel" id="building-detail-panel" aria-labelledby={`building-detail-tab-${tab}`} tabIndex={0}>
          {tab === "general" && <><h3>ข้อมูลการติดตั้ง</h3><dl className="permission-info-grid">
            <Info label="ทำเล / โซน" value={selected.location}/><Info label="ระยะดำเนินการ Permission" value={durationDays}/>
           <Info label="จุดเชื่อมต่อ (WM)" value={selected.wmPoint}/><Info label="ตู้เชื่อมต่อ" value={selected.enclosure}/>
            <Info label="ระยะสายแนวนอนสูงสุด" value={horizontalMeters}/><Info label="ที่อยู่" value={selected.address}/>
           </dl>{selected.lat !== null && selected.lng !== null && <div className="permission-coordinate"><span>พิกัด</span><code>{selected.lat}, {selected.lng}</code><button type="button" onClick={() => void copyValue("พิกัด", `${selected.lat}, ${selected.lng}`)}>คัดลอกพิกัด</button></div>}{selected.remark && <details className="permission-remark"><summary>หมายเหตุจากข้อมูลเดิม</summary><TruncatedText text={selected.remark} lines={3}/></details>}
          {!selected.location && !durationDays && !selected.wmPoint && !selected.enclosure && !horizontalMeters && !selected.address && !selected.remark && <p className="permission-empty-inline">ยังไม่มีข้อมูลการติดตั้งเพิ่มเติม</p>}</>}
          {tab === "contact" && <><h3>ผู้ติดต่อ</h3><div className="permission-contact">
             {splitValues(selected.contact, /[,/]/).length > 0 && <div className="permission-contact-name"><span>ชื่อผู้ติดต่อ</span><TruncatedText text={splitValues(selected.contact, /[,/]/).join(" / ")} lines={2}/></div>}
             {[...splitValues(selected.phone, /[,/]/), ...splitValues(selected.mobile, /[,/]/)].map((value, index) => <div key={`${value}-${index}`}><TruncatedText text={value} lines={1}/><span className="permission-contact-actions"><a href={`tel:${value.replace(/[^+\d]/g, "")}`}>โทร</a><button type="button" onClick={() => void copyValue("หมายเลขโทรศัพท์", value)}>คัดลอก</button></span></div>)}
             {splitValues(selected.email, /[,;]/).map((value) => <div key={value}><TruncatedText className="text-safe" text={value} lines={2}/><span className="permission-contact-actions"><a href={`mailto:${value}`}>ส่งอีเมล</a><button type="button" onClick={() => void copyValue("อีเมล", value)}>คัดลอก</button></span></div>)}
            {!selected.contact && !selected.phone && !selected.mobile && !selected.email && <p className="permission-empty-inline">ยังไม่มีข้อมูลผู้ติดต่อ</p>}
          </div></>}
          {tab === "fee" && <><h3>ค่าใช้จ่ายของอาคาร</h3>{selected.feeReviewRequired && <p className="permission-data-warning">มีค่าดิบจากต้นทางบางรายการที่ยังตรวจสอบรูปแบบไม่ผ่าน จึงแสดงแยกไว้ด้านล่าง และไม่นำรายการเหล่านั้นไปคำนวณรวมเป็นยอด</p>}
            {selected.boq?.fees.some((fee) => fee.calculation_type === "revenue_share" ? fee.rate : fee.amount) ? <>
               {feeGroups.map((group) => { const fees = selected.boq?.fees.filter((fee) => feeInGroup(fee, group.type) && (fee.calculation_type === "revenue_share" ? fee.rate : fee.amount)) ?? []; return fees.length ? <section key={group.type} className="permission-fee-group"><h4><TruncatedText text={group.title} lines={1}/><span>{fees.length} รายการ</span></h4><div>{fees.map((fee) => <div key={fee.key}><span><TruncatedText text={fee.label} lines={2}/><small>{fee.calculation_type === "revenue_share" ? `ส่วนแบ่งรายได้${fee.revenue_period === "annual" ? "รายปี" : "รายเดือน"}` : fee.unit !== "ครั้ง" ? `อัตราต่อ${fee.unit}` : fee.cost_type}</small></span><strong><TruncatedText text={fee.calculation_type === "revenue_share" ? `${number(fee.rate ?? 0)}%` : `${number(fee.amount ?? 0)} บาท`} lines={1}/></strong></div>)}</div></section> : null; })}
              <p className="permission-fee-note">ยอดมีรอบการชำระและหน่วยต่างกัน จึงไม่รวมเป็นยอดเดียว</p>
            </> : !selected.feeReviewRequired && <p className="permission-empty-inline">ยังไม่มีข้อมูลค่าใช้จ่าย</p>}
             {selected.feeReviewRequired && selected.feeReviewValues.length > 0 && <section className="permission-fee-group permission-fee-review"><h4>รายการรอตรวจสอบ<span>{selected.feeReviewValues.length} รายการ</span></h4><div>{selected.feeReviewValues.map((fee) => <div key={fee.sourceField}><span><TruncatedText text={fee.label} lines={2}/><small>ค่าจากต้นทาง</small></span><TruncatedText className="text-safe" text={fee.rawValue} lines={2}/></div>)}</div></section>}
          </>}
          {tab === "documents" && <><div className="permission-doc-heading"><h3>{copy.feedback.documentTitle}</h3><button type="button" onClick={retryDocuments} disabled={documentState?.status === "loading"}>ค้นหาใหม่</button></div>
            {documentState?.key !== selected.id || documentState.status !== "ready" ? <div className={`permission-doc-state ${documentState?.status === "error" ? "error" : ""}`} role="status"><strong>{documentState?.key === selected.id ? documentState.message : "กำลังค้นหาเอกสาร…"}</strong>{documentState?.status === "error" && <button type="button" onClick={retryDocuments}>ลองอีกครั้ง</button>}</div> :
               (["dwg", "pdf", "image"] as const).map((category) => { const files = documentState.files.filter((file) => file.category === category); return files.length ? <section key={category} className="permission-doc-group"><h4>{categoryLabels[category]} <span>{files.length}</span></h4>{files.map((file, index) => <div key={`${file.name}-${index}`} className="permission-doc-row"><span className="permission-doc-ext">{file.extension.toUpperCase()}</span><div><TruncatedText className="text-safe" text={file.name} lines={2}/><small>{formatBytes(file.size)} · {formatDate(file.modifiedAt)}</small></div><a href={file.href} download={file.name}>ดาวน์โหลด</a></div>)}</section> : null; })}
          </>}
        </div>
        <div className="permission-drawer-actions"><span>{copy.feedback.readOnly}</span><div><button type="button" onClick={dismiss}>ปิด</button></div></div>
      </>}
    </Dialog>
  </section>;
}

function Info({ label, value }: { label: string; value: string }) { return value ? <div><dt>{label}</dt><dd><TruncatedText text={value} lines={3}/></dd></div> : null; }
function splitValues(value: string, separator: RegExp) { return value.split(separator).map((item) => item.trim()).filter(Boolean); }
function feeInGroup(fee: NonNullable<PermissionBuildingRow["boq"]>["fees"][number], group: string) {
  if (group === "OPEX_ANNUAL") return fee.cost_type === "OPEX" && (fee.source_field === "annual_fee" || fee.revenue_period === "annual");
  if (group === "OPEX_MONTHLY") return fee.cost_type === "OPEX" && fee.source_field !== "annual_fee" && fee.revenue_period !== "annual";
  return fee.cost_type === group;
}
function statusClass(status: string) { return status === "Permission Confirmed" ? "status-confirmed" : status === "MOU" ? "status-mou" : status === "อาคารปิดถาวร" ? "status-closed" : "status-check"; }

