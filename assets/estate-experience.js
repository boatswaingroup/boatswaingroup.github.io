import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { VRButton } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/webxr/VRButton.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js';

const mount = document.querySelector('#estate3dCanvas');
if (mount) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#dce9df');
  scene.fog = new THREE.Fog('#dce9df', 34, 92);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 180);
  camera.position.set(17, 19, 25);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  const compactDevice = matchMedia('(max-width: 700px), (pointer: coarse)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, compactDevice ? 1.25 : 2));
  renderer.shadowMap.enabled = !compactDevice;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.xr.enabled = true;
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.style.userSelect = 'none';
  mount.append(renderer.domElement);

  // A Blender-authored GLB can be loaded as a real scene asset at runtime.
  // The procedural world remains the interactive fallback until an approved
  // GLB is generated and shipped with the public site bundle.
  const assetControl=document.createElement('div');
  assetControl.style.cssText='position:absolute;z-index:5;top:12px;right:12px;display:flex;gap:8px;align-items:center;max-width:calc(100% - 24px);';
  const assetStatus=document.createElement('span');
  assetStatus.textContent='3D asset: checking…';
  assetStatus.style.cssText='background:#102a24e8;color:#fff;padding:7px 10px;border-radius:8px;font:12px/1.3 system-ui;max-width:190px;';
  const assetButton=document.createElement('button');
  assetButton.type='button';
  assetButton.textContent='Load detailed 3D model';
  assetButton.disabled=true;
  assetButton.style.cssText='border:1px solid #d5a84b;background:#174b3b;color:#fff;padding:8px 11px;border-radius:8px;font:600 12px system-ui;cursor:pointer;';
  assetControl.append(assetStatus,assetButton);
  mount.style.position='relative';
  mount.append(assetControl);
  let authoredEnvironment=null;
  let authoredEnvironmentActive=false;
  let previousLayerVisibility=null;
  const authoredLoader=new GLTFLoader();
  authoredLoader.load('./assets/3d/boatswain-estate.glb',gltf=>{
    authoredEnvironment=gltf.scene;
    authoredEnvironment.name='Boatswain authored Blender environment';
    authoredEnvironment.traverse(object=>{
      if(object.isMesh){object.castShadow=true;object.receiveShadow=true;}
    });
    authoredEnvironment.visible=false;
    scene.add(authoredEnvironment);
    assetStatus.textContent='Detailed Blender environment ready';
    assetButton.disabled=false;
    assetButton.textContent='Show detailed 3D model';
    assetButton.addEventListener('click',()=>{
      authoredEnvironmentActive=!authoredEnvironmentActive;
      authoredEnvironment.visible=authoredEnvironmentActive;
      if(authoredEnvironmentActive){
        previousLayerVisibility=new Map(scene.children.filter(object=>object!==authoredEnvironment&&!(object.isLight||object.isCamera)).map(object=>[object,object.visible]));
        previousLayerVisibility.forEach((visible,object)=>{object.visible=false;});
        assetStatus.textContent='Viewing authored 3D environment';
        assetButton.textContent='Return to interactive world';
        if(detail)detail.textContent='Blender-authored GLB environment preview. Return to the interactive world to select plots, walk as a visitor and interact with farm animals.';
      }else{
        previousLayerVisibility?.forEach((visible,object)=>{object.visible=visible;});
        previousLayerVisibility=null;
        assetStatus.textContent='Interactive 3D world active';
        assetButton.textContent='Show detailed 3D model';
        if(detail)detail.textContent='Interactive estate and farm world restored.';
      }
    });
  },event=>{
    if(event.total>0)assetStatus.textContent='Loading detailed 3D model '+Math.round(event.loaded/event.total*100)+'%';
  },error=>{
    assetStatus.textContent='Procedural 3D world active · GLB not installed';
    assetButton.hidden=true;
    console.info('[Boatswain 3D] Optional Blender GLB not present; using interactive procedural scene.',error);
  });
  scene.add(new THREE.HemisphereLight('#f5fff7', '#71836d', 2.1));
  const sun = new THREE.DirectionalLight('#fff2d3', 2.5);
  sun.position.set(-12, 24, 15); sun.castShadow = true; scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(64, 54), new THREE.MeshStandardMaterial({color:'#a9c69b', roughness:1}));
  ground.rotation.x = -Math.PI/2; ground.position.y = -0.08; ground.receiveShadow = true; scene.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 48), new THREE.MeshStandardMaterial({color:'#c5b99c'}));
  road.rotation.x=-Math.PI/2; road.position.set(0,0.01,0); scene.add(road);
  const plots = [];
  const plotGroup = new THREE.Group(); scene.add(plotGroup);
  const colors = {available:'#e8d9a5', selected:'#e0a83f', reserved:'#d98e76', allocated:'#87a9a0'};
  const plotMaterial = new THREE.MeshStandardMaterial({color:colors.available, roughness:.85});
  for(let row=0;row<5;row++) for(let col=0;col<6;col++) {
    if(col===2 && row!==2) continue;
    const x=(col-2.5)*4.2, z=(row-2)*4.0;
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(3.75,.22,3.55),plotMaterial.clone());
    mesh.position.set(x,.08,z); mesh.castShadow=true;mesh.receiveShadow=true;
    mesh.userData={code:`P-${String(row+1).padStart(2,'0')}-${String(col+1).padStart(2,'0')}`, status:(row===0&&col===0)?'reserved':'available'};
    if(mesh.userData.status==='reserved')mesh.material.color.set(colors.reserved);
    plotGroup.add(mesh);plots.push(mesh);
    const border=new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry),new THREE.LineBasicMaterial({color:'#647d63'}));
    border.position.copy(mesh.position);plotGroup.add(border);
  }
  const buildingMat=new THREE.MeshStandardMaterial({color:'#eee9d9'});
  function building(x,z,w=3.2,d=2.6,h=1.8){
    const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),buildingMat);b.position.set(x,h/2,z);b.castShadow=true;scene.add(b);
    const roof=new THREE.Mesh(new THREE.ConeGeometry(Math.max(w,d)*.72,.9,4),new THREE.MeshStandardMaterial({color:'#805746'}));roof.position.set(x,h+.4,z);roof.rotation.y=Math.PI/4;scene.add(roof);
  }
  building(-13,-12,5,4,2.4);building(13,-12,4,3.5,2);building(13,12,3.5,3,1.8);
  const treeMat=new THREE.MeshStandardMaterial({color:'#39734d'});
  for(let i=0;i<28;i++){
    const x=(i%7-3)*7.4-2,z=(Math.floor(i/7)-1.5)*13;
    if(Math.abs(x)<5)continue;
    const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.13,.2,1.3,7),new THREE.MeshStandardMaterial({color:'#75553c'}));trunk.position.set(x,.65,z);scene.add(trunk);
    const crown=new THREE.Mesh(new THREE.SphereGeometry(1.05,9,7),treeMat);crown.position.set(x,1.85,z);crown.scale.y=1.2;scene.add(crown);
  }
  // Farm zone: crop rows, a pond, and simple low-poly livestock markers.
  const farm=new THREE.Group();farm.position.set(-22,0,0);scene.add(farm);
  for(let r=0;r<7;r++)for(let c=0;c<5;c++){
    const crop=new THREE.Mesh(new THREE.ConeGeometry(.22,.95,5),new THREE.MeshStandardMaterial({color:r%2?'#5d8b48':'#779c4f'}));
    crop.position.set(c*.85,.48,r*1.35-4);crop.rotation.z=(c%2)*.12;farm.add(crop);
  }
  const pond=new THREE.Mesh(new THREE.CircleGeometry(2.2,32),new THREE.MeshStandardMaterial({color:'#6daeb5',roughness:.25,metalness:.12}));
  pond.rotation.x=-Math.PI/2;pond.position.set(6,.02,6);farm.add(pond);
  const animalMat=new THREE.MeshStandardMaterial({color:'#f0e8d8'});
  for(let i=0;i<4;i++){
    const body=new THREE.Mesh(new THREE.BoxGeometry(.9,.55,.48),animalMat);body.position.set(7+i*1.25,.5,-5);farm.add(body);
    const head=new THREE.Mesh(new THREE.SphereGeometry(.24,8,6),animalMat);head.position.set(7.48+i*1.25,.72,-5);farm.add(head);
  }
  // Proposed starting farm stock from the project brief: 20 chickens and 3 horses.
  const chickenMat=new THREE.MeshStandardMaterial({color:'#fff7df'});
  for(let i=0;i<20;i++){
    const x=(i%5)*.58+0.2,z=Math.floor(i/5)*.62+1.0;
    const body=new THREE.Mesh(new THREE.SphereGeometry(.19,7,6),chickenMat);body.scale.set(1.15,.8,1);body.position.set(x,.24,z);farm.add(body);
    const beak=new THREE.Mesh(new THREE.ConeGeometry(.055,.16,5),new THREE.MeshStandardMaterial({color:'#d88a37'}));beak.rotation.z=-Math.PI/2;beak.position.set(x+.19,.28,z);farm.add(beak);
  }
  const horseMat=new THREE.MeshStandardMaterial({color:'#8b5b3c'});
  for(let i=0;i<3;i++){
    const x=10.2+(i%2)*1.3,z=1.3+Math.floor(i/2)*1.25;
    const body=new THREE.Mesh(new THREE.BoxGeometry(1.05,.78,.48),horseMat);body.position.set(x,.65,z);farm.add(body);
    const head=new THREE.Mesh(new THREE.BoxGeometry(.3,.62,.32),horseMat);head.position.set(x+.48,.92,z-.04);farm.add(head);
    for(const legX of [-.32,.32])for(const legZ of [-.14,.14]){
      const leg=new THREE.Mesh(new THREE.CylinderGeometry(.055,.07,.62,6),horseMat);leg.position.set(x+legX,.31,z+legZ);farm.add(leg);
    }
  }
  // 100 fish markers in the pond are illustrative stock markers, not a live count.
  const fishMat=new THREE.MeshStandardMaterial({color:'#e7a45b',roughness:.45});
  for(let i=0;i<100;i++){
    const angle=(i%10)/10*Math.PI*2 + Math.floor(i/10)*.11;
    const radius=.35+(Math.floor(i/10)%5)*.31;
    const fish=new THREE.Mesh(new THREE.SphereGeometry(.12,6,5),fishMat);
    fish.scale.set(1.7,.55,.8);fish.position.set(6+Math.cos(angle)*radius,.12,6+Math.sin(angle)*radius);farm.add(fish);
  }

  const raycaster=new THREE.Raycaster(), pointer=new THREE.Vector2();
  let selected=null, stage=0, dragging=false, dragMoved=false, lastX=0, lastY=0, orbit=0, tilt=.62, distance=34;
  const detail=document.querySelector('#estatePlotSelection');
  function choose(mesh){
    if(selected)selected.material.color.set(selected.userData.status==='reserved'?colors.reserved:colors.available);
    selected=mesh;selected.material.color.set(colors.selected);
    if(detail)detail.textContent=`${mesh.userData.code} · ${mesh.userData.status==='reserved'?'Reserved in this demonstration':'Available in this demonstration'} · Select a verified plot in the inventory below to make a real reservation.`;
  }
  renderer.domElement.addEventListener('pointerdown',e=>{dragging=true;dragMoved=false;lastX=e.clientX;lastY=e.clientY;renderer.domElement.setPointerCapture?.(e.pointerId);});
  const endDrag=()=>{dragging=false;};
  renderer.domElement.addEventListener('pointerup',endDrag);
  renderer.domElement.addEventListener('pointercancel',endDrag);
  window.addEventListener('pointerup',endDrag);
  renderer.domElement.addEventListener('wheel',e=>{e.preventDefault();distance=Math.max(18,Math.min(62,distance+e.deltaY*.025));},{passive:false});
  window.addEventListener('pointermove',e=>{
    if(!dragging||renderer.xr.isPresenting)return;
    const dx=e.clientX-lastX,dy=e.clientY-lastY;lastX=e.clientX;lastY=e.clientY;
    if(Math.abs(dx)+Math.abs(dy)>5)dragMoved=true;
    if(e.buttons===1||e.pointerType==='touch'){orbit-=dx*.006;tilt=Math.max(.2,Math.min(1.2,tilt+dy*.004));}
  });
  renderer.domElement.addEventListener('click',e=>{
    if(dragMoved){dragMoved=false;return;}
    const rect=renderer.domElement.getBoundingClientRect();pointer.x=((e.clientX-rect.left)/rect.width)*2-1;pointer.y=-((e.clientY-rect.top)/rect.height)*2+1;
    raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObjects(plots)[0];if(hit)choose(hit.object);
  });
  const stageNames=['Natural site','Roads & infrastructure','Estate plots','Homes & community'];
  function setStage(value){
    stage=Number(value);document.querySelector('#estateStageLabel').textContent=stageNames[stage];
    plotGroup.visible=stage>=2;
    road.visible=stage>=1;
    scene.children.forEach(obj=>{if(obj.geometry?.type==='BoxGeometry'&&obj!==road)obj.visible=stage>=3||!plots.includes(obj)});
  }
  document.querySelector('#estateStage')?.addEventListener('input',e=>setStage(e.target.value));
  document.querySelector('#estateViewReset')?.addEventListener('click',()=>{orbit=0;tilt=.62;distance=34;setStage(2)});
  document.querySelector('#estateViewPlots')?.addEventListener('click',()=>{setStage(2);document.querySelector('#estateStage').value='2'});
  const vrHost=document.querySelector('#estateVrButton');
  if(navigator.xr&&vrHost){
    try{vrHost.append(VRButton.createButton(renderer));}
    catch{vrHost.textContent='VR unavailable in this browser';}
  }else if(vrHost){vrHost.textContent='VR requires a compatible headset and WebXR browser';vrHost.setAttribute('aria-disabled','true');}
  function resize(){const w=mount.clientWidth||800,h=mount.clientHeight||470;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  new ResizeObserver(resize).observe(mount);resize();
  renderer.setAnimationLoop(()=>{
    const target=new THREE.Vector3(0,0,0);
    if(!renderer.xr.isPresenting){
      camera.position.set(Math.sin(orbit)*Math.cos(tilt)*distance,Math.sin(tilt)*distance,Math.cos(orbit)*Math.cos(tilt)*distance);
      camera.lookAt(target);
    }
    renderer.render(scene,camera);
  });
  setStage(2);
}
