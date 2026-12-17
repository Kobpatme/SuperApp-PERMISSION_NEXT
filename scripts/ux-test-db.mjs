import { config } from 'dotenv';
import postgres from 'postgres';
import { hash } from '@node-rs/argon2';
import fs from 'node:fs/promises';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
config({ path: '.env.local', quiet: true });
const original = new URL(process.env.UX_TEST_DATABASE_URL || process.env.DATABASE_URL);
const migrationSource = new URL(process.env.DATABASE_URL_MIGRATE || original.href);
if (!['localhost','127.0.0.1','[::1]'].includes(original.hostname) || !['localhost','127.0.0.1','[::1]'].includes(migrationSource.hostname)) throw new Error('UX tests require loopback PostgreSQL');
const testName='permission_next_ux_test';
const target=new URL(original); target.pathname=`/${testName}`;
const migrationTarget=new URL(migrationSource); migrationTarget.pathname=`/${testName}`;
process.env.DATABASE_URL=target.href;
const stateDirectory='.data/e2e-auth';
async function writeAuthStates() {
  const sql=postgres(migrationTarget.href,{max:1});
  const users=[
    ['admin@example.test','00000000-0000-4000-8000-000000000103'],
    ['staff@example.test','00000000-0000-4000-8000-000000000101'],
    ['temporary@example.test','00000000-0000-4000-8000-000000000102'],
  ];
  await fs.mkdir(stateDirectory,{recursive:true});
  try {
    for (const [email,userId] of users) {
      const token=randomBytes(32).toString('base64url');
      const tokenHash=createHash('sha256').update(token).digest('hex');
      await sql`delete from auth_sessions where user_id=${userId} and user_agent='Playwright e2e pre-seeded session'`;
      await sql`insert into auth_sessions(id,user_id,token_hash,expires_at,last_seen_at,user_agent) values(${randomUUID()},${userId},${tokenHash},now()+interval '12 hours',now(),'Playwright e2e pre-seeded session')`;
      await fs.writeFile(`${stateDirectory}/${email.split('@')[0]}.json`,JSON.stringify({cookies:[{name:'pn_session',value:token,url:'http://localhost:3100',httpOnly:true,sameSite:'Lax'}],origins:[]}));
    }
  } finally { await sql.end(); }
  console.log('Test-only Playwright storage states generated');
}
if (process.argv[2]==='init') {
  const adminUrl=new URL(migrationSource); adminUrl.pathname='/postgres';
  const admin=postgres(adminUrl.href,{max:1});
  try { if (!(await admin`select 1 from pg_database where datname=${testName}`).length) await admin.unsafe(`create database ${testName}`); } finally { await admin.end(); }
  const sql=postgres(migrationTarget.href,{max:1,prepare:false,onnotice:()=>{}});
  try {
    await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    for (const file of (await fs.readdir('supabase/migrations')).filter(x=>/^\d.*\.sql$/.test(x)).sort()) {
      if ((await sql`select 1 from schema_migrations where name=${file}`).length) continue;
      const source=await fs.readFile(`supabase/migrations/${file}`,'utf8');
      await sql.begin(async tx=>{ await tx.unsafe(source); await tx`insert into schema_migrations(name) values(${file})`; });
    }
    console.log('Isolated UX fixture database migrated (no existing application database writes)');
  } finally { await sql.end(); }
} else if (process.argv[2]==='seed') {
  const sql=postgres(migrationTarget.href,{max:1});
  const passwordHash=await hash('FixturePassword123!',{memoryCost:19456,timeCost:2,parallelism:1,outputLen:32});
  try {
    await sql.begin(async tx=>{
      const [staffRole]=await tx`insert into roles(code,name,is_system) values('ux_staff','Synthetic UX staff',false) on conflict(code) do update set name=excluded.name returning id`;
      for(const permission of ['work.task.read','building.record.read','building.attachment.read','guarantee.case.read'])await tx`insert into role_permissions(role_id,permission_code) values(${staffRole.id},${permission}) on conflict do nothing`;
      for(const permission of ['car_booking.module.use','car_booking.module.admin','building.record.create','building.record.update'])await tx`insert into role_permissions(role_id,permission_code) select id,${permission} from roles where code='platform_admin' on conflict do nothing`;
      for (const [id,email,temporary,role] of [['00000000-0000-4000-8000-000000000101','staff@example.test',false,'ux_staff'],['00000000-0000-4000-8000-000000000102','temporary@example.test',true,'ux_staff'],['00000000-0000-4000-8000-000000000103','admin@example.test',false,'platform_admin']]) {
        await tx`insert into profiles(id,email,display_name,status) values(${id},${email},'ผู้ใช้ทดสอบ','active') on conflict(id) do update set status='active'`;
        await tx`insert into local_credentials(user_id,password_hash,must_change_password) values(${id},${passwordHash},${temporary}) on conflict(user_id) do update set password_hash=${passwordHash},must_change_password=${temporary},failed_attempts=0,locked_until=null`;
        await tx`delete from auth_sessions where user_id=${id}`;
        await tx`delete from auth_rate_limits where subject_type='email' and subject_key=${email}`;
        const [r]=await tx`select id from roles where code=${role}`;
        if (!r) throw new Error(`Fixture role missing: ${role}`);
        await tx`delete from user_role_assignments where user_id=${id} and role_id<>${r.id}`;
        const [existing]=await tx`select id from user_role_assignments where user_id=${id} and role_id=${r.id}`;
        const [a]=existing ? [existing] : await tx`insert into user_role_assignments(user_id,role_id) values(${id},${r.id}) returning id`;
        await tx`delete from data_scope_grants where assignment_id=${a.id}`;
        await tx`insert into data_scope_grants(assignment_id,scope_type) values(${a.id},'ALL')`;
      }
      await tx`delete from auth_rate_limits`;
      await tx`truncate table audit_logs restart identity cascade`;
      const buildingId='00000000-0000-4000-8000-000000000201';
      const name='อาคารศูนย์ปฏิบัติการและประสานงานโครงสร้างพื้นฐานดิจิทัลส่วนกลางกรุงเทพมหานครและปริมณฑลยาวพิเศษสำหรับทีมบริการและบริหารงานอาคารพร้อมระบบติดตามเอกสารและการดำเนินงานประจำวัน';
      await tx`insert into buildings(id,code,name_th,search_text) values(${buildingId},'UX-FIXTURE-001',${name},${name}) on conflict(id) do nothing`;
      await tx`insert into tasks(id,owner_id,title,description,building_id,job_code,status) values('00000000-0000-4000-8000-000000000301','00000000-0000-4000-8000-000000000101',${name},${name},${buildingId},'UX-FIXTURE-001','queued') on conflict(id) do nothing`;
      await tx`insert into guarantee_work_items(id,owner_id,place,data) values('00000000-0000-4000-8000-000000000401','00000000-0000-4000-8000-000000000101',${name},${tx.json({ place: name, deposit: 1250000, demolish: 2500000, email: 'long.synthetic.contact.for.overflow.testing@example.test' })}::jsonb) on conflict(id) do update set data=excluded.data`;
    }); console.log('Synthetic UX users and long-text fixtures seeded');
  } finally { await sql.end(); }
} else if (process.argv[2]==='server') {
  process.env.NODE_ENV='production';
  process.env.APP_ORIGIN='http://localhost:3100';
  process.env.LONGDO_MAP_API_KEY=''; process.env.PERMISSION_NAS_BRIDGE_URL=''; process.env.PERMISSION_NAS_BRIDGE_SECRET='';
  const { nextStart }=await import('next/dist/cli/next-start.js');
  await nextStart({port:3100},process.cwd());
} else if (process.argv[2]==='auth-state') {
  await writeAuthStates();
} else if (process.argv[2]==='e2e-server') {
  // Test-only isolated DB bootstrap; production never invokes this command.
  const { spawnSync } = await import('node:child_process');
  for (const command of ['init','seed']) {
    const result=spawnSync(process.execPath,['scripts/ux-test-db.mjs',command],{stdio:'inherit',env:process.env});
    if (result.status!==0) throw new Error(`UX fixture ${command} failed`);
  }
  await writeAuthStates();
  process.env.NODE_ENV='production';
  process.env.APP_ORIGIN='http://localhost:3100';
  process.env.LONGDO_MAP_API_KEY=''; process.env.PERMISSION_NAS_BRIDGE_URL=''; process.env.PERMISSION_NAS_BRIDGE_SECRET='';
  const { nextStart }=await import('next/dist/cli/next-start.js');
  await nextStart({port:3100},process.cwd());
} else throw new Error('Use init, seed or server');



