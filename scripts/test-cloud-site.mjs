import assert from 'node:assert/strict';
import { access, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'deploy', 'public');
const required = [
  'index.html',
  '404.html',
  'farm-world.html',
  'home-designer.html',
  'architectural-model.js',
  'assets/estate-experience.js',
  'assets/farm-market.js',
  'vendor/clipper-lib-6.4.2.js',
  'docs/FINANCE_PROVIDER_CREDENTIALS_SETUP.md'
];
for (const file of required) await access(path.join(output, file));
const authoredGlb = path.join(root, 'assets', '3d', 'boatswain-estate.glb');
try {
  const sourceInfo = await stat(authoredGlb);
  assert.ok(sourceInfo.isFile() && sourceInfo.size >= 1024, 'Authored Blender GLB must be a non-empty binary asset');
  await access(path.join(output, 'assets', '3d', 'boatswain-estate.glb'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const home = await readFile(path.join(output, 'index.html'), 'utf8');
assert.match(home, /assets\/estate-experience\.js/);
assert.match(home, /farm-world\.html/);
const designer = await readFile(path.join(output, 'home-designer.html'), 'utf8');
assert.match(designer, /architectural-model\.js/);
await assert.rejects(access(path.join(output, 'backend')));
await assert.rejects(access(path.join(output, 'supabase')));
const financeGuide = await readFile(path.join(output, 'docs/FINANCE_PROVIDER_CREDENTIALS_SETUP.md'), 'utf8');
assert.match(financeGuide, /Do not paste secret values/);
for (const pageName of ['index.html', '404.html', 'farm-world.html', 'home-designer.html']) {
  const html = await readFile(path.join(output, pageName), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)].map(match => match[1]);
  for (const raw of refs) {
    if (/^(?:https?:|mailto:|tel:|#|data:|javascript:)/i.test(raw)) continue;
    const clean = raw.split(/[?#]/, 1)[0];
    const target = clean === '' || clean === './' ? 'index.html' : clean.replace(/^\.\//, '');
    if (target) await access(path.join(output, target));
  }
}
for (const manifest of ['render.yaml', 'netlify.toml', 'vercel.json', '.github/workflows/pages.yml']) await access(path.join(root, manifest));
const pagesWorkflow = await readFile(path.join(root, '.github/workflows/pages.yml'), 'utf8');
assert.match(pagesWorkflow, /node scripts\/build-cloud-site\.mjs/);
assert.match(pagesWorkflow, /path: deploy\/public/);
const render = await readFile(path.join(root, 'render.yaml'), 'utf8');
assert.match(render, /runtime: static/);
assert.doesNotMatch(render, /databases:|boatswain-group-api/);
const netlify = await readFile(path.join(root, 'netlify.toml'), 'utf8');
const vercel = JSON.parse(await readFile(path.join(root, 'vercel.json'), 'utf8'));
assert.match(netlify, /publish = "deploy\/public"/);
assert.equal(vercel.outputDirectory, 'deploy/public');
assert.equal(vercel.buildCommand, 'node scripts/build-cloud-site.mjs');
console.log('[cloud-site] PASS: required pages/assets packaged; private backend and source configuration excluded; provider manifests agree on the build output.');
