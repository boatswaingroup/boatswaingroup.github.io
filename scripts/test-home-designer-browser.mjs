import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const root = process.cwd();
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const file = path.resolve(root, '.' + pathname);
    if (!file.startsWith(root + path.sep) && file !== root) throw new Error('Invalid path');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
});
await new Promise(resolve => server.listen(4173, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('http://127.0.0.1:4173/home-designer.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.BoatswainArchitecture && !!window.ClipperLib, null, { timeout: 30000 });
  const results = await page.evaluate(() => {
    const A = window.BoatswainArchitecture;
    const square = [
      {type:'wall',x:0,y:0,x2:10,y2:0},{type:'wall',x:10,y:0,x2:10,y2:10},
      {type:'wall',x:10,y:10,x2:0,y2:10},{type:'wall',x:0,y:10,x2:0,y2:0}
    ];
    const concave = [
      {type:'wall',x:0,y:0,x2:6,y2:0},{type:'wall',x:6,y:0,x2:6,y2:2},
      {type:'wall',x:6,y:2,x2:2,y2:2},{type:'wall',x:2,y:2,x2:2,y2:6},
      {type:'wall',x:2,y:6,x2:0,y2:6},{type:'wall',x:0,y:6,x2:0,y2:0}
    ];
    const lJoin = A.buildModel([
      {type:'wall',x:0,y:0,x2:4,y2:0},{type:'wall',x:4,y:0,x2:4,y2:4}
    ], 1, 200);
    const lRoom = A.buildModel(concave, 1, 200);
    const twoRooms = A.buildModel([...square, {type:'wall',x:5,y:0,x2:5,y2:10}],1,150);\n    const explicitConcave = A.buildModel([{type:'roomPolygon',points:[{x:0,y:0},{x:6,y:0},{x:6,y:2},{x:2,y:2},{x:2,y:6},{x:0,y:6}]},{type:'shaft',x:.5,y:.5,x2:1.5,y2:1.5}],1,150);\n    const voids = A.buildModel([...square,
      {type:'shaft',x:2,y:2,x2:4,y2:4},
      {type:'shaft',x:3,y:2,x2:5,y2:4}
    ], 1, 150);
    const partialVoid = A.buildModel([...square,{type:'shaft',x:9,y:9,x2:11,y2:11}],1,150);
    const opening = A.buildModel([
      {type:'wall',x:0,y:0,x2:3,y2:0},
      {type:'door',x:1.5,y:0,width:4,height:2.1,wallIndex:0}
    ],1,150,3);
    return {
      engine:lJoin.wallGeometry.engine,
      unionPaths:lJoin.wallGeometry.unionPaths?.length || 0,
      concaveArea:lRoom.rooms.reduce((n,r)=>n+r.areaSqm,0),\n      adjacentRoomCount:twoRooms.metrics.enclosedRoomCount,\n      adjacentGrossArea:twoRooms.metrics.grossFloorAreaSqm,\n      explicitConcaveArea:explicitConcave.metrics.grossFloorAreaSqm,\n      explicitRoomVoidArea:explicitConcave.metrics.voidAreaSqm,
      voidArea:voids.metrics.voidAreaSqm,
      partialVoidArea:partialVoid.metrics.voidAreaSqm,
      partialVoidIssue:partialVoid.issues.some(i=>i.code==='VOID_OUTSIDE_ROOM'),
      openingIssue:opening.issues.some(i=>i.code==='OPENING_OUT_OF_BOUNDS')
    };
  });
  assert.equal(results.engine, 'clipper-lib-6.4.2', 'The real polygon offset/union engine must load in the browser');
  assert.ok(results.unionPaths > 0, 'Connected wall paths must be boolean-unioned');\n  assert.equal(results.adjacentRoomCount, 2, 'A shared partition must preserve both adjacent rooms');\n  assert.equal(results.adjacentGrossArea, 100, 'Adjacent room polygons must be unioned without double-counting the shared boundary');\n  assert.equal(results.explicitConcaveArea, 20, 'An explicitly drawn concave room polygon must enter the floor-area union');\n  assert.equal(results.explicitRoomVoidArea, 1, 'A shaft inside an explicitly drawn irregular room must be deducted');
  assert.equal(results.concaveArea, 20, 'Concave L-shaped room area must be preserved');
  assert.equal(results.voidArea, 6, 'Overlapping shafts must be unioned before floor deduction');
  assert.equal(results.partialVoidArea, 0, 'A partly external void must not be deducted');
  assert.ok(results.partialVoidIssue, 'A partly external void must be flagged');
  assert.ok(results.openingIssue, 'An oversized opening must be flagged');
  assert.ok(await page.locator('#plan').count(), 'The 2D designer canvas must render');\n  assert.ok((await page.locator('#modelIssues').innerText()).includes('ClipperLib 6.4.2'), 'The UI must report the active polygon engine rather than silently using its fallback');
  await page.locator('[data-tool="wall"]').click();
  await page.locator('#plan').click({ position: { x: 140, y: 140 } });
  await page.locator('#plan').click({ position: { x: 252, y: 140 } });
  assert.equal(await page.locator('#wallCount').innerText(), '1', 'A user-drawn wall must appear in the browser UI');
  if (pageErrors.length) throw new Error('Browser page errors: ' + pageErrors.join(' | '));
  console.log('Home Designer browser geometry tests passed:', JSON.stringify(results));
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
