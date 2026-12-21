import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const siteRoot=path.resolve('.');
const mimeTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.glb':'model/gltf-binary'};
const staticServer=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url||'/', 'http://127.0.0.1');
    const pathname=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
    const filename=path.resolve(siteRoot,'.'+pathname);
    if(!filename.startsWith(siteRoot+path.sep)){res.writeHead(403);res.end('Forbidden');return;}
    const data=await readFile(filename);
    res.writeHead(200,{'content-type':mimeTypes[path.extname(filename)]||'application/octet-stream','cache-control':'no-store'});
    res.end(data);
  }catch{res.writeHead(404);res.end('Not found');}
});
await new Promise((resolve,reject)=>{staticServer.once('error',reject);staticServer.listen(0,'127.0.0.1',resolve);});
const siteUrl='http://127.0.0.1:'+staticServer.address().port;

const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage();
  const browserDiagnostics=[];page.on('pageerror',error=>browserDiagnostics.push('pageerror: '+error.message));page.on('console',message=>{if(message.type()==='error')browserDiagnostics.push('console: '+message.text())});
  await page.addInitScript(() => {
    window.open = (url) => { window.__boatswainOpenedUrl = String(url); return null; };
    const originalQuerySelector = Document.prototype.querySelector;
    Document.prototype.querySelector = function (selector) {
      if (selector === 'meta[name="boatswain-api-url"]') return { content: 'https://mock.boatswain.test/functions/v1/boatswain-api' };
      return originalQuerySelector.call(this, selector);
    };
  });
  await page.route('https://mock.boatswain.test/functions/v1/boatswain-api/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (pathname.endsWith('/api/me/farm-world/interactions') && route.request().method() === 'GET') {
      if (route.request().headers()['authorization'] !== 'Bearer test-farm-session') throw new Error('Farm world history did not use the signed-in customer token');
      return route.fulfill({ status: 200, contentType: 'application/json', headers, json: { interactions: [{ id: 'interaction-demo', animalReference: 'cow-1', animalType: 'COW', actionType: 'FEED', worldArea: 'LIVESTOCK', createdAt: '2026-12-21T12:00:00.000Z' }] } });
    }
    if (pathname.endsWith('/api/me/farm-world/interactions') && route.request().method() === 'POST') {
      if (route.request().headers()['authorization'] !== 'Bearer test-farm-session') throw new Error('Farm world interaction did not use the signed-in customer token');
      const body = route.request().postDataJSON();
      if (body.animalReference !== 'cow-1' || body.animalType !== 'COW' || !['FEED','WATER','INSPECT','PET'].includes(body.actionType)) throw new Error('Farm world interaction payload did not identify the selected animal and action');
      return route.fulfill({ status: 201, contentType: 'application/json', headers, json: { interaction: { id: 'interaction-demo', ...body }, message: 'Your 3D farm-world interaction has been saved to your account history. It does not change operational livestock records.' } });
    }
    if (pathname.endsWith('/api/estates')) {
      return route.fulfill({ status: 200, contentType: 'application/json', headers, json: { estates: [{ id: 'estate-demo', name: 'Boatswain Demo Estate', slug: 'boatswain-demo', location: 'Ibadan, Oyo State' }] } });
    }
    if (pathname.endsWith('/api/estates/boatswain-demo/plots')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers,
        json: {
          estate: { id: 'estate-demo', name: 'Boatswain Demo Estate', slug: 'boatswain-demo' },
          plots: [
            { id: 'plot-demo-001', plotCode: 'A-001', sizeSqm: 300, priceKobo: '350000000', status: 'AVAILABLE' },
            { id: 'plot-demo-002', plotCode: 'A-002', sizeSqm: 450, priceKobo: '500000000', status: 'AVAILABLE' },
            ...Array.from({ length: 28 }, (_, index) => ({ id: 'plot-demo-'+String(index+3).padStart(3,'0'), plotCode: 'A-'+String(index+3).padStart(3,'0'), sizeSqm: 300, priceKobo: '350000000', status: 'AVAILABLE' }))
          ]
        }
      });
    }
    return route.fulfill({ status: 404, contentType: 'application/json', headers, json: { error: 'Unexpected mock estate API path: ' + pathname } });
  });
  await page.goto(siteUrl+'/index.html');
  await page.waitForLoadState('domcontentloaded');
  if (!(await page.locator('#estate-experience').count())) throw new Error('Interactive estate experience landing section is missing');
  if (!(await page.locator('#estate3dCanvas').count())) throw new Error('3D estate scene mount is missing');
  if (!(await page.locator('#estateStage').count())) throw new Error('Estate development timeline control is missing');
  if (!(await page.locator('#estateVrButton').count())) throw new Error('VR entry point is missing');
  if (!(await page.locator('#estateViewFarm').count())) throw new Error('Farm camera preset is missing');
  if (!(await page.locator('#estateTour').count())) throw new Error('Guided 3D tour control is missing');
  if (!(await page.locator('#estateFullscreen').count())) throw new Error('3D full-screen control is missing');
  if (!(await page.locator('#estateLandscapeMode').count())) throw new Error('Landscape workspace control is missing');
  if (!(await page.locator('#estateLandscapeHint').count())) throw new Error('Landscape workspace guidance is missing');
  for (const id of ['estateStartPoint','estateAvatarRole','estateAvatarSkin','estateAvatarBuild','estateAvatarHair','estateWalkToggle','estateDesignHome','estateFeedAnimal','estateWaterAnimal','estateInspectAnimal','estatePetAnimal','estateLoadCareHistory','estateCareHistory','estateAnimalStatus','estateAnimalPicker','estateDistrictSelect','estateExploreDistrict','estateMasterplanOverview','estateDistrictStatus']) if (!(await page.locator('#'+id).count())) throw new Error('Estate visitor/home/farm interaction control is missing: '+id);
  try{await page.locator('#estate3dCanvas canvas').waitFor({ state: 'visible', timeout: 20000 });}catch(error){throw new Error('3D canvas did not initialize. Mount text: '+await page.locator('#estate3dCanvas').innerText()+'; browser diagnostics: '+browserDiagnostics.join(' | ')+'; original: '+error.message)}
  await page.waitForFunction(() => document.getElementById('estateModelEstate')?.value === 'boatswain-demo');
  if (await page.locator('#estateModelEstate').isDisabled()) throw new Error('Published estate selector did not load live estate records');
  await page.locator('#estateModelPlot').selectOption('plot-demo-001');
  await page.waitForFunction(() => document.getElementById('estatePlotSelection')?.textContent.includes('A-001'));
  if (await page.locator('#estateDistrictSelect option').count() !== 13) throw new Error('The conceptual estate masterplan must expose all 13 proposed districts');
  await page.locator('#estateDistrictSelect').selectOption('market-abattoir');
  await page.locator('#estateExploreDistrict').click();
  if (!(await page.locator('#estateDistrictStatus').innerText()).includes('6 acres')) throw new Error('3D district navigation did not load the market and abattoir allocation');
  await page.locator('#estateMasterplanOverview').click();
  if (!(await page.locator('#estateDistrictStatus').innerText()).includes('150 proposed acres')) throw new Error('Whole estate masterplan overview did not activate');
  await page.locator('#estateStartPoint').selectOption('plot');
  await page.locator('#estateAvatarRole').selectOption('builder');
  await page.locator('#estateAvatarBuild').selectOption('athletic');
  await page.locator('#estateAvatarHair').selectOption('long');
  await page.locator('#estateAvatarSkin').selectOption('golden');
  if (await page.locator('#estateWalkToggle').getAttribute('aria-pressed') !== 'true') throw new Error('Choosing the selected plot did not start the visitor avatar');
  await page.keyboard.down('w'); await page.waitForTimeout(150); await page.keyboard.up('w');
  await page.locator('#estateWalkToggle').click();

  await page.waitForFunction(() => document.getElementById('estatePlotSelection')?.textContent.includes('A-001'));
  if (!(await page.locator('#estatePlotSelection').innerText()).includes('₦3,500,000.00')) throw new Error('3D plot inspector did not display the published Naira price');
  if (!(await page.locator('#estateInventoryNote').innerText()).includes('illustrative')) throw new Error('3D inventory must disclose that plot positions are illustrative');
  await page.locator('#estateLandscapeMode').click();
  if (!(await page.locator('.experience-shell').evaluate(element => element.classList.contains('landscape-mode')))) throw new Error('Landscape workspace did not expand the 3D block');
  if (await page.locator('#estateLandscapeMode').getAttribute('aria-pressed') !== 'true') throw new Error('Landscape workspace state was not announced accessibly');
  await page.locator('#estateLandscapeMode').click();
  if (await page.locator('.experience-shell').evaluate(element => element.classList.contains('landscape-mode'))) throw new Error('Landscape workspace did not exit cleanly');
  await page.locator('#estateRefreshInventory').click();
  await page.waitForFunction(() => document.getElementById('estateInventoryNote')?.textContent.includes('Refreshed'));
  const sceneCanvas = page.locator('#estate3dCanvas canvas');
  if (await sceneCanvas.getAttribute('tabindex') !== '0') throw new Error('3D canvas must be keyboard focusable');
  if (!(await sceneCanvas.getAttribute('aria-label'))?.includes('pinch or scroll to zoom')) throw new Error('3D canvas interaction instructions are missing');
  await page.locator('#estateStage').evaluate(element => { element.value = '3'; element.dispatchEvent(new Event('input', { bubbles: true })); });
  if (!(await page.locator('#estateStageLabel').innerText()).includes('Homes & farm community')) throw new Error('4D timeline did not reveal the farm/community stage');
  await page.locator('#estateViewFarm').click();
  await page.locator('#estateAnimalPicker').selectOption('cow-1');
  if (!(await page.locator('#estateAnimalStatus').innerText()).includes('Cow 1 selected')) throw new Error('Accessible animal selection did not select a cow');
  await page.locator('#estateFeedAnimal').click();
  if (!(await page.locator('#estateAnimalStatus').innerText()).includes('Sign in to save')) throw new Error('Unsigned visitor interaction did not explain account history saving');
  await page.evaluate(() => { window.BoatswainGetAccessToken = () => 'test-farm-session'; });
  await page.locator('#estateFeedAnimal').click();
  await page.waitForFunction(() => document.getElementById('estateAnimalStatus')?.textContent.includes('saved to your 3D world history'));
  if (!(await page.locator('#estateAnimalStatus').innerText()).includes('does not change real livestock records')) throw new Error('Saved virtual interaction did not disclose operational farm-record boundary');
  await page.locator('#estateInspectAnimal').click();
  await page.waitForFunction(() => document.getElementById('estateAnimalStatus')?.textContent.includes('saved to your 3D world history'));
  await page.locator('#estatePetAnimal').click();
  await page.waitForFunction(() => document.getElementById('estateAnimalStatus')?.textContent.includes('saved to your 3D world history'));
  await page.locator('#estateLoadCareHistory').click();
  await page.waitForFunction(() => document.getElementById('estateCareHistory')?.textContent.includes('COW · cow-1 · FEED'));
  if (!(await page.locator('#estateCareHistory').innerText()).includes('COW · cow-1 · FEED')) throw new Error('Saved farm interaction history did not render for the signed-in customer');
  if (!(await page.locator('#estateStageLabel').innerText()).includes('Homes & farm community')) throw new Error('Farm view did not activate the farm/community scene stage');
  await page.locator('#estateTour').click();
  if (!(await page.locator('#estateTour').innerText()).includes('Stop guided tour')) throw new Error('Guided tour did not start');
  await page.locator('#estateTour').click();
  if (!(await page.locator('#estateTour').innerText()).includes('Start guided tour')) throw new Error('Guided tour did not stop');
  if (await page.locator('#farmMarketAssets .market-asset').count() !== 4) throw new Error('Expected four farm market demo assets');
  if (!(await page.locator('#marketMessage').count())) throw new Error('Paper market order status is missing');
  if (!(await page.locator('#marketCash').innerText()).includes('10,000.00')) throw new Error('Paper market wallet did not initialize');
  const cattleCard = page.locator('#farmMarketAssets .market-asset').first();
  await cattleCard.locator('.market-buy').click();
  if (!(await page.locator('#marketHoldings').innerText()).includes('Cattle: 1')) throw new Error('Paper market buy did not update the demo portfolio');
  await cattleCard.locator('.market-sell').click();
  if (!(await page.locator('#marketHoldings').innerText()).includes('No holdings')) throw new Error('Paper market sell did not close the demo position');
  if (await page.locator('.property').count() !== 6) throw new Error('Expected six property cards');
  await page.locator('#search').fill('Moniya');
  if (await page.locator('.property:visible').count() !== 1) throw new Error('Property search did not filter to Moniya');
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
  if (!(await page.locator('#menuToggle').isVisible())) throw new Error('Mobile navigation toggle is not visible');
  await page.locator('#menuToggle').click();
  if (!(await page.locator('#primaryNav a[href="#properties"]').isVisible())) throw new Error('Mobile navigation did not open');
  await page.locator('#primaryNav a[href="#properties"]').click();
  if (await page.locator('#primaryNav').isVisible()) throw new Error('Mobile navigation did not close after selection');
  await page.setViewportSize({ width: 1280, height: 900 });
  const fallbackPage=await browser.newPage();
  await fallbackPage.addInitScript(() => {
    window.open=(url)=>{window.__boatswainOpenedUrl=String(url);return null;};
    const originalQuerySelector=Document.prototype.querySelector;
    Document.prototype.querySelector=function(selector){if(selector==='meta[name="boatswain-api-url"]')return {content:''};return originalQuerySelector.call(this,selector);};
  });
  await fallbackPage.route('**/assets/estate-experience.js',route=>route.fulfill({status:200,contentType:'text/javascript',body:''}));
  await fallbackPage.goto(siteUrl+'/index.html');
  await fallbackPage.locator('[data-modal="account"]').first().click();
  if (!(await fallbackPage.locator('#accountUnavailable').isVisible())) throw new Error('Expected safe enquiry-only state while API URL is unset');
  if (await fallbackPage.locator('#accountAuth').isVisible()) throw new Error('Customer login must not appear before API configuration');
  await fallbackPage.locator('#accountForm [name="name"]').fill('Browser Test Customer');
  await fallbackPage.locator('#accountForm [name="email"]').fill('browser-test@example.test');
  await fallbackPage.locator('#accountForm [name="phone"]').fill('+2348030000000');
  await fallbackPage.locator('#accountForm input[type="checkbox"]').check();
  await fallbackPage.locator('#accountForm button[type="submit"]').click();
  const openedUrl=await fallbackPage.evaluate(()=>window.__boatswainOpenedUrl||'');
  if (!openedUrl.startsWith('https://wa.me/2348033635755?text=')) throw new Error('WhatsApp enquiry handoff did not generate the expected destination URL');
  await fallbackPage.close();
  const mobilePage = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await mobilePage.addInitScript(() => {
    const originalQuerySelector = Document.prototype.querySelector;
    Document.prototype.querySelector = function (selector) {
      if (selector === 'meta[name="boatswain-api-url"]') return { content: 'https://mock.boatswain.test/functions/v1/boatswain-api' };
      return originalQuerySelector.call(this, selector);
    };
  });
  await mobilePage.route('https://mock.boatswain.test/functions/v1/boatswain-api/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, OPTIONS' };
    if (pathname.endsWith('/api/estates')) return route.fulfill({ status: 200, contentType: 'application/json', headers, json: { estates: [{ id: 'estate-demo', name: 'Boatswain Demo Estate', slug: 'boatswain-demo', location: 'Ibadan, Oyo State' }] } });
    if (pathname.endsWith('/api/estates/boatswain-demo/plots')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers,
        json: {
          estate: { id: 'estate-demo', name: 'Boatswain Demo Estate', slug: 'boatswain-demo' },
          plots: [{ id: 'plot-demo-001', plotCode: 'A-001', sizeSqm: 300, priceKobo: '350000000', status: 'AVAILABLE' }]
        }
      });
    }
    return route.fulfill({ status: 404, contentType: 'application/json', headers, json: { error: 'Unexpected mobile mock API path: ' + pathname } });
  });
  await mobilePage.goto(siteUrl+'/index.html');
  await mobilePage.locator('#estate3dCanvas canvas').waitFor({ state: 'visible', timeout: 20000 });
  const mobileCanvasBox = await mobilePage.locator('#estate3dCanvas canvas').boundingBox();
  if (!mobileCanvasBox || mobileCanvasBox.width < 300 || mobileCanvasBox.height < 250) throw new Error('3D scene did not size correctly on a mobile viewport');
  if (!(await mobilePage.locator('#estateModelEstate').isVisible())) throw new Error('Live estate selector is not visible on mobile');
  if (!(await mobilePage.locator('#estateModelPlot').isVisible())) throw new Error('Available plot selector is not visible on mobile');
  await mobilePage.locator('#estateLandscapeMode').click();
  if (!(await mobilePage.locator('.experience-shell').evaluate(element => element.classList.contains('landscape-mode')))) throw new Error('Mobile landscape workspace did not expand');
  await mobilePage.locator('#estateLandscapeMode').click();
  if (await mobilePage.locator('.experience-shell').evaluate(element => element.classList.contains('landscape-mode'))) throw new Error('Mobile landscape workspace did not exit');
  await mobilePage.locator('#estateModelPlot').selectOption('plot-demo-001');
  if (!(await mobilePage.locator('#estatePlotSelection').innerText()).includes('A-001')) throw new Error('Mobile plot selection did not update the 3D inspector');
  await mobilePage.locator('#estateTour').click();
  await mobilePage.locator('#estateTour').click();
  await mobilePage.close();
  const dashboardPage = await browser.newPage();
  await dashboardPage.route('https://esm.sh/@supabase/supabase-js@2.49.1', route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, OPTIONS' },
    body: `export function createClient(){
      let session=null;const listeners=new Set();
      const notify=(event)=>listeners.forEach(listener=>listener(event,session));
      return {auth:{
        async getSession(){return {data:{session},error:null}},
        onAuthStateChange(listener){listeners.add(listener);window.__boatswainEmitRecovery=()=>{session={access_token:'mock-recovery-token'};notify('PASSWORD_RECOVERY')};return {data:{subscription:{unsubscribe(){listeners.delete(listener)}}}}},
        async signInWithPassword({email}){session={access_token:'mock-session-token',user:{email}};notify('SIGNED_IN');return {data:{session},error:null}},
        async signUp(){return {data:{session:null},error:null}},
        async signOut(){session=null;notify('SIGNED_OUT');return {error:null}},
        async resetPasswordForEmail(){return {error:null}},
        async updateUser(){return {error:null}}
      }};
    }`
  }));
  await dashboardPage.route('**/assets/estate-experience.js',route=>route.fulfill({status:200,contentType:'text/javascript',body:''}));
  await dashboardPage.addInitScript(() => {
    const originalQuerySelector = Document.prototype.querySelector;
    Document.prototype.querySelector = function (selector) {
      if (selector === 'meta[name="boatswain-api-url"]') return { content: 'https://boatswain-api.test' };
      return originalQuerySelector.call(this, selector);
    };
  });
  await dashboardPage.route('https://boatswain-api.test/**', async route => {
    const corsHeaders = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders });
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
      return route.fulfill({ status: 202, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify(payload) });
    } else if (url.pathname === '/api/auth/password-reset/confirm' && method === 'POST') {
      payload = { message: 'Your account access has been restored.' };
    } else if (url.pathname === '/api/auth/logout' && method === 'POST') {
      payload = { ok: true, message: 'This session has been revoked' };
    } else {
      return route.fulfill({ status: 404, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify({ error: 'Unexpected mocked API request: ' + method + ' ' + url.pathname }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify(payload) });
  });
  await dashboardPage.goto(siteUrl+'/index.html');
  await dashboardPage.locator('[data-modal="account"]').first().click();
  if (!(await dashboardPage.locator('#accountAuth').isVisible())) throw new Error('Configured API should expose secure customer login');
  await dashboardPage.locator('#loginForm [name="email"]').fill('customer@example.test');
  await dashboardPage.locator('#loginForm [name="password"]').fill('Correct-Horse-Battery-42!');
  await dashboardPage.locator('#loginForm button[type="submit"]').click();
  await dashboardPage.locator('#customerPaymentPlans .financial-plan').waitFor({ state: 'visible' });
  if (await dashboardPage.locator('#customerPaymentPlans .financial-plan').count() !== 1) throw new Error('Customer sign-in rendered duplicate payment plans');
  if (!(await dashboardPage.locator('#customerPaymentPlans').innerText()).includes('₦5,000,000.00')) throw new Error('Customer dashboard did not display the agreed payment-plan total');
  if (!(await dashboardPage.locator('#customerPaymentPlans').innerText()).includes('Instalment 1')) throw new Error('Customer dashboard did not display the instalment schedule');
  if (!(await dashboardPage.locator('#customerLedger').innerText()).includes('+₦500,000.00')) throw new Error('Customer dashboard did not display the verified ledger credit');
  await dashboardPage.locator('#logoutButton').click();
  await dashboardPage.waitForFunction(() => document.getElementById('authMessage')?.textContent.includes('signed out securely'));
  if (!(await dashboardPage.locator('#authMessage').innerText()).includes('signed out securely')) throw new Error('Customer dashboard sign-out did not complete');
  await dashboardPage.locator('#forgotPasswordButton').click();
  if (!(await dashboardPage.locator('#passwordResetRequestForm').isVisible())) throw new Error('Forgot-password action did not open the reset request form');
  await dashboardPage.locator('#passwordResetRequestForm [name="email"]').fill('customer@example.test');
  await dashboardPage.locator('#passwordResetRequestForm button[type="submit"]').click();
  await dashboardPage.waitForFunction(() => document.getElementById('authMessage')?.textContent.includes('If an account exists for that email'));
  await dashboardPage.evaluate(() => window.__boatswainEmitRecovery?.());
  await dashboardPage.waitForFunction(() => document.getElementById('authMessage')?.textContent.includes('secure password reset session is ready'));
  if (!(await dashboardPage.locator('#passwordResetConfirmForm').isVisible())) throw new Error('Reset-link URL did not open the new-credential form');
  await dashboardPage.locator('#resetNewPassword').fill('sample-value-123456');
  await dashboardPage.locator('#resetConfirmPassword').fill('sample-value-123456');
  await dashboardPage.locator('#passwordResetConfirmForm button[type="submit"]').click();
  await dashboardPage.waitForFunction(() => document.getElementById('authMessage')?.textContent.includes('password has been reset'));
  if (!(await dashboardPage.locator('#loginForm').isVisible())) throw new Error('Successful reset did not return the customer to sign-in');
  await dashboardPage.close();
  const designerPage = await browser.newPage();
  await designerPage.goto(siteUrl+'/home-designer.html'+'?estateId=estate-demo&estateName=Boatswain%20Demo%20Estate&plotId=plot-demo-001&plotCode=A-001&plotSizeSqm=300');
  if (!(await designerPage.locator('#selectedPlotBanner').isVisible())) throw new Error('Selected estate plot context did not reach the home designer');
  if (!(await designerPage.locator('#selectedPlotTitle').innerText()).includes('A-001')) throw new Error('Home designer did not identify the selected plot');
  const linkedDesignPayload = await designerPage.evaluate(() => window.BoatswainDesignProjectPayload?.());
  if (linkedDesignPayload?.estateId !== 'estate-demo' || linkedDesignPayload?.plotId !== 'plot-demo-001') throw new Error('Cloud design payload did not retain the selected estate and plot IDs');
  if (linkedDesignPayload?.document?.siteContext?.plotCode !== 'A-001') throw new Error('Saved design document did not retain the selected plot code');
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
  await page.locator('#estateModelPlot').selectOption('plot-demo-030');
  if (!(await page.locator('#estatePlotSelection').innerText()).includes('Selected from live inventory')) throw new Error('Live plot outside the first 25 3D markers could not be selected');
  await page.locator('#estateStartPoint').selectOption('gate');
  await page.locator('#estateStartPoint').selectOption('plot');
  if (await page.locator('#estateWalkToggle').getAttribute('aria-pressed') !== 'true') throw new Error('Visitor could not start at a selected live plot outside the 3D marker viewport');
  await page.locator('#estateWalkToggle').click();
  await page.locator('#estateDesignHome').click();
  await page.waitForURL(/home-designer\.html/, { waitUntil: 'commit', timeout: 20000 });
  if (!(await page.locator('#selectedPlotTitle').innerText()).includes('A-030')) throw new Error('Home Designer did not open with the selected off-screen live plot');
  console.log('Browser smoke test passed: catalogue, property detail, payment planner, customer statement, account recovery, measured room areas, stair placement and Home Designer walkthrough.');
} finally {
  await browser.close();
  await new Promise(resolve=>staticServer.close(resolve));
}
