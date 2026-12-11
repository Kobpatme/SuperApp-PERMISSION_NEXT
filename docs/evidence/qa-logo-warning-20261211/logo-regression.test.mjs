import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const component = readFileSync('src/components/app-shell.tsx', 'utf8');
const css = readFileSync('src/styles/app-shell.module.css', 'utf8');

test('expanded sidebar logo reserves a 3:1 box no taller than its CSS cap', () => {
  assert.match(component, /src=\{collapsed \? "\/icon\.png" : "\/logo\.png"\}[^>]*width=\{collapsed \? 40 : 168\} height=\{collapsed \? 40 : 56\}/);
  assert.match(css, /\.collapse img\s*\{[^}]*max-height:56px; height:auto/);
});
