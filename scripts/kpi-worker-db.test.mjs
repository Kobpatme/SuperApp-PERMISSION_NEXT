import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import postgres from "postgres";
import { processKpiBatch, retryFailedKpiJobs } from "./kpi-worker.mjs";

test("KPI consumer on a fresh synthetic database and restricted processor role", { skip: !process.env.KPI_TEST_OPERATOR_URL }, async t => {
  const source = new URL(process.env.KPI_TEST_OPERATOR_URL);
  if (!["127.0.0.1", "localhost"].includes(source.hostname) || source.pathname !== "/postgres") throw Error("Dedicated loopback fixture operator required");
  const token = randomUUID().replaceAll("-", "").slice(0, 12), name = `permission_next_kpi_test_${token}`, login = `kpi_fixture_${token}`;
  const operator = postgres(source.href, { max: 1, onnotice: () => {} });
  let db, worker;
  try {
    await operator.unsafe(`create database ${name}`);
    const target = new URL(source); target.pathname = `/${name}`;
    db = postgres(target.href, { max: 1, prepare: false, onnotice: () => {} });
    await db`create table public.schema_migrations(name text primary key,applied_at timestamptz not null default now())`;
    for (const file of (await readdir("supabase/migrations")).filter(f => /^\d.*\.sql$/.test(f)).sort()) {
      const migration = await readFile(`supabase/migrations/${file}`, "utf8");
      await db.begin(async tx => { await tx.unsafe(migration); await tx`insert into schema_migrations(name) values(${file})`; });
    }
    const fixturePassword = randomUUID();
    await operator.unsafe(`create role ${login} login password '${fixturePassword}'`);
    await operator.unsafe(`grant permission_kpi_worker to ${login}`);
    target.username = login; target.password = fixturePassword;
    worker = postgres(target.href, { max: 2, prepare: false, onnotice: () => {} });
    const owner = randomUUID(), metric = randomUUID(), rule = randomUUID();
    await db`insert into profiles(id,email) values(${owner},${owner + '@example.test'})`;
    await db`insert into kpi_metrics(id,code,name,unit) values(${metric},${metric},'Synthetic KPI','points')`;
    await db`insert into kpi_rule_versions(id,metric_id,version,calculation_version,event_type,status,effective_from,created_by,rule)
      values(${rule},${metric},1,3,'work.task.completed.v1','active','2020-01-01',${owner},${db.json({ conditions: [], scoring: { mode: 'payload', path: 'points', multiplier: '0.2' } })})`;
    async function enqueue(at, payload = { points: '0.1' }, topic = 'work.task.completed.v1', linked = true) {
      const event = randomUUID(), job = randomUUID();
      await db`insert into activity_events(id,event_type,event_version,owner_id,module_id,entity_type,entity_id,kpi_eligible,occurred_at,source_system,source_event_id,correlation_id,payload)
        values(${event},${topic},1,${owner},'work','task',${randomUUID()},true,${at},'synthetic',${event},${event},${db.json(payload)})`;
      await db`insert into outbox_messages(id,topic,idempotency_key,aggregate_type,aggregate_id,payload)
        values(${job},${topic},${job},'task',${randomUUID()},${db.json(linked ? { activityEventId: event } : {})})`;
      return { event, job };
    }
    await t.test("concurrent batches publish exact-decimal monthly results at the Thai month boundary", async () => {
      await enqueue('2026-11-30T16:59:59.999Z'); await enqueue('2026-11-30T17:00:00Z'); await enqueue('2026-12-03T00:00:00Z');
      const results = await Promise.all([processKpiBatch(worker, 2), processKpiBatch(worker, 2)]);
      const diagnostics = await db`select last_error from kpi_event_jobs where last_error is not null`;
      assert.equal(results.reduce((sum, r) => sum + r.processed, 0), 3, JSON.stringify(diagnostics));
      assert.equal(results.reduce((sum, r) => sum + r.failed, 0), 0);
      assert.equal((await db`select count(*)::int n from outbox_messages where published_at is null and attempt_count=0`)[0].n, 3);
      const scores = await db`select score::text,fact_count,period_start from kpi_score_snapshots order by period_start`;
      assert.deepEqual(scores.map(r => [r.score, r.fact_count, r.period_start.toISOString()]), [
        ['0.020000', 1, '2026-10-31T17:00:00.000Z'], ['0.040000', 2, '2026-11-30T17:00:00.000Z'],
      ]);
      assert.deepEqual((await db`select distinct calculation_version from kpi_calculation_runs`).map(row => row.calculation_version), [3]);
    });
    await t.test("redelivery never duplicates facts or increases scores", async () => {
      await db`update kpi_event_jobs set status='pending',completed_at=null`;
      assert.equal((await processKpiBatch(worker)).processed, 3);
      assert.equal((await db`select count(*)::int n from kpi_facts`)[0].n, 3);
      assert.deepEqual((await db`select score::text from kpi_score_snapshots order by period_start`).map(r => r.score), ['0.020000', '0.040000']);
    });
    await t.test("failure rolls back scoring and retains a sanitized deferred job", async () => {
      const bad = await enqueue('2026-12-04T00:00:00Z', {});
      assert.deepEqual(await processKpiBatch(worker), { processed: 0, failed: 1 });
      const [job] = await db`select attempt_count,last_error,completed_at,available_at>now() deferred from kpi_event_jobs where outbox_message_id=${bad.job}`;
      assert.deepEqual(job, { attempt_count: 1, last_error: 'KPI_PROCESSING_FAILED', completed_at: null, deferred: true });
      assert.equal((await db`select count(*)::int n from kpi_facts`)[0].n, 3);
    });
    await t.test("legacy jobs and unrelated topics remain untouched", async () => {
      const legacy = await enqueue('2026-12-05T00:00:00Z', {}, 'work.task.completed.v1', false);
      const other = await enqueue('2026-12-05T00:00:00Z', {}, 'po.receipt.recorded.v1');
      assert.deepEqual(await processKpiBatch(worker), { processed: 0, failed: 0 });
      assert.equal((await db`select count(*)::int n from outbox_messages where id in (${legacy.job},${other.job}) and published_at is null and attempt_count=0`)[0].n, 2);
    });
    await t.test("processor cannot delete facts, modify rules, or read credentials", async () => {
      await assert.rejects(worker`delete from kpi_facts`, e => e.code === '42501');
      await assert.rejects(worker`update kpi_rule_versions set status='retired'`, e => e.code === '42501');
      await assert.rejects(worker`select * from local_credentials`, e => e.code === '42501');
      await assert.rejects(worker`select errors from kpi_calculation_runs`, e => e.code === '42501');
      await assert.rejects(worker`update outbox_messages set published_at=now()`, e => e.code === '42501');
    });
    await t.test("operator retry recovers only exhausted linked KPI jobs", async () => {
      const item = await enqueue('2026-12-06T00:00:00Z');
      await db`insert into kpi_event_jobs(outbox_message_id,activity_event_id,status,attempt_count,last_error,available_at)
        values(${item.job},${item.event},'failed',8,'KPI_PROCESSING_FAILED',now()+interval '1 day')`;
      assert.equal(await retryFailedKpiJobs(worker), 1);
      assert.equal((await processKpiBatch(worker)).processed, 1);
      assert.equal((await db`select count(*)::int n from kpi_facts`)[0].n, 4);
    });
  } finally {
    await worker?.end(); await db?.end();
    if (/^permission_next_kpi_test_[0-9a-f]{12}$/.test(name)) await operator.unsafe(`drop database if exists ${name} with (force)`);
    if (/^kpi_fixture_[0-9a-f]{12}$/.test(login)) await operator.unsafe(`drop role if exists ${login}`);
    await operator.end();
  }
});
