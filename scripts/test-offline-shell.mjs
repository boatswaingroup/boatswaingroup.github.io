import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worker = await readFile(path.join(root, 'sw.js'), 'utf8');
const shellMatch = worker.match(/const APP_SHELL = \[([\s\S]*?)\];/);
assert.ok(shellMatch, 'service worker must declare an explicit app shell');

const shell = [...shellMatch[1].matchAll(/["']([^"']+)["']/g)].map(match => match[1]);
assert.ok(shell.includes('./index.html'), 'home page must be cached');
for (const route of [
  './farm-world.html',
  './home-designer.html',
  './construction-studio.html',
  './academy.html',
  './workforce.html',
  './farm-operations.html',
  './assets/farm-operations.js',
  './property-income.html',
  './vendor/three/three.module.min.js',
  './vendor/three/examples/jsm/loaders/GLTFLoader.js',
  './vendor/three/examples/jsm/webxr/VRButton.js',
  './vendor/three/examples/jsm/utils/BufferGeometryUtils.js',
  './vendor/three/examples/jsm/exporters/GLTFExporter.js'
]) {
  assert.ok(shell.includes(route), `app route must be available offline: ${route}`);
}
for (const asset of shell) {
  const localPath = path.resolve(root, asset.replace(/^\.\//, ''));
  await access(localPath);
}
assert.match(worker, /url\.pathname\.includes\(["']\/api\/["']\)/, 'API routes must bypass the cache');
assert.match(worker, /url\.pathname\.includes\(["']\/functions\/v1\/["']\)/, 'Supabase function routes must bypass the cache');
assert.match(worker, /request\.headers\.has\(["']authorization["']\)/, 'authenticated requests must bypass the cache');
assert.match(worker, /caches\.match\(request\)/, 'navigation must fall back to its cached page');
assert.match(worker, /boatswain-shell-v6/, 'the app shell cache version must be incremented');

const estateModule = await readFile(path.join(root, 'assets/estate-experience.js'), 'utf8');
const landingPage = await readFile(path.join(root, 'index.html'), 'utf8');
const homeDesigner = await readFile(path.join(root, 'home-designer.html'), 'utf8');
const gltfLoader = await readFile(path.join(root, 'vendor/three/examples/jsm/loaders/GLTFLoader.js'), 'utf8');
const geometryUtils = await readFile(path.join(root, 'vendor/three/examples/jsm/utils/BufferGeometryUtils.js'), 'utf8');
const gltfExporter = await readFile(path.join(root, 'vendor/three/examples/jsm/exporters/GLTFExporter.js'), 'utf8');
// The public landing page is a business portal, not the 3D runtime. All
// interactive 3D should initialise only after the visitor enters Game World.
assert.match(landingPage, /\.estate-experience\{display:none/, '3D estate section must be hidden on the landing page');
assert.match(landingPage, /href="\.\/\?mode=game#estate-experience"/, 'landing page must provide a direct Game World entry route');
assert.equal((landingPage.match(/Enter the game world/g) || []).length, 1, 'landing page should expose one subtle Game World entry');
assert.doesNotMatch(landingPage, />3D estate tour<\/a>/, 'landing navigation must not expose the 3D experience');
assert.match(landingPage, /body\.game-mode \.estate-experience\{display:block!important/, 'Game World mode must reveal the 3D experience');
assert.match(landingPage, /world-session-status/, 'Game World must identify the active simulation session');
assert.match(landingPage, /Estate operations environment/, 'Game World must use an operations-oriented title');
assert.match(landingPage, /world-nav-link/, 'Game World navigation must use semantic destination links');
assert.match(landingPage, /Estate overview/, 'Game World must expose a clear estate overview destination');
assert.doesNotMatch(landingPage, /🎮 Launch Game Mode|🐄 Farm settlement|🐓 Livestock zone|🏠 Build a home/, 'Game World navigation must avoid emoji-heavy arcade-style labels');

assert.match(estateModule, /new URLSearchParams\(window\.location\.search\)\.get\('mode'\) === 'game'/, '3D runtime must initialise only in Game World mode');
assert.match(estateModule, /await import\('\.\.\/vendor\/three\/three\.module\.min\.js'\)/, 'Three.js must be lazy-loaded after Game World entry');
assert.doesNotMatch(estateModule, /^import .*three|^import .*VRButton|^import .*GLTFLoader/m, 'landing page must not statically download 3D engine modules');
assert.match(estateModule, /\.\.\/vendor\/three\/three\.module\.min\.js/, 'estate scene must load the local Three.js runtime');
assert.match(landingPage, /"three":"\.\/vendor\/three\/three\.module\.min\.js"/, 'landing-page import map must resolve the local Three.js runtime');
assert.match(homeDesigner, /"three":"\.\/vendor\/three\/three\.module\.min\.js"/, 'Home Designer import map must resolve the local Three.js runtime');
assert.match(homeDesigner, /\.\/vendor\/three\/examples\/jsm\/exporters\/GLTFExporter\.js/, 'Home Designer must use the local GLTF exporter');
assert.doesNotMatch(homeDesigner, /cdn\.jsdelivr\.net\/npm\/three/, 'Home Designer must not depend on the third-party Three.js CDN');
assert.match(estateModule, /\.\.\/vendor\/three\/examples\/jsm\/loaders\/GLTFLoader\.js/, 'estate scene must load the local GLTF loader');
assert.doesNotMatch(estateModule, /cdn\.jsdelivr\.net\/npm\/three/, 'estate scene must not depend on the third-party Three.js CDN');
assert.match(gltfLoader, /from '\.\.\/\.\.\/\.\.\/three\.module\.min\.js';/, 'GLTF loader must resolve the local Three.js runtime');
assert.match(geometryUtils, /from '\.\.\/\.\.\/\.\.\/three\.module\.min\.js';/, 'geometry utilities must resolve the local Three.js runtime');
assert.match(gltfExporter, /from '\.\.\/\.\.\/\.\.\/three\.module\.min\.js';/, 'GLTF exporter must resolve the local Three.js runtime');
assert.doesNotMatch(gltfLoader + geometryUtils + gltfExporter, /from ['"]three['"]/, 'vendored Three.js helpers must not contain unresolved bare imports');

console.log(`[offline-shell] PASS: ${shell.length} public app-shell entries and the local Three.js import graph exist; API and authenticated requests remain network-only.`);
