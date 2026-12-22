(() => {
  const root = document.getElementById('farmMarketAssets');
  const message = document.getElementById('marketMessage');
  const observations = document.getElementById('farmMarketObservations');
  const holdingsNode = document.getElementById('marketHoldings');
  const historyNode = document.getElementById('marketTradeHistory');
  const walletNode = document.getElementById('marketCash');
  const money = kobo => new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',minimumFractionDigits:2}).format(Number(kobo||0)/100);
  const el = (tag, cls, text) => { const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n; };
  const api = () => typeof apiBase==='string' ? apiBase : '';
  const token = () => typeof accessToken==='string' ? accessToken : '';
  let lastFarm = null;
  async function loadCustomerFarmMarket() {
    if (!root) return;
    if (!token()) {
      observations.textContent='Sign in to view your Boatswain livestock inventory, wallet-backed trade eligibility and care plans. No demonstration balances or placeholder stock are used.';
      root.replaceChildren();
      if(message)message.textContent='Customer trading is available only inside an approved, signed-in customer account.';
      return;
    }
    observations.textContent='Loading operational stock, approved market prices and your livestock portfolio…';
    try {
      const [farmResponse,walletResponse]=await Promise.all([
        fetch(api()+'/api/me/farm',{headers:{Authorization:'Bearer '+token(),Accept:'application/json'},cache:'no-store'}),
        fetch(api()+'/api/me/wallet',{headers:{Authorization:'Bearer '+token(),Accept:'application/json'},cache:'no-store'})
      ]);
      const farm=await farmResponse.json(),wallet=await walletResponse.json();
      if(!farmResponse.ok)throw new Error(farm.error||'Farm account is unavailable');
      if(!walletResponse.ok)throw new Error(wallet.error||'Wallet balance is unavailable');
      lastFarm=farm;
      if(walletNode)walletNode.textContent=money(wallet.balanceKobo);
      if(observations)observations.textContent=farm.message||'Operational farm inventory is the source of truth. Prices must be approved before trading.';
      root.replaceChildren();
      const holdingLines=[];
      for(const asset of farm.assets||[]){
        const card=el('article','market-asset');
        card.append(el('h3','',asset.displayName));
        card.append(el('div','market-stock','Operational stock available: '+asset.operationalStock+' '+asset.unit));
        card.append(el('div','market-stock','Your owned quantity: '+asset.customerOwned+' '+asset.unit));
        card.append(el('div','market-stock','Available to request sale: '+(asset.availableToSell??asset.customerOwned)+' '+asset.unit));
        const quote=asset.quote;
        card.append(el('div','market-price',quote?money(quote.unitPriceKobo)+' / '+asset.unit:'No approved price'));
        card.append(el('div','market-change',quote?(quote.executable?'Approved executable price · '+new Date(quote.observedAt).toLocaleString('en-NG'):'Indicative only · trading disabled'):'Trading unavailable until an approved price is recorded'));
        const quantity=document.createElement('input');quantity.type='number';quantity.min='0.001';quantity.step='0.001';quantity.value='1';quantity.setAttribute('aria-label',asset.displayName+' trade quantity');
        const order=el('div','market-order');
        const buy=el('button','market-buy','Buy');buy.type='button';
        const sell=el('button','market-sell','Sell');sell.type='button';
        const canTrade=!!quote?.executable&&typeof currentCustomer!=='undefined'&&currentCustomer?.role==='CUSTOMER'&&currentCustomer?.accountStatus==='ACTIVE';
        buy.disabled=!canTrade||Number(asset.operationalStock)<=0;
        sell.disabled=!canTrade||Number(asset.availableToSell??asset.customerOwned)<=0;
        sell.textContent='Request sale';
        buy.title=canTrade?'Buy from received operational inventory using your NGN wallet':'Trading requires an active approved account and current approved price';
        sell.title=canTrade?'Request a sale; staff must physically inspect and accept livestock before wallet credit':'Trading requires an active approved account and current approved price';
        buy.addEventListener('click',()=>execute(asset,'BUY',quantity.value,buy));
        sell.addEventListener('click',()=>execute(asset,'SELL',quantity.value,sell));
        order.append(quantity,buy,sell);card.append(order);root.append(card);
        if(Number(asset.customerOwned)>0)holdingLines.push(asset.displayName+': '+asset.customerOwned);
      }
      if(!(farm.assets||[]).length)root.append(el('p','muted','No farm assets have been published.'));
      if(holdingsNode)holdingsNode.textContent=holdingLines.join(' · ')||'No livestock holdings yet';
      if(historyNode){
        historyNode.replaceChildren();
        if(!(farm.trades||[]).length){const row=historyNode.insertRow();const cell=row.insertCell();cell.colSpan=6;cell.className='market-empty';cell.textContent='Your completed farm trades will appear here.';}
        for(const trade of farm.trades||[]){
          const row=historyNode.insertRow();
          for(const value of [new Date(trade.createdAt).toLocaleString('en-NG'),trade.asset?.displayName||trade.assetId,trade.side,trade.quantity,money(trade.unitPriceKobo),money(trade.totalKobo)])row.insertCell().textContent=String(value);
        }
      }
      renderCarePlans(farm);
      renderSaleRequests(farm.saleRequests||[]);
      if(message)message.textContent='Purchases update stock, ownership and your NGN wallet atomically. Resale requests reserve your available holding but do not credit your wallet until physical inspection and staff acceptance.';
    } catch(error) {
      observations.textContent=error.message||'Farm inventory could not be loaded.';
      if(message)message.textContent='No trade has been placed. Refresh after signing in or contact Boatswain support.';
      root.replaceChildren();
    }
  }
  async function execute(asset,side,rawQuantity,button){
    const quantity=Number(rawQuantity);
    if(!Number.isFinite(quantity)||quantity<=0||quantity>1000000){message.textContent='Enter a valid positive quantity.';return;}
    const available=Number(side==='BUY'?asset.operationalStock:(asset.availableToSell??asset.customerOwned))||0;
    if(quantity>available){message.textContent=side==='BUY'
      ?'Only '+available+' '+asset.unit+' are currently available in received operational stock.'
      :'You can request sale of no more than '+available+' '+asset.unit+' from your available customer-owned livestock.';return;}
    const unitPrice=Number(asset.quote?.unitPriceKobo)||0;
    const total=quantity*unitPrice;
    const priceText=unitPrice?' At the displayed approved quote of '+money(unitPrice)+' per '+asset.unit+', the total is '+money(total)+'.':'';
    const confirmation=side==='BUY'
      ?'Buy '+quantity+' '+asset.displayName+' from received operational stock?'+priceText+' Your NGN wallet will be debited if the transaction succeeds.'
      :'Request sale of '+quantity+' '+asset.displayName+'?'+priceText+' Boatswain staff must physically inspect and accept the livestock. No wallet credit is made until acceptance.';
    if(!window.confirm(confirmation))return;
    button.disabled=true;button.textContent='Processing…';
    const idempotencyKey=button.dataset.idempotencyKey||(button.dataset.idempotencyKey=crypto.randomUUID());
    try{
      const response=await fetch(api()+'/api/me/farm/trades',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token()},body:JSON.stringify({assetId:asset.id,quoteId:asset.quote.id,side,quantity,idempotencyKey})});
      const result=await response.json();if(!response.ok){delete button.dataset.idempotencyKey;throw new Error(result.error||'Trade could not be completed');}
      delete button.dataset.idempotencyKey;
      message.textContent=result.message||'Farm transaction submitted.';await loadCustomerFarmMarket();
    }catch(error){message.textContent=error.message||'Trade failed. If the connection was interrupted, retry the same order to safely reuse its idempotency key.';button.disabled=false;button.textContent=side==='BUY'?'Buy':'Request sale';}
  }
  function renderSaleRequests(requests){
    const old=document.getElementById('customerFarmSaleRequests');if(old)old.remove();
    const section=el('section','market-care');section.id='customerFarmSaleRequests';
    section.append(el('h3','','Your livestock sale requests'));
    if(!requests.length)section.append(el('p','muted','You have no sale requests awaiting inspection.'));
    for(const request of requests){
      const asset=(lastFarm?.assets||[]).find(item=>item.id===request.assetId);
      const row=el('div','step');
      row.append(el('strong','',(asset?.displayName||request.assetId)+' · '+request.quantity+' · '+request.status.replaceAll('_',' ')));
      row.append(el('div','muted',new Date(request.createdAt).toLocaleString('en-NG')+(request.reviewReason?' · '+request.reviewReason:'')));
      section.append(row);
    }
    root.parentElement?.append(section);
  }
  function renderCarePlans(farm){
    const old=document.getElementById('customerFarmCarePlans');if(old)old.remove();
    const section=el('section','market-care');
    section.id='customerFarmCarePlans';
    section.append(el('h3','','Your four-month livestock care plans'));
    const plans=farm.carePlans||[];
    if(!plans.length)section.append(el('p','muted','No customer care plans have been saved. Care plans can be created only for livestock in your verified portfolio.'));
    for(const plan of plans){
      const item=el('div','step');
      const months=Number(plan.months)||4;
      const monthly=Number(plan.monthlyCostKobo)||0;
      item.append(el('strong','',plan.title+' · '+plan.plannedQuantity+' animals · '+months+' months'));
      item.append(el('div','muted',money(monthly)+' planned monthly budget · '+money(monthly*months)+' total planned budget · starts '+plan.startDate));
      const costs=Array.isArray(plan.costs)?plan.costs:[];
      const periods=new Map();
      for(const cost of costs){
        const key=cost.periodStart||plan.startDate;
        if(!periods.has(key))periods.set(key,[]);
        periods.get(key).push(cost);
      }
      let monthIndex=0;
      for(const [periodStart,lines] of periods){
        monthIndex++;
        const month=el('div','market-care-period');
        const dateLabel=new Date(periodStart+'T00:00:00').toLocaleDateString('en-NG',{month:'long',year:'numeric'});
        month.append(el('strong','','Month '+monthIndex+' · '+dateLabel));
        for(const cost of lines){
          const quantity=Number(cost.quantity)||0,unitCost=Number(cost.unitCostKobo)||0;
          const detail=cost.description+': '+quantity+' × '+money(unitCost)+' = '+money(quantity*unitCost);
          const actual=cost.actualCostKobo===null||cost.actualCostKobo===undefined?'':' · Actual recorded: '+money(cost.actualCostKobo);
          month.append(el('div','muted',detail+actual));
          if(cost.serviceReference)month.append(el('div','muted','Service reference: '+cost.serviceReference));
        }
        item.append(month);
      }
      if(!periods.size)item.append(el('div','muted','The monthly care schedule has not been populated.'));
      section.append(item);
    }
    const form=document.createElement('form');form.className='market-care-form';
    const title=el('h4','','Create a four-month care budget');
    const assetSelect=document.createElement('select');assetSelect.required=true;
    assetSelect.add(new Option('Choose owned livestock',''));
    for(const asset of farm.assets||[])if(Number(asset.customerOwned)>0&&['LIVESTOCK','POULTRY','AQUACULTURE'].includes(asset.category))assetSelect.add(new Option(asset.displayName+' · owned '+asset.customerOwned,asset.id));
    const quantity=document.createElement('input');quantity.type='number';quantity.min='0.001';quantity.step='0.001';quantity.value='1';quantity.required=true;quantity.placeholder='Quantity of livestock';quantity.setAttribute('aria-label','Livestock quantity for care plan');
    const start=document.createElement('input');start.type='date';start.required=true;start.value=new Date().toISOString().slice(0,10);start.title='Care plan start date';start.setAttribute('aria-label','Care plan start date');
    const costs=[];
    for(const [description,label] of [['Feed','Feed per animal monthly cost (NGN)'],['Veterinary','Veterinary per animal monthly cost (NGN)'],['Labour and service','Labour and service per animal monthly cost (NGN)'],['Maintenance','Maintenance per animal monthly cost (NGN)']]){
      const field=document.createElement('input');field.type='number';field.min='0';field.step='0.01';field.value='0';field.placeholder=label;field.setAttribute('aria-label',label);costs.push({description,field});
    }
    const save=el('button','btn','Save four-month care plan');save.type='submit';
    const status=el('p','muted','Budgets are planning estimates; they do not confirm that care services have been delivered.');
    form.append(title,assetSelect,quantity,start,...costs.map(x=>x.field),save,status);
    form.addEventListener('submit',async event=>{
      event.preventDefault();save.disabled=true;status.textContent='Saving care plan…';
      try{
        const careQuantity=Number(quantity.value);
        const costItems=costs.map(x=>({description:x.description,quantity:careQuantity,unitCostKobo:Math.round(Number(x.field.value)*100)}));
        const response=await fetch(api()+'/api/me/farm/care-plans',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token()},body:JSON.stringify({assetId:assetSelect.value,title:'Four-month livestock care plan',startDate:start.value,plannedQuantity:Number(quantity.value),costItems})});
        const result=await response.json();if(!response.ok)throw new Error(result.error||'Care plan could not be saved');
        status.textContent=result.message||'Care plan saved.';await loadCustomerFarmMarket();
      }catch(error){status.textContent=error.message||'Care plan could not be saved.';save.disabled=false;}
    });
    section.append(form);root.parentElement?.append(section);
  }
  window.loadCustomerFarmMarket=loadCustomerFarmMarket;
  document.addEventListener('DOMContentLoaded',()=>{if(token())void loadCustomerFarmMarket();});
  window.addEventListener('boatswain:session-ready',()=>void loadCustomerFarmMarket());
})();