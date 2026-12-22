(() => {
  const localHost = ['localhost', '127.0.0.1'].includes(location.hostname);
  const API = localHost ? 'http://localhost:5000' : (location.protocol === 'file:' ? '' : (document.querySelector('meta[name="boatswain-api-url"]')?.content || '').trim());
  const cloudEnabled = !localHost && !!API;
  const keys = { token:'boatswain-local-portal-token', role:'boatswain-local-portal-role', user:'boatswain-local-portal-user', name:'boatswain-local-portal-name' };
  let token=localHost?(sessionStorage.getItem(keys.token)||''):'', role=localHost?(sessionStorage.getItem(keys.role)||''):'', userId=localHost?(sessionStorage.getItem(keys.user)||''):'', userName=localHost?(sessionStorage.getItem(keys.name)||''):'';
  let supabasePromise=null;
  if(cloudEnabled){
    const supabaseUrl=document.querySelector('meta[name="supabase-url"]')?.content||'';
    const publishableKey=document.querySelector('meta[name="supabase-publishable-key"]')?.content||'';
    supabasePromise=import('https://esm.sh/@supabase/supabase-js@2.49.1').then(({createClient})=>createClient(supabaseUrl,publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}));
  }
  let workers=[], assignments=[];
  const $=id=>document.getElementById(id);
  const status=(message,kind='')=>{$('apiStatus').textContent=message;$('apiStatus').className='status '+kind;};
  async function api(path,options={}) {
    if(!API) throw new Error('The workforce API is not deployed on this website yet. Run the full local application with npm run dev or configure the approved cloud API before public launch.');
    const response=await fetch(API+path,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(options.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||'The workforce service could not complete this request.');
    return data;
  }
  function el(tag,text,className){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;}
  function formObject(form){return Object.fromEntries(new FormData(form).entries());}
  function syncAuth(){
    $('loginForm').classList.toggle('hidden',!!token);$('signedIn').classList.toggle('hidden',!token);
    $('workerEditor').classList.toggle('hidden',!token||role!=='ADMIN');
    $('authTitle').textContent=token?'Staff session active':'Sign in';
    $('welcome').textContent=token?'Signed in: '+userName+' · '+role:'';
  }
  async function loadWorkers(){
    const params=new URLSearchParams();
    if($('departmentFilter').value)params.set('department',$('departmentFilter').value);
    if($('search').value.trim())params.set('search',$('search').value.trim());
    const data=await api('/api/staff/workers?'+params.toString());workers=data.workers||[];renderWorkers();
  }
  function renderWorkers(){
    const root=$('workers');root.replaceChildren();
    if(!workers.length){root.append(el('p','No worker records match this filter.','muted'));return;}
    for(const worker of workers){
      const card=el('article',undefined,'worker'),top=el('div',undefined,'worker-top'),left=el('div');
      left.append(el('h3',worker.fullName),el('div',worker.jobTitle+' · '+worker.department.replaceAll('_',' ')),el('div',worker.site+' · '+worker.workerType.replaceAll('_',' '),'muted'));
      const tag=el('span',worker.status,'tag');top.append(left,tag);card.append(top);
      const meta=el('p','Assignments: '+worker._count.assignments+' · Timesheets: '+worker._count.timesheets+' · Supervisor: '+(worker.supervisorName||'Not assigned'),'muted');card.append(meta);
      if(worker.assignments?.length){const upcoming=el('ul');for(const item of worker.assignments)upcoming.append(el('li',item.title+' — '+new Date(item.startsAt).toLocaleString()));card.append(upcoming);}
      const actions=el('div',undefined,'actions');
      const record=el('button','Record hours','secondary');record.type='button';record.addEventListener('click',()=>openTimesheet(worker));actions.append(record);
      if(role==='ADMIN'&&worker.status==='ACTIVE'){const assign=el('button','Assign work');assign.type='button';assign.addEventListener('click',()=>openAssignment(worker));actions.append(assign);}
      if(role==='ADMIN'&&worker.status!=='OFFBOARDED'){const change=el('button',worker.status==='ACTIVE'?'Suspend':'Reactivate','secondary');change.type='button';change.addEventListener('click',async()=>{try{const next=worker.status==='ACTIVE'?'SUSPENDED':'ACTIVE';await api('/api/staff/workers/'+encodeURIComponent(worker.id)+'/status',{method:'PATCH',body:JSON.stringify({status:next})});await loadWorkers();status('Worker status updated and audit recorded.','success');}catch(e){status(e.message,'error');}});actions.append(change);}
      card.append(actions);root.append(card);
    }
  }
  async function loadAssignments(){
    const data=await api('/api/staff/assignments');assignments=data.assignments||[];
  }
  function openAssignment(worker){
    $('assignmentPanel').classList.remove('hidden');$('assignmentTitle').textContent='Create assignment for '+worker.fullName;
    $('assignmentForm').elements.workerId.value=worker.id;$('assignmentForm').elements.site.value=worker.site;
    $('assignmentPanel').scrollIntoView({behavior:'smooth',block:'center'});
  }
  async function openTimesheet(worker){
    try{
      await loadAssignments();
      const select=$('timesheetForm').elements.assignmentId;select.replaceChildren(el('option','No linked assignment'));select.firstChild.value='';
      for(const item of assignments.filter(a=>a.workerId===worker.id)){const option=el('option',item.title+' · '+item.status);option.value=item.id;select.append(option);}
      $('timesheetPanel').classList.remove('hidden');$('timesheetTitle').textContent='Submit hours for '+worker.fullName;
      $('timesheetForm').elements.workerId.value=worker.id;$('timesheetForm').elements.workDate.value=new Date().toISOString().slice(0,10);
      $('timesheetPanel').scrollIntoView({behavior:'smooth',block:'center'});
    }catch(e){status(e.message,'error');}
  }
  async function loadTimesheets(){
    const data=await api('/api/staff/timesheets?status='+encodeURIComponent($('timesheetStatus').value));
    const root=$('timesheets');root.replaceChildren();
    if(!data.timesheets?.length){root.append(el('p','No timesheets in this queue.','muted'));return;}
    const table=el('table'),thead=el('thead'),hr=el('tr');
    for(const title of ['Worker','Date / hours','Work summary','Status','Review'])hr.append(el('th',title));
    thead.append(hr);table.append(thead);const body=el('tbody');
    for(const item of data.timesheets){
      const row=el('tr');
      row.append(el('td',item.worker.fullName+' · '+item.worker.department),el('td',new Date(item.workDate).toLocaleDateString()+' · '+Number(item.hours).toFixed(2)+'h'),el('td',item.workSummary),el('td',item.status));
      const cell=el('td');
      if(item.status==='SUBMITTED'&&role==='ADMIN'){
        if(item.submittedByCustomerId===userId)cell.append(el('small','Submitted by you — another administrator must review.','muted'));
        else{
          for(const decision of ['APPROVED','REJECTED']){
            const button=el('button',decision,decision==='REJECTED'?'danger':'');button.type='button';
            button.addEventListener('click',async()=>{
              const reason=window.prompt('Enter the review reason (at least 8 characters):','Verified against work record');
              if(reason===null)return;
              try{await api('/api/staff/timesheets/'+encodeURIComponent(item.id)+'/review',{method:'PATCH',body:JSON.stringify({status:decision,reason})});await loadTimesheets();status('Timesheet '+decision.toLowerCase()+'. This does not issue a payroll payment.','success');}
              catch(e){status(e.message,'error');}
            });cell.append(button,document.createTextNode(' '));
          }
        }
      }else if(item.reviewReason)cell.append(el('small',item.reviewReason,'muted'));
      row.append(cell);body.append(row);
    }
    table.append(body);root.append(table);
  }
  $('loginForm').addEventListener('submit',async event=>{
    event.preventDefault();const button=$('loginForm').querySelector('button');button.disabled=true;
    try{
      let customer;
      if(localHost){
        const data=await api('/api/auth/login',{method:'POST',body:JSON.stringify(formObject(event.currentTarget))});
        token=data.accessToken;customer=data.customer;
        sessionStorage.setItem(keys.token,token);
      }else if(cloudEnabled){
        const client=await supabasePromise;
        const {data,error}=await client.auth.signInWithPassword({email:String(event.currentTarget.elements.email.value),password:String(event.currentTarget.elements.password.value)});
        if(error)throw error;
        token=data.session?.access_token||'';
        if(!token)throw new Error('Supabase did not return a signed-in session.');
        customer=(await api('/api/me')).customer;
      }else throw new Error('The workforce account service is not configured.');
      role=customer?.role||'';userId=customer?.id||'';userName=customer?.fullName||'Staff';
      if(localHost){sessionStorage.setItem(keys.role,role);sessionStorage.setItem(keys.user,userId);sessionStorage.setItem(keys.name,userName);}
      if(!['ADMIN','SALES','FINANCE'].includes(role)){token='';if(localHost)sessionStorage.removeItem(keys.token);throw new Error('This portal is restricted to authorised Boatswain staff.');}
      syncAuth();await Promise.all([loadWorkers(),loadTimesheets()]);status('Staff workspace loaded. All protected actions are checked by the server.','success');
    }catch(e){status(e.message,'error');}finally{button.disabled=false;}
  });
  $('logout').addEventListener('click',async()=>{
    try{
      if(cloudEnabled){const client=await supabasePromise;await client.auth.signOut();}
      else if(token)await api('/api/auth/logout',{method:'POST',body:'{}'});
    }catch{}
    token='';role='';userId='';userName='';
    if(localHost)Object.values(keys).forEach(k=>sessionStorage.removeItem(k));
    syncAuth();$('workers').replaceChildren();$('timesheets').replaceChildren();status('Staff session signed out.');
  });
  $('workerForm').addEventListener('submit',async event=>{
    event.preventDefault();const data=formObject(event.currentTarget);
    data.emailOptIn=event.currentTarget.elements.emailOptIn.checked;data.whatsappOptIn=event.currentTarget.elements.whatsappOptIn.checked;
    if(!data.email)data.email=undefined;if(!data.phone)data.phone=undefined;if(!data.birthday)data.birthday=undefined;
    try{await api('/api/staff/workers',{method:'POST',body:JSON.stringify(data)});event.currentTarget.reset();await loadWorkers();status('Worker record created.','success');}
    catch(e){status(e.message,'error');}
  });
  $('assignmentForm').addEventListener('submit',async event=>{
    event.preventDefault();const form=event.currentTarget,data=formObject(form),workerId=data.workerId;
    data.startsAt=new Date(data.startsAt).toISOString();data.endsAt=data.endsAt?new Date(data.endsAt).toISOString():undefined;
    delete data.workerId;
    try{await api('/api/staff/workers/'+encodeURIComponent(workerId)+'/assignments',{method:'POST',body:JSON.stringify(data)});form.reset();$('assignmentPanel').classList.add('hidden');await loadWorkers();status('Assignment created.','success');}
    catch(e){status(e.message,'error');}
  });
  $('timesheetForm').addEventListener('submit',async event=>{
    event.preventDefault();const form=event.currentTarget,data=formObject(form),workerId=data.workerId;delete data.workerId;
    data.hours=Number(data.hours);if(!data.assignmentId)delete data.assignmentId;
    try{await api('/api/staff/workers/'+encodeURIComponent(workerId)+'/timesheets',{method:'POST',body:JSON.stringify(data)});form.reset();$('timesheetPanel').classList.add('hidden');await loadTimesheets();status('Timesheet submitted for independent approval.','success');}
    catch(e){status(e.message,'error');}
  });
  $('departmentFilter').addEventListener('change',()=>loadWorkers().catch(e=>status(e.message,'error')));
  $('search').addEventListener('change',()=>loadWorkers().catch(e=>status(e.message,'error')));
  $('timesheetStatus').addEventListener('change',()=>loadTimesheets().catch(e=>status(e.message,'error')));
  syncAuth();
  if(!API)status('Workforce service is not configured on this website. Run npm run dev for the local full-stack portal.','error');
  else (async()=>{
    try{
      if(cloudEnabled){
        const client=await supabasePromise;const {data}=await client.auth.getSession();
        if(data.session?.access_token){token=data.session.access_token;const profile=(await api('/api/me')).customer;role=profile?.role||'';userId=profile?.id||'';userName=profile?.fullName||'Staff';syncAuth();}
      }else if(token){
        const profile=(await api('/api/me')).customer;role=profile?.role||role;userId=profile?.id||userId;userName=profile?.fullName||userName;syncAuth();
      }
      if(token){
        if(!['ADMIN','SALES','FINANCE'].includes(role))throw new Error('This portal is restricted to authorised Boatswain staff.');
        await Promise.all([loadWorkers(),loadTimesheets()]);status('Existing staff session restored.','success');
      }
    }catch(e){status(e.message,'error');}
  })();
})();
