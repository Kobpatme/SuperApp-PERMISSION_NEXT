const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const test = require('node:test');

const projectRoot = path.resolve(__dirname, '..');

function makeFolder(root, region, building, fileName) {
  const folder = path.join(root, region, building);
  fs.mkdirSync(folder, { recursive: true });
  if (fileName) fs.writeFileSync(path.join(folder, fileName), 'test');
  return folder;
}

function makeProvinceFolder(root, region, province, building, fileName) {
  const folder = path.join(root, region, province, building);
  fs.mkdirSync(folder, { recursive: true });
  if (fileName) fs.writeFileSync(path.join(folder, fileName), 'test');
  return folder;
}

async function waitForServer(child) {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Test server did not start')), 10_000);
    child.stdout.on('data', chunk => {
      if (!String(chunk).includes('Permission Next dev server:')) return;
      clearTimeout(timeout);
      resolve();
    });
    child.once('exit', code => {
      clearTimeout(timeout);
      reject(new Error(`Test server exited with code ${code}`));
    });
  });
}

test('document folders use exact names and stop on ambiguous matches', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'permission-next-map-'));
  const port = 18_766;
  const bridgeSecret = 'document-mapping-test-secret';
  const actorId = 'test-user';
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  makeFolder(root, 'Region 1', 'อาคาร เอ็กแซ็กท์ พลาซ่า', 'exact.pdf');
  makeFolder(root, 'Region 1', 'Duplicate Center', 'one.pdf');
  makeFolder(root, 'Region 2', 'Duplicate Center', 'two.pdf');
  makeFolder(root, 'Region 1', 'Area Center BKK', 'bkk.pdf');
  makeFolder(root, 'Region 2', 'Area Center CBI', 'cbi.pdf');
  makeFolder(root, 'Region 3', 'SET North Park', 'english.pdf');
  makeFolder(root, 'Region 4', 'อาคาร ไอทีสแควร์หลักสี่ (IT SQUARE) (BKK2)', 'it-square.dwg');
  makeFolder(root, 'Region 5', 'อาคาร วานิชเพลซ อารีย์ Vanit Place Aree (BKK2)', 'vanit.pdf');
  makeFolder(root, 'Region 6', 'ท่าอากาศยานนานาชาติสมุย (SIN)', 'samui.dwg');
  makeFolder(root, 'Region 8', 'Twin Tower BKK', 'bkk-floor.dwg');
  makeFolder(root, 'Region 9', 'Twin Tower CBI', 'cbi-floor.dwg');
  makeProvinceFolder(
    root,
    '4.ภาคตะวันออก',
    'ชลบุรี',
    'อาคาร แหลมทอง บางแสน (SAVELAND)(ชลบุรี)',
    'laemtong.pdf'
  );

  const child = spawn(process.execPath, ['dev-server.js'], {
    cwd: projectRoot,
    env: { ...process.env, PORT: String(port), NAS_BUILDING_ROOT: root, PERMISSION_NAS_BRIDGE_SECRET: bridgeSecret },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => child.kill());
  await waitForServer(child);

  const authHeaders = { 'x-permission-bridge-secret': bridgeSecret, 'x-permission-actor-id': actorId };
  // The Super App proxy always forwards the canonical building id together with the name/area
  // it resolved, so every request below carries one unless a case overrides it.
  const request = (params, buildingId = 'bldg-test') => fetch(
    `http://127.0.0.1:${port}/api/nas/building-documents?${new URLSearchParams({ buildingId, ...params })}`,
    { headers: authHeaders }
  );
  const upload = (params, body, buildingId = 'bldg-test') => fetch(
    `http://127.0.0.1:${port}/api/nas/building-documents/upload?${new URLSearchParams({ buildingId, ...params })}`,
    { method: 'POST', headers: authHeaders, body }
  );

  const exact = await request({ nameTh: 'เอ็กแซ็กท์ พลาซ่า', area: 'BKK' }, 'bldg-exact');
  assert.equal(exact.status, 200);
  assert.deepEqual((await exact.json()).files.map(file => file.name), ['exact.pdf']);

  const partial = await request({ nameTh: 'เอ็กแซ็กท์', area: 'BKK' });
  assert.equal(partial.status, 404);

  const ambiguous = await request({ nameEng: 'Duplicate Center', area: 'BKK' });
  assert.equal(ambiguous.status, 409);
  assert.equal((await ambiguous.json()).code, 'AMBIGUOUS_BUILDING_FOLDER');

  const area = await request({ nameEng: 'Area Center', area: 'BKK' });
  assert.equal(area.status, 200);
  assert.deepEqual((await area.json()).files.map(file => file.name), ['bkk.pdf']);

  // Same building name in two regions: with an area the list must resolve exactly one folder,
  // never the union of both folders' files.
  const scopedTwin = await request({ nameEng: 'Twin Tower', area: 'BKK' });
  assert.equal(scopedTwin.status, 200);
  const scopedTwinBody = await scopedTwin.json();
  assert.equal(scopedTwinBody.matched_folders, 1);
  assert.deepEqual(scopedTwinBody.files.map(file => file.name), ['bkk-floor.dwg']);

  const converseTwin = await request({ nameEng: 'Twin Tower', area: 'CBI' });
  assert.equal(converseTwin.status, 200);
  assert.deepEqual((await converseTwin.json()).files.map(file => file.name), ['cbi-floor.dwg']);

  // Without an area the bridge no longer falls back to a name-only lookup at all: the request
  // is refused before any matching, so a same-name building can never be read or written.
  const unscopedTwin = await request({ nameEng: 'Twin Tower', area: '' });
  assert.equal(unscopedTwin.status, 403);
  const unscopedTwinBody = await unscopedTwin.json();
  assert.equal(unscopedTwinBody.code, 'MISSING_BUILDING_AREA');
  assert.equal(unscopedTwinBody.files, undefined);

  const blankArea = await request({ nameEng: 'SET North Park', area: '   ' });
  assert.equal(blankArea.status, 403);
  assert.equal((await blankArea.json()).code, 'MISSING_BUILDING_AREA');

  const englishFallback = await request({
    nameTh: 'ตลาดหลักทรัพย์ นอร์ทปาร์ค',
    nameEng: 'SET North Park',
    area: 'BKK'
  });
  assert.equal(englishFallback.status, 200);
  assert.deepEqual((await englishFallback.json()).files.map(file => file.name), ['english.pdf']);

  const bilingualAlias = await request({
    nameTh: 'ไอที สแควร์',
    nameEng: 'IT Square',
    area: 'BKK2'
  });
  assert.equal(bilingualAlias.status, 200);
  assert.deepEqual((await bilingualAlias.json()).files.map(file => file.name), ['it-square.dwg']);

  const inlineBilingualAlias = await request({
    nameTh: 'อาคาร วานิชเพลซ อารีย์',
    nameEng: 'Vanit Place Aree',
    area: 'BKK2'
  });
  assert.equal(inlineBilingualAlias.status, 200);
  assert.deepEqual((await inlineBilingualAlias.json()).files.map(file => file.name), ['vanit.pdf']);

  const legacySamuiArea = await request({
    nameTh: 'ท่าอากาศยานนานาชาติสมุย',
    nameEng: 'Samui International Airport',
    area: 'SNI'
  });
  assert.equal(legacySamuiArea.status, 200);
  assert.deepEqual((await legacySamuiArea.json()).files.map(file => file.name), ['samui.dwg']);

  makeFolder(root, 'Region 7', 'Newly Added Building', 'new.pdf');
  const refreshedAfterMiss = await request({ nameEng: 'Newly Added Building', area: 'BKK' });
  assert.equal(refreshedAfterMiss.status, 200);
  assert.deepEqual((await refreshedAfterMiss.json()).files.map(file => file.name), ['new.pdf']);

  const provinceLevel = await request({
    nameTh: 'อาคาร แหลมทอง บางแสน (SAVELAND)(ชลบุรี)',
    nameEng: 'LAEMTONG Shopping Plaza BANGSAEN',
    area: 'BKK'
  });
  assert.equal(provinceLevel.status, 200);
  assert.deepEqual((await provinceLevel.json()).files.map(file => file.name), ['laemtong.pdf']);

  const ambiguousUpload = await upload(
    { nameEng: 'Duplicate Center', area: 'BKK', fileName: 'must-not-write.pdf' },
    Buffer.from('must not be written')
  );
  assert.equal(ambiguousUpload.status, 409);
  assert.equal((await ambiguousUpload.json()).code, 'AMBIGUOUS_BUILDING_FOLDER');
  assert.equal(fs.existsSync(path.join(root, 'Region 1', 'Duplicate Center', 'must-not-write.pdf')), false);
  assert.equal(fs.existsSync(path.join(root, 'Region 2', 'Duplicate Center', 'must-not-write.pdf')), false);

  // An area-less upload is refused by the bridge itself, not only by the proxy: a name-only
  // lookup could otherwise write the file into another building's folder.
  const areaLessUpload = await upload(
    { nameEng: 'SET North Park', area: '', fileName: 'no-area.pdf' },
    Buffer.from('%PDF-1.4\nno area')
  );
  assert.equal(areaLessUpload.status, 403);
  assert.equal((await areaLessUpload.json()).code, 'MISSING_BUILDING_AREA');
  assert.equal(fs.existsSync(path.join(root, 'Region 3', 'SET North Park', 'no-area.pdf')), false);

  const unboundUpload = await fetch(
    `http://127.0.0.1:${port}/api/nas/building-documents/upload?${new URLSearchParams({
      nameEng: 'SET North Park',
      area: 'BKK',
      fileName: 'unbound.pdf'
    })}`,
    { method: 'POST', headers: authHeaders, body: Buffer.from('%PDF-1.4\nunbound') }
  );
  assert.equal(unboundUpload.status, 400);
  assert.equal((await unboundUpload.json()).code, 'MISSING_BUILDING_BINDING');
  assert.equal(fs.existsSync(path.join(root, 'Region 3', 'SET North Park', 'unbound.pdf')), false);

  const unauthenticated = await fetch(`http://127.0.0.1:${port}/api/nas/building-documents?nameEng=SET+North+Park`);
  assert.equal(unauthenticated.status, 403);

  const disguisedFile = await upload(
    { nameEng: 'SET North Park', area: 'BKK', fileName: 'disguised.pdf' },
    Buffer.from('this is not a PDF')
  );
  assert.equal(disguisedFile.status, 415);
  assert.equal(fs.existsSync(path.join(root, 'Region 3', 'SET North Park', 'disguised.pdf')), false);

  // A download token is minted for exactly one building and its URL carries that binding, so
  // the only way to obtain a link is a listing that already resolved the building.
  const bindingList = await request({ nameTh: 'เอ็กแซ็กท์ พลาซ่า', area: 'BKK' }, 'bldg-a');
  assert.equal(bindingList.status, 200);
  const [boundFile] = (await bindingList.json()).files;
  assert.equal(boundFile.download_url.includes('buildingId=bldg-a'), true);
  const downloadUrl = `http://127.0.0.1:${port}${boundFile.download_url}`;

  const matchingDownload = await fetch(downloadUrl, { headers: authHeaders });
  assert.equal(matchingDownload.status, 200);
  assert.equal(await matchingDownload.text(), 'test');

  // Pairing a token minted for building A with a readable building B is refused by the bridge,
  // the only party that knows which building the token belongs to.
  const wrongBuildingUrl = new URL(downloadUrl);
  wrongBuildingUrl.searchParams.set('buildingId', 'bldg-b');
  const mismatchedDownload = await fetch(wrongBuildingUrl, { headers: authHeaders });
  assert.equal(mismatchedDownload.status, 403);
  assert.equal((await mismatchedDownload.json()).code, 'DOWNLOAD_BUILDING_MISMATCH');

  const strippedBindingUrl = new URL(downloadUrl);
  strippedBindingUrl.searchParams.delete('buildingId');
  const unboundDownload = await fetch(strippedBindingUrl, { headers: authHeaders });
  assert.equal(unboundDownload.status, 403);
  assert.equal((await unboundDownload.json()).code, 'DOWNLOAD_BUILDING_MISMATCH');

  const otherActorDownload = await fetch(downloadUrl, {
    headers: { ...authHeaders, 'x-permission-actor-id': 'someone-else' }
  });
  assert.equal(otherActorDownload.status, 404);

  // An upload response mints a link with the same binding, so a freshly added file downloads
  // for its own building and only for its own building.
  const acceptedUpload = await upload(
    { nameEng: 'SET North Park', area: 'BKK', fileName: 'accepted.pdf' },
    Buffer.from('%PDF-1.4\naccepted upload'),
    'bldg-a'
  );
  assert.equal(acceptedUpload.status, 201);
  const uploadedFile = (await acceptedUpload.json()).file;
  const uploadedUrl = new URL(`http://127.0.0.1:${port}${uploadedFile.download_url}`);
  assert.equal(uploadedUrl.searchParams.get('buildingId'), 'bldg-a');

  const uploadedMatching = await fetch(uploadedUrl, { headers: authHeaders });
  assert.equal(uploadedMatching.status, 200);
  uploadedUrl.searchParams.set('buildingId', 'bldg-b');
  const uploadedMismatched = await fetch(uploadedUrl, { headers: authHeaders });
  assert.equal(uploadedMismatched.status, 403);
});
