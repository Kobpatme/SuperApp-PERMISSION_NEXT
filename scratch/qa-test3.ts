console.log("ZERO before imports");
import { getDb } from "@/db";
console.log("ONE after getDb import");
import { eq, isNull, gt } from "drizzle-orm";
console.log("TWO after drizzle import");
const db = getDb();
console.log("THREE after getDb()");
async function main() {
  console.log("FOUR inside main");
  const rows = await db.select({ id: eq }).from(eq as any);
  console.log("FIVE after query", rows.length);
}
main().catch((e) => { console.error("FATAL", e); process.exit(1); });
