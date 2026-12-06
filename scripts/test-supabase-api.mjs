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
const health=await request('/health');
assert.equal(health.status,200,'Supabase Edge API health endpoint must be reachable');
assert.equal(health.headers.get('access-control-allow-origin'),origin,'API CORS must allow the published Boatswain origin');
const healthBody=await health.json();
assert.equal(healthBody.ok,true);
assert.equal(healthBody.database,'connected');

const catalogue=await request('/api/estates');
assert.equal(catalogue.status,200,'Public estate catalogue endpoint must be readable');
const catalogueBody=await catalogue.json();
assert.ok(Array.isArray(catalogueBody.estates),'Public estate catalogue must return an estates array');

for(const path of ['/api/me','/api/me/reservations','/api/me/payment-plans','/api/me/wallet','/api/me/virtual-account','/api/me/design-projects','/api/staff/estates','/api/staff/customers']){
  const protectedResponse=await request(path);
  assert.equal(protectedResponse.status,401, path+' must reject unauthenticated access');
}
const authSettingsResponse=await fetch(supabaseUrl+'/auth/v1/settings',{headers:{apikey:publishableKey}});
assert.equal(authSettingsResponse.status,200,'Supabase Auth public settings must be reachable');
const authSettings=await authSettingsResponse.json();
assert.equal(authSettings.disable_signup,false,'Customer sign-up must remain enabled');
assert.equal(authSettings.external?.email,true,'Email authentication must be enabled');
assert.equal(authSettings.mailer_autoconfirm,false,'Customer email confirmation must remain required');

const publicEstate=await fetch(supabaseUrl+'/rest/v1/Estate?select=id&published=eq.true',{headers:{apikey:publishableKey,Origin:origin}});
assert.equal(publicEstate.status,200,'Published estate rows must be publicly readable through RLS');
const customerTable=await fetch(supabaseUrl+'/rest/v1/Customer?select=id',{headers:{apikey:publishableKey,Origin:origin}});
assert.equal(customerTable.status,401,'Anonymous clients must not read customer records');
console.log('Supabase production API smoke checks passed: health, catalogue, CORS, auth gates and customer-table denial.');
