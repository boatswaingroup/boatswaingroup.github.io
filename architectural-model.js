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
      const hasStableHost=!!it.wallId,wall=hasStableHost?walls.find(w=>w.id===it.wallId):items[it.wallIndex];
      if(wall){it.wallId=wall.id;const dx=wall.x2-wall.x,dy=wall.y2-wall.y,len2=dx*dx+dy*dy;
        if(len2>EPS){if(!hasStableHost)it.t=Math.max(0,Math.min(1,((it.x-wall.x)*dx+(it.y-wall.y)*dy)/len2));it.t=Math.max(0,Math.min(1,Number(it.t)||0));it.x=wall.x+dx*it.t;it.y=wall.y+dy*it.t;it.wallIndex=items.indexOf(wall);}
      }else{delete it.wallId;it.unhosted=true;delete it.wallIndex;}
    }});
    return items;
  }
  const polygonArea=pts=>Math.abs(area(pts));
  function segmentIntersection(a,b,c,d){
    const orient=(p,q,r)=>cross(p,q,r);
    const on=(p,q,r)=>Math.abs(orient(p,q,r))<=EPS&&q.x>=Math.min(p.x,r.x)-EPS&&q.x<=Math.max(p.x,r.x)+EPS&&q.y>=Math.min(p.y,r.y)-EPS&&q.y<=Math.max(p.y,r.y)+EPS;
    const o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b);
    return (o1>EPS&&o2< -EPS||o1< -EPS&&o2>EPS)&&(o3>EPS&&o4< -EPS||o3< -EPS&&o4>EPS)||on(a,c,b)||on(a,d,b)||on(c,a,d)||on(c,b,d);
  }
  function validatePolygon(points){
    if(!Array.isArray(points)||points.length<3)return 'POLYGON_TOO_FEW_POINTS';
    if(points.some(p=>!Number.isFinite(Number(p?.x))||!Number.isFinite(Number(p?.y))))return 'POLYGON_NON_FINITE_COORDINATE';
    for(let i=0;i<points.length;i++)if(Math.hypot(points[i].x-points[(i+1)%points.length].x,points[i].y-points[(i+1)%points.length].y)<=EPS)return 'POLYGON_DUPLICATE_ADJACENT_POINT';
    for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
      if(j===i||j===(i+1)%points.length||i===(j+1)%points.length)continue;
      if(segmentIntersection(points[i],points[(i+1)%points.length],points[j],points[(j+1)%points.length]))return 'POLYGON_SELF_INTERSECTION';
    }
    if(polygonArea(points)<=EPS)return 'POLYGON_ZERO_AREA';
    return null;
  }
  const pointInPolygon=(p,pts)=>{let inside=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const a=pts[i],b=pts[j];if(((a.y>p.y)!==(b.y>p.y))&&(p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x))inside=!inside;}return inside;};
  const rectPoints=(x,y,w,d)=>[{x:x-w/2,y:y-d/2},{x:x+w/2,y:y-d/2},{x:x+w/2,y:y+d/2},{x:x-w/2,y:y+d/2}];
  function openingBounds(items,walls,scale=1,wallHeight=3){
    const issues=[],byWall=new Map();
    const openings=items.filter(i=>i.type==='door'||i.type==='window').map(o=>{
      const wall=walls.find(w=>w.id===o.wallId),length=wall?Math.hypot(wall.x2-wall.x,wall.y2-wall.y):0;
      const width=Number(o.width)|| (o.type==='door'?.9:1.2),widthGrid=width/scale,t=Number(o.t)||0,center=t*length,from=center-widthGrid/2,to=center+widthGrid/2,height=Number(o.height)||(o.type==='door'?2.1:1.1),sill=Number(o.sill)||(o.type==='window'?.9:0);
      const record={id:o.id,type:o.type,wallId:o.wallId||null,t,width,height,sill,hosted:!!wall,valid:!!wall&&width>0&&from>=-EPS&&to<=length+EPS&&sill>=0&&height>0&&sill+height<=wallHeight+EPS,from:Math.max(0,from),to:Math.min(length,to)};
      if(!wall)issues.push({code:'OPENING_UNHOSTED',elementId:o.id,message:'Opening is not attached to a wall.'});
      else if(width<=0||from< -EPS||to>length+EPS)issues.push({code:'OPENING_OUT_OF_BOUNDS',elementId:o.id,wallId:wall.id,message:'Opening is wider than its host wall or extends beyond a wall end.'});
      else if(sill<0||height<=0||sill+height>wallHeight+EPS)issues.push({code:'OPENING_HEIGHT_INVALID',elementId:o.id,wallId:wall.id,message:'Opening sill and height must fit within the configured wall height.'});
      const list=byWall.get(wall?.id)||[];list.push(record);byWall.set(wall?.id,list);return record;
    });
    for(const [wallId,list] of byWall){list.sort((a,b)=>a.from-b.from);for(let i=1;i<list.length;i++)if(list[i].from<list[i-1].to-EPS){list[i].valid=false;list[i-1].valid=false;issues.push({code:'OPENING_OVERLAP',wallId,elements:[list[i-1].id,list[i].id],message:'Openings overlap on the same wall.'});}}
    return {openings,issues};
  }
  function convexHull(points){const pts=[...new Map(points.map(p=>[key(p),p])).values()].sort((a,b)=>a.x-b.x||a.y-b.y);if(pts.length<=2)return pts;const half=[];for(const p of pts){while(half.length>=2&&cross(half[half.length-2],half[half.length-1],p)<=EPS)half.pop();half.push(p);}const lower=half.slice();half.length=0;for(let i=pts.length-1;i>=0;i--){const p=pts[i];while(half.length>=2&&cross(half[half.length-2],half[half.length-1],p)<=EPS)half.pop();half.push(p);}half.pop();lower.pop();return lower.concat(half);}
  function miterPatch(node,graphNodes,thickness){const half=thickness/2,neighbors=node.edges.map(id=>graphNodes.find(n=>n.key===id)).filter(Boolean),dirs=neighbors.map(n=>{const dx=n.x-node.x,dy=n.y-node.y,len=Math.hypot(dx,dy)||1;return {x:dx/len,y:dy/len};}),points=[];
    const intersect=(p,d,q,e)=>{const den=d.x*e.y-d.y*e.x;if(Math.abs(den)<EPS)return null;const t=((q.x-p.x)*e.y-(q.y-p.y)*e.x)/den;return {x:p.x+t*d.x,y:p.y+t*d.y};};
    for(let i=0;i<dirs.length;i++)for(let j=i+1;j<dirs.length;j++)for(const a of [-1,1])for(const b of [-1,1]){const d=dirs[i],e=dirs[j],n1={x:-d.y*a,y:d.x*a},n2={x:-e.y*b,y:e.x*b},p={x:node.x+n1.x*half,y:node.y+n1.y*half},q={x:node.x+n2.x*half,y:node.y+n2.y*half},hit=intersect(p,d,q,e);if(hit&&Math.hypot(hit.x-node.x,hit.y-node.y)<=half*4)points.push(hit);}
    dirs.forEach(d=>{points.push({x:node.x-d.y*half,y:node.y+d.x*half},{x:node.x+d.y*half,y:node.y-d.x*half});});
    return convexHull(points);
  }
  const CLIPPER_SCALE=100000;
  function clipperAvailable(){return !!(window.ClipperLib?.Clipper&&window.ClipperLib?.ClipperOffset);}
  function toClipperPath(points){return points.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)).map(p=>({X:Math.round(p.x*CLIPPER_SCALE),Y:Math.round(p.y*CLIPPER_SCALE)}));}
  function fromClipperPath(path){return path.map(p=>({x:p.X/CLIPPER_SCALE,y:p.Y/CLIPPER_SCALE}));}
  function clipperArea(paths){const C=window.ClipperLib;if(!C||!paths?.length)return 0;return Math.abs(paths.reduce((sum,path)=>sum+C.Clipper.Area(path),0))/(CLIPPER_SCALE*CLIPPER_SCALE);}
  function clipperBoolean(subjectPaths,clipPaths=[],operation='union'){
    const C=window.ClipperLib;if(!C?.Clipper)return null;const engine=new C.Clipper(),solution=new C.Paths();
    if(subjectPaths?.length)engine.AddPaths(subjectPaths,C.PolyType.ptSubject,true);
    if(clipPaths?.length)engine.AddPaths(clipPaths,C.PolyType.ptClip,true);
    const kind=operation==='difference'?C.ClipType.ctDifference:operation==='intersection'?C.ClipType.ctIntersection:C.ClipType.ctUnion;
    const ok=engine.Execute(kind,solution,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);
    return ok?solution:[];
  }
  function polygonRegionArea(polygons,scale=1){const paths=polygons.map(toClipperPath).filter(p=>p.length>=3),merged=clipperBoolean(paths,[],'union');return merged?clipperArea(merged)*scale*scale:null;}
  function wallGeometry(walls,thickness,graphNodes=[]){
    const half=thickness/2,nodes=new Map();
    walls.forEach(w=>{for(const p of [{x:w.x,y:w.y},{x:w.x2,y:w.y2}]){const k=key(p),n=nodes.get(k)||{x:p.x,y:p.y,degree:0,incident:[]};n.degree++;n.incident.push(w.id);nodes.set(k,n);}});
    const segments=walls.map(w=>{const dx=w.x2-w.x,dy=w.y2-w.y,len=Math.hypot(dx,dy),nx=-dy/len*half,ny=dx/len*half;
      const polygon=[{x:w.x+nx,y:w.y+ny},{x:w.x2+nx,y:w.y2+ny},{x:w.x2-nx,y:w.y2-ny},{x:w.x-nx,y:w.y-ny}];
      return {wallId:w.id,length:len,centerline:{start:{x:w.x,y:w.y},end:{x:w.x2,y:w.y2}},polygon};
    });
    const joins=graphNodes.filter(n=>n.edges.length>1).map(n=>({nodeId:n.key,kind:n.edges.length===2?'mitered-corner-or-through':'mitered-junction',degree:n.edges.length,polygon:miterPatch(n,graphNodes,thickness)})).filter(j=>j.polygon.length>=3);
    let unionPaths=null;
    if(clipperAvailable()){
      const offsetter=new window.ClipperLib.ClipperOffset(2,0.25),raw=[];
      walls.forEach(w=>{const path=toClipperPath([{x:w.x,y:w.y},{x:w.x2,y:w.y2}]);if(path.length!==2)return;const one=new window.ClipperLib.ClipperOffset(2,0.25),out=new window.ClipperLib.Paths();one.AddPath(path,window.ClipperLib.JoinType.jtMiter,window.ClipperLib.EndType.etOpenButt);one.Execute(out,half*CLIPPER_SCALE);raw.push(...out);});
      unionPaths=clipperBoolean(raw,[],'union')||[];
    }
    return {thickness,segments,joins,nodes:[...nodes.entries()].map(([id,n])=>({id,x:n.x,y:n.y,degree:n.degree})),unionPaths:unionPaths?.map(fromClipperPath)||null,engine:unionPaths?'clipper-lib-6.4.2':'fallback-conceptual'};

  }
  function normalizeWallNetwork(walls,tolerance=0.02){
    const endpoints=[];walls.forEach((w,index)=>{endpoints.push({wall:w,index,end:0,p:{x:Number(w.x),y:Number(w.y)}},{wall:w,index,end:1,p:{x:Number(w.x2),y:Number(w.y2)}});});
    const ordered=[...endpoints].sort((a,b)=>a.p.x-b.p.x||a.p.y-b.p.y||a.index-b.index||a.end-b.end);
    for(const endpoint of ordered){let nearest=null,nearestDistance=tolerance+EPS;for(const candidate of ordered){if(candidate===endpoint||candidate.index===endpoint.index)continue;const d=Math.hypot(endpoint.p.x-candidate.p.x,endpoint.p.y-candidate.p.y);if(d<nearestDistance){nearest=candidate;nearestDistance=d;}}if(nearest){endpoint.p.x=nearest.p.x;endpoint.p.y=nearest.p.y;}}
    // Snap a dangling endpoint onto a nearby segment interior (T-junction), never to a segment endpoint.
    for(const endpoint of endpoints){for(const wall of walls){if(wall===endpoint.wall)continue;const ax=Number(wall.x),ay=Number(wall.y),dx=Number(wall.x2)-ax,dy=Number(wall.y2)-ay,len2=dx*dx+dy*dy;if(len2<=EPS)continue;const t=((endpoint.p.x-ax)*dx+(endpoint.p.y-ay)*dy)/len2;if(t<=EPS||t>=1-EPS)continue;const px=ax+t*dx,py=ay+t*dy;if(Math.hypot(endpoint.p.x-px,endpoint.p.y-py)<=tolerance){endpoint.p.x=px;endpoint.p.y=py;}}}
    endpoints.forEach(e=>{if(e.end===0){e.wall.x=e.p.x;e.wall.y=e.p.y;}else{e.wall.x2=e.p.x;e.wall.y2=e.p.y;}});
    return {tolerance,endpointCount:endpoints.length};
  }
  function buildModel(items,gridMetres=1,thicknessMm=150,wallHeightMetres=3){
    sync(items);
    const walls=items.filter(i=>i.type==='wall'&&Math.hypot(i.x2-i.x,i.y2-i.y)>EPS);
    const normalization=normalizeWallNetwork(walls,0.02);
    // Re-anchor openings after endpoint normalization so their stable wallId/t coordinates
    // remain authoritative and their rendered x/y positions follow the normalized host.
    sync(items);
    const split=walls.map(w=>({wall:w,points:[{x:w.x,y:w.y,t:0},{x:w.x2,y:w.y2,t:1}]}));
    for(let i=0;i<split.length;i++)for(let j=i+1;j<split.length;j++){
      const a=split[i],b=split[j],p={x:a.wall.x,y:a.wall.y},r={x:a.wall.x2-a.wall.x,y:a.wall.y2-a.wall.y},q={x:b.wall.x,y:b.wall.y},v={x:b.wall.x2-b.wall.x,y:b.wall.y2-b.wall.y};
      const den=r.x*v.y-r.y*v.x,qmp={x:q.x-p.x,y:q.y-p.y};
      if(Math.abs(den)<EPS){
        if(Math.abs(qmp.x*r.y-qmp.y*r.x)<=EPS){const rr=r.x*r.x+r.y*r.y,vv=v.x*v.x+v.y*v.y;if(rr>EPS&&vv>EPS){for(const pt of [{x:b.wall.x,y:b.wall.y},{x:b.wall.x2,y:b.wall.y2}]){const t=((pt.x-p.x)*r.x+(pt.y-p.y)*r.y)/rr;if(t>EPS&&t<1-EPS)a.points.push({...pt,t});}for(const pt of [{x:a.wall.x,y:a.wall.y},{x:a.wall.x2,y:a.wall.y2}]){const u=((pt.x-q.x)*v.x+(pt.y-q.y)*v.y)/vv;if(u>EPS&&u<1-EPS)b.points.push({...pt,t:u});}}}
        continue;
      }
      const t=(qmp.x*v.y-qmp.y*v.x)/den,u=(qmp.x*r.y-qmp.y*r.x)/den;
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
    const scale=Number(gridMetres)||1,topology=openingBounds(items,walls,scale,Number(wallHeightMetres)||3),thickness=(Number(thicknessMm)||150)/1000/(Number(gridMetres)||1);
    const geometry=wallGeometry(walls,thickness,[...nodes.values()]);
    const polygonIssues=[];
    const explicitRooms=items.filter(i=>i.type==='roomArea'||i.type==='roomPolygon').map(i=>{const pts=i.type==='roomPolygon'?(Array.isArray(i.points)?i.points:[]):rectPoints((Number(i.x)+Number(i.x2))/2,(Number(i.y)+Number(i.y2))/2,Math.abs(Number(i.x2)-Number(i.x)),Math.abs(Number(i.y2)-Number(i.y)));const invalid=validatePolygon(pts),a=polygonArea(pts);if(invalid){polygonIssues.push({code:invalid,elementId:i.id||null,message:'Room boundary is invalid; close the polygon without crossing or repeating vertices.'});return null;}return {id:i.id||'room-'+key(pts[0]),points:pts,areaGridSq:a,centroid:pts.reduce((o,p)=>({x:o.x+p.x/Math.max(1,pts.length),y:o.y+p.y/Math.max(1,pts.length)}),{x:0,y:0}),source:'explicit-boundary'};}).filter(Boolean);
    const roomFaces=[...faces,...explicitRooms];
    const facePaths=roomFaces.map(r=>toClipperPath(r.points)),floorUnion=clipperAvailable()?clipperBoolean(facePaths,[],'union'):null;
    const gross=floorUnion?clipperArea(floorUnion)*scale*scale:roomFaces.reduce((sum,r)=>sum+r.areaGridSq,0)*scale*scale;
    const shaftItems=items.filter(i=>['shaft','stairwell','void'].includes(i.type));
    const shaftRecords=shaftItems.map(i=>{const pts=Array.isArray(i.points)?i.points:rectPoints((Number(i.x)+Number(i.x2))/2,(Number(i.y)+Number(i.y2))/2,Math.abs(Number(i.x2)-Number(i.x)),Math.abs(Number(i.y2)-Number(i.y))),invalid=validatePolygon(pts);if(invalid)polygonIssues.push({code:'VOID_'+invalid,elementId:i.id||null,message:'Void boundary is invalid; it must be a closed, non-crossing polygon with distinct vertices.'});return {id:i.id||null,type:i.type,points:pts,areaSqm:polygonArea(pts)*scale*scale,valid:!invalid};}).filter(d=>d.valid);
    const deductions=[],voidIssues=[];
    for(const d of shaftRecords.filter(x=>x.areaSqm>0)){
      if(floorUnion){
        const path=toClipperPath(d.points),outside=clipperBoolean([path],floorUnion,'difference'),inside=clipperBoolean([path],floorUnion,'intersection');
        const outsideArea=clipperArea(outside)*scale*scale,insideArea=clipperArea(inside)*scale*scale;
        if(outsideArea<=Math.max(1e-5,d.areaSqm*1e-7)&&Math.abs(insideArea-d.areaSqm)<=Math.max(1e-5,d.areaSqm*1e-7))deductions.push({...d,path});
        else voidIssues.push({code:'VOID_OUTSIDE_ROOM',elementId:d.id,message:'The complete shaft or stairwell footprint must be inside the enclosed floor region; partial footprints are not deducted.'});
      }else if(roomFaces.some(r=>d.points.every(p=>pointInPolygon(p,r.points))))deductions.push(d);
      else voidIssues.push({code:'VOID_OUTSIDE_ROOM',elementId:d.id,message:'Shaft or stairwell void is outside detected enclosed room geometry.'});
    }
    const validVoidUnion=floorUnion?clipperBoolean(deductions.map(d=>d.path),[],'union'):null;
    const remainingRegion=floorUnion?clipperBoolean(floorUnion,validVoidUnion||[],'difference'):null;
    const netGross=remainingRegion?clipperArea(remainingRegion)*scale*scale:Math.max(0,gross-deductions.reduce((sum,d)=>sum+d.areaSqm,0));
    const voidArea=Math.max(0,gross-netGross);
    const roomPerimeters=floorUnion?floorUnion.reduce((sum,path)=>sum+path.reduce((v,p,i)=>{const q=path[(i+1)%path.length];return v+Math.hypot(p.X-q.X,p.Y-q.Y)/CLIPPER_SCALE;},0),0)*scale:roomFaces.reduce((sum,r)=>sum+r.points.reduce((v,p,i)=>v+Math.hypot(p.x-r.points[(i+1)%r.points.length].x,p.y-r.points[(i+1)%r.points.length].y),0),0)*scale;
    const internalAllowance=Math.min(netGross,roomPerimeters*(Number(thicknessMm)||150)/1000*.5);
    const net=Math.max(0,netGross-internalAllowance);
    const issues=[...topology.issues,...polygonIssues,...voidIssues];
    return {schemaVersion:2,normalization,wallNodes:[...nodes.values()].map(({key,x,y})=>({id:key,x,y})),wallSegments:edges.map(e=>({wallId:e.wallId,startNodeId:e.a,endNodeId:e.b})),wallGeometry:geometry,rooms:roomFaces.map(r=>({...r,areaSqm:r.areaGridSq*scale*scale})),openings:topology.openings,voids:deductions.map(({path,...d})=>d),metrics:{grossFloorAreaSqm:gross,voidAreaSqm:voidArea,areaAfterVoidsSqm:netGross,estimatedInternalWallAllowanceSqm:internalAllowance,netFloorAreaSqm:net,connectedWallCount:walls.length,splitWallSegmentCount:edges.length,enclosedRoomCount:roomFaces.length,openingIssueCount:topology.issues.length,geometryEngine:geometry.engine},issues,limitations:[clipperAvailable()?'Wall thickness is offset with Clipper and wall footprints are boolean-unioned; this is still a 2D concept model, not a certified CAD/BIM deliverable.':'Clipper geometry engine is unavailable; displayed wall geometry and area fall back to conceptual calculations.','Opening widths are validated and reported; out-of-bounds or overlapping openings remain visible as issues and should be corrected.','Shaft and stairwell deductions use declared footprints; overlapping voids are unioned before deduction.','Internal wall allowance is an approximate perimeter-based allowance, not a certified net-area calculation.']};
  }
  function buildProject(floors,gridMetres=1,thicknessMm=150,wallHeightMetres=3){const source=floors||{},prepared={};for(const [name,list] of Object.entries(source)){prepared[name]=Array.isArray(list)?list.map(i=>({...i})):[];}for(const [from,list] of Object.entries(source)){for(const st of (Array.isArray(list)?list:[]).filter(i=>i.type==='stairs'&&i.targetFloor)){const target=st.targetFloor;if(!prepared[target])prepared[target]=[];const w=Number(st.width)||1,d=Number(st.run)||4.2;prepared[target].push({id:'stair-void-'+(st.id||from+'-'+st.x+'-'+st.y),type:'stairwell',x:st.x,y:st.y,x2:Number(st.x)+w,y2:Number(st.y)+d,sourceFloor:from});}}const byFloor={};for(const [name,items] of Object.entries(prepared))byFloor[name]=buildModel(items,gridMetres,thicknessMm,wallHeightMetres);return {schemaVersion:2,levels:byFloor,metrics:Object.entries(byFloor).reduce((a,[name,m])=>{a[name]=m.metrics;return a;},{})};}
  window.BoatswainArchitecture={sync,buildModel,buildProject,normalizeWallNetwork,polygonArea:pts=>Math.abs(area(pts))};
  window.dispatchEvent(new Event('boatswain:architecture-ready'));
})();