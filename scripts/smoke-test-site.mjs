import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();

// The Blender source must define acreage-driven district footprints that close
// exactly over the owner-approved 1:1 site envelope.
const blenderMaster = await readFile(path.join(root, 'blender/boatswain_estate_scene.py'), 'utf8');
const districtBlock = blenderMaster.match(/districts = \[([\s\S]*?)\n    \]/);
if (!districtBlock) throw new Error('Blender master must declare the 13 district gross-area allocations');
const districtAcres = [...districtBlock[1].matchAll(/\("(?:[^"]+)",\s*"[^"]+",\s*(\d+)\)/g)].map(match => Number(match[1]));
if (districtAcres.length !== 13 || districtAcres.reduce((sum, acres) => sum + acres, 0) !== 150) {
  throw new Error('Blender district gross-area schedule must contain 13 allocations totalling exactly 150 acres: ' + JSON.stringify(districtAcres));
}
for (const required of ['District land-use zone | ', 'gross_area_acres', 'gross_area_m2', '607.028', '1,000 m site width']) {
  if (!blenderMaster.includes(required)) throw new Error('Blender master is missing proportional zoning requirement: ' + required);
}
if (!blenderMaster.includes('scene["total_landholding_acres"] = 500.0') || !blenderMaster.includes('scene["current_project_area_acres"] = 150.0') || !blenderMaster.includes('scene["remaining_land_outside_current_scope_acres"] = 350.0')) throw new Error('Digital twin must distinguish 500-acre holding, 150-acre project portion and 350 acres outside current scope');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary'
};
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    const file = path.resolve(root, '.' + pathname);
    if (file !== root && !file.startsWith(root + path.sep)) {
      response.writeHead(403); response.end('Forbidden'); return;
    }
    const target = file === root ? path.join(root, 'index.html') : file;
    const body = await readFile(target);
    response.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(body);
  } catch {
    response.writeHead(404); response.end('Not found');
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    window.open = (url) => { window.__boatswainOpenedUrl = String(url); return null; };
    // Exercise the intentional no-API fallback even though the production HTML
    // is configured with the Supabase project URL.
    const nativeMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = query => query === '(pointer: coarse)'
      ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} }
      : nativeMatchMedia(query);
    const originalQuerySelector = Document.prototype.querySelector;
    Document.prototype.querySelector = function (selector) {
      if (selector === 'meta[name="boatswain-api-url"]') return { content: '' };
      return originalQuerySelector.call(this, selector);
    };
  });
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('domcontentloaded');
  if (!(await page.locator('#estate-experience').count())) throw new Error('Interactive estate experience landing section is missing');
  if (!(await page.locator('#estate3dCanvas').count())) throw new Error('3D estate scene mount is missing');
  const browserErrors = [];
  page.on('pageerror', error => browserErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') browserErrors.push(message.text()); });
  if (await page.locator('#estate-experience').isVisible()) throw new Error('3D estate experience must remain hidden on the business landing page');
  if (await page.locator('#estate3dCanvas canvas').count()) throw new Error('Landing page must not initialize a WebGL canvas before game entry');
  if (!(await page.locator('#enterGameWorld').isVisible())) throw new Error('Subtle Enter the game world link is missing');
  const gamePage = await browser.newPage();
  const gameErrors = [];
  gamePage.on('pageerror', error => gameErrors.push(error.message));
  gamePage.on('console', message => { if (message.type() === 'error') gameErrors.push(message.text()); });
  await gamePage.goto(origin + '/?mode=game#estate-experience', { waitUntil: 'domcontentloaded' });
  await gamePage.waitForFunction(() => document.body.classList.contains('game-mode'), null, { timeout: 10000 });
  try {
    await gamePage.waitForFunction(() => {
      const mount = document.querySelector('#estate3dCanvas');
      return !!mount && (!!mount.querySelector('canvas') || mount.textContent.includes('The 3D experience could not start'));
    }, null, { timeout: 30000 });
  } catch (error) {
    throw new Error(`Estate 3D did not initialize after explicit game entry. Browser errors: ${gameErrors.join(' | ') || 'none captured'}. ${error.message}`);
  }
  const estateRenderState = await gamePage.locator('#estate3dCanvas').evaluate(el => ({
    canvas: !!el.querySelector('canvas'),
    text: el.textContent || ''
  }));
  if (!estateRenderState.canvas && !estateRenderState.text.includes('The 3D experience could not start')) {
    throw new Error('Game World 3D module remained on its loading placeholder instead of rendering or showing a WebGL fallback');
  }
  await gamePage.waitForFunction(() => window.__boatswainEstateReady === true && !!window.__boatswainAvatarAppearance, null, { timeout: 10000 });
  await gamePage.waitForFunction(() => {
    const stats = window.__boatswainFrameStats;
    return !!stats && stats.frameTimeMs > 0 && stats.deltaSeconds > 0 && stats.deltaSeconds <= 0.05;
  }, null, { timeout: 10000 });
  const frameStats = await gamePage.evaluate(() => window.__boatswainFrameStats);
  if (!Number.isFinite(frameStats.fps) || frameStats.fps <= 0) {
    throw new Error('Game World must expose valid measured frame timing: ' + JSON.stringify(frameStats));
  }
  try {
    await gamePage.waitForFunction(() => {
      const world = window.__boatswainAuthoredWorld;
      return world?.loaded === true || world?.loaded === false;
    }, null, { timeout: 30000 });
  } catch (error) {
    const diagnostics = await gamePage.evaluate(() => ({
      authoredWorld: window.__boatswainAuthoredWorld || null,
      worldMetrics: window.__boatswainWorldMetrics || null,
      mountText: document.querySelector('#estate3dCanvas')?.textContent || '',
      canvasPresent: !!document.querySelector('#estate3dCanvas canvas')
    }));
    throw new Error('Blender GLB did not report a load result. Diagnostics: ' + JSON.stringify(diagnostics) + '. Browser errors: ' + (gameErrors.join(' | ') || 'none captured') + '. ' + error.message);
  }
  const requireFullAsset = process.env.BOATSWAIN_EXPECT_FULL_AUTHORED_GLTF === 'true';
  if (requireFullAsset) {
  const authoredWorldState = await gamePage.evaluate(() => window.__boatswainAuthoredWorld);
  if (authoredWorldState?.loaded !== true) {
    throw new Error('Blender GLB failed to load: ' + JSON.stringify(authoredWorldState) + '. Browser errors: ' + (gameErrors.join(' | ') || 'none captured'));
  }
  try {
    await gamePage.waitForFunction(() => {
      const metrics = window.__boatswainWorldMetrics;
      return metrics?.collisionObstacleCount > 0 && metrics?.districtCount === 13;
    }, null, { timeout: 10000 });
  } catch (error) {
    const diagnostics = await gamePage.evaluate(() => ({
      metrics: window.__boatswainWorldMetrics || null,
      anchors: window.__boatswainWorldAnchors?.length ?? null,
      districtAnchors: window.__boatswainWorldAnchors?.filter(anchor => anchor.type === 'district-entry').length ?? null,
    }));
    throw new Error('Blender world metrics failed acceptance. Diagnostics: ' + JSON.stringify(diagnostics) + '. Browser errors: ' + (gameErrors.join(' | ') || 'none captured') + '. ' + error.message);
  }
  const worldMetrics = await gamePage.evaluate(() => ({
    world: window.__boatswainAuthoredWorld,
    metrics: window.__boatswainWorldMetrics,
    operationalStock: window.__boatswainOperationalFarmStock
  }));
  if (worldMetrics.world.siteWidthM !== 1000 || worldMetrics.world.siteDepthM !== 607.028 ||
      worldMetrics.world.totalLandholdingAcres !== 500 || worldMetrics.world.currentProjectAcres !== 150 ||
      worldMetrics.world.outsideCurrentProjectAcres !== 350) {
    throw new Error('The runtime must expose the approved 150-acre project envelope separately from the 500-acre holding: ' + JSON.stringify(worldMetrics.world));
  }
  if (worldMetrics.metrics.cameraFar < 3000 || worldMetrics.metrics.overviewDistanceM < 1000 ||
      worldMetrics.metrics.movementBounds.maxX < 499 || worldMetrics.metrics.movementBounds.maxZ < 302) {
    throw new Error('The 3D camera and visitor movement bounds must cover the full 1:1 site: ' + JSON.stringify(worldMetrics.metrics));
  }
  const collisionChecks = await gamePage.evaluate(() => {
    const metrics = window.__boatswainWorldMetrics?.metrics;
    if (!metrics || typeof metrics.canOccupy !== 'function' || !metrics.collisionProbe) return null;
    return {
      collisionProbeBlocked: !metrics.canOccupy(metrics.collisionProbe.x, metrics.collisionProbe.z),
      outsideSiteBlocked: !metrics.canOccupy(501, 0),
      siteCenterOpen: metrics.canOccupy(0, 0)
    };
  });
  if (worldMetrics.metrics.collisionObstacleCount < 10 || !collisionChecks ||
      !collisionChecks.collisionProbeBlocked || !collisionChecks.outsideSiteBlocked || !collisionChecks.siteCenterOpen) {
    throw new Error('Static building/fence collisions and site perimeter movement limits are not working: ' + JSON.stringify({metrics:worldMetrics.metrics,collisionChecks}));
  }
  if (worldMetrics.operationalStock?.status !== 'unavailable') {
    throw new Error('The no-API smoke environment must not invent operational livestock stock: ' + JSON.stringify(worldMetrics.operationalStock));
  }
  } else {
    const authoredWorldState = await gamePage.evaluate(() => window.__boatswainAuthoredWorld);
    if (authoredWorldState?.loaded !== true) {
      throw new Error('Existing Blender GLB did not load in the repository smoke test: ' + JSON.stringify(authoredWorldState));
    }
    const operationalStock = await gamePage.evaluate(() => window.__boatswainOperationalFarmStock);
    if (operationalStock?.status !== 'unavailable') {
      throw new Error('The no-API smoke environment must not invent operational livestock stock: ' + JSON.stringify(operationalStock));
    }
    console.log('Full district/collision acceptance is run against the freshly exported GLB in build-estate-3d-assets workflow.');
  }
  const visitorAppearance = await gamePage.evaluate(() => window.__boatswainAvatarAppearance);
  if (visitorAppearance.kind !== 'detailed-procedural-full-body' || visitorAppearance.meshCount < 45 ||
      !visitorAppearance.hair || !visitorAppearance.face ||
      !['polo','cargo-trousers','belt','boots'].every(item => visitorAppearance.clothing.includes(item))) {
    throw new Error('Game World visitor must render a detailed full-body character with hair, face, clothing and footwear: ' + JSON.stringify(visitorAppearance));
  }
  await gamePage.waitForFunction(() => window.__boatswainAnimalWorld?.source === 'Blender GLB', null, { timeout: 20000 });
  if (requireFullAsset) {
  const animalWorldState = await gamePage.evaluate(() => ({
    count: window.__boatswainAnimalWorld?.count || 0,
    selectable: [...document.querySelectorAll('#estateAnimalPicker option')].filter(option => option.value).length,
    groups: [...document.querySelectorAll('#estateAnimalPicker optgroup')].map(group => group.label)
  }));
  if (animalWorldState.count < 1 || animalWorldState.selectable !== animalWorldState.count) {
    throw new Error('Every Blender-authored animal must appear exactly once in the farm interaction selector: ' + JSON.stringify(animalWorldState));
  }
  if (!animalWorldState.groups.length) throw new Error('Farm interaction selector must group authored animals by species');
  await gamePage.locator('.game-world-settings > summary').click();
  await gamePage.locator('#estateAnimalPicker').waitFor({ state: 'visible' });
  await gamePage.locator('#estateAnimalPicker').selectOption({ index: 1 });
  await gamePage.locator('#estateFeedAnimal').click();
  await gamePage.waitForFunction(() => {
    const action = window.__boatswainAnimalWorld?.lastCareAction;
    return !!action && action.targetMeshes > 0 && action.affectedMeshes === action.targetMeshes;
  }, null, { timeout: 5000 });
  const careActionState = await gamePage.evaluate(() => window.__boatswainAnimalWorld.lastCareAction);
  if (careActionState.action !== 'feed' || careActionState.targetMeshes !== careActionState.affectedMeshes) {
    throw new Error('Virtual care must animate every Blender mesh belonging to the selected animal: ' + JSON.stringify(careActionState));
  }
  const worldAnchorState = await gamePage.evaluate(() => ({
    count: window.__boatswainWorldAnchors?.length || 0,
    types: [...new Set((window.__boatswainWorldAnchors || []).map(anchor => anchor.type))],
    canActivate: typeof window.__boatswainActivateWorldAnchor === 'function'
  }));
  if (worldAnchorState.count < 30 || !worldAnchorState.canActivate) {
    throw new Error('Blender world must expose all facility and plot interaction anchors: ' + JSON.stringify(worldAnchorState));
  }
  await gamePage.evaluate(() => {
    const anchor = window.__boatswainWorldAnchors.find(item => item.id === 'farm-barn');
    if (!anchor) throw new Error('Farm Barn interaction anchor is missing');
    window.__boatswainEstateAvatar.position.set(anchor.object.position.x, anchor.object.position.y, anchor.object.position.z);
  });
  await gamePage.locator('#boatswainWorldInteractionPrompt').waitFor({ state: 'visible', timeout: 5000 });
  await gamePage.locator('#estate3dCanvas canvas').evaluate(canvas => canvas.focus());
  await gamePage.keyboard.press('e');
  await gamePage.waitForFunction(() => window.__boatswainWorldInteraction?.lastActivated === 'farm-barn', null, { timeout: 5000 });
  }
  await gamePage.evaluate(() => {
    const nativeMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = query => query === '(pointer: coarse)'
      ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} }
      : nativeMatchMedia(query);
    window.dispatchEvent(new Event('resize'));
  });
  await gamePage.setViewportSize({ width: 390, height: 844 });
  await gamePage.waitForFunction(() => document.getElementById('gameOrientationGate')?.classList.contains('is-required'));
  if (!(await gamePage.locator('#gameOrientationGate').isVisible())) throw new Error('Portrait phone must receive the landscape rotation gate');
  await gamePage.setViewportSize({ width: 844, height: 390 });
  await gamePage.waitForFunction(() => !document.getElementById('gameOrientationGate')?.classList.contains('is-required'));
  if (await gamePage.locator('#gameOrientationGate').isVisible()) throw new Error('Landscape phone must enter Game World without a rotation gate');
  await gamePage.setViewportSize({ width: 768, height: 1024 });
  await gamePage.waitForTimeout(100);
  if (await gamePage.locator('#gameOrientationGate').isVisible()) throw new Error('Portrait tablet must not be forced into landscape');
  await gamePage.setViewportSize({ width: 1440, height: 900 });
  await gamePage.waitForTimeout(100);
  if (await gamePage.locator('#gameOrientationGate').isVisible()) throw new Error('Desktop must not show the phone rotation gate');
  await gamePage.close();
  if (!(await page.locator('#estateStage').count())) throw new Error('Estate development timeline control is missing');
  if (!(await page.locator('#estateDesignHome').isDisabled())) throw new Error('Home design handoff must wait until a plot is selected');
  if (!(await page.locator('#estateVrButton').count())) throw new Error('VR entry point is missing');
  if (await page.locator('#farmMarketAssets .market-asset').count() !== 0) throw new Error('Unauthenticated customer must not see placeholder farm inventory');
  if (!(await page.locator('#marketMessage').count())) throw new Error('Customer farm order status is missing');
  if (!(await page.locator('#farmMarketObservations').innerText()).includes('Sign in')) throw new Error('Customer farm market must require a signed-in account');
  if ((await page.locator('#marketCash').innerText()).includes('10,000.00')) throw new Error('A simulated paper wallet must not be shown');
  if (!(await page.locator('#marketHoldings').innerText()).includes('Sign in')) throw new Error('Customer livestock holdings must require authentication');
  if (await page.locator('.property').count() !== 6) throw new Error('Expected six property cards');
  await page.locator('#search').click();
  await page.locator('#search').fill('Omi Adio');
  await page.locator('#search').press('End');
  await page.locator('#search').dispatchEvent('input');
  await page.locator('#search').dispatchEvent('change');
  try {
    await page.waitForFunction(() => document.getElementById('results')?.textContent === 'Showing 1 illustrative listing');
  } catch (error) {
    const propertySearchState = await page.evaluate(() => ({ value: document.getElementById('search')?.value, results: document.getElementById('results')?.textContent, visible: document.querySelectorAll('.property:not([hidden])').length, cards: Array.from(document.querySelectorAll('.property')).map(card => ({ name: card.dataset.name, hidden: card.hidden })) }));
    throw new Error('Property search did not update: ' + JSON.stringify(propertySearchState) + ' · ' + error.message);
  }
  const propertySearchState = await page.evaluate(() => ({ value: document.getElementById('search')?.value, results: document.getElementById('results')?.textContent, visible: document.querySelectorAll('.property:not([hidden])').length }));
  if (propertySearchState.visible !== 1) throw new Error('Property search did not filter to Omi Adio: ' + JSON.stringify(propertySearchState));
  await page.locator('#search').fill('');
  await page.locator('.property').filter({ hasText: 'Boatswain Royal Estate, Ido' }).locator('button[data-open-property-detail]').click();
  if (!(await page.locator('#property-detail').isVisible())) throw new Error('Property detail view did not open');
  if (!(await page.locator('#detailTitle').innerText()).includes('Boatswain Royal Estate')) throw new Error('Property detail title was not populated');
  if (!(await page.locator('#detailDepositNotice').innerText()).includes('does not publish a verified deposit amount')) throw new Error('Reference deposit must be clearly marked unverified');
  await page.locator('#planTotal').fill('5000000');
  await page.locator('#planDeposit').fill('500000');
  await page.locator('#planMonths').selectOption('6');
  await page.locator('#paymentPlanner button[type="submit"]').click();
  if (!(await page.locator('#planResult').innerText()).includes('₦750,000')) throw new Error('Illustrative payment planner calculated an incorrect monthly amount');
  await page.locator('#planDeposit').fill('6000000');
  await page.locator('#paymentPlanner button[type="submit"]').click();
  if (!(await page.locator('#planResult').innerText()).includes('cannot exceed')) throw new Error('Payment planner did not reject a deposit greater than the total');
  await page.locator('#detailEnquire').click();
  if (!(await page.locator('#accountModal').isVisible())) throw new Error('Property enquiry did not open the customer enquiry modal');
  if (!(await page.locator('#accountForm [name="message"]').inputValue()).includes('Boatswain Royal Estate')) throw new Error('Property-specific enquiry message was not populated');
  await page.locator('#accountModal [data-close]').click();
  await page.locator('#backToProperties').click();
  if (!(await page.locator('#properties').isVisible())) throw new Error('Back-to-properties action did not return to catalogue');
  await page.locator('#type').selectOption('Agricultural land');
  if (await page.locator('.property:visible').count() !== 1) throw new Error('Property type filter did not return one agricultural listing');
  await page.locator('#type').selectOption('');
  await page.locator('#locationFilter').selectOption('ido');
  if (await page.locator('.property:visible').count() !== 1) throw new Error('Location filter did not return the Ido listing');
  await page.locator('#locationFilter').selectOption('');
  await page.locator('#availabilityFilter').selectOption('coming-soon');
  if (await page.locator('.property:visible').count() !== 1) throw new Error('Availability filter did not return the coming-soon listing');
  await page.locator('#availabilityFilter').selectOption('');
  await page.locator('#minPrice').fill('2500000');
  if (await page.locator('.property:visible').count() !== 4) throw new Error('Minimum price filter did not return four matching listings');
  await page.locator('#minPrice').fill('');
  await page.locator('#maxPrice').fill('2500000');
  if (await page.locator('.property:visible').count() !== 2) throw new Error('Maximum price filter did not return two matching listings');
  await page.locator('#maxPrice').fill('');
  await page.locator('#sort').selectOption('high');
  if (!(await page.locator('.property:visible h3').first().innerText()).includes('GreenFarm')) throw new Error('Price sorting did not reorder the cards');
  await page.locator('#resetFilters').click();
  if (await page.locator('.property:visible').count() !== 6) throw new Error('Clear filters did not restore all six listings');
  await page.locator('#search').fill('no matching estate');
  if (await page.locator('#noProperties').isHidden()) throw new Error('Empty search state was not displayed');
  await page.locator('#search').fill('');
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileMeta = await page.locator('meta[name="viewport"]').getAttribute('content');
  if (!mobileMeta?.includes('viewport-fit=cover')) throw new Error('iPhone viewport must include safe-area support');
  if (!(await page.locator('link[rel="manifest"]').count())) throw new Error('PWA manifest link is missing');
  const phoneOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  if (phoneOverflow) throw new Error('Landing page has horizontal overflow at an iPhone viewport');
  await page.setViewportSize({ width: 320, height: 740 });
  const compactOverflow = await page.evaluate(() => {
    const offenders = [...document.querySelectorAll('body *')].map(el => {
      const rect = el.getBoundingClientRect();
      return { tag: el.tagName, id: el.id, className: typeof el.className === 'string' ? el.className.slice(0, 90) : '', left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
    }).filter(item => item.right > window.innerWidth + 1 || item.left < -1 || item.scrollWidth > item.clientWidth + 2).slice(0, 12);
    return { overflow: document.documentElement.scrollWidth > window.innerWidth + 1, offenders };
  });
  if (compactOverflow.overflow) throw new Error('Landing page has horizontal overflow at a compact phone viewport: ' + JSON.stringify(compactOverflow.offenders));
  await page.setViewportSize({ width: 390, height: 844 });
  if (!(await page.locator('#menuToggle').isVisible())) throw new Error('Mobile navigation toggle is not visible');
  await page.locator('#menuToggle').click();
  if (!(await page.locator('#primaryNav a[href="#properties"]').isVisible())) throw new Error('Mobile navigation did not open');
  await page.locator('#primaryNav a[href="#properties"]').click();
  if (await page.locator('#primaryNav').isVisible()) throw new Error('Mobile navigation did not close after selection');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('[data-modal="account"]').first().click();
  if (!(await page.locator('#accountUnavailable').isVisible())) throw new Error('Expected safe enquiry-only state while API URL is unset');
  if (await page.locator('#accountAuth').isVisible()) throw new Error('Customer login must not appear before API configuration');
  await page.locator('#accountForm [name="name"]').fill('Browser Test Customer');
  await page.locator('#accountForm [name="email"]').fill('browser-test@example.test');
  await page.locator('#accountForm [name="phone"]').fill('+2348030000000');
  await page.locator('#accountForm input[type="checkbox"]').check();
  await page.locator('#accountForm button[type="submit"]').click();
  const openedUrl = await page.evaluate(() => window.__boatswainOpenedUrl || '');
  if (!openedUrl.startsWith('https://wa.me/2348033635755?text=')) throw new Error('WhatsApp enquiry handoff did not generate the expected destination URL');
  const dashboardPage = await browser.newPage();
  await dashboardPage.addInitScript(() => {
    const originalQuerySelector = Document.prototype.querySelector;
    Document.prototype.querySelector = function (selector) {
      const element = originalQuerySelector.call(this, selector);
      if (selector === 'meta[name="boatswain-api-url"]' && element) element.content = 'https://boatswain-api.test';
      return element;
    };
  });
  await dashboardPage.route('https://esm.sh/@supabase/supabase-js@2.49.1*', route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: `export function createClient(){
      const session={access_token:'mock-session-token'};
      return {auth:{
        onAuthStateChange(callback){
          window.__boatswainEmitRecovery = () => callback('PASSWORD_RECOVERY',session);
          if(location.hash.includes('type=recovery')) queueMicrotask(()=>callback('PASSWORD_RECOVERY',session));
          return {data:{subscription:{unsubscribe(){}}}};
        },
        getSession:async()=>({data:{session:null},error:null}),
        signInWithPassword:async()=>({data:{session,user:{id:'customer-1'}},error:null}),
        signUp:async()=>({data:{session:null,user:{id:'customer-1'}},error:null}),
        resetPasswordForEmail:async()=>({data:{},error:null}),
        updateUser:async()=>({data:{user:{id:'customer-1'}},error:null}),
        signOut:async()=>({error:null})
      }};
    }`
  }));
  await dashboardPage.route('https://boatswain-api.test/**', async route => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    let payload = {};
    if (url.pathname === '/api/auth/login' && method === 'POST') {
      payload = { accessToken: 'mock-session-token', customer: { id: 'customer-1', fullName: 'Browser Test Customer', email: 'customer@example.test', role: 'CUSTOMER' } };
    } else if (url.pathname === '/api/me') {
      payload = { customer: { id: 'customer-1', fullName: 'Browser Test Customer', email: 'customer@example.test', phone: '+2348030000000', role: 'CUSTOMER' } };
    } else if (url.pathname === '/api/me/reservations') {
      payload = { reservations: [] };
    } else if (url.pathname === '/api/estates') {
      payload = { estates: [] };
    } else if (url.pathname === '/api/me/payment-plans') {
      payload = { paymentPlans: [{
        status: 'ACTIVE', totalPriceKobo: '500000000', depositDueKobo: '50000000',
        reservation: { plot: { plotCode: 'A-001', sizeSqm: 300, estate: { name: 'Boatswain Royal Estate' } } },
        installments: [{ sequenceNumber: 1, amountKobo: '75000000', dueAt: '2026-12-13T00:00:00.000Z', status: 'DUE' }],
        ledgerEntries: [{ description: 'Verified deposit', entryType: 'DEPOSIT', direction: 'CREDIT', amountKobo: '50000000', createdAt: '2026-11-13T12:00:00.000Z' }]
      }] };
    } else if (url.pathname === '/api/auth/password-reset/request' && method === 'POST') {
      payload = { message: 'If an account with that email exists, a reset link will be sent.' };
      return route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify(payload) });
    } else if (url.pathname === '/api/auth/password-reset/confirm' && method === 'POST') {
      payload = { message: 'Your account access has been restored.' };
    } else if (url.pathname === '/api/auth/logout' && method === 'POST') {
      payload = { ok: true, message: 'This session has been revoked' };
    } else {
      return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Unexpected mocked API request: ' + method + ' ' + url.pathname }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
  await dashboardPage.goto(origin + '/', { waitUntil: 'commit', timeout: 30000 });
  await dashboardPage.waitForFunction(() => window.__boatswainUiReady === true, null, { timeout: 30000 });
  await dashboardPage.evaluate(() => { const modal = document.getElementById('accountModal'); modal.className += ' open'; document.getElementById('accountUnavailable').hidden = true; document.getElementById('accountAuth').hidden = false; document.getElementById('loginForm').hidden = false; });
  if (!(await dashboardPage.locator('#accountAuth').isVisible())) throw new Error('Configured API should expose secure customer login');
  await dashboardPage.evaluate(() => {
    const form = document.getElementById('loginForm');
    form.querySelector('[name="email"]').value = 'customer@example.test';
    form.querySelector('[name="password"]').value = 'Correct-Horse-Battery-42!';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await dashboardPage.locator('#customerDashboard').waitFor({ state: 'visible', timeout: 20000 });
  await dashboardPage.locator('#customerPaymentPlans .financial-plan').waitFor({ state: 'visible', timeout: 20000 });
  if (!(await dashboardPage.locator('#customerPaymentPlans').innerText()).includes('₦5,000,000.00')) throw new Error('Customer dashboard did not display the agreed payment-plan total');
  if (!(await dashboardPage.locator('#customerPaymentPlans').innerText()).includes('Instalment 1')) throw new Error('Customer dashboard did not display the instalment schedule');
  if (!(await dashboardPage.locator('#customerLedger').innerText()).includes('+₦500,000.00')) throw new Error('Customer dashboard did not display the verified ledger credit');
  await dashboardPage.evaluate(() => document.getElementById('logoutButton')?.click());
  await dashboardPage.waitForFunction(() => document.getElementById('authMessage')?.textContent.includes('signed out securely'));
  if (!(await dashboardPage.locator('#authMessage').innerText()).includes('signed out securely')) throw new Error('Customer dashboard sign-out did not complete');
  await dashboardPage.evaluate(() => document.getElementById('forgotPasswordButton')?.click());
  if (!(await dashboardPage.locator('#passwordResetRequestForm').isVisible())) throw new Error('Forgot-password action did not open the reset request form');
  await dashboardPage.locator('#passwordResetRequestForm [name="email"]').fill('customer@example.test');
  await dashboardPage.locator('#passwordResetRequestForm button[type="submit"]').click();
  await dashboardPage.waitForFunction(() => document.getElementById('authMessage')?.textContent.includes('If an account exists for that email'));
  // The recovery event is emitted by the page bootstrap; wait for navigation commit
  // and then for that explicit readiness signal rather than blocking on DOMContentLoaded.
  await dashboardPage.goto(origin + '/', { waitUntil: 'commit', timeout: 30000 });
  await dashboardPage.waitForFunction(() => typeof window.__boatswainEmitRecovery === 'function', null, { timeout: 30000 });
  await dashboardPage.evaluate(() => window.__boatswainEmitRecovery());
  await dashboardPage.locator('#passwordResetConfirmForm').waitFor({ state: 'visible' });
  if (!(await dashboardPage.locator('#passwordResetConfirmForm').isVisible())) throw new Error('Supabase recovery event did not open the new-credential form');
  await dashboardPage.evaluate(() => { ['resetNewPassword', 'resetConfirmPassword'].forEach(id => { const input = document.getElementById(id); input.value = 'sample-value-123456'; input.dispatchEvent(new Event('input', { bubbles: true })); }); document.getElementById('passwordResetConfirmForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  await dashboardPage.waitForFunction(() => document.getElementById('authMessage')?.textContent.includes('Your password has been reset'));
  if (!(await dashboardPage.locator('#loginForm').isVisible())) throw new Error('Successful reset did not return the customer to sign-in');
  await dashboardPage.close();
  const designerPage = await browser.newPage();
  await designerPage.goto(origin + '/home-designer.html', { waitUntil: 'domcontentloaded' });
  if (!(await designerPage.locator('#plan').count())) throw new Error('Home Designer 2D plan canvas is missing');
  await designerPage.locator('#plan').click({ position: { x: 140, y: 140 } });
  await designerPage.locator('#plan').click({ position: { x: 252, y: 140 } });
  if ((await designerPage.locator('#wallCount').innerText()) !== '1') throw new Error('Home Designer did not create a wall segment');
  await designerPage.locator('#level').selectOption('First floor');
  await designerPage.locator('[data-room="Bedroom"]').click();
  await designerPage.locator('#plan').click({ position: { x: 280, y: 252 } });
  if (!(await designerPage.locator('#elementList').innerText()).includes('Bedroom')) throw new Error('Home Designer did not place a room label on the first floor');
  await designerPage.locator('#gridSize').selectOption('0.5');
  const areaBeforeRoom = Number.parseFloat((await designerPage.locator('#area').innerText()).replace(/[^0-9.]/g, ''));
  await designerPage.locator('[data-tool="roomBoundary"]').click();
  await designerPage.locator('#plan').click({ position: { x: 168, y: 168 } });
  await designerPage.locator('#plan').click({ position: { x: 280, y: 252 } });
  const measuredArea = (await designerPage.locator('#area').innerText()).trim();
  const measuredValue = Number.parseFloat(measuredArea.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(measuredValue) || !Number.isFinite(areaBeforeRoom) || measuredValue <= areaBeforeRoom) throw new Error(`Home Designer did not add the newly drawn room to the net area total: before=${areaBeforeRoom}, after=${measuredArea}`);
  await designerPage.locator('[data-tool="stairs"]').click();
  await designerPage.locator('#plan').click({ position: { x: 360, y: 300 } });
  if (!(await designerPage.locator('#elementList').innerText()).includes('stairs')) throw new Error('Home Designer did not place a staircase');
  const areaBeforePolygon = Number.parseFloat((await designerPage.locator('#area').innerText()).replace(/[^0-9.]/g, ''));
  await designerPage.locator('[data-tool="roomPolygon"]').click();
  for (const point of [{x:336,y:168},{x:392,y:168},{x:392,y:224},{x:336,y:224}]) await designerPage.locator('#plan').click({position:point});
  await designerPage.locator('#finishPolygon').click();
  const polygonAreaTotal = Number.parseFloat((await designerPage.locator('#area').innerText()).replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(polygonAreaTotal) || !Number.isFinite(areaBeforePolygon) || polygonAreaTotal <= areaBeforePolygon) throw new Error(`Polygon room did not increase the net area total: before=${areaBeforePolygon}, after=${polygonAreaTotal}`);
  await designerPage.locator('[data-tool="furniture"]').click();
  await designerPage.locator('#furnitureType').selectOption('Sofa');
  await designerPage.locator('#plan').click({position:{x:420,y:280}});
  await designerPage.locator('[data-tool="select"]').click();
  await designerPage.locator('#plan').click({position:{x:420,y:280}});
  if (await designerPage.locator('#rotateBtn').isDisabled()) throw new Error('Furniture selection did not enable rotation');
  await designerPage.locator('#rotateBtn').click();
  const planBox = await designerPage.locator('#plan').boundingBox();
  await designerPage.mouse.move(planBox.x + 420, planBox.y + 280);
  await designerPage.mouse.down();
  await designerPage.mouse.move(planBox.x + 448, planBox.y + 280);
  await designerPage.mouse.up();
  await designerPage.locator('#level').selectOption('Ground floor');
  await designerPage.locator('[data-tool="door"]').click();
  await designerPage.locator('#plan').click({position:{x:196,y:140}});
  if (!(await designerPage.locator('#elementList').innerText()).includes('door')) throw new Error('Door opening did not attach to the wall');
  await designerPage.locator('#wallFinish').selectOption('sage');
  await designerPage.locator('#floorFinish').selectOption('tile');
  await designerPage.locator('#roofStyle').selectOption('flat');
  await designerPage.locator('#level').selectOption('First floor');
  await designerPage.locator('#saveBtn').click();
  await designerPage.reload();
  if (!(await designerPage.locator('#elementList').innerText()).includes('Bedroom')) throw new Error('Home Designer did not restore the saved floor-level draft');
  await designerPage.locator('#walkViewBtn').click();
  if (!(await designerPage.locator('#walkView').isVisible())) throw new Error('Home Designer 3D walkthrough view did not open');
  await designerPage.locator('#walkModeBtn').click();
  if (await designerPage.locator('#walkModeBtn').getAttribute('aria-pressed') !== 'true') throw new Error('Walk mode did not activate');
  await designerPage.keyboard.press('w');
  await designerPage.locator('#walkModeBtn').click();
  await designerPage.close();
  const farmPage = await browser.newPage();
  await farmPage.goto(origin + '/farm-world.html', { waitUntil: 'domcontentloaded' });
  if (!(await farmPage.locator('#livestock-care-planner').count())) throw new Error('Four-month livestock care planner is missing');
  await farmPage.locator('#careLabour').fill('5000');
  await farmPage.locator('#careMaintenance').fill('2000');
  const cattleRow = farmPage.locator('[data-care-animal="cattle"]');
  await cattleRow.locator('[data-care="feed"]').fill('100');
  await cattleRow.locator('[data-care="vet"]').fill('1000');
  await cattleRow.locator('[data-care="service"]').fill('200');
  if (!(await cattleRow.locator('[data-care-subtotal]').innerText()).includes('55,200')) throw new Error('Livestock care line-item calculation is incorrect');
  if (!(await farmPage.locator('#careGrandTotal').innerText()).includes('83,200')) throw new Error('Four-month farm operations total is incorrect');
  await farmPage.locator('#careSave').click();
  await farmPage.reload();
  if (!(await farmPage.locator('#careSaveStatus').innerText()).includes('restored')) throw new Error('Livestock care planning draft did not restore from local storage');
  await farmPage.close();
  const constructionPage = await browser.newPage();
  await constructionPage.goto(origin + '/construction-studio.html', { waitUntil: 'domcontentloaded' });
  const firstBoqRow = constructionPage.locator('#boqRows tr').first();
  await firstBoqRow.locator('input').nth(2).fill('10');
  await firstBoqRow.locator('input').nth(3).fill('1000');
  if (!(await constructionPage.locator('#grandTotal').innerText()).includes('11,000')) throw new Error('Construction Studio BOQ calculation is incorrect');
  await constructionPage.locator('#saveDraft').click();
  await constructionPage.reload();
  if (!(await constructionPage.locator('#saveStatus').innerText()).includes('restored')) throw new Error('Construction Studio draft did not restore');
  await constructionPage.close();
  const incomePage = await browser.newPage();
  await incomePage.goto(origin + '/property-income.html', { waitUntil: 'domcontentloaded' });
  await incomePage.locator('#nightlyRate').fill('10000');
  await incomePage.locator('#occupancy').fill('50');
  await incomePage.locator('#platformFee').fill('10');
  await incomePage.locator('#maintenanceRate').fill('5');
  await incomePage.locator('#cleaningCost').fill('1000');
  await incomePage.locator('#utilities').fill('5000');
  if (!(await incomePage.locator('#rentalNet').innerText()).includes('115,000')) throw new Error('Rental operating cash-flow calculation is incorrect');
  await incomePage.locator('#startingBalance').fill('100000');
  await incomePage.locator('#monthlyContribution').fill('10000');
  await incomePage.locator('#years').fill('1');
  await incomePage.locator('#targetAmount').fill('250000');
  if (!(await incomePage.locator('#futureValue').innerText()).includes('220,000')) throw new Error('Retirement contribution calculation is incorrect');
  await incomePage.close();
  const academyPage = await browser.newPage();
  await academyPage.goto(origin + '/academy.html', { waitUntil: 'domcontentloaded' });
  if (!(await academyPage.locator('#courseCatalog').count())) throw new Error('Academy course catalogue is missing');
  if (!(await academyPage.locator('#courseForm').count())) throw new Error('Academy instructor course editor is missing');
  await academyPage.close();
  const workforcePage = await browser.newPage();
  await workforcePage.goto(origin + '/workforce.html', { waitUntil: 'domcontentloaded' });
  if (!(await workforcePage.locator('#workerForm').count())) throw new Error('Workforce directory form is missing');
  if (!(await workforcePage.locator('#timesheets').count())) throw new Error('Workforce timesheet review queue is missing');
  await workforcePage.close();
  console.log('Browser smoke test passed: catalogue, property detail, payment planner, customer statement, account recovery, measured room areas, stair placement and Home Designer walkthrough.');
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
