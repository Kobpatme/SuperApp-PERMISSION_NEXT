import { sql } from "drizzle-orm";
import { logEvent } from "@/lib/logger";
import { getCarBookingDb } from "./car-booking-db";

type BookingAcceptanceContext = { actorId: string };

export async function readBookingAcceptanceSetting(context: BookingAcceptanceContext) {
  try {
    return await getCarBookingDb().transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id',${context.actorId},true)`);
      const [row] = await tx.execute<{ accept_new_bookings: boolean }>(sql`select accept_new_bookings from public.car_booking_settings where id=1`);
      return row?.accept_new_bookings ?? null;
    });
  } catch (error) {
    logEvent("error", "car_booking.acceptance_setting_read_failed", {
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return false;
  }
}

export async function acceptsNewCarBookings(context: BookingAcceptanceContext) {
  if (process.env.CAR_BOOKING_ACCEPT_NEW_BOOKINGS === "false") return false;
  const setting = await readBookingAcceptanceSetting(context);
  return setting ?? true;
}
export const carBookingPausedMessage = "ระบบหยุดรับการจองใหม่ชั่วคราว ยังสามารถคืนรถ ยกเลิก และบันทึกการเดินทางได้";
