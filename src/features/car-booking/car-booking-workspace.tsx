"use client";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { sessionFetch } from "@/lib/session-fetch";
import { ButtonLink } from "@/components/ui/button";
import { useCallback,useEffect,useRef,useState,type KeyboardEvent } from "react";

import { bangkokInput,bangkokISO,bookingStatus,returnParkingFloor,thaiCarDate } from "@/lib/car-booking-display";
import { CarBookingDialog } from "./car-booking-dialog";
import { CarJourneyMap } from "./car-journey-map";
import { CarCalendar,type CarCalendarEvent } from "./car-calendar";
import { CarReports } from "./car-reports";
import { carCalendarBounds,type CarCalendarView } from "@/lib/car-booking-calendar";
import { StatusBadge } from "@/components/ui/status-badge";
import { TableRegion } from "@/components/ui/table-region";
import { ConfirmDialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form";
export type Vehicle={car_id:string;license_plate:string;parking_floor:string|null;latest_mileage:string;is_active:boolean;last_user:string;using_now:boolean};
export type Reservation={id:string;userId:string;employeeName:string;carId:string;destination:string;startTime:string;endTime:string;status:string;startMileage:string;actualReturnTime:string|null};
export type JourneyLog={id:string;logTime:string;logType:string;location:string;mileage:string;note:string;fuelLiters:string|null;fuelAmount:string|null;gpsLatitude:string|null;gpsLongitude:string|null;gpsAccuracyMeters:string|null};
type CalendarEvent=CarCalendarEvent;
type PageResponse<T>={data:T[];message?:string;page?:{nextOffset:number|null;nextCursor?:string|null;previousCursor?:string|null;total?:number}};
type Dialog={kind:"return"|"log"|"logs"|"gps"|"car"|"cancel";booking?:Reservation;car?:Vehicle};
export async function carRequest<T>(path:string,method="GET",body?:unknown):Promise<T> {
  const response=await sessionFetch(path,{method,cache:"no-store",headers:body===undefined?undefined:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
  const result=await response.json();if(!response.ok)throw new Error(result.message || "ไม่สามารถโหลดข้อมูลได้ กรุณาลองใหม่");return result.data;
}
const tabs=[{id:"book",label:"จองรถ"},{id:"mine",label:"รายการของฉัน"},{id:"return",label:"คืนรถ"},{id:"calendar",label:"ปฏิทิน"},{id:"vehicles",label:"ข้อมูลรถ"}] as const;
const adminTabs=[{id:"admin",label:"จัดการรถ"},{id:"all",label:"การจองทั้งหมด"},{id:"parking",label:"ชั้นจอด"},{id:"reports",label:"รายงาน OSP"},{id:"dashboard",label:"แดชบอร์ด"}] as const;
export function getCarBookingTabs(admin:boolean){return admin?[...tabs,...adminTabs]:[...tabs];}
type CarBookingTab = { id: string; label: string };
const isAdminTab=(id:string)=>adminTabs.some(item=>item.id===id);
export function CarBookingTabs({items,selected,disabled,onSelect,label="เมนูระบบจองรถ",className=""}:{items:readonly CarBookingTab[];selected:string;disabled:boolean;onSelect:(id:string)=>void;label?:string;className?:string}) {
 const onKeyDown=(event:KeyboardEvent<HTMLButtonElement>)=>{
  if(!["ArrowRight","ArrowDown","ArrowLeft","ArrowUp","Home","End"].includes(event.key))return;
  event.preventDefault();
  const controls=Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(':scope > [role="tab"]')??[]);
  const current=controls.indexOf(event.currentTarget);
  const previous=event.key==="ArrowLeft"||event.key==="ArrowUp";
  const next=event.key==="Home"?0:event.key==="End"?controls.length-1:(current+(previous?-1:1)+controls.length)%controls.length;
  controls[next]?.focus();
  const item=items[next];
  if(item)onSelect(item.id);
 };
 return <div className={`cb-tablist ${className}`.trim()} role="tablist" aria-label={label}>{items.map((item,index)=>{const active=selected===item.id;const tabStop=active||(!items.some(candidate=>candidate.id===selected)&&index===0);return <Button key={item.id} id={`car-booking-tab-${item.id}`} type="button" role="tab" disabled={disabled} variant={active?"primary":"ghost"} aria-selected={active} aria-controls={`car-booking-panel-${item.id}`} tabIndex={tabStop?0:-1} onKeyDown={onKeyDown} onClick={()=>onSelect(item.id)}>{item.label}</Button>;})}</div>;
}
export function CarBookingNavigation({admin,selected,disabled,onSelect}:{admin:boolean;selected:string;disabled:boolean;onSelect:(id:string)=>void}) {
 const adminSelected=isAdminTab(selected);
 const [adminOpen,setAdminOpen]=useState(()=>adminSelected);
 const adminVisible=adminOpen||adminSelected;
 return <div className="cb-navigation">
  <CarBookingTabs items={tabs} selected={selected} disabled={disabled} onSelect={onSelect}/>
  {admin&&<div className="cb-admin-navigation">
   <Button type="button" variant="ghost" disabled={disabled} aria-expanded={adminVisible} aria-controls="car-booking-admin-tabs" onClick={()=>{if(!adminSelected)setAdminOpen(open=>!open);}}>งานผู้ดูแล</Button>
   <div id="car-booking-admin-tabs" hidden={!adminVisible}><CarBookingTabs items={adminTabs} selected={selected} disabled={disabled} onSelect={onSelect} label="งานผู้ดูแลระบบจองรถ" className="cb-admin-tablist"/></div>
  </div>}
 </div>;
}
export function CarBookingWorkspace({userId,admin,canManageAccess}:{userId:string;admin:boolean;canManageAccess:boolean}) {
 const [tab,setTab]=useState("book"),[cars,setCars]=useState<Vehicle[]>([]),[bookings,setBookings]=useState<Reservation[]>([]),[calendar,setCalendar]=useState<CalendarEvent[]>([]),[floors,setFloors]=useState<string[]>([]),[floorVersion,setFloorVersion]=useState(1);
 const [month,setMonth]=useState(()=>bangkokInput().slice(0,7)),[start,setStart]=useState(()=>bangkokInput()),[end,setEnd]=useState(()=>bangkokInput(new Date(Date.now()+3600000))),[available,setAvailable]=useState<Vehicle[]|null>(null),[availableRange,setAvailableRange]=useState(""),[selectedCar,setSelectedCar]=useState(""),[destination,setDestination]=useState("");
 const [calendarDate,setCalendarDate]=useState(()=>bangkokInput().slice(0,10)),[calendarView,setCalendarView]=useState<CarCalendarView>("month");
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[]);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[message,setMessage]=useState(""),[error,setError]=useState(""),[dialog,setDialog]=useState<Dialog|null>(null),[query,setQuery]=useState(""),[status,setStatus]=useState("all"),[floorText,setFloorText]=useState("");
 const [acceptNewBookings,setAcceptNewBookings]=useState(true);
 const refreshSequence=useRef({value:0});
 const floorDirty=useRef(false),mutationPending=useRef(false);
 const floorSnapshot=useRef({floors:[] as string[],version:1});
 const [discardFloors,setDiscardFloors]=useState(false);
 const range=useCallback(()=>{
  const [year,number]=month.split("-").map(Number);return `start=${encodeURIComponent(new Date(Date.UTC(year,number-1,1)-7*3600000).toISOString())}&end=${encodeURIComponent(new Date(Date.UTC(year,number,1)-7*3600000).toISOString())}`;
 },[month]);
 const calendarRange=useCallback(()=>{const bounds=carCalendarBounds(calendarDate,calendarView);return `start=${encodeURIComponent(bounds.start)}&end=${encodeURIComponent(bounds.end)}`;},[calendarDate,calendarView]);
 const refresh=useCallback(async()=>{
  const sequence=++refreshSequence.current.value;setLoading(true);setError("");
  try {
   const reservations=async(filter:string)=>{
    const rows:Reservation[]=[];let after:string|null=null;
    do{
      const cursor=after?`&after=${encodeURIComponent(after)}`:"";
      const response:Response=await sessionFetch(`/api/car-booking/bookings?${filter}&pageSize=1000${cursor}`,{cache:"no-store"});const result:PageResponse<Reservation>=await response.json();if(!response.ok)throw new Error(result.message || "โหลดการจองไม่สำเร็จ");
      rows.push(...result.data);after=result.page?.nextCursor??null;
    }while(after!==null);
    return rows;
   };
   const resources=await Promise.allSettled([reservations(range()),reservations("view=active"),carRequest<Vehicle[]>("/api/car-booking/cars"),carRequest<CalendarEvent[]>(`/api/car-booking/calendar?${calendarRange()}`),carRequest<{floors:string[];version:number;acceptNewBookings:boolean}>("/api/car-booking/settings")]);
   if(sequence!==refreshSequence.current.value)return;
   const nextErrors:Record<string,string>={};
   const read=(index:number,key:string)=>{const result=resources[index];if(result.status==="fulfilled")return result.value;nextErrors[key]=result.reason instanceof Error?result.reason.message:"โหลดส่วนนี้ไม่สำเร็จ";return undefined;};
   const monthly=read(0,"bookings") as Reservation[]|undefined,active=read(1,"activeBookings") as Reservation[]|undefined,vehicles=read(2,"vehicles") as Vehicle[]|undefined,events=read(3,"calendar") as CalendarEvent[]|undefined,settings=read(4,"settings") as {floors:string[];version:number;acceptNewBookings:boolean}|undefined;
   if(monthly&&active){const seen=new Set(monthly.map(row=>row.id)),ownReservations=[...monthly];for(const row of active)if(!seen.has(row.id)){seen.add(row.id);ownReservations.push(row);}setBookings(ownReservations);}
   if(vehicles)setCars(vehicles);
   if(events)setCalendar(events);
   if(settings){setFloors(settings.floors);floorSnapshot.current={floors:settings.floors,version:settings.version};if(!floorDirty.current){setFloorVersion(settings.version);setFloorText(settings.floors.join("\n"));}setAcceptNewBookings(settings.acceptNewBookings);}
   setError(Object.keys(nextErrors).length?"บางส่วนของข้อมูลรถไม่พร้อมใช้งาน":"");setAvailable(null);
  }catch(e){if(sequence===refreshSequence.current.value)setError(e instanceof Error?e.message:"โหลดข้อมูลไม่สำเร็จ");}
  finally{if(sequence===refreshSequence.current.value)setLoading(false);}
 },[range,calendarRange]);
 useEffect(()=>{const sequence=refreshSequence.current;const timer=setTimeout(()=>void refresh(),0);return()=>{clearTimeout(timer);sequence.value++;};},[refresh]);
 const mutate=async(path:string,body:unknown,method="POST",success="บันทึกเรียบร้อยแล้ว")=>{
  if(mutationPending.current)return false;
  mutationPending.current=true;setBusy(true);setError("");setMessage("");
  try{await carRequest(path,method,body);if(path==="/api/car-booking/settings")floorDirty.current=false;setDialog(null);setMessage(success);await refresh();return true;}
  catch(e){setError(e instanceof Error?e.message:"บันทึกไม่สำเร็จ");return false;}
  finally{mutationPending.current=false;setBusy(false);}
   };
 const monthRange=new URLSearchParams(range()),monthStart=Date.parse(monthRange.get("start")!),monthEnd=Date.parse(monthRange.get("end")!);
 const filtered=bookings.filter(b=>(tab==="return" || Date.parse(b.startTime)<monthEnd&&Date.parse(b.endTime)>monthStart)&&(tab==="all" || b.userId===userId)&&(tab!=="return" || b.status==="booked" && Date.parse(b.startTime)<=now)&&(status==="all" || b.status===status)&&`${cars.find(c=>c.car_id===b.carId)?.license_plate || ""} ${b.destination} ${b.employeeName}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
 const checkAvailable=async()=>{
  setBusy(true);setError("");setAvailable(null);setSelectedCar("");
  try{
   const from=bangkokISO(start),to=bangkokISO(end);if(to<=from)throw new Error("เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่มต้น");
   const rows=await carRequest<Vehicle[]>(`/api/car-booking/cars?start=${encodeURIComponent(from)}&end=${encodeURIComponent(to)}`);
   setAvailable(rows.filter(c=>c.is_active));setAvailableRange(`${start}|${end}`);
  }catch(e){setError(e instanceof Error?e.message:"ตรวจรถว่างไม่สำเร็จ");}finally{setBusy(false);}
 };
 return <div className="cb-workspace">

  <div className="cb-toolbar"><CarBookingNavigation admin={admin} selected={tab} disabled={busy} onSelect={next=>{setTab(next);setQuery("");setStatus("all");setError("");setMessage("");}}/>{canManageAccess&&<ButtonLink href="/admin/car-booking" variant="ghost" className="cb-link" aria-disabled={busy || undefined} onClick={event=>{if(busy)event.preventDefault();}}>จัดสิทธิ์จองรถ</ButtonLink>}</div>
  <div id={`car-booking-panel-${tab}`} role="tabpanel" aria-labelledby={`car-booking-tab-${tab}`} tabIndex={0}>
  {!["reports","dashboard"].includes(tab)&&<div className="cb-filter cb-month-scope"><label>ขอบเขตรายงาน: เดือนที่แสดง<input className="ui-building-field" type="month" disabled={busy} value={month} onChange={e=>{if(e.target.value){setMonth(e.target.value);setCalendarDate(`${e.target.value}-01`);}}}/></label><Button type="button" disabled={loading || busy} onClick={()=>void refresh()}>โหลดใหม่</Button><span className="cb-muted">กรองตามวันเริ่มใช้รถ (เวลาไทย)</span></div>}
  {message&&<p role="status" className="cb-success">{message}</p>}{error&&!dialog&&<p role="alert" className="cb-error">{error}</p>}{loading&&<p role="status">กำลังโหลดข้อมูล…</p>}
  {tab==="book"&&<Panel className="cb-panel"><h2>จองรถ</h2><p className="cb-muted">เลือกช่วงเวลา ตรวจรถว่าง แล้วระบุปลายทางเพื่อยืนยันการจอง</p><form aria-busy={busy || undefined} onSubmit={async e=>{e.preventDefault();if(await mutate("/api/car-booking/bookings",{carId:selectedCar,destination,intervals:[{startTime:bangkokISO(start),endTime:bangkokISO(end)}]},"POST","จองรถเรียบร้อยแล้ว")){setDestination("");setSelectedCar("");}}}>
   <fieldset className="cb-pending-fields" disabled={busy || loading}>
   <p className="cb-muted">เลือกช่วงเวลา → ตรวจรถว่าง → ระบุปลายทางและยืนยัน</p>
   {!acceptNewBookings&&<p role="status">ระบบหยุดรับการจองใหม่ชั่วคราว ยังสามารถคืนรถ ยกเลิก และบันทึกการเดินทางได้</p>}
   <div className="cb-form-grid"><label>เวลาเริ่ม<input className="ui-building-field" type="datetime-local" required value={start} onChange={e=>{setStart(e.target.value);setAvailable(null);}}/></label><label>เวลากลับ<input className="ui-building-field" type="datetime-local" required value={end} onChange={e=>{setEnd(e.target.value);setAvailable(null);}}/></label></div>
   <Button type="button" disabled={busy || loading || !acceptNewBookings || !start || !end} onClick={()=>void checkAvailable()}>ตรวจรถว่าง</Button>
   {available!==null&&<><p role="status">พบรถว่าง {available.length} คัน</p><label>ทะเบียนรถ<select className="ui-building-field" required value={selectedCar} onChange={e=>setSelectedCar(e.target.value)}><option value="">เลือกทะเบียนรถ</option>{available.map(c=><option value={c.car_id} key={c.car_id}>{c.license_plate} · ที่จอด {c.parking_floor || "ยังไม่ระบุ"} · ไมล์ {c.latest_mileage}</option>)}</select></label></>}
   <FormField label="สถานที่ที่จะไป"><input className="ui-building-field" required maxLength={2000} value={destination} onChange={e=>setDestination(e.target.value)} placeholder="ระบุจุดหมายหรือภารกิจ"/></FormField>
   <Button variant="primary" className="cb-primary" disabled={busy || loading || !acceptNewBookings || !selectedCar || availableRange!==`${start}|${end}`} type="submit">{busy?"กำลังบันทึก…":"ยืนยันการจอง"}</Button>
  </fieldset></form></Panel>}
  {["mine","return","all"].includes(tab)&&<Panel className="cb-panel"><h2>{tab==="return"?"รายการที่เริ่มแล้วและยังไม่คืน":tab==="all"?"การจองทั้งหมด":"รายการของฉัน"}</h2><p className="cb-muted">ค้นหาและตรวจสอบสถานะการจองของคุณ</p><div className="cb-filter"><label>ค้นหาการจอง<input className="ui-building-field" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="ทะเบียน ปลายทาง หรือผู้จอง"/></label>{tab!=="return"&&<label>สถานะ<select className="ui-building-field" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">ทุกสถานะ</option><option value="booked">ยังไม่คืน</option><option value="completed">คืนแล้ว</option><option value="cancelled">ยกเลิก</option></select></label>}</div>
   {!filtered.length&&!loading&&!error&&<p role="status">ไม่มีรายการในเดือนและตัวกรองที่เลือก</p>}
   <div className="cb-reservations">{filtered.map(b=><article className="cb-reservation" key={b.id}><div><h3>{cars.find(c=>c.car_id===b.carId)?.license_plate || "รถ"}</h3><StatusBadge label={bookingStatus(b.status, b.startTime, now)} tone={carBookingStatusTone(b.status)} /></div><p>{thaiCarDate(b.startTime)} → {thaiCarDate(b.actualReturnTime || b.endTime)}</p><p>{b.destination}</p>{admin&&<p className="cb-muted">ผู้จอง: {b.employeeName}</p>}<div className="cb-actions">{b.status==="booked"&&<>{Date.parse(b.startTime)<=now&&<Button onClick={()=>setDialog({kind:"return",booking:b})}>คืนรถ</Button>}<Button onClick={()=>setDialog({kind:"log",booking:b})}>เพิ่มบันทึก</Button><Button variant="danger" className="cb-danger" onClick={()=>setDialog({kind:"cancel",booking:b})}>ยกเลิกการจอง</Button></>}<Button onClick={()=>setDialog({kind:"logs",booking:b})}>ดูบันทึก</Button>{admin&&<Button onClick={()=>setDialog({kind:"gps",booking:b})}>ดูพิกัด</Button>}</div></article>)}</div>
  </Panel>}
  {tab==="calendar"&&<CarCalendar events={calendar} anchor={calendarDate} view={calendarView} loading={loading} onView={setCalendarView} onDate={date=>{setCalendarDate(date);setMonth(date.slice(0,7));}}/>}
  {(tab==="reports"||tab==="dashboard")&&admin&&<CarReports key={tab} dashboard={tab==="dashboard"}/>}
 {["vehicles","admin"].includes(tab)&&<Panel className="cb-panel"><div className="cb-section-head"><div><h2>{tab==="admin"?"จัดการรถ":"ข้อมูลรถ"}</h2><p className="cb-muted">ตรวจสอบทะเบียน ที่จอด เลขไมล์ และสถานะการใช้งาน</p></div>{tab==="admin"&&<Button variant="primary" className="cb-primary" disabled={loading || busy} onClick={()=>setDialog({kind:"car"})}>เพิ่มรถ</Button>}</div>{!loading&&!error&&!cars.length&&<p role="status" className="cb-empty">ยังไม่มีข้อมูลรถ</p>}<TableRegion label="ตารางข้อมูลรถ เลื่อนแนวนอนได้" className="cb-table-wrap"><table><caption className="cb-sr">ข้อมูลรถและการใช้งานล่าสุด</caption><thead><tr><th scope="col">ทะเบียน</th><th scope="col">ที่จอด</th><th scope="col">เลขไมล์ล่าสุด</th><th scope="col">ผู้ใช้ล่าสุด</th><th scope="col">สถานะ</th>{tab==="admin"&&<th scope="col">จัดการ</th>}</tr></thead><tbody>{cars.map(c=><tr key={c.car_id}><th scope="row">{c.license_plate}</th><td>{c.parking_floor || "ยังไม่ระบุ"}</td><td>{c.latest_mileage}</td><td>{c.last_user}</td><td>{c.is_active?"เปิดใช้งาน":"ปิดใช้งาน"}</td>{tab==="admin"&&<td><Button onClick={()=>setDialog({kind:"car",car:c})}>แก้ไข {c.license_plate}</Button></td>}</tr>)}</tbody></table></TableRegion></Panel>}
  {tab==="parking"&&admin&&<Panel className="cb-panel"><h2>รายการชั้นจอด</h2><p className="cb-muted">การแก้รายการไม่เปลี่ยนที่จอดที่บันทึกไว้ในประวัติเดิม</p><form onSubmit={e=>{e.preventDefault();void mutate("/api/car-booking/settings",{floors:floorText.split(/\r?\n/).map(v=>v.trim()).filter(Boolean),version:floorVersion},"PATCH","บันทึกชั้นจอดแล้ว");}}><label>ชั้นจอด (หนึ่งรายการต่อบรรทัด)<textarea className="ui-building-field" required rows={10} value={floorText} disabled={busy || loading} onChange={e=>{floorDirty.current=true;setFloorText(e.target.value);}}/></label><Button type="submit" variant="primary" className="cb-primary" pending={busy} disabled={loading}>บันทึกชั้นจอด</Button><Button disabled={busy || loading} onClick={()=>setDiscardFloors(true)}>ทิ้งการแก้ไขชั้นจอด</Button></form></Panel>}
  {discardFloors&&<ConfirmDialog open size="compact" title="ทิ้งการแก้ไขชั้นจอดหรือไม่" consequence="ใช้รายการชั้นจอดล่าสุดที่โหลดจากระบบแทนร่างที่ยังไม่ได้บันทึก" confirmLabel="ทิ้งการแก้ไข" onCancel={()=>setDiscardFloors(false)} onConfirm={()=>{floorDirty.current=false;setFloorText(floorSnapshot.current.floors.join("\n"));setFloorVersion(floorSnapshot.current.version);setDiscardFloors(false);}}/>}
  {dialog?.kind==="cancel"&&<ConfirmDialog open size="compact" title="ยืนยันยกเลิกการจอง" consequence={`ยกเลิกการจองไป ${dialog.booking!.destination} ใช่หรือไม่?`} confirmLabel="ยืนยันยกเลิก" pending={busy} onCancel={()=>setDialog(null)} onConfirm={()=>void mutate(`/api/car-booking/bookings/${dialog.booking!.id}/cancel`,{},"POST","ยกเลิกการจองเรียบร้อยแล้ว")}>{error&&<p role="alert" className="cb-error">{error}</p>}</ConfirmDialog>}
  {dialog&&dialog.kind!=="cancel"&&<CarBookingDialog protectDraft={["return","log","car"].includes(dialog.kind)} title={{return:"คืนรถ",log:"เพิ่มบันทึกระหว่างทาง",logs:"บันทึกระหว่างทาง",gps:"พิกัดการเดินทาง",car:dialog.car?"แก้ไขรถ":"เพิ่มรถ",cancel:"ยืนยันยกเลิกการจอง"}[dialog.kind]} busy={busy} onClose={()=>setDialog(null)}>
   {error&&<p role="alert" className="cb-error">{error}</p>}

   {dialog.kind==="return"&&<ReturnForm booking={dialog.booking!} floor={returnParkingFloor(cars.find(c=>c.car_id===dialog.booking!.carId)?.parking_floor || null,floors)} floors={floors} busy={busy} onSave={body=>mutate(`/api/car-booking/bookings/${dialog.booking!.id}/return`,body,"POST","คืนรถเรียบร้อยแล้ว")}/>}
   {dialog.kind==="log"&&<LogForm busy={busy} onSave={body=>mutate(`/api/car-booking/bookings/${dialog.booking!.id}/logs`,body,"POST","บันทึกระหว่างทางแล้ว")}/>}
   {["logs","gps"].includes(dialog.kind)&&<JourneyLogs bookingId={dialog.booking!.id} gps={dialog.kind==="gps"}/>}
   {dialog.kind==="car"&&<CarForm vehicle={dialog.car} floors={floors} busy={busy} onSave={body=>mutate(`/api/car-booking/cars${dialog.car?`/${dialog.car.car_id}`:""}`,body,dialog.car?"PATCH":"POST","บันทึกข้อมูลรถแล้ว")}/>}
  </CarBookingDialog>}
 </div>
 </div>;
}
function ReturnForm({booking,floor,floors,busy,onSave}:{booking:Reservation;floor:string;floors:string[];busy:boolean;onSave:(body:unknown)=>Promise<boolean>}) {
 const [fuel,setFuel]=useState(false);
 return <form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void onSave({actualReturnTime:bangkokISO(String(data.get("returnTime"))),parkingFloor:String(data.get("parkingFloor")),mileage:String(data.get("mileage")),refueled:fuel,...(fuel?{fuelMileage:String(data.get("fuelMileage")),fuelLiters:String(data.get("fuelLiters")),fuelAmount:String(data.get("fuelAmount"))}:{})});}}><p>เริ่มใช้ {thaiCarDate(booking.startTime)} · ไมล์เริ่มต้น {booking.startMileage}</p><label>เวลาคืนรถ<input className="ui-building-field" name="returnTime" type="datetime-local" required defaultValue={bangkokInput()}/></label><label>ชั้นที่จอด<select className="ui-building-field" name="parkingFloor" required defaultValue={floor}>{floors.map(f=><option key={f}>{f}</option>)}</select></label><label>เลขไมล์ตอนคืน<input className="ui-building-field" name="mileage" type="number" min="0" step="any" required inputMode="decimal"/></label><label className="cb-check"><input type="checkbox" checked={fuel} onChange={e=>setFuel(e.target.checked)}/>เติมน้ำมันตอนคืนรถ</label>{fuel&&<FuelFields mileage/>}<Button pending={busy} type="submit" variant="primary" className="cb-primary">ยืนยันคืนรถ</Button></form>;
}
function FuelFields({mileage=false}:{mileage?:boolean}) {return <fieldset><legend>ข้อมูลการเติมน้ำมัน</legend>{mileage&&<label>เลขไมล์ตอนเติม<input className="ui-building-field" name="fuelMileage" type="number" min="0" step="any" required inputMode="decimal"/></label>}<label>จำนวนลิตร<input className="ui-building-field" name="fuelLiters" type="number" min="0.001" step="any" required inputMode="decimal"/></label><label>จำนวนเงิน (บาท)<input className="ui-building-field" name="fuelAmount" type="number" min="0.01" step="any" required inputMode="decimal"/></label></fieldset>;}
function LogForm({busy,onSave}:{busy:boolean;onSave:(body:unknown)=>Promise<boolean>}) {
 const [type,setType]=useState("other"),[fuel,setFuel]=useState(false),[gps,setGps]=useState<{gpsLatitude:number;gpsLongitude:number;gpsAccuracyMeters:number}|null>(null),[locating,setLocating]=useState(false),[notice,setNotice]=useState("ยังไม่ได้แนบพิกัด สามารถบันทึกได้");
 const locate=()=>{if(!navigator.geolocation){setNotice("อุปกรณ์นี้ไม่รองรับพิกัด สามารถบันทึกต่อได้");return;}setLocating(true);navigator.geolocation.getCurrentPosition(position=>{setGps({gpsLatitude:position.coords.latitude,gpsLongitude:position.coords.longitude,gpsAccuracyMeters:position.coords.accuracy});setNotice("แนบพิกัดแล้ว");setLocating(false);},()=>{setGps(null);setNotice("ไม่สามารถรับพิกัดได้ สามารถบันทึกต่อโดยไม่มีพิกัด");setLocating(false);},{enableHighAccuracy:true,timeout:8000,maximumAge:120000});};
 return <form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void onSave({logTime:bangkokISO(String(data.get("logTime"))),logType:type,location:String(data.get("location")),mileage:String(data.get("mileage")),note:String(data.get("note")),refueled:fuel,...(type==="fuel"||fuel?{fuelLiters:String(data.get("fuelLiters")),fuelAmount:String(data.get("fuelAmount"))}:{}),...(gps || {})});}}><label>วันเวลาบันทึก<input className="ui-building-field" name="logTime" type="datetime-local" required defaultValue={bangkokInput()}/></label><label>ประเภท<select className="ui-building-field" value={type} onChange={e=>setType(e.target.value)}><option value="other">บันทึกระหว่างทาง</option><option value="overnight_stop">จอดพัก</option><option value="checkpoint">จุดแวะ</option><option value="fuel">เติมน้ำมัน</option></select></label><label>สถานที่<input className="ui-building-field" name="location" required maxLength={2000}/></label><label>เลขไมล์<input className="ui-building-field" name="mileage" type="number" min="0" step="any" required inputMode="decimal"/></label>{type!=="fuel"&&<label className="cb-check"><input type="checkbox" checked={fuel} onChange={e=>setFuel(e.target.checked)}/>เติมน้ำมันด้วย</label>}{(type==="fuel" || fuel)&&<FuelFields/>}<label>หมายเหตุ<textarea className="ui-building-field" name="note" maxLength={4000}/></label><div className="cb-actions"><Button type="button" disabled={locating || busy} onClick={locate}>{locating?"กำลังรับพิกัด…":"แนบพิกัดปัจจุบัน"}</Button>{gps&&<Button type="button" onClick={()=>{setGps(null);setNotice("นำพิกัดออกแล้ว");}}>นำพิกัดออก</Button>}</div><p role="status" className="cb-muted">{notice}</p><Button pending={busy} disabled={locating} type="submit" variant="primary" className="cb-primary">บันทึกการเดินทาง</Button></form>;
}
function CarForm({vehicle,floors,busy,onSave}:{vehicle?:Vehicle;floors:string[];busy:boolean;onSave:(body:unknown)=>Promise<boolean>}) {return <form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void onSave({licensePlate:String(data.get("plate")),parkingFloor:String(data.get("floor")) || null,latestMileage:String(data.get("mileage")),isActive:data.get("active")==="on"});}}><label>ทะเบียนรถ<input className="ui-building-field" name="plate" required maxLength={80} defaultValue={vehicle?.license_plate}/></label><label>ชั้นที่จอด<select className="ui-building-field" name="floor" defaultValue={returnParkingFloor(vehicle?.parking_floor || null,floors)}><option value="">ยังไม่ระบุ</option>{floors.map(f=><option key={f}>{f}</option>)}</select></label><label>เลขไมล์ล่าสุด<input className="ui-building-field" name="mileage" type="number" min="0" step="any" required defaultValue={vehicle?.latest_mileage || "0"}/></label><label className="cb-check"><input name="active" type="checkbox" defaultChecked={vehicle?.is_active ?? true}/>เปิดใช้งานรถ</label><p className="cb-muted">ปิดใช้งานเพื่อหยุดรับจองใหม่ ประวัติยังอยู่</p><Button variant="primary" className="cb-primary" pending={busy} type="submit">บันทึกรถ</Button></form>;}
function JourneyLogs({bookingId,gps}:{bookingId:string;gps:boolean}) {
 const [rows,setRows]=useState<JourneyLog[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(true),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;async function load(){setLoading(true);setError("");try{const all:JourneyLog[]=[];let offset:number|null=0;while(offset!==null){const response:Response=await sessionFetch(`/api/car-booking/bookings/${bookingId}/${gps?"gps":"logs"}?offset=${offset}`,{cache:"no-store"});const result:PageResponse<JourneyLog>=await response.json();if(!response.ok)throw new Error(result.message);all.push(...result.data);offset=result.page?.nextOffset ?? null;}if(live)setRows(all);}catch(e){if(live)setError(e instanceof Error?e.message:"โหลดบันทึกไม่สำเร็จ");}finally{if(live)setLoading(false);}}void load();return()=>{live=false;};},[bookingId,gps,retry]);
 const labels:Record<string,string>={fuel:"เติมน้ำมัน",overnight_stop:"จอดพัก",checkpoint:"จุดแวะ",other:"บันทึกระหว่างทาง"};
 return <>{loading&&<p role="status">กำลังโหลดบันทึก…</p>}{error&&<div><p role="alert" className="cb-error">{error}</p><Button onClick={()=>setRetry(value=>value+1)} disabled={loading}>ลองโหลดบันทึกอีกครั้ง</Button></div>}{gps&&rows.length>0&&<CarJourneyMap logs={rows}/>}<ol className="cb-log-list">{rows.map(row=><li key={row.id}><strong>{labels[row.logType]} · {row.location}</strong><p>{thaiCarDate(row.logTime)} · ไมล์ {row.mileage}</p>{row.fuelLiters&&<p>น้ำมัน {row.fuelLiters} ลิตร · {row.fuelAmount} บาท</p>}{row.note&&<p>{row.note}</p>}{gps&&<p>พิกัด {row.gpsLatitude}, {row.gpsLongitude} · ความแม่นยำ {row.gpsAccuracyMeters || "ไม่ระบุ"} เมตร</p>}</li>)}</ol>{!loading&&!rows.length&&!error&&<p role="status">ยังไม่มี{gps?"บันทึกที่มีพิกัด":"บันทึกระหว่างทาง"}</p>}</>;
 }

 function carBookingStatusTone(status: string) { return status === "completed" ? "success" : status === "cancelled" ? "danger" : "warning"; }
