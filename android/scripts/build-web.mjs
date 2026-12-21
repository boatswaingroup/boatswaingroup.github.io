import { cp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Reuse the exact allow-listed website artifact used by Render, Netlify,
// Vercel and GitHub Pages so the APK cannot silently omit runtime assets.
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
await import('../../scripts/build-cloud-site.mjs');
const source = path.join(root, 'deploy', 'public');
const target = path.join(root, 'android', 'www');
await rm(target, { recursive: true, force: true });
await cp(source, target, { recursive: true });
console.log('[android-web] Copied the verified public website bundle to android/www.');
