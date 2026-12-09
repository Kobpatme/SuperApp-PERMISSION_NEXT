"use client";
import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import {useSearchParams} from "next/navigation";
import {PageHeader} from "@/components/ui/page-header";
import rollout from "@/modules/permission-out/rollout.module.css";
import {DatasetWorkspace} from "@/components/map-workspace/dataset-workspace";
import {NetworkMap,type MapSite} from "@/components/map-workspace/network-map";
import {styles,Field,ErrorMessage,Button,readWorkspaceApi} from "@/components/map-workspace/ui";
import {ConfirmDialog} from "@/components/ui/dialog";
import {ErrorState,type ErrorInfo} from "@/components/ui/error-state";
import { workspaceErrorCopy } from "@/lib/workspace-error-copy";
import {copy} from "@/lib/copy";
import {useUnsavedGuard} from "@/lib/use-unsaved-guard";
import type {Site,RouteLine} from "@/modules/permission-out/domain";
const api="/api/site-facility/";
type ApiFailureBody={code?:unknown;requestId?:unknown};
class SiteRequestError extends Error{readonly info:ErrorInfo;constructor(info:ErrorInfo){super("Site request failed");this.info=info;}}
const siteErrorInfo=(error:unknown):ErrorInfo=>error instanceof SiteRequestError?error.info:{};
const readApi=async<T,>(path:string,init?:RequestInit):Promise<T>=>{
 const response=await fetch(api+path,{...init,cache:"no-store"});let value:unknown;
 try{value=await response.json();}catch{value=null;}
 if(!response.ok){const body:ApiFailureBody=value&&typeof value==="object"?value:{};throw new SiteRequestError({status:response.status,code:typeof body.code==="string"?body.code:undefined,requestId:typeof body.requestId==="string"?body.requestId:response.headers.get("x-request-id")??undefined});}
 return value as T;
};
const post=<T,>(path:string,value:unknown)=>readApi<T>(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(value)});
type SiteResult={rows:{datasetId:string;baseVersion:string;key:string;data:Site;editVersion:number;opex:string|null}[];total:number;withoutCoordinates:number;yearly:string|null;monthly:string|null;groups:{name:string;count:number;yearly:string}[];page:number};
export function SiteFacilityWorkspace({view="sites",permissions,canViewRoutes=false}:{view?:string;permissions:string[];canViewRoutes?:boolean}){
 const [toolbarTarget,setToolbarTarget]=useState<HTMLDivElement|null>(null);
 const can=(code:string)=>permissions.includes("*")||permissions.includes(`site_facility.${code}`);
 return <div className={`${styles.workspace} ${rollout.workspace}`} data-ui-screen="site-facility">
  <PageHeader title={view==="datasets"?copy.glossary.siteFacility.split(" (")[0]:copy.glossary.siteFacilityDesign.split(" (")[0]} parent={{label:"ภาพรวม",href:"/"}} actions={view!=="datasets"&&can("site.read")?<div ref={setToolbarTarget} className="ui-map-header-tools"/>:undefined}/>
  {view==="datasets"?(can("dataset.manage")?<DatasetWorkspace moduleId="site-facility" canPublish={can("dataset.publish")} canDownload={can("opex.read")}/>:<p>คุณไม่มีสิทธิ์จัดการชุดข้อมูลไซต์</p>):<Sites canRead={can("site.read")} canUpdate={can("site.update")} canComment={can("comment.create")} canExport={can("report.export")} canViewRoutes={canViewRoutes} showReport={view==="reports"} toolbarTarget={toolbarTarget}/>}
 </div>;
}
function Sites({ canRead, canUpdate, canComment, canExport,canViewRoutes,showReport=false,toolbarTarget }: { canRead: boolean; canUpdate: boolean; canComment: boolean; canExport: boolean;canViewRoutes:boolean;showReport?:boolean;toolbarTarget:HTMLElement|null }) {
  const initialParams = useSearchParams();
  const [facets,setFacets]=useState<Record<string,string[]>>({});
  useEffect(()=>{let active=true;readApi<Record<string,string[]>>("site-options").then(r=>{if(active)setFacets(r);}).catch(()=>{});return()=>{active=false;};},[]);
  const [mapRows,setMapRows]=useState<MapSite[]>([]),[mapLimited,setMapLimited]=useState(false),[mapError,setMapError]=useState<ErrorInfo|null>(null);
  const [notices,setNotices]=useState<{id:string;key:string;body:string}[]>([]);
  useEffect(()=>{let active=true;const refresh=()=>readApi<typeof notices>("notifications").then(r=>{if(active)setNotices(r);}).catch(()=>{});void refresh();const timer=setInterval(()=>{if(document.visibilityState==="visible")void refresh();},60000);return()=>{active=false;clearInterval(timer);};},[]);
  const initialQuery={ q: initialParams.get("q") ?? "", page: "1" };
  const [query, setQuery] = useState<Record<string, string>>(initialQuery), [requestQuery, setRequestQuery] = useState<Record<string,string>>(initialQuery), [result, setResult] = useState<SiteResult | null>(null), [error, setError] = useState<ErrorInfo | null>(null), [busy, setBusy] = useState(true), [searching,setSearching]=useState(true), [selected, setSelected] = useState<SiteResult["rows"][number] | null>(null), [revision, setRevision] = useState(0), [retry,setRetry]=useState(0);
  useEffect(()=>{if(query===requestQuery)return;const timer=window.setTimeout(()=>setRequestQuery(query),275);return()=>window.clearTimeout(timer);},[query,requestQuery]);
  useEffect(() => { if (!canRead) return; const controller=new AbortController();
    const tableRequest=readApi<SiteResult>(`sites?${new URLSearchParams(requestQuery)}`,{signal:controller.signal});
    const mapRequest=readApi<SiteResult & {mapLimited:boolean}>(`sites/map?${new URLSearchParams(requestQuery)}`,{signal:controller.signal});
    tableRequest.then(r=>{if(!controller.signal.aborted){setResult(r);setError(null);}}).catch(cause=>{if(!controller.signal.aborted)setError(siteErrorInfo(cause));});
    mapRequest.then(m=>{if(!controller.signal.aborted){setMapRows(m.rows.map(row=>({...row.data,datasetId:row.datasetId})));setMapLimited(m.mapLimited);setMapError(null);}}).catch(cause=>{if(!controller.signal.aborted)setMapError(siteErrorInfo(cause));});
    Promise.allSettled([tableRequest,mapRequest]).finally(()=>{if(!controller.signal.aborted){setBusy(false);setSearching(false);}}); return () => controller.abort(); }, [requestQuery, revision, retry, canRead]);
  const [focused,setFocused]=useState<MapSite|null>(null),[routes,setRoutes]=useState<RouteLine[]>([]),[showRoutes,setShowRoutes]=useState(false),[routeError,setRouteError]=useState("");
  useEffect(()=>{if(!showRoutes||!canViewRoutes)return;let active=true;readWorkspaceApi<{items:RouteLine[]}>("/api/permission-out/","network").then(r=>{if(active){setRoutes(r.items);setRouteError("");}}).catch(()=>{if(active)setRouteError("โหลดเส้นทาง MOD 1 ไม่สำเร็จ กรุณาตรวจสิทธิ์หรือเปิดใช้งานโมดูล");});return()=>{active=false;};},[showRoutes,canViewRoutes]);
  const openSite=useCallback(async(site:MapSite)=>{setFocused(site);try{setSelected(await readApi<SiteResult["rows"][number]>(`sites/${site.datasetId}?${new URLSearchParams({key:site.key})}`));}catch(cause){setError(siteErrorInfo(cause));}},[]);
  if (!canRead) return <p>คุณไม่มีสิทธิ์ดูข้อมูลไซต์</p>;
  return <>
    <div className={styles.canvas}>
        {mapError&&<ErrorState embedded error={mapError} digest={mapError.requestId} reset={()=>{setMapError(null);setRetry(value=>value+1);}}/>}
        <NetworkMap title="แผนที่ Site Facility" sites={mapRows} routes={showRoutes?routes:undefined} selectedSite={focused} onSiteSelect={openSite} toolbarTarget={toolbarTarget} filterOverlay={
          <details open className="ui-map-filter-card" aria-label="ตัวกรอง Site Facility">
            <summary><h2>ค้นหาและกรองไซต์</h2><span className="ui-map-filter-toggle">ย่อ / ขยาย</span></summary>
            <div className="ui-map-filter-body">
              <div className="ui-map-filter-fields">{[["q","ค้นหา Site Code หรือชื่อ"],["regional","ภาค"],["area","พื้นที่"],["province","จังหวัด"],["grade","เกรด"],["type","ประเภท"],["owner","เจ้าของ"]].map(([key, title]) => <Field key={key} label={title}><input list={key==="q"?undefined:`pout-${key}-options`} value={query[key] ?? ""} onChange={e => {setQuery({ ...query, [key]: e.target.value, page: "1" });setBusy(true);setSearching(true);}} />{key!=="q"&&<datalist id={`pout-${key}-options`}>{facets[key]?.map(value=><option key={value} value={value}/>)}</datalist>}</Field>)}</div>
              {error&&<ErrorState embedded error={error} digest={error.requestId} reset={()=>{setBusy(true);setSearching(true);setRetry(value=>value+1);}}/>}
              {canViewRoutes&&<label className="ui-map-filter-check"><input type="checkbox" checked={showRoutes} onChange={e=>setShowRoutes(e.target.checked)}/>แสดงเส้นทาง PEA / UFM</label>}
              <ErrorMessage error={routeError}/>
              <div className="ui-map-filter-footer"><span role="status">{searching?"กำลังค้นหา…":result?`พบ ${result.total.toLocaleString("th-TH")} ไซต์`:"กำลังโหลดไซต์…"}</span><Button onClick={()=>setQuery({q:"",page:"1"})}>ล้างตัวกรองไซต์</Button></div>
            </div>
          </details>
        }/>
        <p>เลือกจุดไซต์บนแผนที่หรือรายการด้านล่างเพื่อเปิดรายละเอียด{mapLimited?" · แผนที่แสดงสูงสุด 5,000 ไซต์ กรุณากรองเพิ่ม":""}</p>
        {result&&<p>ไม่มีพิกัด {result.withoutCoordinates.toLocaleString("th-TH")} ไซต์</p>}
        {result?.yearly!==null&&result?.yearly!==undefined&&<p>OPEX รายปี {result.yearly} บาท · รายเดือน {result.monthly} บาท (ตามตัวกรองทั้งหมด)</p>}
        {canExport&&<a className="ui-button ui-button-secondary" href={`${api}sites/export?${new URLSearchParams(query)}`}>ส่งออก CSV ตามตัวกรองทั้งหมด</a>}
    </div>
    <section className={styles.panel} aria-label="ข้อมูลประกอบไซต์">
      <details><summary>ความคิดเห็นใหม่ {notices.length >= 100 ? "100+" : notices.length}</summary><ul>{notices.map(n=><li key={n.id}><Button onClick={()=>setQuery({...query,q:n.key,page:"1"})}>{n.key}</Button> {n.body}</li>)}</ul><Button onClick={()=>post<typeof notices>("notifications",{}).then(setNotices).catch(cause=>setError(siteErrorInfo(cause)))}>อ่านทั้งหมดแล้ว</Button></details>
      {result&&result.yearly!==null&&<details open={showReport||undefined}><summary>รายงาน OPEX ตามกลุ่ม</summary><Field label="จัดกลุ่มรายงาน"><select value={query.groupBy ?? "province"} onChange={e=>setQuery({...query,groupBy:e.target.value,page:"1"})}><option value="province">จังหวัด</option><option value="area">พื้นที่</option><option value="owner">เจ้าของ</option><option value="grade">เกรด</option><option value="type">ประเภท</option></select></Field><div className={styles.table}><table className="ui-table"><caption>OPEX รายปีตามตัวกรองทั้งหมด</caption><thead><tr><th scope="col">กลุ่ม</th><th scope="col">ไซต์</th><th scope="col">บาทต่อปี</th></tr></thead><tbody>{result.groups?.map(g=><tr key={g.name}><th scope="row">{g.name || "ไม่ระบุ"}</th><td>{g.count}</td><td>{g.yearly}</td></tr>)}</tbody></table></div></details>}
    </section>
    {result&&<section className={styles.panel} aria-busy={busy}><h2>รายการ Site Facility</h2>      <div className={styles.table} tabIndex={0} role="region" aria-label="รายการไซต์"><table className="ui-table"><caption>Site Facility — หน้า {result.page}</caption><thead><tr>{["Site Code","ชื่อ","จังหวัด","เกรด","ประเภท",...(result.yearly !== null ? ["OPEX รายปี"] : [])].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{result.rows.map(row => <tr key={`${row.datasetId}:${row.key}`}><th scope="row"><Button className={styles.linkButton} onClick={() => {setFocused({...row.data,datasetId:row.datasetId});setSelected(row);}}>{row.data.code||row.key}</Button></th><td>{row.data.name}</td><td>{row.data.province}</td><td>{row.data.grade}</td><td>{row.data.type}</td>{result.yearly !== null && <td>{row.opex ?? "ไม่ระบุ"}</td>}</tr>)}</tbody></table>{!result.rows.length && <p>ไม่พบไซต์ตามตัวกรอง</p>}</div><div className={styles.actions}><Button disabled={result.page <= 1 || busy} onClick={() => setQuery({ ...query, page: String(result.page - 1) })}>ก่อนหน้า</Button><span>หน้า {result.page} / {Math.max(1, Math.ceil(result.total / 50))}</span><Button disabled={result.page * 50 >= result.total || busy} onClick={() => setQuery({ ...query, page: String(result.page + 1) })}>ถัดไป</Button></div></section>}
        {selected && <SiteDetail row={selected} canUpdate={canUpdate} canComment={canComment} canOpex={result?.yearly!==null} onClose={() => setSelected(null)} onSaved={() => { setSelected(null); setRevision(r => r + 1); }} />}

  </>;
}

function SiteDetail({ row, canUpdate, canComment, canOpex, onClose, onSaved }: { row: SiteResult["rows"][number]; canUpdate: boolean; canComment: boolean;canOpex:boolean; onClose: () => void; onSaved: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [comments, setComments] = useState<{ id: string; body: string; actor: string }[]>([]), [confirmArchive, setConfirmArchive] = useState(false), [dirty, setDirty] = useState(false), guard = useUnsavedGuard({ dirty, busy, onConfirm: () => { setDirty(false); onClose(); } });
  const requestClose = () => { if (guard.mayLeave()) onClose(); else guard.requestLeave("cancel"); };
  const load = useCallback(() => readApi<{ id: string; body: string; actor: string }[]>(`comments/${row.datasetId}?${new URLSearchParams({ key: row.key })}`), [row]);
  useEffect(() => {
    const element=dialog.current,opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    let active=true;element?.showModal();load().then(rows=>{if(active)setComments(rows);}).catch(e=>{if(active)setError(workspaceErrorCopy(e));});
    return()=>{active=false;if(opener?.isConnected)opener.focus();};
  }, [load]);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = new FormData(e.currentTarget); setBusy(true); setError("");
    try { await post(`sites/${row.datasetId}`, { key: row.key, expectedVersion: row.editVersion, baseVersion:row.baseVersion,...(canOpex?{opex:form.get("opex")||null}:{}), site: { ...row.data, ...Object.fromEntries(form), latitude: form.get("latitude") ? Number(form.get("latitude")) : null, longitude: form.get("longitude") ? Number(form.get("longitude")) : null } }); setDirty(false); onSaved(); } catch (err) { setError(workspaceErrorCopy(err)); } finally { setBusy(false); }
  }
  async function comment(e: FormEvent<HTMLFormElement>) { e.preventDefault(); const form = e.currentTarget, data = new FormData(form); setBusy(true); try { await post(`comments/${row.datasetId}`, { key: row.key, body: data.get("body") }); setComments(await load()); form.reset(); } catch (err) { setError(workspaceErrorCopy(err)); } finally { setBusy(false); } }
  async function archiveSite() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await post(`sites/${row.datasetId}`, { key: row.key, site: row.data, expectedVersion: row.editVersion, baseVersion: row.baseVersion, archived: true });
      setConfirmArchive(false);
      onSaved();
    } catch (e) { setError(workspaceErrorCopy(e)); }
    finally { setBusy(false); }
  }
  return <><dialog ref={dialog} className={styles.dialog} data-dialog-size="wide" onCancel={(event)=>{event.preventDefault();requestClose();}} onClose={()=>{}} aria-labelledby="site-title"><div className={styles.actions}><h2 id="site-title">{row.data.code||row.key} — {row.data.name}</h2><Button onClick={requestClose} aria-label="ปิดรายละเอียดไซต์">ปิด</Button></div><ErrorMessage error={error} /><form onSubmit={save} onChange={()=>canUpdate&&setDirty(true)}><div className={styles.columns}>{[["code","Site Code"],["name","ชื่อไซต์"],["regional","ภาค"],["area","พื้นที่"],["province","จังหวัด"],["grade","เกรด"],["type",copy.glossary.typeOfDigit],["siteType",copy.glossary.siteType],["district","อำเภอ / เขต"],["nodeEquipment","อุปกรณ์โครงข่าย"],["customers","จำนวนลูกค้า"],["remark","หมายเหตุ"],["owner","เจ้าของ"],["latitude","ละติจูด"],["longitude","ลองจิจูด"]].map(([name, title]) => <Field key={name} label={title}><input name={name} defaultValue={String(row.data[name as keyof Site] ?? "")} readOnly={!canUpdate} /></Field>)}{canOpex&&<Field label="OPEX รายปี (บาท)"><input name="opex" defaultValue={row.opex??""} readOnly={!canUpdate} inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?"/></Field>}</div>{Object.keys(row.data.properties).length > 0 && <details><summary>ข้อมูลประกอบจากไฟล์</summary><dl>{Object.entries(row.data.properties).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || "—"}</dd></div>)}</dl></details>}{canUpdate && <Button type="submit" disabled={busy}>บันทึกการแก้ไข</Button>}</form>{canUpdate&&<Button disabled={busy} onClick={()=>setConfirmArchive(true)}>เก็บไซต์เข้าประวัติ</Button>}<h3>ความคิดเห็น</h3><ul className={styles.list}>{comments.map(c => <li key={c.id}><p>{c.body}</p><small>{c.actor}</small></li>)}</ul>{canComment && <form onSubmit={comment}><Field label="ความคิดเห็นใหม่"><textarea name="body" required maxLength={2000} /></Field><Button type="submit" disabled={busy}>เพิ่มความคิดเห็น</Button></form>}</dialog><ConfirmDialog open={confirmArchive} title="เก็บไซต์เข้าประวัติหรือไม่" consequence="ไซต์นี้จะออกจากรายการของเวอร์ชันปัจจุบัน แต่ข้อมูลต้นฉบับและความคิดเห็นทั้งหมดจะยังคงอยู่" confirmLabel="เก็บเข้าประวัติ" pending={busy} onCancel={()=>setConfirmArchive(false)} onConfirm={()=>void archiveSite()}/><ConfirmDialog open={guard.leaveIntent!==null} title="ทิ้งการแก้ไขไซต์หรือไม่" consequence="ข้อมูลที่แก้ไขไว้ยังไม่ได้บันทึก หากออกตอนนี้จะต้องกรอกใหม่" confirmLabel="ทิ้งการแก้ไขและปิด" pending={busy} onCancel={guard.cancelLeave} onConfirm={guard.confirmLeave}/></>;
}
