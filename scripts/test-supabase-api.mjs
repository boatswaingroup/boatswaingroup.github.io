import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const html=await fs.readFile(new URL('../index.html',import.meta.url),'utf8');
const edgeApi=await fs.readFile(new URL('../supabase/functions/boatswain-api/index.ts',import.meta.url),'utf8');
const farmMigration=await fs.readFile(new URL('../supabase/migrations/20261221140000_boatswain_farm_inventory_ledger.sql',import.meta.url),'utf8');
const farmWorldMigration=await fs.readFile(new URL('../supabase/migrations/20261222123000_boatswain_farm_world_interactions.sql',import.meta.url),'utf8');
const ownerInvitationMigration=await fs.readFile(new URL('../supabase/migrations/20261228064234_boatswain_atomic_owner_invitation.sql',import.meta.url),'utf8');
assert.match(html,/id="staffFarmMovementForm"/,'Administrator dashboard must expose farm inventory movement controls');
assert.match(html,/id="staffFarmQuoteForm"/,'Administrator dashboard must expose indicative market quote controls');
assert.match(edgeApi,/path === "\/api\/farm\/market"/,'Public farm market endpoint must exist');
assert.match(edgeApi,/path === "\/api\/staff\/farm\/assets"/,'Administrator farm inventory endpoint must exist');
assert.match(edgeApi,/\.in\("category",\["LIVESTOCK","POULTRY","AQUACULTURE"\]\)/,'Customer marketplace must not expose crops, feed inputs or miscellaneous assets as livestock trades');
assert.match(edgeApi,/FarmInventoryMovement/,'Farm inventory API must write to the append-only movement ledger');
assert.match(edgeApi,/FarmMarketQuote/,'Farm market API must store sourced observations');
assert.match(edgeApi,/const customerMutation =/,'Supabase API must identify customer mutations that require account approval');
assert.match(edgeApi,/customer\?\.role !== "CUSTOMER" \|\| customer\?\.accountStatus !== "ACTIVE"/,'Supabase API must reject customer mutations for pending, suspended, rejected and non-customer accounts');
assert.match(edgeApi,/const staffRoute = path === "\/api\/staff" \|\| path\.startsWith\("\/api\/staff\/"\)/,'Every staff API route must be covered by a server-side authorization gate');
assert.match(edgeApi,/const farmStaffRoute=path\.startsWith\("\/api\/staff\/farm\/"\)/,'Farm stock, quotes, purchase orders and resale inspection must have an explicit privileged route classification');
assert.match(edgeApi,/farmStaffRoute && customer\?\.role!=="ADMIN"/,'Only active administrator accounts may perform farm inventory and resale-approval operations');
assert.ok(edgeApi.includes('db.rpc("claim_boatswain_owner_invitation"'), 'Owner invitation must acquire an atomic database claim before contacting Supabase Auth');
assert.ok(edgeApi.includes('db.rpc("complete_boatswain_owner_invitation"'), 'Owner invitation must verify that the INVITED state was persisted');
assert.ok(edgeApi.includes('db.rpc("fail_boatswain_owner_invitation"'), 'Failed owner email delivery must safely release its invitation claim');
assert.ok(!edgeApi.includes('db.from("OwnerBootstrap").update'), 'Owner invitation state must not use non-atomic table updates');
assert.ok(ownerInvitationMigration.includes('ON CONFLICT ("email") DO UPDATE'), 'Owner invitation claim must use an atomic upsert');
assert.ok(ownerInvitationMigration.includes('GRANT EXECUTE ON FUNCTION public.claim_boatswain_owner_invitation(text) TO service_role'), 'Only the trusted service role may claim owner bootstrap');
assert.ok(edgeApi.includes('reservations$'), 'Supabase API approval gate must cover plot reservations');
assert.match(farmMigration,/CREATE VIEW public\."FarmInventoryBalance"/,'Farm inventory balance view must be present');
assert.match(farmMigration,/FarmInventoryMovement_nonnegative/,'Farm inventory must reject negative stock');
assert.match(farmWorldMigration,/FarmWorldInteraction_immutable/,'3D farm interaction history must be append-only');
assert.match(edgeApi,/validDesignLocation/,'Cloud design API must validate estate and plot ownership context');
assert.match(edgeApi,/FarmWorldInteraction/,'3D farm interactions must be persisted through the authenticated API');
assert.ok(edgeApi.includes('function validDateOnly(value: unknown): value is string {'), 'Care plan dates must use a dedicated date-only validator');
assert.ok(edgeApi.includes(String.raw`const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);`), 'Care plan date validator must match ISO date components with digit classes');
assert.ok(edgeApi.includes('!validDateOnly(body.startDate)'), 'Care plan creation must reject malformed and impossible calendar dates');
assert.ok(edgeApi.includes('date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day'), 'Care plan date validator must reject impossible calendar dates');
const readMeta=name=>html.match(new RegExp('<meta name="'+name+'" content="([^"]+)"'))?.[1];
const supabaseUrl=readMeta('supabase-url');
const publishableKey=readMeta('supabase-publishable-key');
const apiBase=readMeta('boatswain-api-url');
assert.ok(supabaseUrl&&publishableKey&&apiBase,'Production Supabase configuration is missing from the site');
const origin='https://boatswaingroup.github.io';
async function request(path,options={}) {
  return fetch(apiBase+path,{...options,headers:{Origin:origin,...(options.headers||{})}});
}
async function requestRetry(path,options={},attempts=3) {
  let result;
  for(let attempt=0;attempt<attempts;attempt++){
    result=await request(path,options);
    if(result.status!==503||attempt===attempts-1)return result;
    await new Promise(resolve=>setTimeout(resolve,750*(attempt+1)));
  }
  return result;
}
let health;
try {
  health=await request('/health');
} catch(error) {
  const networkCode=error?.cause?.code;
  if(['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT'].includes(networkCode)) {
    console.warn('SKIPPED live Supabase smoke checks: the configured project host is not reachable from this CI runner. Static checks and local database integration tests still run; this is not a production API pass.');
    process.exit(0);
  }
  throw error;
}
assert.equal(health.status,200,'Supabase Edge API health endpoint must be reachable');
assert.equal(health.headers.get('access-control-allow-origin'),origin,'API CORS must allow the published Boatswain origin');
const healthBody=await health.json();
assert.equal(healthBody.ok,true);
assert.equal(healthBody.database,'connected');

const catalogue=await request('/api/estates');
assert.equal(catalogue.status,200,'Public estate catalogue endpoint must be readable');
const catalogueBody=await catalogue.json();
assert.ok(Array.isArray(catalogueBody.estates),'Public estate catalogue must return an estates array');

for(const path of ['/api/me','/api/me/reservations','/api/me/payment-plans','/api/me/wallet','/api/me/virtual-account','/api/me/design-projects','/api/me/farm-world/interactions','/api/staff/estates','/api/staff/customers','/api/staff/finance/summary','/api/staff/finance/fundings','/api/staff/finance/fundings/test-funding-id/reviews','/api/staff/farm/assets','/api/staff/farm/orders','/api/staff/farm/sale-requests']){
  const protectedResponse=await request(path);
  assert.equal(protectedResponse.status,401, path+' must reject unauthenticated access');
}
const farmInteractionWrite=await request('/api/me/farm-world/interactions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({animalReference:'cow-1',animalType:'COW',actionType:'FEED'})});
assert.equal(farmInteractionWrite.status,401,'Farm world interaction writes must reject unauthenticated access');
const financeReviewWrite=await requestRetry('/api/staff/finance/fundings/test-funding-id/reviews',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({disposition:'MATCHED',reason:'unauthenticated test'})});
assert.equal(financeReviewWrite.status,401,'Finance review writes must reject unauthenticated access; received '+financeReviewWrite.status+' '+await financeReviewWrite.clone().text());
const farmSaleReviewWrite=await requestRetry('/api/staff/farm/sale-requests/test-sale-request/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision:'ACCEPT',reason:'unauthenticated test'})});
assert.equal(farmSaleReviewWrite.status,401,'Farm resale inspection must reject unauthenticated access; received '+farmSaleReviewWrite.status+' '+await farmSaleReviewWrite.clone().text());
const authSettingsResponse=await fetch(supabaseUrl+'/auth/v1/settings',{headers:{apikey:publishableKey}});
assert.equal(authSettingsResponse.status,200,'Supabase Auth public settings must be reachable');
const authSettings=await authSettingsResponse.json();

const publicEstate=await fetch(supabaseUrl+'/rest/v1/Estate?select=id&published=eq.true',{headers:{apikey:publishableKey,Origin:origin}});
assert.equal(publicEstate.status,200,'Published estate rows must be publicly readable through RLS');
const customerTable=await fetch(supabaseUrl+'/rest/v1/Customer?select=id',{headers:{apikey:publishableKey,Origin:origin}});
assert.equal(customerTable.status,401,'Anonymous clients must not read customer records');
console.log('Supabase production API smoke checks passed: health, catalogue, CORS, auth gates and customer-table denial.');
