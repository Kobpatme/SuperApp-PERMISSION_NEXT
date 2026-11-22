import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const scriptPath = fileURLToPath(new URL('./check-import-closure.mjs', import.meta.url));

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {encoding: 'utf8', ...options});
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result;
}

function writeFiles(root, files) {
  for (const [path, content] of Object.entries(files)) {
    const absolutePath = join(root, path);
    mkdirSync(dirname(absolutePath), {recursive: true});
    writeFileSync(absolutePath, content);
  }
}

function createRepo(t, committedFiles, untrackedFiles = {}) {
  const root = mkdtempSync(join(tmpdir(), 'check-import-closure-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  run('git', ['init', '--quiet'], {cwd: root});
  run('git', ['config', 'user.email', 'fixture@example.test'], {cwd: root});
  run('git', ['config', 'user.name', 'Import Closure Fixture'], {cwd: root});
  writeFiles(root, committedFiles);
  run('git', ['add', '--', ...Object.keys(committedFiles)], {cwd: root});
  run('git', ['commit', '--quiet', '-m', 'fixture'], {cwd: root});
  writeFiles(root, untrackedFiles);
  return root;
}

function check(root, ...args) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: root,
    encoding: 'utf8',
  });
}

test('healthy committed imports exit zero', (t) => {
  const root = createRepo(t, {
    'src/main.ts': "import {value} from './value';\nexport {component} from '@/component';\nconst fixture = `\n${routes.map(() => `import Page from './fake';`).join('\\n')}\n`;\nconsole.log(value, fixture);\n",
    'src/value.ts': 'export const value = 1;\n',
    'src/component/index.tsx': 'export const component = null;\n',
  });

  const result = check(root);

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /import closure OK: 3 files checked/);
});

test('an imported file left untracked is reported with importer and target', (t) => {
  const root = createRepo(
    t,
    {'src/main.ts': "import {missing} from './untracked';\n"},
    {'src/untracked.ts': 'export const missing = true;\n'},
  );

  const result = check(root);

  assert.equal(result.status, 1);
  assert.match(result.stdout, /src\/untracked\.ts  <- imported by src\/main\.ts  \(specifier: \.\/untracked\)/);
});

test('an imported file deleted before the check is reported', (t) => {
  const root = createRepo(
    t,
    {'src/main.ts': "export {missing} from './does-not-exist';\n"},
    {'src/does-not-exist.ts': 'export const missing = true;\n'},
  );
  rmSync(join(root, 'src/does-not-exist.ts'));

  const result = check(root);

  assert.equal(result.status, 1);
  assert.match(result.stdout, /src\/does-not-exist  <- imported by src\/main\.ts/);
});

test('alias and relative specifiers resolve while bare packages are ignored', (t) => {
  const root = createRepo(t, {
    'src/main.ts': "import nodeTest from 'node:test';\nimport {alias} from '@/alias';\nimport './relative';\nexport {nodeTest, alias};\n",
    'src/alias.tsx': 'export const alias = true;\n',
    'src/relative.js': 'export {};\n',
  });

  const result = check(root);

  assert.equal(result.status, 0, result.stderr);
});

test('generated JSON and Next dev type imports are ignored', (t) => {
  const root = createRepo(t, {
    'next-env.d.ts': "import './.next/dev/types/routes';\n",
    'src/main.ts': "import data from './generated/data.json';\nexport {data};\n",
  });

  const result = check(root);

  assert.equal(result.status, 0, result.stderr);
});

test('--json emits the same violations as the text report', (t) => {
  const root = createRepo(
    t,
    {'src/main.ts': "import './untracked';\nexport * from './gone';\n"},
    {
      'src/untracked.ts': 'export {};\n',
      'src/gone.ts': 'export {};\n',
    },
  );
  rmSync(join(root, 'src/gone.ts'));

  const textResult = check(root);
  const jsonResult = check(root, '--json');
  const report = JSON.parse(jsonResult.stdout);

  assert.equal(textResult.status, 1);
  assert.equal(jsonResult.status, 1);
  assert.equal(report.checked, 1);
  assert.deepEqual(report.violations, [
    {target: 'src/gone', importer: 'src/main.ts', specifier: './gone'},
    {target: 'src/untracked.ts', importer: 'src/main.ts', specifier: './untracked'},
  ]);
  for (const violation of report.violations) {
    assert.match(textResult.stdout, new RegExp(violation.target.replace('.', '\\.')));
  }
});
