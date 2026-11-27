import { z } from "zod";
import { getAccessContext } from "@/lib/access";
import { logEvent } from "@/lib/logger";
import { CarBookingError } from "@/lib/car-booking-input";
import { acceptsNewCarBookings,carBookingPausedMessage } from "@/lib/car-booking-maintenance";
import { readCarSettings,saveCarSettings } from "@/lib/car-booking-settings";
import { readOspReportKeyset,readCarDashboard,reportFilterSchema } from "@/lib/car-booking-report-service";
import { readOspSync,requestOspSync } from "@/lib/car-booking-osp-jobs";
import { addCarBookingLog, cancelCarBooking, createCarBookings, readCarBookingLogs, listCarBookingsKeyset, readCarCalendar, readCars, returnCarBooking, saveCar } from "@/lib/car-booking-service";
import { hasSameOrigin } from "@/lib/request-origin";

const headers={"Cache-Control":"no-store"};
type Operation="bookings"|"return"|"cancel"|"logs"|"gps"|"cars"|"calendar"|"settings"|"reports"|"dashboard"|"osp-sync";
export async function handleCarBookingRequest(request:Request,operation:Operation,id?:string) {
  const requestId=crypto.randomUUID();
  try {
    const access=await getAccessContext("car-booking");
    if(!access.userId)return authenticationRequiredResponse({error:"AUTHENTICATION_REQUIRED",message:"กรุณาเข้าสู่ระบบ"});
    if(!access.allowed || access.passwordChangeRequired)return Response.json({error:"FORBIDDEN",message:"คุณไม่มีสิทธิ์ใช้งานระบบจองรถ"},{status:403,headers});
    const write=request.method!=="GET";
    if(write && !hasSameOrigin(request))throw new CarBookingError("FORBIDDEN","คำขอไม่ถูกต้อง",403);
    if(id)z.string().uuid().parse(id);
    const context={actorId:access.userId,displayName:access.displayName,requestId};
    const url=new URL(request.url),range={startTime:url.searchParams.get("start"),endTime:url.searchParams.get("end")};
    if(!write) {
      if(operation==="reports"||operation==="dashboard"){
        const month=url.searchParams.get("month")??"all";
        if(operation==="dashboard"){
          const filter=reportFilterSchema.parse({month,offset:url.searchParams.get("offset")??0});
          return Response.json({data:await readCarDashboard(filter,context)},{headers});
        }
        const download=url.searchParams.get("format")==="csv";
        const result=await readOspReportKeyset({month,pageSize:url.searchParams.get("pageSize")??50,after:url.searchParams.get("after")??undefined,before:url.searchParams.get("before")??undefined},context,download);
        if(download&&"csv" in result)return new Response(result.csv,{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="OSP-${month}.csv"`}});
        return Response.json({data:result},{headers});
      }
      if(operation==="osp-sync")return Response.json({data:await readOspSync(context)},{headers});
      const offset=z.coerce.number().int().min(0).max(1000000).parse(url.searchParams.get("offset")||"0");
      if(operation==="bookings"){
        const pageSize=z.coerce.number().int().min(1).max(1000).parse(url.searchParams.get("pageSize")||"1000");
        const page=await listCarBookingsKeyset(context,url.searchParams.get("view")==="active"?{view:"active"}:range,pageSize,url.searchParams.get("after")??undefined,url.searchParams.get("before")??undefined);
        return Response.json({data:page.rows,page:{offset:0,limit:page.pageSize,nextOffset:null,nextCursor:page.nextCursor,previousCursor:page.previousCursor,total:page.total}},{headers});
      }
      const data=operation==="settings"?{...await readCarSettings(context),acceptNewBookings:await acceptsNewCarBookings(context)}
        :operation==="calendar"?await readCarCalendar(range,context)
        :operation==="cars"?await readCars(context,url.searchParams.has("start") || url.searchParams.has("end")?range:undefined)
        :operation==="logs" || operation==="gps"?await readCarBookingLogs(id!,context,operation==="gps",offset):undefined;
      if(data===undefined)throw new CarBookingError("METHOD","คำขอไม่ถูกต้อง",405);
      const page=["bookings","logs","gps"].includes(operation)&&Array.isArray(data)?{offset,limit:1000,nextOffset:data.length===1000?offset+1000:null}:undefined;
      return Response.json({data,page},{headers});
    }
    if(operation==="bookings"&&!await acceptsNewCarBookings(context))throw new CarBookingError("BOOKING_PAUSED",carBookingPausedMessage,503);
    let raw:unknown={};
    if(operation!=="cancel") {
      if(!request.headers.get("content-type")?.startsWith("application/json"))throw new CarBookingError("PAYLOAD","คำขอไม่ถูกต้อง");
      const text=await request.text();if(text.length>65536)throw new CarBookingError("PAYLOAD","ข้อมูลมีขนาดใหญ่เกินกำหนด",413);
      try { raw=JSON.parse(text); }catch{throw new CarBookingError("PAYLOAD","คำขอไม่ถูกต้อง");}
    }
    const result=operation==="bookings"?await createCarBookings(raw,context)
      :operation==="osp-sync"?await requestOspSync(raw,context)
      :operation==="settings"?await saveCarSettings(raw,context)
      :operation==="return"?await returnCarBooking(id!,raw,context)
      :operation==="cancel"?await cancelCarBooking(id!,context)
      :operation==="logs"?await addCarBookingLog(id!,raw,context)
      :operation==="cars"?await saveCar(raw,context,id):undefined;
    if(result===undefined)throw new CarBookingError("METHOD","คำขอไม่ถูกต้อง",405);
    return Response.json({data:result},{status:operation==="bookings" || operation==="logs" || operation==="cars"&&!id?201:200,headers});
  } catch(error) {
    if(error instanceof CarBookingError)return Response.json({error:error.code,message:error.message},{status:error.status,headers});
    if(error instanceof z.ZodError) {
      const message=error.issues[0]?.message;
      return Response.json({error:"VALIDATION",message:message && /[\u0e00-\u0e7f]/.test(message)?message:"กรุณากรอกข้อมูลให้ครบถ้วนและถูกต้อง"},{status:400,headers});
    }
    logEvent("error","car-booking.request.failed",{requestId,errorType:error instanceof Error?error.name:"UnknownError"});
    return Response.json({error:"SAVE_FAILED",message:"ไม่สามารถดำเนินการได้ กรุณาลองใหม่"},{status:500,headers});
  }
}
import { authenticationRequiredResponse } from "@/lib/request-context";
