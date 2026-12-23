(() => {
  const localHost=['localhost','127.0.0.1'].includes(location.hostname);
  const API=localHost?'http://localhost:5000':(location.protocol==='file:'?'':(document.querySelector('meta[name="boatswain-api-url"]')?.content||'').trim().replace(/\/$/,''));
  const cloudEnabled=!localHost&&!!API;
  const keys={token:'boatswain-local-portal-token',role:'boatswain-local-portal-role',user:'boatswain-local-portal-user',name:'boatswain-local-portal-name'};
  let token=localHost?(sessionStorage.getItem(keys.token)||''):'',role=localHost?(sessionStorage.getItem(keys.role)||''):'',userName=localHost?(sessionStorage.getItem(keys.name)||''):'';
  let supabasePromise=null,assets=[],orders=[],saleRequests=[],carePlans=[];
  if(cloudEnabled){
    const supabaseUrl=document.querySelector('meta[name="supabase-url"]')?.content||'';
    const publishableKey=document.querySelector('meta[name="supabase-publishable-key"]')?.content||'';
    if(supabaseUrl&&publishableKey)supabasePromise=import('https://esm.sh/@supabase/supabase-js@2.49.1').then(({createClient})=>createClient(supabaseUrl,publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}));
  }
  const $=id=>document.getElementById(id);
  const status=(message,kind='')=>{$('apiStatus').textContent=message;$('apiStatus').className='status '+kind;};
  const money=kobo=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',minimumFractionDigits:2}).format(Number(kobo||0)/100);
  const el=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
  const object=form=>Object.fromEntries(new FormData(form).entries());
  async function api(path,options={}){
    if(!API)throw new Error('Farm operations API is not configured. Use npm run dev locally or configure the approved Boatswain API.');
    const response=await fetch(API+path,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(options.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||'Farm operations request failed.');
    return data;
  }
  function syncAuth(){
    $('loginForm').classList.toggle('hidden',!!token);
    $('signedIn').classList.toggle('hidden',!token);
    $('adminWorkspace').classList.toggle('hidden',!token||role!=='ADMIN');
    $('authTitle').textContent=token?'Administrator session active':'Sign in';
    $('welcome').textContent=token?'Signed in: '+userName+' · '+role:'';
  }
  function clearAuth(){
    token='';role='';userName='';
    if(localHost)Object.values(keys).forEach(key=>sessionStorage.removeItem(key));
    syncAuth();
  }
  function fillAssetSelects(){
    document.querySelectorAll('.assetSelect').forEach(select=>{
      const previous=select.value;select.replaceChildren();
      for(const asset of assets){const option=el('option',asset.displayName+' · '+asset.code);option.value=asset.id;select.append(option);}
      if(assets.some(asset=>asset.id===previous))select.value=previous;
    });
  }
  function renderAssets(){
    const summary=$('summary');summary.replaceChildren();
    const totalStock=assets.reduce((sum,a)=>sum+Number(a.balance?.onHandQuantity||0),0);
    const executable=assets.filter(a=>a.latestQuote&&!a.latestQuote.indicative&&Date.now()-new Date(a.latestQuote.observedAt).getTime()<=86400000).length;
    const pending=saleRequests.filter(r=>r.status==='PENDING_INSPECTION').length;
    const metrics=[['Asset categories',assets.length],['Operational stock units',totalStock.toLocaleString('en-NG')],['Recent executable quotes',executable],['Pending resale inspections',pending]];
    metrics.forEach(([label,value])=>{const card=el('article',undefined,'asset');card.append(el('div',label,'muted'),el('div',String(value),'metric'));summary.append(card);});
    const root=$('assets');root.replaceChildren();
    if(!assets.length){root.append(el('p','No farm asset categories are configured.','muted'));return;}
    for(const asset of assets){
      const card=el('article',undefined,'asset');
      card.append(el('h3',asset.displayName),el('span',asset.code,'tag'));
      card.append(el('div','On hand: '+Number(asset.balance?.onHandQuantity||0).toLocaleString('en-NG')+' '+asset.unit));
      card.append(el('div','Weighted acquisition cost: '+(asset.balance?.weightedAcquisitionCostKobo==null?'Not recorded':money(asset.balance.weightedAcquisitionCostKobo)),'muted'));
      const q=asset.latestQuote;
      card.append(el('div',q?'Latest quote: '+money(q.unitPriceKobo):'No market quote recorded','muted'));
      if(q)card.append(el('span',q.indicative?'Indicative only':'Executable candidate · check freshness',q.indicative?'tag warn':'tag'));
      const choose=el('button','Use this asset','secondary');choose.type='button';choose.addEventListener('click',()=>{document.querySelectorAll('.assetSelect').forEach(s=>s.value=asset.id);$('movementForm').scrollIntoView({behavior:'smooth',block:'center'});});
      card.append(choose);root.append(card);
    }
  }
  function renderOrders(){
    const root=$('orders');root.replaceChildren();
    if(!orders.length){root.append(el('p','No supplier orders recorded.','muted'));return;}
    const table=el('table'),head=el('thead'),row=el('tr');['Order','Supplier','Status','Lines / receiving'].forEach(t=>row.append(el('th',t)));head.append(row);table.append(head);
    const body=el('tbody');
    for(const order of orders){
      const tr=el('tr');tr.append(el('td',order.orderNumber),el('td',order.supplierName),el('td',order.status));
      const cell=el('td');
      for(const line of order.lines||[]){
        const asset=assets.find(a=>a.id===line.assetId);
        const remaining=Math.max(0,Number(line.orderedQuantity)-Number(line.receivedQuantity));
        const wrap=el('div', (asset?.displayName||line.description||'Farm item')+': '+line.receivedQuantity+'/'+line.orderedQuantity+' received');
        if(remaining>0&&order.status!=='CANCELLED'){
          const btn=el('button','Record receipt','secondary');btn.type='button';btn.addEventListener('click',()=>receiveLine(line,remaining));wrap.append(document.createTextNode(' '),btn);
        }
        cell.append(wrap);
      }
      tr.append(cell);body.append(tr);
    }
    table.append(body);root.append(table);
  }
  async function receiveLine(line,remaining){
    const quantity=window.prompt('Physically verified quantity received (maximum '+remaining+'):',String(remaining));
    if(quantity===null)return;
    const reference=window.prompt('Unique goods-received / supplier document reference:');
    if(reference===null)return;
    try{await api('/api/staff/farm/order-lines/'+encodeURIComponent(line.id)+'/receive',{method:'POST',body:JSON.stringify({quantity:Number(quantity),reference:reference.trim()})});await loadAll();status('Stock receipt posted. Inventory balance and immutable movement were updated.','success');}
    catch(e){status(e.message,'error');}
  }
  function renderSales(){
    const root=$('saleRequests');root.replaceChildren();
    if(!saleRequests.length){root.append(el('p','No pending resale inspection requests.','muted'));return;}
    const table=el('table'),head=el('thead'),hr=el('tr');['Customer','Asset','Quantity','Quoted price','Submitted','Decision'].forEach(t=>hr.append(el('th',t)));head.append(hr);table.append(head);
    const body=el('tbody');
    for(const request of saleRequests){
      const tr=el('tr'),customer=request.customer?.fullName||request.customer?.email||request.customerId;
      const asset=assets.find(a=>a.id===request.assetId);
      const price=request.quote?.unitPriceKobo==null?'Unavailable':money(request.quote.unitPriceKobo);
      tr.append(el('td',customer),el('td',asset?.displayName||request.asset?.displayName||request.assetId),el('td',String(request.quantity)),el('td',price),el('td',new Date(request.createdAt).toLocaleString()));
      const cell=el('td'),select=el('select');[['ACCEPT','Accept after inspection'],['REJECT','Reject']].forEach(([v,l])=>{const o=el('option',l);o.value=v;select.append(o);});
      const btn=el('button','Review');btn.type='button';btn.addEventListener('click',()=>reviewSale(request,select.value));cell.append(select,btn);tr.append(cell);body.append(tr);
    }
    table.append(body);root.append(table);
  }
  async function reviewSale(request,decision){
    const reason=window.prompt((decision==='ACCEPT'?'Confirm physical inspection and evidence reference.':'Explain the rejection reason.')+' Enter at least 5 characters:');
    if(reason===null)return;
    try{const result=await api('/api/staff/farm/sale-requests/'+encodeURIComponent(request.id)+'/review',{method:'POST',body:JSON.stringify({decision,reason:reason.trim()})});await loadAll();status(result.message||'Sale request reviewed.','success');}
    catch(e){status(e.message,'error');}
  }
  function renderCarePlans(){
    const root=$('carePlans');root.replaceChildren();
    if(!carePlans.length){root.append(el('p','No farm care plans recorded.','muted'));return;}
    const table=el('table'),head=el('thead'),hr=el('tr');['Plan','Asset','Duration','Quantity','Monthly budget','Cost lines'].forEach(t=>hr.append(el('th',t)));head.append(hr);table.append(head);
    const body=el('tbody');
    for(const plan of carePlans){const asset=assets.find(a=>a.id===plan.assetId),tr=el('tr');tr.append(el('td',plan.title),el('td',asset?.displayName||plan.assetId),el('td',plan.months+' months'),el('td',String(plan.plannedQuantity)),el('td',money(plan.monthlyCostKobo)),el('td',String((plan.costs||[]).length)));body.append(tr);}
    table.append(body);root.append(table);
  }
  async function loadAll(){
    const [assetData,orderData,saleData,careData]=await Promise.all([
      api('/api/staff/farm/assets'),api('/api/staff/farm/orders'),api('/api/staff/farm/sale-requests?status=PENDING_INSPECTION'),api('/api/staff/farm/care-plans')
    ]);
    assets=assetData.assets||[];orders=orderData.orders||[];saleRequests=saleData.requests||[];carePlans=careData.plans||[];
    fillAssetSelects();renderAssets();renderOrders();renderSales();renderCarePlans();
  }
  $('loginForm').addEventListener('submit',async event=>{
    event.preventDefault();const button=$('loginForm').querySelector('button');button.disabled=true;
    try{
      let customer;
      if(localHost){const result=await api('/api/auth/login',{method:'POST',body:JSON.stringify(object(event.currentTarget))});token=result.accessToken;customer=result.customer;sessionStorage.setItem(keys.token,token);}
      else if(cloudEnabled&&supabasePromise){const client=await supabasePromise;const {data,error}=await client.auth.signInWithPassword({email:String(event.currentTarget.elements.email.value),password:String(event.currentTarget.elements.password.value)});if(error)throw error;token=data.session?.access_token||'';if(!token)throw new Error('Supabase did not return a session.');customer=(await api('/api/me')).customer;}
      else throw new Error('Supabase URL, publishable key or API URL is not configured.');
      role=customer?.role||'';userName=customer?.fullName||'Staff';
      if(localHost){sessionStorage.setItem(keys.role,role);sessionStorage.setItem(keys.name,userName);}
      if(role!=='ADMIN'){if(cloudEnabled){const client=await supabasePromise;await client.auth.signOut();}clearAuth();throw new Error('Farm operations is restricted to an active Boatswain administrator.');}
      syncAuth();await loadAll();status('Farm operations console loaded. All write actions are protected by the server.','success');
    }catch(e){status(e.message,'error');}finally{button.disabled=false;}
  });
  $('logout').addEventListener('click',async()=>{try{if(cloudEnabled&&supabasePromise){const client=await supabasePromise;await client.auth.signOut();}else if(token)await api('/api/auth/logout',{method:'POST',body:'{}'});}catch{}clearAuth();assets=[];orders=[];saleRequests=[];carePlans=[];$('assets').replaceChildren();$('orders').replaceChildren();$('saleRequests').replaceChildren();$('carePlans').replaceChildren();status('Signed out.');});
  $('refresh').addEventListener('click',()=>loadAll().then(()=>status('Farm data refreshed.','success')).catch(e=>status(e.message,'error')));
  $('reloadOrders').addEventListener('click',()=>api('/api/staff/farm/orders').then(d=>{orders=d.orders||[];renderOrders();}).catch(e=>status(e.message,'error')));
  $('reloadSales').addEventListener('click',()=>api('/api/staff/farm/sale-requests?status=PENDING_INSPECTION').then(d=>{saleRequests=d.requests||[];renderSales();}).catch(e=>status(e.message,'error')));
  $('reloadCare').addEventListener('click',()=>api('/api/staff/farm/care-plans').then(d=>{carePlans=d.plans||[];renderCarePlans();}).catch(e=>status(e.message,'error')));
  $('movementForm').addEventListener('submit',async event=>{
    event.preventDefault();const form=event.currentTarget,d=object(form);d.quantityDelta=Number(d.quantityDelta);d.unitCostKobo=Number(d.unitCostKobo);
    try{await api('/api/staff/farm/assets/'+encodeURIComponent(d.assetId)+'/movements',{method:'POST',body:JSON.stringify(d)});form.reset();await loadAll();status('Inventory movement posted to the append-only ledger.','success');}
    catch(e){status(e.message,'error');}
  });
  $('quoteForm').addEventListener('submit',async event=>{
    event.preventDefault();const form=event.currentTarget,d=object(form);d.unitPriceKobo=Number(d.unitPriceKobo);d.executable=form.elements.executable.checked;d.observedAt=new Date(d.observedAt).toISOString();
    try{const result=await api('/api/staff/farm/assets/'+encodeURIComponent(d.assetId)+'/quotes',{method:'POST',body:JSON.stringify(d)});form.reset();form.elements.observedAt.value=new Date().toISOString().slice(0,16);await loadAll();status(result.message||'Price observation recorded.','success');}
    catch(e){status(e.message,'error');}
  });
  $('orderForm').addEventListener('submit',async event=>{
    event.preventDefault();const form=event.currentTarget,d=object(form);
    const payload={orderNumber:d.orderNumber,supplierName:d.supplierName,supplierReference:d.supplierReference,notes:d.notes,lines:[{assetId:d.assetId,orderedQuantity:Number(d.orderedQuantity),unitCostKobo:Number(d.unitCostKobo),description:d.description||''}]};
    try{const result=await api('/api/staff/farm/orders',{method:'POST',body:JSON.stringify(payload)});form.reset();await loadAll();status(result.message||'Purchase order created.','success');}
    catch(e){status(e.message,'error');}
  });
  $('careForm').addEventListener('submit',async event=>{
    event.preventDefault();const form=event.currentTarget,d=object(form);
    const payload={assetId:d.assetId,title:d.title,startDate:d.startDate,months:Number(d.months),plannedQuantity:Number(d.plannedQuantity),notes:d.notes,costItems:[{description:d.costDescription,quantity:Number(d.costQuantity),unitCostKobo:Number(d.unitCostKobo)}]};
    try{const result=await api('/api/staff/farm/care-plans',{method:'POST',body:JSON.stringify(payload)});await loadAll();status(result.message||'Care plan created.','success');}
    catch(e){status(e.message,'error');}
  });
  syncAuth();
  if(!API)status('Farm operations API is not configured.','error');
  else (async()=>{
    try{
      if(cloudEnabled&&supabasePromise){const client=await supabasePromise;const {data}=await client.auth.getSession();if(data.session?.access_token){token=data.session.access_token;const customer=(await api('/api/me')).customer;role=customer?.role||'';userName=customer?.fullName||'Staff';syncAuth();}}
      else if(localHost&&token){const customer=(await api('/api/me')).customer;role=customer?.role||role;userName=customer?.fullName||userName;syncAuth();}
      if(token&&role==='ADMIN'){await loadAll();status('Administrator session restored.','success');}
      else if(token){clearAuth();status('Only an active administrator may access farm operations.','error');}
      else status('Sign in with an active administrator account to manage operational stock, prices and care.','');
    }catch(e){clearAuth();status(e.message,'error');}
  })();
  const observed=$('quoteForm').elements.observedAt;if(observed)observed.value=new Date().toISOString().slice(0,16);
  const start=$('careForm').elements.startDate;if(start)start.value=new Date().toISOString().slice(0,10);
})();