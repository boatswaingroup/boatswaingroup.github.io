import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const html=await fs.readFile(new URL('../index.html',import.meta.url),'utf8');
const readMeta=name=>html.match(new RegExp('<meta name="'+name+'" content="([^"]+)"'))?.[1];
const supabaseUrl=readMeta('supabase-url');
const publishableKey=readMeta('supabase-publishable-key');
const apiBase=readMeta('boatswain-api-url');
assert.ok(supabaseUrl&&publishableKey&&apiBase,'Production Supabase configuration is missing from the site');
const origin='https://boatswaingroup.github.io';
async function request(path,options={}) {
  return fetch(apiBase+path,{...options,headers:{Origin:origin,...(options.headers||{})}});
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

for(const path of ['/api/me','/api/me/reservations','/api/me/payment-plans','/api/me/wallet','/api/me/virtual-account','/api/me/design-projects','/api/me/farm-world/interactions','/api/staff/estates','/api/staff/customers','/api/staff/finance/summary','/api/staff/finance/fundings','/api/staff/finance/fundings/test-funding-id/reviews']){
  const protectedResponse=await request(path);
  assert.equal(protectedResponse.status,401, path+' must reject unauthenticated access');
}
const farmInteractionWrite=await request('/api/me/farm-world/interactions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({animalReference:'cow-1',animalType:'COW',actionType:'FEED'})});
assert.equal(farmInteractionWrite.status,401,'Farm world interactions must reject unauthenticated writes');
const financeReviewWrite=await request('/api/staff/finance/fundings/test-funding-id/reviews',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({disposition:'MATCHED',reason:'unauthenticated test'})});
assert.equal(financeReviewWrite.status,401,'Finance review writes must reject unauthenticated access');
const authSettingsResponse=await fetch(supabaseUrl+'/auth/v1/settings',{headers:{apikey:publishableKey}});
assert.equal(authSettingsResponse.status,200,'Supabase Auth public settings must be reachable');
const authSettings=await authSettingsResponse.json();

const publicEstate=await fetch(supabaseUrl+'/rest/v1/Estate?select=id&published=eq.true',{headers:{apikey:publishableKey,Origin:origin}});
assert.equal(publicEstate.status,200,'Published estate rows must be publicly readable through RLS');
const customerTable=await fetch(supabaseUrl+'/rest/v1/Customer?select=id',{headers:{apikey:publishableKey,Origin:origin}});
assert.equal(customerTable.status,401,'Anonymous clients must not read customer records');
console.log('Supabase production API smoke checks passed: health, catalogue, CORS, auth gates and customer-table denial.');
