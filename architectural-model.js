/* Boatswain connected architectural model — client-side, schema-compatible derivation. */
(()=> {
  const EPS=1e-6;
  const uid=()=> (globalThis.crypto?.randomUUID?.() || ('wall-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10)));
  const key=p=>Math.round(p.x*1e5)+':'+Math.round(p.y*1e5);
  const area=pts=>{let a=0;for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];a+=p.x*q.y-q.x*p.y;}return a/2;};
  const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  function sync(items){
    const walls=items.filter(i=>i.type==='wall');
    walls.forEach(w=>{if(!w.id)w.id=uid();});
    items.forEach(it=>{if(it.type==='door'||it.type==='window'){
      if(!it.id)it.id=uid();
      const wall=it.wallId?walls.find(w=>w.id===it.wallId):items[it.wallIndex];
      if(wall){it.wallId=wall.id;const dx=wall.x2-wall.x,dy=wall.y2-wall.y,len2=dx*dx+dy*dy;
        if(len2>EPS){it.t=Math.max(0,Math.min(1,((it.x-wall.x)*dx+(it.y-wall.y)*dy)/len2));it.x=wall.x+dx*it.t;it.y=wall.y+dy*it.t;it.wallIndex=items.indexOf(wall);}
      }else{delete it.wallId;it.unhosted=true;delete it.wallIndex;}
    }});
    return items;
  }
  function buildModel(items,gridMetres=1,thicknessMm=150){
    sync(items);
    const walls=items.filter(i=>i.type==='wall'&&Math.hypot(i.x2-i.x,i.y2-i.y)>EPS);
    const split=walls.map(w=>({wall:w,points:[{x:w.x,y:w.y,t:0},{x:w.x2,y:w.y2,t:1}]}));
    for(let i=0;i<split.length;i++)for(let j=i+1;j<split.length;j++){
      const a=split[i],b=split[j],p={x:a.wall.x,y:a.wall.y},r={x:a.wall.x2-a.wall.x,y:a.wall.y2-a.wall.y},q={x:b.wall.x,y:b.wall.y},s={x:b.wall.x2-b.wall.x,y:b.wall.y2-b.wall.y};
      const den=r.x*s.y-r.y*s.x;if(Math.abs(den)<EPS)continue;
      const qmp={x:q.x-p.x,y:q.y-p.y},t=(qmp.x*s.y-qmp.y*s.x)/den,u=(qmp.x*r.y-qmp.y*r.x)/den;
      if(t>=-EPS&&t<=1+EPS&&u>=-EPS&&u<=1+EPS){const pt={x:p.x+t*r.x,y:p.y+t*r.y};a.points.push({...pt,t});b.points.push({...pt,t:u});}
    }
    const nodes=new Map(),edges=[];
    split.forEach(({wall,points})=>{points.sort((a,b)=>a.t-b.t);const unique=points.filter((p,i)=>!i||Math.abs(p.t-points[i-1].t)>EPS);
      for(let k=0;k<unique.length-1;k++){const a=unique[k],b=unique[k+1],ka=key(a),kb=key(b);if(ka===kb)continue;
        if(!nodes.has(ka))nodes.set(ka,{key:ka,x:a.x,y:a.y,edges:[]});if(!nodes.has(kb))nodes.set(kb,{key:kb,x:b.x,y:b.y,edges:[]});
        const edge={a:ka,b:kb,wallId:wall.id};edges.push(edge);nodes.get(ka).edges.push(kb);nodes.get(kb).edges.push(ka);
      }
    });
    for(const n of nodes.values())n.edges.sort((a,b)=>Math.atan2(nodes.get(a).y-n.y,nodes.get(a).x-n.x)-Math.atan2(nodes.get(b).y-n.y,nodes.get(b).x-n.x));
    const visited=new Set(),faces=[];
    for(const e of edges)for(const start of [[e.a,e.b],[e.b,e.a]]){
      let [u,v]=start,first=u+'>'+v,cur=u+'>'+v,poly=[],guard=0;
      while(!visited.has(cur)&&guard++<edges.length*2+4){visited.add(cur);const node=nodes.get(u);poly.push({x:node.x,y:node.y});const around=nodes.get(v)?.edges||[],back=around.indexOf(u);if(back<0||!around.length)break;const next=around[(back-1+around.length)%around.length];u=v;v=next;cur=u+'>'+v;if(cur===first)break;}
      if(cur===first&&poly.length>=3){const signed=area(poly);if(signed>EPS){const centroid=poly.reduce((o,p)=>({x:o.x+p.x/poly.length,y:o.y+p.y/poly.length}),{x:0,y:0});faces.push({id:'room-'+poly.map(key).join('|'),points:poly,areaGridSq:signed,centroid});}}
    }
    const openings=items.filter(i=>i.type==='door'||i.type==='window').map(o=>({id:o.id||null,type:o.type,wallId:o.wallId||null,t:Number(o.t)||0,width:Number(o.width)||0,height:Number(o.height)||0,sill:Number(o.sill)||0,hosted:!!o.wallId}));
    const gross=faces.reduce((s,r)=>s+r.areaGridSq,0)*gridMetres*gridMetres;
    const perimeter=faces.reduce((s,r)=>s+r.points.reduce((v,p,i)=>v+Math.hypot(p.x-r.points[(i+1)%r.points.length].x,p.y-r.points[(i+1)%r.points.length].y),0),0)*gridMetres;
    const net=Math.max(0,gross-perimeter*(thicknessMm/1000)/2);
    return {schemaVersion:1,wallNodes:[...nodes.values()].map(({key,x,y})=>({id:key,x,y})),wallSegments:edges.map(e=>({wallId:e.wallId,startNodeId:e.a,endNodeId:e.b})),rooms:faces.map(r=>({...r,areaSqm:r.areaGridSq*gridMetres*gridMetres})),openings,metrics:{grossFloorAreaSqm:gross,estimatedInternalWallAllowanceSqm:Math.max(0,gross-net),netFloorAreaSqm:net,connectedWallCount:walls.length,splitWallSegmentCount:edges.length,enclosedRoomCount:faces.length},limitations:['Room detection uses closed planar wall loops; door openings do not break wall connectivity.','Internal wall allowance is an estimate based on half wall thickness and perimeter, not a surveyed net-area calculation.','Overlapping wall lines are split at intersections; coincident/collinear duplicate walls are not merged.']};
  }
  function buildProject(floors,gridMetres=1,thicknessMm=150){const byFloor={};for(const [name,items] of Object.entries(floors||{}))byFloor[name]=buildModel(Array.isArray(items)?items:[],gridMetres,thicknessMm);return {schemaVersion:1,levels:byFloor,metrics:Object.entries(byFloor).reduce((a,[name,m])=>{a[name]=m.metrics;return a;},{})};}
  window.BoatswainArchitecture={sync,buildModel,buildProject,polygonArea:pts=>Math.abs(area(pts))};
  window.dispatchEvent(new Event('boatswain:architecture-ready'));
})();