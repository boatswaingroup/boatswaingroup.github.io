(() => {
  const storageKey='boatswain:construction-estimate:v1';
  const $=id=>document.getElementById(id);
  const money=new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',minimumFractionDigits:2,maximumFractionDigits:2});
  const safe=(value)=>{const n=Number(value);return Number.isFinite(n)&&n>0?n:0;};
  const templates={
    bungalow:{floors:1,rooms:['Living room','Dining','Kitchen','Bedroom 1','Bedroom 2','Bedroom 3','Bathrooms','Store','Circulation'],items:[['Preliminaries','item'],['Site clearance','m²'],['Excavation','m³'],['Foundation concrete','m³'],['Reinforcement','kg'],['Blockwork','m²'],['Roof structure and covering','m²'],['Doors and windows','item'],['Plastering and screed','m²'],['Ceilings','m²'],['Floor finishes','m²'],['Painting','m²'],['Plumbing and sanitary fittings','point'],['Electrical installation','point'],['External works','item']]},
    duplex:{floors:2,rooms:['Living room','Dining','Kitchen','Guest bedroom','Bedroom 1','Bedroom 2','Bedroom 3','Bedroom 4','Bathrooms','Staircase','Balcony','Circulation'],items:[['Preliminaries','item'],['Site clearance','m²'],['Excavation','m³'],['Foundation concrete','m³'],['Reinforcement','kg'],['Suspended floor structure','m²'],['Blockwork','m²'],['Roof structure and covering','m²'],['Doors and windows','item'],['Staircase and balustrade','item'],['Plastering and screed','m²'],['Ceilings','m²'],['Floor finishes','m²'],['Painting','m²'],['Plumbing and sanitary fittings','point'],['Electrical installation','point'],['External works','item']]},
    hotel:{floors:3,rooms:['Reception and lobby','Guest rooms','Restaurant','Commercial kitchen','Laundry','Meeting / event room','Staff facilities','Plant room','Circulation'],items:[['Preliminaries and site management','item'],['Site clearance','m²'],['Excavation and earthworks','m³'],['Substructure and foundation','m³'],['Reinforced concrete frame','m³'],['Blockwork and partitions','m²'],['Roofing and waterproofing','m²'],['Guest room fit-out','room'],['Reception and public area finishes','m²'],['Commercial kitchen and laundry equipment','item'],['HVAC and ventilation','item'],['Fire detection and alarm','point'],['Fire suppression and escape systems','item'],['Lift / vertical transport','item'],['Plumbing and hot water','point'],['Electrical and backup power','point'],['Data, access control and CCTV','point'],['External works and parking','item']]},
    retail:{floors:1,rooms:['Sales floor','Storage / warehouse','Loading bay','Office','Staff room','Toilets','Plant / service room'],items:[['Preliminaries','item'],['Site clearance and earthworks','m²'],['Excavation','m³'],['Foundation and ground beams','m³'],['Structural frame','m³'],['Industrial floor slab','m²'],['Blockwork and cladding','m²'],['Roofing and insulation','m²'],['Roller shutters and shopfront','item'],['Loading bay and dock equipment','item'],['Fire detection and suppression','item'],['Lighting and electrical distribution','point'],['Ventilation and HVAC','item'],['Plumbing and sanitary fittings','point'],['Security and access control','item'],['External paving and drainage','m²']]},
    office:{floors:3,rooms:['Reception','Open office','Private offices','Meeting rooms','Boardroom','Pantry','Server / IT room','Toilets','Circulation'],items:[['Preliminaries','item'],['Site clearance and earthworks','m²'],['Substructure','m³'],['Reinforced concrete frame','m³'],['Suspended floor slabs','m²'],['Blockwork and partitions','m²'],['Roofing and waterproofing','m²'],['Curtain wall and windows','m²'],['Ceilings and raised floors','m²'],['Floor finishes','m²'],['Painting and wall finishes','m²'],['HVAC and ventilation','item'],['Electrical and lighting','point'],['Data and structured cabling','point'],['Access control and CCTV','item'],['Fire alarm and suppression','item'],['Lift / vertical transport','item'],['Plumbing and sanitary fittings','point']]},
    mixed:{floors:2,rooms:['Retail / commercial units','Office suites','Residential units','Lobby','Service core','Plant room','Parking / external areas'],items:[['Preliminaries','item'],['Site clearance','m²'],['Excavation','m³'],['Substructure','m³'],['Structural frame','m³'],['Blockwork and partitions','m²'],['Roofing and waterproofing','m²'],['Shopfront and glazing','m²'],['Residential fit-out','unit'],['Commercial fit-out','unit'],['MEP services','item'],['Fire and life safety','item'],['Lift and vertical transport','item'],['External works and parking','item']]},
    custom:{floors:1,rooms:[],items:[['Preliminaries','item'],['Site preparation','item'],['Substructure','item'],['Superstructure','item'],['Roofing','item'],['Finishes','item'],['Mechanical and electrical services','item'],['External works','item']]}
  };
  function element(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;}
  function addRoom(name='',area=0){
    const row=element('tr'),nameCell=element('td'),areaCell=element('td'),actionCell=element('td');
    const n=element('input'),a=element('input'),remove=element('button','×');
    n.value=name;n.maxLength=120;n.setAttribute('aria-label','Space name');n.placeholder='Space / room';
    a.type='number';a.min='0';a.step='.01';a.value=String(area||0);a.setAttribute('aria-label','Space area in square metres');
    remove.type='button';remove.className='secondary';remove.setAttribute('aria-label','Remove space');remove.addEventListener('click',()=>{row.remove();calculate();});
    n.addEventListener('input',calculate);a.addEventListener('input',calculate);
    nameCell.append(n);areaCell.append(a);actionCell.append(remove);row.append(nameCell,areaCell,actionCell);$('roomRows').append(row);
  }
  function addItem(description='',unit='item',quantity=0,rate=0){
    const row=element('tr');row.dataset.boq='true';
    const desc=element('td'),u=element('td'),q=element('td'),r=element('td'),amount=element('td'),action=element('td');
    const d=element('input'),un=element('input'),qty=element('input'),rateInput=element('input'),remove=element('button','×');
    d.value=description;d.maxLength=180;d.setAttribute('aria-label','Work item description');
    un.value=unit;un.maxLength=24;un.setAttribute('aria-label','Unit');
    qty.type='number';qty.min='0';qty.step='.001';qty.value=String(quantity);qty.setAttribute('aria-label','Measured quantity');
    rateInput.type='number';rateInput.min='0';rateInput.step='.01';rateInput.value=String(rate);rateInput.setAttribute('aria-label','Unit rate in naira');
    remove.type='button';remove.className='secondary';remove.setAttribute('aria-label','Remove work item');remove.addEventListener('click',()=>{row.remove();calculate();});
    for(const input of [d,un,qty,rateInput])input.addEventListener('input',calculate);
    desc.append(d);u.append(un);q.append(qty);r.append(rateInput);amount.textContent=money.format(0);action.append(remove);row.append(desc,u,q,r,amount,action);$('boqRows').append(row);
  }
  function rowsData(){
    return [...$('boqRows').querySelectorAll('tr')].map(row=>{const inputs=row.querySelectorAll('input');const quantity=safe(inputs[2].value),rate=safe(inputs[3].value);return {description:inputs[0].value.trim(),unit:inputs[1].value.trim(),quantity,rate,amount:quantity*rate};});
  }
  function roomsData(){return [...$('roomRows').querySelectorAll('tr')].map(row=>{const inputs=row.querySelectorAll('input');return {name:inputs[0].value.trim(),area:safe(inputs[1].value)};});}
  function projectData(){return {projectName:$('projectName').value.trim(),buildingType:$('buildingType').value,projectLocation:$('projectLocation').value.trim(),floorCount:safe($('floorCount').value),grossArea:safe($('grossArea').value),assumptions:$('assumptions').value,contingency:safe($('contingency').value),professionalFees:safe($('professionalFees').value),vatRate:safe($('vatRate').value),rooms:roomsData(),items:rowsData()};}
  function calculate(){
    let subtotal=0;
    for(const row of $('boqRows').querySelectorAll('tr')){const inputs=row.querySelectorAll('input');const amount=safe(inputs[2].value)*safe(inputs[3].value);subtotal+=amount;row.children[4].textContent=money.format(amount);}
    const contingency=subtotal*safe($('contingency').value)/100;
    const fees=subtotal*safe($('professionalFees').value)/100;
    const vat=(subtotal+contingency+fees)*safe($('vatRate').value)/100;
    const total=subtotal+contingency+fees+vat;
    $('subtotal').textContent=money.format(subtotal);$('additions').textContent=money.format(contingency+fees+vat);$('grandTotal').textContent=money.format(total);
    const grossArea=safe($('grossArea').value);
    $('costPerArea').textContent=grossArea>0?'Indicative estimate per gross floor area: '+money.format(total/grossArea)+' / m². Check gross area against coordinated drawings.':'Enter a verified gross floor area to calculate the estimate per square metre.';
    const roomArea=roomsData().reduce((sum,item)=>sum+item.area,0);
    $('roomAreaStatus').textContent='Room / space schedule total: '+roomArea.toFixed(2)+' m². Compare this with the gross floor area; circulation, walls, service areas and external works may be excluded from room totals.';
    return {subtotal,contingency,fees,vat,total,roomArea};
  }
  function loadTemplate(){
    const template=templates[$('buildingType').value]||templates.custom;
    $('floorCount').value=String(template.floors);
    $('roomRows').replaceChildren();template.rooms.forEach(name=>addRoom(name,0));
    $('boqRows').replaceChildren();template.items.forEach(([description,unit])=>addItem(description,unit,0,0));
    calculate();$('saveStatus').textContent='Template loaded. Enter measured quantities and verified rates; no prices were assumed.';
  }
  function applyDraft(data){
    if(!data||typeof data!=='object')return;
    for(const [key,id] of [['projectName','projectName'],['buildingType','buildingType'],['projectLocation','projectLocation'],['floorCount','floorCount'],['grossArea','grossArea'],['assumptions','assumptions'],['contingency','contingency'],['professionalFees','professionalFees'],['vatRate','vatRate']]){
      if(data[key]!==undefined)$(id).value=String(data[key]);
    }
    $('roomRows').replaceChildren();(Array.isArray(data.rooms)?data.rooms:[]).forEach(room=>addRoom(room.name||'',room.area||0));
    $('boqRows').replaceChildren();(Array.isArray(data.items)?data.items:[]).forEach(item=>addItem(item.description||'',item.unit||'item',item.quantity||0,item.rate||0));
    calculate();
  }
  $('projectForm').addEventListener('submit',event=>event.preventDefault());
  $('addRoom').addEventListener('click',()=>addRoom());
  $('addItem').addEventListener('click',()=>addItem('New work item','item',0,0));
  $('loadTemplate').addEventListener('click',loadTemplate);
  $('buildingType').addEventListener('change',()=>{const template=templates[$('buildingType').value]||templates.custom;$('floorCount').value=String(template.floors);});
  for(const id of ['projectName','projectLocation','floorCount','grossArea','assumptions','contingency','professionalFees','vatRate'])$(id).addEventListener('input',calculate);
  $('saveDraft').addEventListener('click',()=>{
    try{localStorage.setItem(storageKey,JSON.stringify(projectData()));$('saveStatus').textContent='Draft saved on this device at '+new Date().toLocaleString()+'. It has not been uploaded or shared.';}
    catch{$('saveStatus').textContent='Local storage is unavailable. Use Export BOQ CSV or Print / save as PDF instead.';}
  });
  $('exportCsv').addEventListener('click',()=>{
    const project=projectData(),totals=calculate();
    const csvCell=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
    const lines=[['Boatswain preliminary estimate'],['Project',project.projectName],['Building type',project.buildingType],['Location',project.projectLocation],['Floors',project.floorCount],['Gross floor area m2',project.grossArea],['Assumptions',project.assumptions],[],['Room / space','Area m2']];
    project.rooms.forEach(room=>lines.push([room.name,room.area]));
    lines.push([],['Description','Unit','Quantity','Rate NGN','Amount NGN']);
    project.items.forEach(item=>lines.push([item.description,item.unit,item.quantity,item.rate,item.amount]));
    lines.push([],['Work subtotal NGN',totals.subtotal],['Contingency NGN',totals.contingency],['Professional fees NGN',totals.fees],['VAT NGN',totals.vat],['Preliminary estimate NGN',totals.total],['Cost per gross floor area NGN/m2',project.grossArea>0?totals.total/project.grossArea:0]);
    const blob=new Blob([lines.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob),link=element('a');link.href=url;link.download='boatswain-preliminary-estimate.csv';document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);
    $('saveStatus').textContent='CSV estimate exported. Verify quantities and rates before relying on the result.';
  });
  $('printEstimate').addEventListener('click',()=>{calculate();window.print();});
  $('resetEstimate').addEventListener('click',()=>{
    $('projectForm').reset();$('projectName').value='New building estimate';$('grossArea').value='0';$('floorCount').value='1';$('contingency').value='10';$('professionalFees').value='0';$('vatRate').value='0';
    try{localStorage.removeItem(storageKey);}catch{}
    loadTemplate();$('saveStatus').textContent='Worksheet reset. No local draft remains.';
  });
  try{const saved=localStorage.getItem(storageKey);if(saved){applyDraft(JSON.parse(saved));$('saveStatus').textContent='A saved local draft was restored on this device.';}else loadTemplate();}
  catch{loadTemplate();$('saveStatus').textContent='Local draft storage is unavailable; calculations and exports remain available.';}
})();
