import { getDb } from "@/db";
import { authSessions, profiles } from "@/db/schema";
console.log("STEP1 imports_ok");
const db = getDb();
console.log("STEP2 db_ok");
async function main() {
  console.log("STEP3 main");
}
main().catch((e) => { console.error("FATAL", e); process.exit(1); });
