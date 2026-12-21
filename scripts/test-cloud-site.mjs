import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'deploy', 'public');
const required = [
  'index.html',
  'farm-world.html',
  'home-designer.html',
  'architectural-model.js',
  'assets/estate-experience.js',
  'assets/farm-market.js',
  'vendor/clipper-lib-6.4.2.js',
  'docs/FINANCE_PROVIDER_CREDENTIALS_SETUP.md'
];
for (const file of required) await access(path.join(output, file));
const home = await readFile(path.join(output, 'index.html'), 'utf8');
assert.match(home, /assets\/estate-experience\.js/);
assert.match(home, /farm-world\.html/);
const designer = await readFile(path.join(output, 'home-designer.html'), 'utf8');
assert.match(designer, /architectural-model\.js/);
await assert.rejects(access(path.join(output, 'backend')));
await assert.rejects(access(path.join(output, 'supabase')));
await assert.rejects(access(path.join(output, 'backend')));
const financeGuide = await readFile(path.join(output, 'docs/FINANCE_PROVIDER_CREDENTIALS_SETUP.md'), 'utf8');
assert.match(financeGuide, /Never paste secret values/);
console.log('[cloud-site] PASS: required pages/assets packaged; backend and source configuration excluded.');
