import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root=process.cwd();
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
  try{
    const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    const file=path.resolve(root,'.'+pathname);
    if(file!==root&&!file.startsWith(root+path.sep)){res.writeHead(403);res.end('Forbidden');return;}
    const target=file===root?path.join(root,'index.html'):file;
    const body=await readFile(target);
    res.writeHead(200,{'Content-Type':mime[path.extname(target)]||'application/octet-stream'});res.end(body);
  }catch{res.writeHead(404);res.end('Not found');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
  const page=await browser.newPage();
  const writes=[];
  const assetId='00000000-0000-4000-8000-000000000001';
  const orderLineId='00000000-0000-4000-8000-000000000002';
  const saleId='00000000-0000-4000-8000-000000000003';
  await page.addInitScript(()=>{
    const original=Document.prototype.querySelector;
    Document.prototype.querySelector=function(selector){
      if(selector==='meta[name="boatswain-api-url"]')return {content:'https://boatswain-api.test'};
      if(selector==='meta[name="supabase-url"]')return {content:'https://auth.test'};
      if(selector==='meta[name="supabase-publishable-key"]')return {content:'test-publishable-key'};
      return original.call(this,selector);
    };
    window.__promptValues=['4','GRN-RECEIPT-001','Physical inspection passed; inspection report INS-001'];
    window.prompt=()=>window.__promptValues.shift()??'Automated test reason';
  });
  await page.route('https://esm.sh/@supabase/supabase-js@2.49.1*',route=>route.fulfill({
    status:200,contentType:'application/javascript',
    body:`export function createClient(){return {auth:{
      getSession:async()=>({data:{session:null}}),
      signInWithPassword:async()=>({data:{session:{access_token:'mock-admin-token'}},error:null}),
      signOut:async()=>({error:null})
    }}}`
  }));
  await page.route('https://boatswain-api.test/**',async route=>{
    const request=route.request(),url=new URL(request.url()),method=request.method(),path=url.pathname;
    let data={},status=200;
    if(method==='OPTIONS'){await route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,content-type'}});return;}
    else if(method==='GET'&&path==='/api/me')data={customer:{id:'00000000-0000-4000-8000-000000000099',role:'ADMIN',accountStatus:'ACTIVE',fullName:'Test Farm Administrator'}};
    else if(method==='GET'&&path==='/api/staff/farm/assets')data={assets:[{id:assetId,code:'CATTLE',displayName:'Cattle',unit:'head',balance:{onHandQuantity:'12',weightedAcquisitionCostKobo:'14500000'},latestQuote:{unitPriceKobo:'18000000',sourceName:'Verified Market Test',observedAt:new Date().toISOString(),indicative:false}}]};
    else if(method==='GET'&&path==='/api/staff/farm/orders')data={orders:[{id:'order-1',orderNumber:'PO-TEST-001',supplierName:'Test Livestock Supplier',status:'PARTIALLY_RECEIVED',lines:[{id:orderLineId,assetId,orderedQuantity:8,receivedQuantity:4,unitCostKobo:14500000,description:'Cattle'}]}]};
    else if(method==='GET'&&path==='/api/staff/farm/sale-requests')data={requests:[{id:saleId,customerId:'customer-1',assetId,quantity:1,status:'PENDING_INSPECTION',createdAt:new Date().toISOString(),customer:{fullName:'Test Customer'},asset:{displayName:'Cattle',unit:'head'},quote:{unitPriceKobo:18000000,sourceName:'Verified Market Test',observedAt:new Date().toISOString(),indicative:false}}]};
    else if(method==='GET'&&path==='/api/staff/farm/care-plans')data={plans:[{id:'care-1',assetId,title:'Four-month cattle care',months:4,plannedQuantity:4,monthlyCostKobo:1200000,costs:[]}]};
    else if(method==='POST'){
      writes.push({path,body:request.postDataJSON()});
      status=path.includes('/sale-requests/')?200:201;
      data={message:'Mock operation accepted',review:{status:'ACCEPTED'},movement:{id:'movement-1'},quote:{id:'quote-1'},order:{id:'order-2'},plan:{id:'plan-2'},receipt:{id:'receipt-1'}};
    }else{status=404;data={error:'Unexpected test API route: '+method+' '+path};}
    await route.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,content-type'},contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.goto(origin+'/farm-operations.html',{waitUntil:'domcontentloaded'});
  await page.locator('#loginForm [name="email"]').fill('admin@example.test');
  await page.locator('#loginForm [name="password"]').fill('TestPassword-123!');
  await page.locator('#loginForm button').click();
  await page.waitForSelector('#adminWorkspace:not(.hidden)');
  if(!(await page.locator('#assets').innerText()).includes('Cattle'))throw new Error('Admin inventory did not load');
  if(!(await page.locator('#orders').innerText()).includes('PO-TEST-001'))throw new Error('Supplier orders did not load');
  if(!(await page.locator('#saleRequests').innerText()).includes('Test Customer'))throw new Error('Resale inspection queue did not load');
  await page.locator('#movementForm [name="assetId"]').selectOption(assetId);
  await page.locator('#movementForm [name="movementType"]').selectOption('PURCHASE');
  await page.locator('#movementForm [name="quantityDelta"]').fill('3');
  await page.locator('#movementForm [name="unitCostKobo"]').fill('14500000');
  await page.locator('#movementForm [name="reference"]').fill('GRN-MOVE-001');
  await page.locator('#movementForm button').click();
  await page.locator('#quoteForm [name="assetId"]').selectOption(assetId);
  await page.locator('#quoteForm [name="unitPriceKobo"]').fill('18000000');
  await page.locator('#quoteForm [name="sourceName"]').fill('Verified Market Test');
  await page.locator('#quoteForm [name="sourceReference"]').fill('MARKET-REF-001');
  await page.locator('#quoteForm [name="executable"]').check();
  await page.locator('#quoteForm button').click();
  await page.locator('#orderForm [name="orderNumber"]').fill('PO-TEST-002');
  await page.locator('#orderForm [name="supplierName"]').fill('Test Livestock Supplier');
  await page.locator('#orderForm [name="assetId"]').selectOption(assetId);
  await page.locator('#orderForm [name="orderedQuantity"]').fill('6');
  await page.locator('#orderForm [name="unitCostKobo"]').fill('14500000');
  await page.locator('#orderForm [name="description"]').fill('Cattle');
  await page.locator('#orderForm button').click();
  await page.locator('#careForm [name="assetId"]').selectOption(assetId);
  await page.locator('#careForm [name="plannedQuantity"]').fill('4');
  await page.locator('#careForm [name="unitCostKobo"]').fill('300000');
  await page.locator('#careForm button').click();
  await page.locator('#orders button').first().click();
  await page.locator('#saleRequests select').selectOption('ACCEPT');
  await page.locator('#saleRequests button').click();
  const paths=writes.map(x=>x.path);
  for(const expected of ['/movements','/quotes','/api/staff/farm/orders','/api/staff/farm/order-lines/','/api/staff/farm/sale-requests/','/api/staff/farm/care-plans']){
    if(!paths.some(path=>path.includes(expected)))throw new Error('Missing farm operations API action: '+expected);
  }
  const movement=writes.find(x=>x.path.includes('/movements'));
  if(movement.body.quantityDelta!==3||movement.body.unitCostKobo!==14500000)throw new Error('Inventory movement payload lost quantity or acquisition cost');
  const quote=writes.find(x=>x.path.includes('/quotes'));
  if(quote.body.executable!==true||!quote.body.sourceReference)throw new Error('Executable quote must include explicit source evidence');
  const care=writes.find(x=>x.path==='/api/staff/farm/care-plans');
  if(care.body.months!==4)throw new Error('Default care plan must cover four months');
  console.log('[farm-operations] PASS: administrator login, inventory movement, sourced quote, supplier order, receipt, four-month care plan and resale inspection flows.');
}finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
