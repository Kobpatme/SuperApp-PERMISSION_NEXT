import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { evaluateKpiEvent } from "../src/lib/kpi-engine.ts";
import { databaseSslOptions } from "../src/lib/database-ssl.mjs";

export function bangkokMonth(occurredAt) {
  const date = new Date(occurredAt);
  if (!Number.isFinite(date.getTime())) throw Error("KPI_INVALID_DATE");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Bangkok", year: "numeric", month: "numeric" }).formatToParts(date);
  const year = Number(parts.find(p => p.type === "year").value), month = Number(parts.find(p => p.type === "month").value);
  return { start: new Date(Date.UTC(year, month - 1, 1, -7)).toISOString(), end: new Date(Date.UTC(year, month, 1, -7)).toISOString() };
}

async function requireWorkerRole(db) {
  const [role] = await db`select r.rolsuper or r.rolbypassrls or exists(select 1 from pg_class c where c.relname in ('kpi_facts','kpi_score_snapshots','kpi_event_jobs') and c.relowner=r.oid) as unsafe,
    pg_has_role(current_user,'permission_kpi_worker','member') as allowed from pg_roles r where r.rolname=current_user`;
  if (!role?.allowed || role.unsafe) throw Error("KPI_UNSAFE_RUNTIME_ROLE");
}

export async function retryFailedKpiJobs(db, limit = 100) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw Error("KPI_INVALID_BATCH");
  await requireWorkerRole(db);
  const rows = await db`with retry as (select id from kpi_event_jobs where status='failed' and attempt_count>=8 order by created_at,id limit ${limit} for update skip locked)
    update kpi_event_jobs j set status='pending',attempt_count=0,last_error=null,available_at=now(),updated_at=now() from retry r where j.id=r.id returning j.id`;
  return rows.length;
}

export async function processKpiBatch(db, limit = 20) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw Error("KPI_INVALID_BATCH");
  await requireWorkerRole(db);
  // A per-consumer receipt must not acknowledge another consumer's outbox work.
  await db`insert into kpi_event_jobs(outbox_message_id,activity_event_id)
    select o.id,e.id from outbox_messages o join activity_events e on e.id::text=o.payload->>'activityEventId'
    where o.topic='work.task.completed.v1' and e.event_type=o.topic and e.kpi_eligible
      and not exists(select 1 from kpi_event_jobs j where j.outbox_message_id=o.id or j.activity_event_id=e.id)
    order by o.created_at,o.id limit 100 on conflict do nothing`;
  let processed = 0, failed = 0;
  for (let i = 0; i < limit; i++) {
    let id, stage = "QUEUE";
    try {
      const result = await db.begin(async tx => {
        const [job] = await tx`select id,activity_event_id from kpi_event_jobs where status in ('pending','failed')
          and available_at<=now() and attempt_count<8 order by created_at,id limit 1 for update skip locked`;
        if (!job) return false;
        id = job.id;
        stage = "EVENT";
        const [event] = await tx`select * from activity_events where id=${job.activity_event_id}::uuid`;
        if (!event || !event.kpi_eligible || event.event_type !== 'work.task.completed.v1') throw Error("KPI_EVENT_INVALID");
        stage = "RULES";
        const rules = await tx`select * from kpi_rule_versions where event_type=${event.event_type} and status='active'`;
        if (!rules.length) throw Error("KPI_RULE_NOT_CONFIGURED");
        const facts = evaluateKpiEvent({ id: event.id, eventType: event.event_type, ownerId: event.owner_id, teamId: event.team_id,
          occurredAt: event.occurred_at, kpiEligible: event.kpi_eligible, payload: event.payload }, rules.map(rule => ({ ...rule.rule,
            id: rule.id, metricId: rule.metric_id, eventType: rule.event_type, version: rule.version, calculationVersion: rule.calculation_version,
            effectiveFrom: rule.effective_from, effectiveUntil: rule.effective_until })));
        const period = bangkokMonth(event.occurred_at);
        let inserted = 0;
        const runs = new Map();
        for (const fact of facts.sort((a, b) => a.metricId.localeCompare(b.metricId) || a.calculationVersion - b.calculationVersion)) {
          stage = "FACTS";
          await tx`select pg_advisory_xact_lock(hashtextextended(${`kpi:${fact.ownerId}:${fact.metricId}:${fact.calculationVersion}:${period.start}`},0))`;
          const rows = await tx`insert into kpi_facts(activity_event_id,rule_version_id,metric_id,owner_id,team_id,value,calculation_version,occurred_at,trace)
            values(${fact.activityEventId},${fact.ruleVersionId},${fact.metricId},${fact.ownerId},${fact.teamId},${fact.value},${fact.calculationVersion},${fact.occurredAt},${tx.json(fact.trace)}) on conflict do nothing returning id`;
          inserted += rows.length;
          runs.set(fact.calculationVersion, (runs.get(fact.calculationVersion) ?? 0) + rows.length);
          stage = "SNAPSHOT";
          const [total] = await tx`select coalesce(sum(value),0)::text as score,count(*)::int as count from kpi_facts
            where owner_id=${fact.ownerId} and metric_id=${fact.metricId} and calculation_version=${fact.calculationVersion} and status='applied'
              and occurred_at>=${period.start}::timestamptz and occurred_at<${period.end}::timestamptz`;
          await tx`insert into kpi_score_snapshots(owner_id,team_id,metric_id,period_start,period_end,score,fact_count,calculation_version,calculated_at)
            values(${fact.ownerId},${fact.teamId},${fact.metricId},${period.start},${period.end},${total.score},${total.count},${fact.calculationVersion},now())
            on conflict(owner_id,metric_id,period_start,period_end,calculation_version) do update set score=excluded.score,fact_count=excluded.fact_count,calculated_at=excluded.calculated_at,team_id=excluded.team_id`;
        }
        stage = "RUN";
        for (const [version, count] of runs) await tx`insert into kpi_calculation_runs(calculation_version,started_at,finished_at,event_count,fact_count,trace_id,status)
          values(${version},now(),now(),1,${count},${`kpi-job:${id}:v${version}`},'completed') on conflict(trace_id) do nothing`;
        stage = "AUDIT";
        await tx`insert into audit_logs(module_id,action,entity_type,entity_id,request_id,metadata)
          values('work','kpi.event.processed','activity_event',${event.id},${randomUUID()},${tx.json({ processor: 'kpi-worker', period, inserted, calculationVersions: [...runs.keys()] })})`;
        await tx`update kpi_event_jobs set status='completed',completed_at=now(),attempt_count=attempt_count+1,last_error=null,updated_at=now() where id=${id}`;
        return true;
      });
      if (!result) break;
      processed++;
    } catch (error) {
      if (!id) throw error;
      // Never persist SQL/parameters, raw payloads or driver messages as errors.
      const code = error instanceof Error && /^KPI_[A-Z_]+$/.test(error.message) ? error.message
        : typeof error?.code === "string" && /^[A-Z0-9]{5}$/.test(error.code) ? `KPI_DB_${stage}_${error.code}` : "KPI_PROCESSING_FAILED";
      await db`update kpi_event_jobs set status='failed',attempt_count=attempt_count+1,last_error=${code},available_at=now()+least(3600,15*power(2,least(attempt_count,8)))*interval '1 second',updated_at=now() where id=${id} and status<>'completed'`;
      failed++;
    }
  }
  return { processed, failed };
}

async function main() {
  if (process.env.KPI_WORKER_ENABLED !== "true") { console.log("KPI worker disabled; no database connection opened."); return; }
  if (!process.env.KPI_WORKER_DATABASE_URL) throw Error("KPI_WORKER_DATABASE_URL_REQUIRED");
  const db = postgres(process.env.KPI_WORKER_DATABASE_URL, { ...databaseSslOptions(), max: 1, prepare: false, connect_timeout: 10 });
  let stopped = false;
  process.once("SIGINT", () => { stopped = true; }); process.once("SIGTERM", () => { stopped = true; });
  try {
    if (process.argv.includes("--retry-failed")) console.log(JSON.stringify({ event: "kpi.worker.retry", requeued: await retryFailedKpiJobs(db) }));
    do { console.log(JSON.stringify({ event: "kpi.worker.batch", ...await processKpiBatch(db) }));
      if (!process.argv.includes("--watch") || stopped) break;
      await new Promise(done => setTimeout(done, 5000));
    } while (!stopped);
  } finally { await db.end(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(() => { console.error("KPI worker failed; inspect queue status and runtime configuration."); process.exitCode = 1; });
