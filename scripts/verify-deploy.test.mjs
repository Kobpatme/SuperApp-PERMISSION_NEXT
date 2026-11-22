import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {assertAuditHashSecretConfigured, verifyDeploy} from './verify-deploy.mjs';
const response=(status,commit,http=200)=>async()=>Response.json({status,build:{shortCommit:commit}},{status:http});
test('accepts matching short/full SHA and ready status',async()=>{assert.deepEqual(await verifyDeploy('http://localhost:3110','abcdef0123456789',response('ready','abcdef012345')),{status:'ready',shortCommit:'abcdef012345'});});
test('rejects wrong commit, degraded status, absent build and HTTP errors',async()=>{for(const mock of [response('ready','000000012345'),response('degraded','abcdef012345'),response('ready',null),response('ready','abcdef012345',503)])await assert.rejects(verifyDeploy('http://localhost:3110','abcdef012345',mock));});
test('rejects a missing or short audit hash secret in production',()=>{
  for(const secret of [undefined,'short']) assert.throws(()=>assertAuditHashSecretConfigured(secret,'production'),/AUDIT_HASH_SECRET.*32/);
});
test('accepts an audit hash secret with at least 32 characters',()=>{
  assert.doesNotThrow(()=>assertAuditHashSecretConfigured('x'.repeat(32),'production'));
});
test('warns only once outside production when the audit hash secret is invalid',()=>{
  const originalWarn=console.warn;
  const warnings=[];
  console.warn=(message)=>warnings.push(message);
  try {
    assertAuditHashSecretConfigured('', 'development');
    assertAuditHashSecretConfigured('short', 'test');
  } finally {
    console.warn=originalWarn;
  }
  assert.equal(warnings.length,1);
  assert.match(warnings[0],/AUDIT_HASH_SECRET.*32/);
});
test('the CLI checks the audit hash secret before deployment verification',()=>{
  const env={...process.env,NODE_ENV:'production'};
  delete env.AUDIT_HASH_SECRET;
  const result=spawnSync(process.execPath,[fileURLToPath(new URL('./verify-deploy.mjs',import.meta.url))],{env,encoding:'utf8'});
  assert.equal(result.status,1);
  assert.match(result.stderr,/AUDIT_HASH_SECRET.*32/);
});
test('rejects credentials and too-short expected SHA without requesting',async()=>{await assert.rejects(verifyDeploy('https://user:password@example.test','abcdef012345',()=>{throw Error('must not fetch');}));await assert.rejects(verifyDeploy('http://localhost:3110','abc',()=>{throw Error('must not fetch');}));});
