import { sql } from "drizzle-orm";
import { getDuctRentalReadDb } from "./db";

/** Checks the actor in the duct pool without synchronizing or mutating identity data. */
export async function hasDuctRentalIdentity(actorId: string): Promise<boolean> {
  return getDuctRentalReadDb().transaction(async tx => {
    await tx.execute(sql`select set_config('app.user_id', ${actorId}, true)`);
    const [entry] = await tx.execute<{ allowed: boolean }>(sql`select public.duct_rental_has_entry() as allowed`);
    return Boolean(entry?.allowed);
  });
}
