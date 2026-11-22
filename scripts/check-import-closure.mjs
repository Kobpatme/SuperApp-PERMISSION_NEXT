import {spawnSync, execFileSync} from 'node:child_process';
import {existsSync, statSync} from 'node:fs';
import {posix} from 'node:path';

const SOURCE_EXTENSIONS = ['.ts', '.tsx'];
const RESOLUTION_SUFFIXES = ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.tsx'];
const IGNORED_EXTENSIONS = ['.css', '.json', '.md'];

function normalizePath(path) {
  return posix.normalize(path.replaceAll('\\', '/')).replace(/^\.\//, '');
}

function maskCommentsAndTemplates(source) {
  const masked = [...source];

  function skipQuoted(index, quote) {
    for (let cursor = index + 1; cursor < source.length; cursor += 1) {
      if (source[cursor] === '\\') {
        cursor += 1;
      } else if (source[cursor] === quote) {
        return cursor + 1;
      }
    }
    return source.length;
  }

  function skipLineComment(index) {
    const newline = source.indexOf('\n', index + 2);
    return newline === -1 ? source.length : newline;
  }

  function skipBlockComment(index) {
    const end = source.indexOf('*/', index + 2);
    return end === -1 ? source.length : end + 2;
  }

  function skipExpression(index, initialDepth) {
    let depth = initialDepth;
    for (let cursor = index; cursor < source.length;) {
      const character = source[cursor];
      const next = source[cursor + 1];
      if (character === "'" || character === '"') {
        cursor = skipQuoted(cursor, character);
      } else if (character === '`') {
        cursor = skipTemplate(cursor);
      } else if (character === '/' && next === '/') {
        cursor = skipLineComment(cursor);
      } else if (character === '/' && next === '*') {
        cursor = skipBlockComment(cursor);
      } else if (character === '{') {
        depth += 1;
        cursor += 1;
      } else if (character === '}') {
        depth -= 1;
        cursor += 1;
        if (depth === 0) return cursor;
      } else {
        cursor += 1;
      }
    }
    return source.length;
  }

  function skipTemplate(index) {
    for (let cursor = index + 1; cursor < source.length;) {
      if (source[cursor] === '\\') {
        cursor += 2;
      } else if (source[cursor] === '`') {
        return cursor + 1;
      } else if (source[cursor] === '$' && source[cursor + 1] === '{') {
        cursor = skipExpression(cursor + 2, 1);
      } else {
        cursor += 1;
      }
    }
    return source.length;
  }

  function blank(start, end) {
    for (let index = start; index < end; index += 1) {
      if (masked[index] !== '\n' && masked[index] !== '\r') masked[index] = ' ';
    }
  }

  for (let index = 0; index < source.length;) {
    const character = source[index];
    const next = source[index + 1];
    if (character === "'" || character === '"') {
      index = skipQuoted(index, character);
    } else if (character === '/' && next === '/') {
      const end = skipLineComment(index);
      blank(index, end);
      index = end;
    } else if (character === '/' && next === '*') {
      const end = skipBlockComment(index);
      blank(index, end);
      index = end;
    } else if (character === '`') {
      const end = skipTemplate(index);
      blank(index, end);
      index = end;
    } else {
      index += 1;
    }
  }

  return masked.join('');
}

function extractSpecifiers(source) {
  const code = maskCommentsAndTemplates(source);
  const pattern = /^[\t ]*(?:import[\t ]+(?:type[\t ]+)?(?:[^'"\r\n;]+?[\t ]+from[\t ]+)?|export[\t ]+(?:type[\t ]+)?(?:\{[^}\r\n]*\}|\*(?:[\t ]+as[\t ]+[A-Za-z_$][\w$]*)?)[\t ]+from[\t ]+)(['"])([^'"\r\n]+)\1/gm;
  return [...code.matchAll(pattern)]
    .map((match) => match[2])
    .filter((specifier) => !specifier.includes('${'));
}

function readCommittedFiles(paths) {
  if (paths.length === 0) return new Map();
  const input = `${paths.map((path) => `HEAD:${path}`).join('\n')}\n`;
  const result = spawnSync('git', ['cat-file', '--batch'], {
    input,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(result.stderr.toString('utf8').trim() || 'git cat-file --batch failed');
  }

  const contents = new Map();
  let offset = 0;
  for (const path of paths) {
    const headerEnd = result.stdout.indexOf(10, offset);
    if (headerEnd === -1) throw new Error(`invalid git cat-file response for ${path}`);
    const header = result.stdout.subarray(offset, headerEnd).toString('utf8');
    const size = Number(header.split(' ').at(-1));
    if (!Number.isSafeInteger(size)) throw new Error(`invalid git object header for ${path}: ${header}`);
    const contentStart = headerEnd + 1;
    const contentEnd = contentStart + size;
    contents.set(path, result.stdout.subarray(contentStart, contentEnd).toString('utf8'));
    offset = contentEnd + 1;
  }
  return contents;
}

function isIgnoredTarget(target, specifier) {
  const normalizedTarget = normalizePath(target);
  const lowerSpecifier = specifier.toLowerCase();
  return (
    normalizedTarget === '.next' ||
    normalizedTarget.startsWith('.next/') ||
    normalizedTarget === 'node_modules' ||
    normalizedTarget.startsWith('node_modules/') ||
    normalizedTarget === 'src/generated' ||
    normalizedTarget.startsWith('src/generated/') ||
    IGNORED_EXTENSIONS.some((extension) => lowerSpecifier.endsWith(extension))
  );
}

function candidatePaths(target) {
  return RESOLUTION_SUFFIXES.map((suffix) => normalizePath(`${target}${suffix}`));
}

function pathIsFile(path) {
  try {
    return existsSync(path) && statSync(path).isFile();
  } catch {
    return false;
  }
}

function findViolations(treePaths, committedContents) {
  const committed = new Set(treePaths);
  const violations = [];

  for (const [importer, source] of committedContents) {
    for (const specifier of extractSpecifiers(source)) {
      let target;
      if (specifier.startsWith('@/')) {
        target = normalizePath(`src/${specifier.slice(2)}`);
      } else if (specifier.startsWith('.')) {
        target = normalizePath(posix.join(posix.dirname(importer), specifier));
      } else {
        continue;
      }

      if (isIgnoredTarget(target, specifier)) continue;
      const candidates = candidatePaths(target);
      if (candidates.some((candidate) => committed.has(candidate))) continue;
      const diskTarget = candidates.find(pathIsFile);
      violations.push({target: diskTarget ?? candidates[0], importer, specifier});
    }
  }

  return violations.sort((left, right) => {
    for (const key of ['target', 'importer', 'specifier']) {
      if (left[key] < right[key]) return -1;
      if (left[key] > right[key]) return 1;
    }
    return 0;
  });
}

function main() {
  const json = process.argv.slice(2).includes('--json');
  const output = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], {encoding: 'utf8'});
  const treePaths = output.split(/\r?\n/).filter(Boolean).map(normalizePath);
  const sourcePaths = treePaths.filter((path) => SOURCE_EXTENSIONS.some((extension) => path.endsWith(extension)));
  const committedContents = readCommittedFiles(sourcePaths);
  const violations = findViolations(treePaths, committedContents);

  if (json) {
    process.stdout.write(`${JSON.stringify({checked: sourcePaths.length, violations})}\n`);
  } else if (violations.length === 0) {
    console.log(`import closure OK: ${sourcePaths.length} files checked`);
  } else {
    for (const violation of violations) {
      console.log(`${violation.target}  <- imported by ${violation.importer}  (specifier: ${violation.specifier})`);
    }
    console.log('Fix: git add the missing file before committing / แก้ไข: git add ไฟล์ที่ขาดก่อน commit');
  }

  process.exitCode = violations.length === 0 ? 0 : 1;
}

try {
  main();
} catch (error) {
  console.error(`import closure check failed: ${error.message}`);
  process.exitCode = 2;
}
