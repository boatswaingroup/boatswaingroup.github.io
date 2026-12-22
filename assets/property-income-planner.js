(() => {
  const key='boatswain:property-income-retirement:v1';
  const $=id=>document.getElementById(id);
  const money=new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',minimumFractionDigits:2,maximumFractionDigits:2});
  const num=id=>{const v=Number($(id).value);return Number.isFinite(v)&&v>0?v:0;};
  const pct=id=>Math.min(100,num(id))/100;
  function rental(){
    const rate=num('nightlyRate'),nights=Math.min(31,num('availableNights')),occupancy=Math.min(100,num('occupancy'))/100,stay=Math.max(1,num('averageStay'));
    const gross=rate*nights*occupancy,bookings=nights*occupancy/stay;
    const platform=gross*pct('platformFee'),management=gross*pct('managementFee'),maintenance=gross*pct('maintenanceRate');
    const cleaning=bookings*num('cleaningCost'),fixed=num('utilities')+num('otherCosts');
    const beforeFinance=gross-platform-management-maintenance-cleaning-fixed;
    const afterFinance=beforeFinance-num('financePayment');
    const denominator=nights*(rate*(1-pct('platformFee')-pct('managementFee')-pct('maintenanceRate'))-num('cleaningCost')/stay);
    const breakEven=denominator>0?(fixed+num('financePayment'))/denominator*100:Infinity;
    const investment=num('initialInvestment'),payback=afterFinance>0&&investment>0?investment/afterFinance:Infinity;
    $('rentalGross').textContent=money.format(gross);$('rentalNet').textContent=money.format(beforeFinance);$('rentalAfterFinance').textContent=money.format(afterFinance);
    $('rentalBreakEven').textContent=Number.isFinite(breakEven)?'Estimated break-even occupancy after monthly finance: '+breakEven.toFixed(1)+'%. If this exceeds 100%, the current assumptions do not break even within available nights.':'Break-even occupancy cannot be calculated until a positive contribution per occupied night is entered.';
    $('rentalPayback').textContent=Number.isFinite(payback)?'Simple payback illustration: about '+payback.toFixed(1)+' months at the entered monthly net cash flow, assuming it remains constant. This is not a forecast or guarantee.':'A positive monthly net after finance and an initial investment are needed to calculate a simple payback illustration.';
    return {gross,bookings,platform,management,maintenance,cleaning,fixed,beforeFinance,afterFinance,breakEven,payback};
  }
  function retirement(){
    const start=num('startingBalance'),monthly=num('monthlyContribution'),years=Math.min(60,num('years')),months=years*12,rate=pct('annualReturn')/12,inflation=pct('inflation');
    const growth=Math.pow(1+rate,months),annuityFactor=rate>0?(growth-1)/rate:months;
    const future=start*growth+monthly*annuityFactor,contributions=start+monthly*months;
    const realValue=future/Math.pow(1+inflation,years),target=num('targetAmount'),gap=future-target;
    $('totalContributions').textContent=money.format(contributions);$('futureValue').textContent=money.format(future);$('targetGap').textContent=(gap>=0?'+':'−')+money.format(Math.abs(gap));
    $('retirementRealValue').textContent='Illustrative value in today’s naira after the entered inflation assumption: '+money.format(realValue)+'. Contributions are assumed at each month end; taxes, fees and contribution changes are excluded.';
    return {start,monthly,years,months,annualReturn:num('annualReturn'),inflation:num('inflation'),contributions,future,realValue,target,gap};
  }
  function calculate(){return {rental:rental(),retirement:retirement()};}
  const ids=['propertyName','nightlyRate','availableNights','occupancy','averageStay','platformFee','managementFee','maintenanceRate','cleaningCost','utilities','otherCosts','financePayment','initialInvestment','retirementName','startingBalance','monthlyContribution','targetAmount','years','annualReturn','inflation'];
  $('rentalForm').addEventListener('submit',event=>event.preventDefault());
  $('retirementForm').addEventListener('submit',event=>event.preventDefault());
  ids.forEach(id=>$(id).addEventListener('input',calculate));
  function snapshot(){return Object.fromEntries(ids.map(id=>[id,$(id).value]));}
  function apply(data){for(const id of ids)if(data[id]!==undefined)$(id).value=String(data[id]);calculate();}
  $('saveScenario').addEventListener('click',()=>{
    try{localStorage.setItem(key,JSON.stringify(snapshot()));$('saveStatus').textContent='Both scenarios saved locally on this device at '+new Date().toLocaleString()+'. No booking, payment or account record was created.';}
    catch{$('saveStatus').textContent='Local storage is unavailable. You can still export CSV or print the scenarios.';}
  });
  $('exportScenario').addEventListener('click',()=>{
    const result=calculate(),data=snapshot();
    const rows=[['Boatswain property and retirement scenario'],['Property',data.propertyName],['Nightly rate NGN',data.nightlyRate],['Available nights',data.availableNights],['Occupancy percent',data.occupancy],['Average stay nights',data.averageStay],['Platform fee percent',data.platformFee],['Management fee percent',data.managementFee],['Maintenance reserve percent',data.maintenanceRate],['Cleaning cost per stay NGN',data.cleaningCost],['Utilities NGN',data.utilities],['Other monthly costs NGN',data.otherCosts],['Monthly finance payment NGN',data.financePayment],['Initial investment NGN',data.initialInvestment],['Estimated gross bookings NGN',result.rental.gross],['Estimated net before finance NGN',result.rental.beforeFinance],['Estimated net after finance NGN',result.rental.afterFinance],['Break-even occupancy percent',Number.isFinite(result.rental.breakEven)?result.rental.breakEven:'Not calculable'],[],['Retirement plan',data.retirementName],['Starting balance NGN',data.startingBalance],['Monthly contribution NGN',data.monthlyContribution],['Years',data.years],['Annual return assumption percent',data.annualReturn],['Inflation assumption percent',data.inflation],['Total contributions NGN',result.retirement.contributions],['Illustrative future value NGN',result.retirement.future],['Illustrative value in todays naira NGN',result.retirement.realValue],['Target NGN',result.retirement.target],['Target gap NGN',result.retirement.gap]];
    const csv=rows.map(row=>row.map(value=>'"'+String(value??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download='boatswain-property-retirement-scenario.csv';document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);
    $('saveStatus').textContent='Scenario CSV exported. Values remain estimates based on your assumptions.';
  });
  $('printScenario').addEventListener('click',()=>{calculate();window.print();});
  $('resetScenario').addEventListener('click',()=>{
    $('rentalForm').reset();$('retirementForm').reset();
    try{localStorage.removeItem(key);}catch{}
    calculate();$('saveStatus').textContent='Scenarios reset. No local saved draft remains.';
  });
  try{const saved=localStorage.getItem(key);if(saved){apply(JSON.parse(saved));$('saveStatus').textContent='Previously saved local scenarios restored on this device.';}else calculate();}
  catch{calculate();$('saveStatus').textContent='Local storage is unavailable. Calculations remain available.';}
})();
