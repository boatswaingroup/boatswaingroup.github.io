import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'deploy', 'public');
const pages = ['index.html', 'farm-world.html', 'home-designer.html', '404.html'];
const rootAssets = ['architectural-model.js'];
const assetFiles = ['estate-experience.js', 'farm-market.js'];
const vendorFiles = ['clipper-lib-6.4.2.js'];
const publicDocs = ['FINANCE_PROVIDER_CREDENTIALS_SETUP.md'];

await rm(output, { recursive: true, force: true });
await mkdir(path.join(output, 'assets'), { recursive: true });
await mkdir(path.join(output, 'vendor'), { recursive: true });
await mkdir(path.join(output, 'docs'), { recursive: true });

for (const file of pages) {
  await cp(path.join(root, file), path.join(output, file));
}
for (const file of rootAssets) {
  await cp(path.join(root, file), path.join(output, file));
}
for (const file of assetFiles) {
  await cp(path.join(root, 'assets', file), path.join(output, 'assets', file));
}
for (const file of vendorFiles) {
  await cp(path.join(root, 'vendor', file), path.join(output, 'vendor', file));
}
for (const file of publicDocs) {
  await cp(path.join(root, 'docs', file), path.join(output, 'docs', file));
}

console.log('[cloud-site] Prepared allow-listed public pages and browser assets in deploy/public.');
