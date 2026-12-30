const mount = document.querySelector('#estate3dCanvas');
const apiBase = document.querySelector('meta[name="boatswain-api-url"]')?.content.trim().replace(/\/$/, '') || '';
// Load the 3D engine itself only after explicit entry into Game World. The
// public landing page does not download Three.js, WebXR helpers or Blender GLBs.
if (mount && new URLSearchParams(window.location.search).get('mode') === 'game') {
  const THREE = await import('../vendor/three/three.module.min.js');
  const { VRButton } = await import('../vendor/three/examples/jsm/webxr/VRButton.js');
  const { GLTFLoader } = await import('../vendor/three/examples/jsm/loaders/GLTFLoader.js');
  try {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#dce9df');
  scene.fog = new THREE.Fog('#dce9df', 900, 2600);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 3200);
  camera.position.set(17, 19, 25);
  const compactDevice = matchMedia('(max-width: 700px), (pointer: coarse)').matches;
  const isCompactPhonePortrait = () => matchMedia('(pointer: coarse)').matches &&
    Math.min(window.innerWidth,window.innerHeight)<=600 && window.innerHeight>window.innerWidth;
  const renderer = new THREE.WebGLRenderer({ antialias: !compactDevice, alpha: false, powerPreference: compactDevice ? 'low-power' : 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, compactDevice ? 1.0 : 2));
  renderer.shadowMap.enabled = !compactDevice;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (!compactDevice) {
    renderer.shadowMap.autoUpdate = true;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.xr.enabled = true;
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.style.userSelect = 'none';
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('role','img');
  renderer.domElement.setAttribute('aria-label','Interactive 3D estate and farm model. Drag to orbit, pinch or scroll to zoom, right-drag to pan, and use arrow keys when the model is focused.');
  mount.append(renderer.domElement);

  // Blender-authored GLB is the primary environment. Procedural meshes remain
  // a deliberate fallback only when the authored asset cannot be loaded.
  const assetStatus=document.createElement('span');
  assetStatus.textContent='Loading Blender-authored estate…';
  assetStatus.style.cssText='position:absolute;z-index:5;top:58px;left:12px;background:#102a24e8;color:#fff;padding:7px 10px;border-radius:8px;font:12px/1.3 system-ui;max-width:220px;';
  mount.style.position='relative';
  mount.append(assetStatus);
  const authoredLoader=new GLTFLoader();
  let authoredEnvironment=null;
  let authoredEnvironmentActive=false;
  let nearbyWorldAnchor=null;
  let worldInteractionPrompt=null;
  let authoredWorldLoadStarted=false;
  const startAuthoredWorldLoad=()=>{
    if(authoredWorldLoadStarted)return;
    if(window.__BOATSWAIN_TEST_DISABLE_GLTF){assetStatus.textContent='Selenium procedural preview · authored GLB skipped by test harness';window.__boatswainAuthoredWorld={loaded:false,testStub:true};return;}
    if(isCompactPhonePortrait()){assetStatus.textContent='Rotate to landscape to load the full 3D estate.';return;}
    authoredWorldLoadStarted=true;
    authoredLoader.load('./assets/3d/boatswain-estate.glb',gltf=>{
    authoredEnvironment=gltf.scene;
    authoredEnvironment.name='Boatswain Blender-authored estate master';
    // Remove hidden procedural animal meshes from raycast targets before adding
    // Blender-authored meshes; invisible fallback meshes can still be raycast.
    for(let i=animalTargets.length-1;i>=0;i--){
      let ancestor=animalTargets[i];
      while(ancestor && ancestor!==farm) ancestor=ancestor.parent;
      if(ancestor===farm) animalTargets.splice(i,1);
    }
    authoredEnvironment.traverse(object=>{
      if(object.isMesh){
        object.castShadow=!compactDevice;object.receiveShadow=!compactDevice;
        if(object.userData?.animalId && typeof animalTargets!=='undefined'){object.userData.visualOnly=true;object.userData.operationalAssetId=null;animalTargets.push(object);}
      }
      if(object.userData?.animalId && !object.isMesh && object.children?.length){
        animalRoots.push({object,animalId:object.userData.animalId,animalType:object.userData.animalType||'Animal',basePosition:object.position.clone(),baseRotation:object.rotation.clone(),phase:(String(object.userData.animalId).split('').reduce((sum,ch)=>sum+ch.charCodeAt(0),0)%97)/97*Math.PI*2});
      }
    });
    scene.add(authoredEnvironment);
    authoredEnvironmentActive=true;
    livePlotMeshes.forEach(snapVerifiedPlotMarkerToTerrain);
    // Hide the old procedural environment so it cannot double up with the
    // authored geometry. Keep the avatar, lights, camera and interaction UI.
    [ground,road,farmAccessRoad,footpath,streetLights,landscapeGroup,communityGroup,districtGroup,farm]
      .filter(Boolean).forEach(layer=>{layer.visible=false;});
    // Keep plot meshes as invisible raycast proxies over Blender-authored plot
    // surfaces so the existing live-inventory selection logic remains intact.
    plotGroup.visible=true;
    plotGroup.children.forEach(object=>{
      if(object.isLineSegments){object.visible=false;return;}
      if(object.isMesh&&object.material&&object.userData?.spatialVerified!==true){
        object.material.transparent=true;object.material.opacity=0;object.material.depthWrite=false;
      }
    });
    assetStatus.textContent='Blender 3D world loaded · 1:1 metric site';
    assetStatus.style.border='1px solid #d9b85d';
    if(detail)detail.textContent='Blender-authored estate and farm environment loaded. Select a plot or approach an animal to interact.';
    window.__boatswainAuthoredWorld={loaded:true,source:'assets/3d/boatswain-estate.glb',coordinateSystem:'glTF Y-up (exported from Blender XYZ metres)',siteWidthM:1000,siteDepthM:607.028,totalLandholdingAcres:500,currentProjectAcres:150,outsideCurrentProjectAcres:350};
    // The GLB contains interaction extras; preserve their IDs for raycast systems.
    const anchors=[];
    authoredEnvironment.traverse(object=>{
      const data=object.userData||{};
      if(data.boatswain_interaction_id)anchors.push({id:data.boatswain_interaction_id,type:data.boatswain_interaction_type,object});
    });
    window.__boatswainWorldAnchors=anchors;
    // Replace the small preview coordinates with the authored 1:1 district anchors.
    anchors.filter(anchor=>anchor.type==='district-entry').forEach(anchor=>{
      const districtId=String(anchor.id||'').replace(/^district-/,'');
      const point=anchor.object.getWorldPosition(new THREE.Vector3());
      districtTargets.set(districtId,new THREE.Vector3(0,0,point.z));
    });
    authoredEnvironment.traverse(object=>{
      if(object.isMesh&&object.userData?.boatswain_collision===true){
        object.updateWorldMatrix(true,false);
        const bounds=new THREE.Box3().setFromObject(object);
        if(!bounds.isEmpty())movementObstacles.push(bounds);
      }
    });
    const collisionProbeBox=movementObstacles.find(box=>{const centre=box.getCenter(new THREE.Vector3());return Math.abs(centre.x)<490&&Math.abs(centre.z)<295;});
    const collisionProbe=collisionProbeBox?{x:(collisionProbeBox.min.x+collisionProbeBox.max.x)/2,z:(collisionProbeBox.min.z+collisionProbeBox.max.z)/2}:null;
    window.__boatswainWorldMetrics={siteWidthM:1000,siteDepthM:607.028,unitScale:'1 Blender unit = 1 metre',movementBounds:{...siteBounds},collisionObstacleCount:movementObstacles.length,districtCount:anchors.filter(anchor=>anchor.type==='district-entry').length,collisionProbe,canOccupy:(x,z)=>!pointBlocked(x,z),cameraFar:camera.far};
    window.__boatswainAuthoredWorld.districtCount=anchors.filter(anchor=>anchor.type==='district-entry').length;
    const interactionNames={'home-design':'Home Designer','farm-zone':'Farm Barn','livestock-care':'Livestock Pens','crop-management':'Crop Fields','academy':'Farm Academy','property-management':'Property Desk','plot-selection':'Estate plot'};
    worldInteractionPrompt=document.createElement('div');
    worldInteractionPrompt.id='boatswainWorldInteractionPrompt';
    worldInteractionPrompt.style.cssText='position:absolute;z-index:30;left:50%;bottom:16px;transform:translateX(-50%);display:none;align-items:center;gap:10px;padding:9px 12px;border:1px solid #e1c36b88;border-radius:10px;background:#102a24ee;color:#fff;font:600 12px/1.3 system-ui;box-shadow:0 8px 28px #06140f66;max-width:calc(100% - 24px);';
    worldInteractionPrompt.setAttribute('role','status');
    const promptLabel=document.createElement('span');
    const promptButton=document.createElement('button');
    promptButton.type='button';promptButton.textContent='Interact';promptButton.style.cssText='border:0;border-radius:6px;background:#dce8dc;color:#173c2d;font-weight:800;padding:8px 12px;white-space:nowrap;';
    promptButton.addEventListener('click',()=>{if(nearbyWorldAnchor)activateWorldAnchor(nearbyWorldAnchor);});
    worldInteractionPrompt.append(promptLabel,promptButton);mount.append(worldInteractionPrompt);
    function activateWorldAnchor(anchor){
      if(!anchor)return;
      const data=anchor.object.userData||{},type=data.boatswain_interaction_type,id=data.boatswain_interaction_id;
      const position=anchor.object.getWorldPosition(new THREE.Vector3());
      if(type==='farm-zone'||type==='livestock-care'||type==='crop-management'){
        avatar.position.set(position.x+1.5,0,position.z+1.5);
        setStage(3);setCameraPreset('farm');avatarWalking=true;syncWalkControls();
        if(type==='livestock-care'){
          const nearest=animalTargets.map(mesh=>({mesh,position:mesh.getWorldPosition(new THREE.Vector3())}))
            .sort((left,right)=>Math.hypot(left.position.x-position.x,left.position.z-position.z)-Math.hypot(right.position.x-position.x,right.position.z-position.z))[0];
          if(nearest)selectAnimal(nearest.mesh);
        }
        if(detail)detail.textContent=(interactionNames[type]||'Farm area')+' · You are now in this part of the estate. Approach an animal and use the care controls for a virtual interaction.';
      }else if(type==='plot-selection'){
        const match=id.match(/^plot-(\d+)-(\d+)$/);
        const code=match?'MODEL-'+match[1]+'-'+match[2]:'';
        const plot=plots.find(item=>item.userData.code===code);
        if(plot){choose(plot);cameraGoal.set(position.x,0,position.z);distanceGoal=18;setStage(2);}
        if(detail)detail.textContent='Concept plot marker · '+id+' · This is a Blender-authored location marker, not a verified or surveyed live plot allocation.';
      }else if(type==='home-design'){
        if(selectedLivePlot)document.querySelector('#estateDesignHome')?.click();
        else if(detail)detail.textContent='Home Designer · First select a published, available plot from the live estate inventory. Concept plot markers cannot be used to start a property design.';
      }else if(type==='academy'){
        window.location.href='./academy.html';
      }else if(type==='property-management'){
        if(detail)detail.textContent='Property Desk · Choose a published estate and load its live plot inventory before selecting a property. No payment or allocation is performed in the Game World.';
      }
      window.__boatswainWorldInteraction={lastActivated:id,type};
    }
    window.__boatswainActivateWorldAnchor=activateWorldAnchor;
    refreshAnimalPicker();
    window.__boatswainAnimalWorld={count:getUniqueAnimalTargets().length,source:'Blender GLB',types:[...new Set(getUniqueAnimalTargets().map(mesh=>mesh.userData.animalType).filter(Boolean))]};
  },event=>{
    if(event.total>0)assetStatus.textContent='Loading Blender world '+Math.round(event.loaded/event.total*100)+'%';
  },error=>{
    assetStatus.textContent='Blender asset unavailable · procedural fallback';
    console.warn('[Boatswain 3D] Blender GLB failed to load; fallback scene retained.',error);
    window.__boatswainAuthoredWorld={loaded:false,error:String(error)};
  });
  };
  scene.add(new THREE.HemisphereLight('#f5fff7', '#71836d', 2.1));
  const sun = new THREE.DirectionalLight('#fff2d3', 2.5);
  sun.position.set(-12, 24, 15); sun.castShadow = !compactDevice;
  sun.shadow.mapSize.set(compactDevice ? 1024 : 2048, compactDevice ? 1024 : 2048);
  sun.shadow.camera.left = -42; sun.shadow.camera.right = 42;
  sun.shadow.camera.top = 38; sun.shadow.camera.bottom = -38;
  sun.shadow.normalBias = 0.035; sun.shadow.bias = -0.00012;
  scene.add(sun);

  // Procedural PBR surface maps add natural variation without downloading large textures.
  function makeSurfaceTexture(base, spread, repeatX, repeatY) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(256, 256);
    let seed = 713;
    for (let i = 0; i < image.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const noise = ((seed / 2147483647) - .5) * spread;
      image.data[i] = Math.max(0, Math.min(255, base[0] + noise));
      image.data[i + 1] = Math.max(0, Math.min(255, base[1] + noise));
      image.data[i + 2] = Math.max(0, Math.min(255, base[2] + noise));
      image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return texture;
  }
  const grassTexture = makeSurfaceTexture([133, 164, 112], 46, 8, 7);
  const roadTexture = makeSurfaceTexture([151, 126, 91], 36, 1, 8);
  const pathTexture = makeSurfaceTexture([198, 190, 166], 22, 1, 9);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(64, 54), new THREE.MeshStandardMaterial({map:grassTexture, bumpMap:grassTexture, bumpScale:.055, color:'#ffffff', roughness:1}));
  ground.rotation.x = -Math.PI/2; ground.position.y = -0.08; ground.receiveShadow = true; scene.add(ground);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 48), new THREE.MeshStandardMaterial({map:roadTexture, bumpMap:roadTexture, bumpScale:.035, roughness:.96}));
  road.rotation.x=-Math.PI/2; road.position.set(0,0.01,0); scene.add(road);
  const farmAccessRoad=new THREE.Mesh(new THREE.PlaneGeometry(29,3.2),new THREE.MeshStandardMaterial({color:'#b8ad91',roughness:1}));
  farmAccessRoad.rotation.x=-Math.PI/2;farmAccessRoad.position.set(-14.2,.012,0);scene.add(farmAccessRoad);
  const footpath=new THREE.Mesh(new THREE.PlaneGeometry(2.1,45),new THREE.MeshStandardMaterial({map:pathTexture,bumpMap:pathTexture,bumpScale:.018,roughness:1}));
  footpath.rotation.x=-Math.PI/2;footpath.position.set(4.1,.014,0);scene.add(footpath);
  const streetLights=new THREE.Group();scene.add(streetLights);
  for(let i=0;i<6;i++){const z=-20+i*8;const pole=new THREE.Mesh(new THREE.CylinderGeometry(.055,.075,3.2,7),new THREE.MeshStandardMaterial({color:'#344c42',metalness:.35,roughness:.6}));pole.position.set(3.05,1.6,z);streetLights.add(pole);const lamp=new THREE.Mesh(new THREE.SphereGeometry(.22,8,6),new THREE.MeshStandardMaterial({color:'#ffe5a1',emissive:'#d8a94d',emissiveIntensity:.45}));lamp.position.set(3.05,3.2,z);streetLights.add(lamp);}
  const plots = [];
  const plotGroup = new THREE.Group(); scene.add(plotGroup);
  const colors = {available:'#e8d9a5', selected:'#e0a83f', reserved:'#d98e76', allocated:'#87a9a0', concept:'#b8c4b4'};
  const plotMaterial = new THREE.MeshStandardMaterial({color:colors.concept, roughness:.85});
  for(let row=0;row<5;row++) for(let col=0;col<6;col++) {
    if(col===2) continue; // Keep the central service road clear in every row.
    const x=(col-2.5)*4.2, z=(row-2)*4.0;
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(3.75,.22,3.55),plotMaterial.clone());
    mesh.position.set(x,.08,z); mesh.castShadow=true;mesh.receiveShadow=true;
    mesh.userData={code:'MODEL-'+String(row+1).padStart(2,'0')+'-'+String(col+1).padStart(2,'0'), status:'concept', source:'concept'};
    mesh.material.color.set(colors.concept);
    plotGroup.add(mesh);plots.push(mesh);
    const border=new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry),new THREE.LineBasicMaterial({color:'#647d63'}));
    border.position.copy(mesh.position);plotGroup.add(border);
  }
  const landscapeGroup=new THREE.Group();scene.add(landscapeGroup);
  const communityGroup=new THREE.Group();scene.add(communityGroup);
  const buildingMat=new THREE.MeshStandardMaterial({color:'#eee9d9',roughness:.82});
  const roofMat=new THREE.MeshStandardMaterial({color:'#805746',roughness:.9});
  function building(x,z,w=3.2,d=2.6,h=1.8){
    const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),buildingMat);b.position.set(x,h/2,z);b.castShadow=true;b.receiveShadow=true;communityGroup.add(b);
    const roof=new THREE.Mesh(new THREE.ConeGeometry(Math.max(w,d)*.72,.9,4),roofMat);roof.position.set(x,h+.4,z);roof.rotation.y=Math.PI/4;roof.castShadow=true;communityGroup.add(roof);
    const porch=new THREE.Mesh(new THREE.BoxGeometry(w*.34,.12,.8),new THREE.MeshStandardMaterial({color:'#c6b99d'}));porch.position.set(x,h*.18,z+d*.52);communityGroup.add(porch);
    const door=new THREE.Mesh(new THREE.BoxGeometry(.48,1.05,.08),new THREE.MeshStandardMaterial({color:'#76513c'}));door.position.set(x,h*.28,z+d/2+.045);communityGroup.add(door);
    for(const side of [-1,1]){const windowMesh=new THREE.Mesh(new THREE.BoxGeometry(.62,.55,.08),new THREE.MeshStandardMaterial({color:'#78a6ad',metalness:.12,roughness:.2}));windowMesh.position.set(x+side*w*.27,h*.63,z+d/2+.05);communityGroup.add(windowMesh);}
  }
  building(-13,-12,5,4,2.4);building(13,-12,4,3.5,2);building(13,12,3.5,3,1.8);

  // Conceptual 150-acre district layer. Locations and footprints are illustrative until a survey is supplied.
  const districtGroup=new THREE.Group();scene.add(districtGroup);
  function districtLabel(text){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
    const ctx=canvas.getContext('2d');ctx.fillStyle='rgba(18,48,36,.92)';ctx.roundRect(6,6,500,116,18);ctx.fill();
    ctx.strokeStyle='#d9b85d';ctx.lineWidth=5;ctx.stroke();
    ctx.fillStyle='#fff8e8';ctx.font='bold 34px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(text.slice(0,30),256,64);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false}));
    sprite.scale.set(6.2,1.55,1);return sprite;
  }
  const districtDefinitions=[
    {id:'crop-plantations',name:'Crop plantations',acres:62,x:-22,z:18,kind:'crop',description:'Proposed crop fields and orchard areas · 62 acres.'},
    {id:'residential-estates',name:'Residential estates',acres:25,x:14,z:-12,kind:'residential',description:'Residential homes and estate plots · 25 acres.'},
    {id:'roads-green-corridors',name:'Roads & green corridors',acres:18,x:0,z:0,kind:'roads',description:'Access roads, footpaths and green corridors · 18 acres.'},
    {id:'livestock-aquaculture',name:'Livestock & aquaculture',acres:10,x:-22,z:0,kind:'livestock',description:'Livestock village, poultry and aquaculture · 10 acres.'},
    {id:'feed-mill',name:'Feed mill',acres:4,x:-8,z:15,kind:'factory',description:'Proposed feed mill and service yard · 4 acres.'},
    {id:'greenhouse-nursery',name:'Greenhouse & nursery',acres:5,x:-29,z:15,kind:'greenhouse',description:'Protected growing, propagation and nursery · 5 acres.'},
    {id:'market-abattoir',name:'Market & abattoir',acres:6,x:20,z:17,kind:'market',description:'Produce market and proposed abattoir zone · 6 acres.'},
    {id:'farm-input-market',name:'Farm input market',acres:2,x:28,z:8,kind:'shop',description:'Farm inputs and supplies market · 2 acres.'},
    {id:'storage-cold-chain',name:'Storage & cold chain',acres:5,x:27,z:-2,kind:'storage',description:'Food storage, silos and cold-chain facilities · 5 acres.'},
    {id:'energy-farm',name:'Energy farm',acres:3,x:0,z:22,kind:'solar',description:'Proposed solar and renewable energy area · 3 acres.'},
    {id:'water-biogas',name:'Water & biogas',acres:3,x:-8,z:-18,kind:'water',description:'Water treatment, reservoir and biogas services · 3 acres.'},
    {id:'waste-management',name:'Waste management',acres:2,x:6,z:-20,kind:'waste',description:'Composting and responsible waste management · 2 acres.'},
    {id:'community-training',name:'Community & training',acres:5,x:20,z:-20,kind:'academy',description:'Farm academy, laboratory and community facilities · 5 acres.'}
  ];
  const districtTargets=new Map();
  function addDistrict(def){
    const group=new THREE.Group();group.position.set(def.x,0,def.z);districtGroup.add(group);
    const pad=new THREE.Mesh(new THREE.BoxGeometry(def.kind==='crop'?10:6,.16,def.kind==='crop'?7:4.5),new THREE.MeshStandardMaterial({color:def.kind==='crop'?'#789653':'#b7ad91',roughness:.94,transparent:true,opacity:def.kind==='roads'?.12:.72}));
    pad.position.y=.08;pad.receiveShadow=true;group.add(pad);
    const wall=new THREE.MeshStandardMaterial({color:'#e6e1d2',roughness:.9});
    const roof=new THREE.MeshStandardMaterial({color:'#805a43',roughness:.9});
    if(def.kind==='crop'){
      for(let row=0;row<5;row++)for(let col=0;col<8;col++){const plant=new THREE.Mesh(new THREE.ConeGeometry(.18,.68,5),new THREE.MeshStandardMaterial({color:row%2?'#5d8546':'#8da85a'}));plant.position.set(-4.1+col*1.15,.48,-2.5+row*.95);group.add(plant);}
    }else if(def.kind==='solar'){
      for(let row=0;row<2;row++)for(let col=0;col<4;col++){const panel=new THREE.Mesh(new THREE.BoxGeometry(1.05,.08,.72),new THREE.MeshStandardMaterial({color:'#315c70',metalness:.45,roughness:.35}));panel.position.set(-1.8+col*1.2,.55,-.7+row*1.3);panel.rotation.x=-.22;group.add(panel);}
    }else if(def.kind==='water'){
      const basin=new THREE.Mesh(new THREE.CircleGeometry(1.25,24),new THREE.MeshStandardMaterial({color:'#5d9da7',roughness:.3,metalness:.1}));basin.rotation.x=-Math.PI/2;basin.position.y=.19;group.add(basin);
      const tank=new THREE.Mesh(new THREE.CylinderGeometry(.55,.55,1.7,12),wall);tank.position.set(1.8,1.05,0);group.add(tank);
    }else if(def.kind==='waste'){
      for(let i=0;i<3;i++){const mound=new THREE.Mesh(new THREE.SphereGeometry(.72,10,8),new THREE.MeshStandardMaterial({color:i===1?'#5f6b3b':'#8c744b',roughness:1}));mound.scale.y=.48;mound.position.set(-1.5+i*1.35,.38,0);group.add(mound);}
    }else if(def.kind==='storage'){
      for(let i=0;i<3;i++){const silo=new THREE.Mesh(new THREE.CylinderGeometry(.55,.62,2.2,12),new THREE.MeshStandardMaterial({color:'#c5c8b9',metalness:.18,roughness:.55}));silo.position.set(-1.4+i*1.4,1.2,-.4);group.add(silo);const cap=new THREE.Mesh(new THREE.ConeGeometry(.62,.55,12),roof);cap.position.set(-1.4+i*1.4,2.55,-.4);group.add(cap);}
    }else if(def.kind==='greenhouse'){
      const glass=new THREE.MeshStandardMaterial({color:'#9cc8bc',transparent:true,opacity:.35,roughness:.2});
      const shell=new THREE.Mesh(new THREE.BoxGeometry(4.2,1.8,2.8),glass);shell.position.y=1;group.add(shell);
      for(let i=0;i<4;i++){const bar=new THREE.Mesh(new THREE.BoxGeometry(.07,2.2,.07),wall);bar.position.set(-1.9+i*1.25,1.1,0);group.add(bar);}
      for(let row=0;row<2;row++)for(let col=0;col<5;col++){const crop=new THREE.Mesh(new THREE.ConeGeometry(.12,.5,5),new THREE.MeshStandardMaterial({color:'#5b8d4b'}));crop.position.set(-1.7+col*.8,.4,-.6+row*1.1);group.add(crop);}
    }else{
      const size=def.kind==='market'?4.4:3.6;
      const hall=new THREE.Mesh(new THREE.BoxGeometry(size,1.8,2.7),wall);hall.position.y=1;hall.castShadow=true;group.add(hall);
      const cap=new THREE.Mesh(new THREE.BoxGeometry(size+.25,.18,2.95),roof);cap.position.y=1.98;group.add(cap);
      if(def.kind==='factory'){const chimney=new THREE.Mesh(new THREE.CylinderGeometry(.22,.28,2.4,8),new THREE.MeshStandardMaterial({color:'#9b634d'}));chimney.position.set(1.45,3,0);group.add(chimney);}
      if(def.kind==='academy'){for(let i=0;i<3;i++){const win=new THREE.Mesh(new THREE.BoxGeometry(.55,.5,.05),new THREE.MeshStandardMaterial({color:'#78a9b2',metalness:.12,roughness:.2}));win.position.set(-1.15+i*1.15,1.25,1.38);group.add(win);}}
      if(def.kind==='livestock'){/* Existing barn, pens and animal models are the live demonstration area. */}
    }
    const label=districtLabel(def.name+' · '+def.acres+' ac');label.position.set(0,3.6,0);group.add(label);
    districtTargets.set(def.id,new THREE.Vector3(def.x,0,def.z));
  }
  districtDefinitions.forEach(addDistrict);

  const treeMat=new THREE.MeshStandardMaterial({color:'#39734d'});
  for(let i=0;i<28;i++){
    const x=(i%7-3)*7.4-2,z=(Math.floor(i/7)-1.5)*13;
    if(Math.abs(x)<5)continue;
    const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.13,.2,1.3,7),new THREE.MeshStandardMaterial({color:'#75553c'}));trunk.position.set(x,.65,z);landscapeGroup.add(trunk);
    const crown=new THREE.Mesh(new THREE.SphereGeometry(1.05,9,7),treeMat);crown.position.set(x,1.85,z);crown.scale.y=1.2;landscapeGroup.add(crown);
  }
  // Farm zone: crop rows, a pond, and simple low-poly livestock markers.
  const farm=new THREE.Group();farm.position.set(-22,0,0);scene.add(farm);
  // A clearly defined farm compound, service barn and perimeter fencing.
  const fenceMat=new THREE.MeshStandardMaterial({color:'#76583d',roughness:1});
  for(let side=0;side<4;side++)for(let i=0;i<=10;i++){
    const t=-1+i*.2;let x,z;
    if(side===0){x=t*12;z=-8;}else if(side===1){x=t*12;z=9;}else if(side===2){x=-12;z=t*8.5+.5;}else{x=12;z=t*8.5+.5;}
    const post=new THREE.Mesh(new THREE.BoxGeometry(.16,1.05,.16),fenceMat);post.position.set(x,.52,z);farm.add(post);
  }
  for(const z of [-8,9]){const rail=new THREE.Mesh(new THREE.BoxGeometry(24,.12,.12),fenceMat);rail.position.set(0,.72,z);farm.add(rail);}
  for(const x of [-12,12]){const rail=new THREE.Mesh(new THREE.BoxGeometry(.12,.12,17),fenceMat);rail.position.set(x,.72,.5);farm.add(rail);}
  const barn=new THREE.Group();barn.position.set(-5.4,0,-5.5);farm.add(barn);
  const barnBody=new THREE.Mesh(new THREE.BoxGeometry(4.4,2.5,3.4),new THREE.MeshStandardMaterial({color:'#a65f3f',roughness:.95}));barnBody.position.y=1.25;barnBody.castShadow=true;barn.add(barnBody);
  const barnRoof=new THREE.Mesh(new THREE.ConeGeometry(3.1,1.25,4),new THREE.MeshStandardMaterial({color:'#5c4438',roughness:.9}));barnRoof.position.y=3.05;barnRoof.rotation.y=Math.PI/4;barn.add(barnRoof);
  const barnDoor=new THREE.Mesh(new THREE.BoxGeometry(1.35,1.9,.09),new THREE.MeshStandardMaterial({color:'#513b2e'}));barnDoor.position.set(0,.95,1.75);barn.add(barnDoor);
  const windmill=new THREE.Group();windmill.position.set(8.2,4.3,-7);farm.add(windmill);
  const windHub=new THREE.Mesh(new THREE.SphereGeometry(.22,8,6),new THREE.MeshStandardMaterial({color:'#d7c49b'}));windmill.add(windHub);
  for(let blade=0;blade<4;blade++){const angle=blade*Math.PI/2;const vane=new THREE.Mesh(new THREE.BoxGeometry(.16,2.1,.09),new THREE.MeshStandardMaterial({color:'#e8e1cc'}));vane.position.set(Math.sin(angle)*1.05,Math.cos(angle)*1.05,0);vane.rotation.z=-angle;windmill.add(vane);}

  for(let r=0;r<7;r++)for(let c=0;c<5;c++){
    const crop=new THREE.Mesh(new THREE.ConeGeometry(.22,.95,5),new THREE.MeshStandardMaterial({color:r%2?'#5d8b48':'#779c4f'}));
    crop.position.set(c*.85,.48,r*1.35-4);crop.rotation.z=(c%2)*.12;farm.add(crop);
  }
  const pond=new THREE.Mesh(new THREE.CircleGeometry(2.2,32),new THREE.MeshStandardMaterial({color:'#6daeb5',roughness:.25,metalness:.12}));
  pond.rotation.x=-Math.PI/2;pond.position.set(6,.02,6);farm.add(pond);
  const animalTargets=[];
  const animalRoots=[];
  const animalMat=new THREE.MeshStandardMaterial({color:'#f0e8d8'});
  for(let i=0;i<4;i++){
    const x=7+i*1.25,z=-5,bodyMat=animalMat.clone();
    const body=new THREE.Mesh(new THREE.SphereGeometry(.48,12,10),bodyMat);body.scale.set(1.18,.72,.72);body.position.set(x,.58,z);body.userData={animalId:'cow-'+(i+1),animalType:'Cow',animalName:'Cow '+(i+1)};body.castShadow=true;farm.add(body);animalTargets.push(body);
    const head=new THREE.Mesh(new THREE.SphereGeometry(.235,10,8),animalMat);head.position.set(x+.48,.82,z);farm.add(head);
    const muzzle=new THREE.Mesh(new THREE.SphereGeometry(.13,8,6),new THREE.MeshStandardMaterial({color:'#d7b9a5',roughness:.95}));muzzle.scale.set(1,.78,.85);muzzle.position.set(x+.62,.72,z);farm.add(muzzle);
    for(const side of [-1,1]){const ear=new THREE.Mesh(new THREE.SphereGeometry(.105,7,5),animalMat);ear.scale.set(1,.55,1.35);ear.position.set(x+.38,.92,z+side*.22);farm.add(ear);}
    for(const legX of [-.29,.29])for(const legZ of [-.2,.2]){const leg=new THREE.Mesh(new THREE.CylinderGeometry(.065,.085,.48,8),animalMat);leg.position.set(x+legX,.25,z+legZ);leg.castShadow=true;farm.add(leg);}
    for(const hornSide of [-1,1]){const horn=new THREE.Mesh(new THREE.ConeGeometry(.055,.22,6),new THREE.MeshStandardMaterial({color:'#d7c8a8'}));horn.position.set(x+.42,1.05,z+hornSide*.14);horn.rotation.z=-.25;farm.add(horn);}
    const tail=new THREE.Mesh(new THREE.CylinderGeometry(.025,.035,.58,6),animalMat);tail.position.set(x-.5,.64,z);tail.rotation.z=-.4;farm.add(tail);
  }
  // Proposed starting farm stock from the project brief: 20 chickens and 3 horses.
  const chickenMat=new THREE.MeshStandardMaterial({color:'#fff7df'});
  for(let i=0;i<20;i++){
    const x=(i%5)*.58+0.2,z=Math.floor(i/5)*.62+1.0,plumage=chickenMat.clone();
    const body=new THREE.Mesh(new THREE.SphereGeometry(.19,10,8),plumage);body.scale.set(1.18,.82,1);body.position.set(x,.25,z);body.userData={animalId:'chicken-'+(i+1),animalType:'Chicken',animalName:'Chicken '+(i+1)};farm.add(body);animalTargets.push(body);
    const head=new THREE.Mesh(new THREE.SphereGeometry(.105,8,7),plumage);head.position.set(x+.13,.42,z);farm.add(head);
    const wing=new THREE.Mesh(new THREE.SphereGeometry(.105,8,6),new THREE.MeshStandardMaterial({color:i%2?'#ead8b8':'#d7c5a3',roughness:1}));wing.scale.set(1,.7,.55);wing.position.set(x-.015,.29,z+.14);farm.add(wing);
    const comb=new THREE.Mesh(new THREE.SphereGeometry(.055,6,5),new THREE.MeshStandardMaterial({color:'#bd5142'}));comb.scale.y=1.4;comb.position.set(x+.13,.53,z);farm.add(comb);
    const beak=new THREE.Mesh(new THREE.ConeGeometry(.045,.13,5),new THREE.MeshStandardMaterial({color:'#d88a37'}));beak.rotation.z=-Math.PI/2;beak.position.set(x+.245,.42,z);farm.add(beak);
    for(const side of [-1,1]){const foot=new THREE.Mesh(new THREE.CylinderGeometry(.018,.025,.16,5),new THREE.MeshStandardMaterial({color:'#c77d38'}));foot.position.set(x+.015,.08,z+side*.07);farm.add(foot);}
  }
  const horseMat=new THREE.MeshStandardMaterial({color:'#8b5b3c'});
  for(let i=0;i<3;i++){
    const x=10.2+(i%2)*1.3,z=1.3+Math.floor(i/2)*1.25,coat=horseMat.clone();
    const body=new THREE.Mesh(new THREE.SphereGeometry(.52,12,9),coat);body.scale.set(1.18,.78,.68);body.position.set(x,.72,z);body.userData={animalId:'horse-'+(i+1),animalType:'Horse',animalName:'Horse '+(i+1)};body.castShadow=true;farm.add(body);animalTargets.push(body);
    const neck=new THREE.Mesh(new THREE.CapsuleGeometry(.18,.58,4,8),coat);neck.position.set(x+.38,1.04,z);neck.rotation.z=-.38;farm.add(neck);
    const head=new THREE.Mesh(new THREE.SphereGeometry(.19,10,8),coat);head.scale.set(.85,1.3,.85);head.position.set(x+.62,1.38,z);farm.add(head);
    const muzzle=new THREE.Mesh(new THREE.SphereGeometry(.105,8,6),new THREE.MeshStandardMaterial({color:'#6e4938',roughness:1}));muzzle.position.set(x+.73,1.27,z);farm.add(muzzle);
    const mane=new THREE.Mesh(new THREE.ConeGeometry(.14,.68,7),new THREE.MeshStandardMaterial({color:'#34251e',roughness:1}));mane.position.set(x+.34,1.38,z);mane.rotation.z=-.38;farm.add(mane);
    for(const legX of [-.34,.34])for(const legZ of [-.17,.17]){const leg=new THREE.Mesh(new THREE.CylinderGeometry(.055,.07,.7,8),coat);leg.position.set(x+legX,.34,z+legZ);leg.castShadow=true;farm.add(leg);}
    const tail=new THREE.Mesh(new THREE.ConeGeometry(.09,.65,6),new THREE.MeshStandardMaterial({color:'#34251e',roughness:1}));tail.position.set(x-.62,.72,z);tail.rotation.z=Math.PI/2;farm.add(tail);
  }
  // 100 fish markers in the pond are illustrative stock markers, not a live count.
  const fishMat=new THREE.MeshStandardMaterial({color:'#e7a45b',roughness:.45});
  const fishSchool=new THREE.Group();fishSchool.position.set(6,0,6);farm.add(fishSchool);
  for(let i=0;i<100;i++){
    const angle=(i%10)/10*Math.PI*2 + Math.floor(i/10)*.11;
    const radius=.35+(Math.floor(i/10)%5)*.31;
    const fish=new THREE.Mesh(new THREE.SphereGeometry(.12,10,7),fishMat.clone());
    fish.scale.set(1.7,.55,.8);fish.position.set(Math.cos(angle)*radius,.12,Math.sin(angle)*radius);fish.rotation.y=-angle;fish.userData={animalId:'fish-'+(i+1),animalType:'Fish',animalName:'Pond fish '+(i+1)};fishSchool.add(fish);animalTargets.push(fish);
    const tailFin=new THREE.Mesh(new THREE.ConeGeometry(.09,.24,5),new THREE.MeshStandardMaterial({color:'#d28d4d',roughness:.65}));tailFin.position.set(.2,0,0);tailFin.rotation.z=Math.PI/2;fish.add(tailFin);
    const dorsalFin=new THREE.Mesh(new THREE.ConeGeometry(.055,.18,5),new THREE.MeshStandardMaterial({color:'#d28d4d',roughness:.65}));dorsalFin.position.set(-.02,.09,0);fish.add(dorsalFin);
  }


  // Detailed procedural visitor character. This is a full-body fallback while a licensed MakeHuman/GLB export is unavailable.
  const avatar=new THREE.Group();avatar.name='Boatswain visitor avatar';
  const skinMat=new THREE.MeshStandardMaterial({color:'#a96f4e',roughness:.78});
  const shirtMat=new THREE.MeshStandardMaterial({color:'#315c48',roughness:.88});
  const trouserMat=new THREE.MeshStandardMaterial({color:'#34424a',roughness:.92});
  const hairMat=new THREE.MeshStandardMaterial({color:'#211a17',roughness:.96});
  const bootMat=new THREE.MeshStandardMaterial({color:'#30251f',roughness:.72});
  const leatherMat=new THREE.MeshStandardMaterial({color:'#67452f',roughness:.68});
  const trimMat=new THREE.MeshStandardMaterial({color:'#c8b68c',roughness:.75});
  const darkMat=new THREE.MeshStandardMaterial({color:'#25211f',roughness:.78});
  const metalMat=new THREE.MeshStandardMaterial({color:'#b9b9a8',metalness:.62,roughness:.34});
  const eyeWhite=new THREE.MeshStandardMaterial({color:'#fff8ed',roughness:.4});
  const irisMat=new THREE.MeshStandardMaterial({color:'#4b3023',roughness:.42});
  const pupilMat=new THREE.MeshStandardMaterial({color:'#171311',roughness:.25});
  const lipMat=new THREE.MeshStandardMaterial({color:'#75483d',roughness:.7});
  const makePart=(parent,geometry,material,position,scale,rotation)=>{
    const mesh=new THREE.Mesh(geometry,material);
    if(position)mesh.position.set(position[0],position[1],position[2]);
    if(scale)mesh.scale.set(scale[0],scale[1],scale[2]);
    if(rotation)mesh.rotation.set(rotation[0],rotation[1],rotation[2]);
    mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
  };
  const addStitch=(parent,points,material=trimMat,radius=.006)=>{
    const curve=new THREE.CatmullRomCurve3(points.map(point=>new THREE.Vector3(point[0],point[1],point[2])));
    return makePart(parent,new THREE.TubeGeometry(curve,Math.max(8,points.length*5),radius,5,false),material);
  };
  // Neck, chest and waist are separate volumes so the silhouette reads as a person rather than a capsule.
  makePart(avatar,new THREE.CylinderGeometry(.105,.12,.2,18),skinMat,[0,1.64,0]);
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.285,.48,6,16),shirtMat);
  torso.position.set(0,1.23,0);torso.scale.set(1.04,1.02,.88);torso.castShadow=true;avatar.add(torso);
  makePart(avatar,new THREE.CylinderGeometry(.265,.28,.18,20),trouserMat,[0,.83,0]);
  // Polo collar, front placket, buttons, pocket and visible tailoring.
  const collarLeft=makePart(avatar,new THREE.BoxGeometry(.14,.035,.16),trimMat,[-.085,1.52,.205],[1,1,1],[0,0,-.34]);
  const collarRight=makePart(avatar,new THREE.BoxGeometry(.14,.035,.16),trimMat,[.085,1.52,.205],[1,1,1],[0,0,.34]);
  makePart(avatar,new THREE.BoxGeometry(.045,.27,.018),trimMat,[0,1.34,.252]);
  for(let i=0;i<3;i++)makePart(avatar,new THREE.SphereGeometry(.012,8,6),metalMat,[0,1.45-i*.075,.267]);
  makePart(avatar,new THREE.BoxGeometry(.105,.13,.025),shirtMat,[.155,1.29,.232]);
  addStitch(avatar,[[.105,1.355,.248],[.205,1.355,.248],[.205,1.225,.248],[.105,1.225,.248],[.105,1.355,.248]],trimMat,.004);
  addStitch(avatar,[[-.22,.99,.19],[0,.97,.245],[.22,.99,.19]],trimMat,.004);
  // Arms pivot independently for walking; sleeves, forearms, cuffs and individual fingers are modelled.
  const armPivots=[],legPivots=[];
  for(const side of [-1,1]){
    const arm=new THREE.Group();arm.position.set(side*.33,1.46,0);avatar.add(arm);armPivots.push(arm);
    makePart(arm,new THREE.CapsuleGeometry(.105,.24,5,12),shirtMat,[0,-.13,0],[1,1,.94],[0,0,side*.08]);
    makePart(arm,new THREE.CylinderGeometry(.086,.095,.035,14),trimMat,[0,-.29,0]);
    makePart(arm,new THREE.CapsuleGeometry(.068,.29,5,12),skinMat,[0,-.47,.005],[1,1,.94]);
    makePart(arm,new THREE.CylinderGeometry(.065,.067,.025,12),leatherMat,[0,-.63,.005]);
    makePart(arm,new THREE.BoxGeometry(.105,.14,.075),skinMat,[0,-.72,.025]);
    for(let finger=0;finger<4;finger++){
      const fx=(finger-1.5)*.026;
      makePart(arm,new THREE.CapsuleGeometry(.012,.065,3,7),skinMat,[fx,-.815,.035],[1,1,.92],[.12,0,0]);
      makePart(arm,new THREE.SphereGeometry(.012,7,5),skinMat,[fx,-.858,.035]);
    }
    makePart(arm,new THREE.CapsuleGeometry(.014,.055,3,7),skinMat,[side*.068,-.745,.055],[1,1,1],[0,0,-side*.72]);
    // Trouser legs are separate pivots and have shaped knees, cargo pockets and boot cuffs.
    const leg=new THREE.Group();leg.position.set(side*.145,.79,0);avatar.add(leg);legPivots.push(leg);
    makePart(leg,new THREE.CapsuleGeometry(.115,.39,5,12),trouserMat,[0,-.22,0],[1,1,.94]);
    makePart(leg,new THREE.CapsuleGeometry(.095,.28,5,12),trouserMat,[0,-.51,.005],[1,1,.94]);
    makePart(leg,new THREE.BoxGeometry(.075,.15,.045),trouserMat,[side*.105,-.27,.075]);
    makePart(leg,new THREE.BoxGeometry(.075,.15,.045),trouserMat,[side*.105,-.27,.075],[1,1,1],[0,0,side*.06]);
    addStitch(leg,[[side*.14,-.18,.085],[side*.14,-.34,.085],[side*.14,-.4,.085]],trimMat,.0035);
    makePart(leg,new THREE.CylinderGeometry(.102,.105,.045,14),leatherMat,[0,-.67,.015]);
    makePart(leg,new THREE.BoxGeometry(.17,.14,.31),bootMat,[0,-.75,.075]);
    makePart(leg,new THREE.BoxGeometry(.18,.045,.33),darkMat,[0,-.83,.08]);
    for(let lace=0;lace<4;lace++){
      makePart(leg,new THREE.BoxGeometry(.095,.008,.012),trimMat,[0,-.704+lace*.025,.237]);
    }
    makePart(leg,new THREE.BoxGeometry(.17,.018,.012),metalMat,[0,-.645,.12]);
  }
  // Work belt, buckle, belt loops and trouser seam details.
  makePart(avatar,new THREE.CylinderGeometry(.276,.276,.045,24),leatherMat,[0,.91,0]);
  makePart(avatar,new THREE.BoxGeometry(.085,.07,.018),metalMat,[0,.91,.254]);
  for(const x of [-.19,-.07,.07,.19])makePart(avatar,new THREE.BoxGeometry(.025,.075,.025),trimMat,[x,.91,.245]);
  // Full head with jaw, ears, face landmarks and eyes facing the positive Z direction.
  const head=new THREE.Group();head.position.set(0,1.91,0);avatar.add(head);
  makePart(head,new THREE.SphereGeometry(.205,24,20),skinMat,[0,0,0],[.88,1.12,.83]);
  makePart(head,new THREE.SphereGeometry(.13,18,14),skinMat,[0,-.105,.07],[.82,.7,.85]);
  for(const side of [-1,1]){
    makePart(head,new THREE.SphereGeometry(.055,14,10),skinMat,[side*.185,.005,0],[.7,1.15,.6]);
    makePart(head,new THREE.SphereGeometry(.032,12,9),leatherMat,[side*.198,-.005,.018],[.7,1,.55]);
    makePart(head,new THREE.SphereGeometry(.045,14,10),eyeWhite,[side*.078,.035,.158],[1,.76,.55]);
    makePart(head,new THREE.SphereGeometry(.023,12,9),irisMat,[side*.078,.035,.184]);
    makePart(head,new THREE.SphereGeometry(.012,10,8),pupilMat,[side*.078,.035,.201]);
    makePart(head,new THREE.SphereGeometry(.009,8,6),eyeWhite,[side*.07,.045,.209]);
    makePart(head,new THREE.CapsuleGeometry(.012,.07,3,7),hairMat,[side*.078,.095,.157],[1,1,.7],[0,0,side*.08]);
  }
  makePart(head,new THREE.CapsuleGeometry(.025,.085,4,9),skinMat,[0,-.015,.18],[.78,1,.8]);
  makePart(head,new THREE.SphereGeometry(.04,12,9),skinMat,[0,-.065,.198],[1,.72,.9]);
  makePart(head,new THREE.SphereGeometry(.034,12,8),lipMat,[0,-.128,.157],[1,.34,.55]);
  addStitch(head,[[-.035,-.128,.176],[0,-.135,.184],[.035,-.128,.176]],darkMat,.003);
  // Hair cap, individual curl clusters, sideburns and longer rear locks.
  const hairGroup=new THREE.Group();head.add(hairGroup);
  makePart(hairGroup,new THREE.SphereGeometry(.211,24,18,0,Math.PI*2,0,Math.PI*.62),hairMat,[0,.065,-.008],[1.02,1,.92]);
  for(let row=0;row<3;row++){
    const count=row===0?11:15;
    for(let i=0;i<count;i++){
      const angle=(i/count)*Math.PI*2+(row%2)*.16;
      const radius=row===0?.16:.188;
      const y=row===0?.145:.075-row*.018;
      const curl=makePart(hairGroup,new THREE.SphereGeometry(.034-(row*.003),10,8),hairMat,[Math.cos(angle)*radius,y,Math.sin(angle)*radius-.005],[1,.92,1]);
    }
  }
  const longHairGroup=new THREE.Group();longHairGroup.visible=false;hairGroup.add(longHairGroup);
  for(const side of [-1,1]){
    makePart(longHairGroup,new THREE.CapsuleGeometry(.045,.23,5,9),hairMat,[side*.174,-.075,-.055],[1,1.35,1],[0,0,side*.08]);
    makePart(hairGroup,new THREE.CapsuleGeometry(.025,.1,4,8),hairMat,[side*.175,-.045,.015]);
  }
  const beardGroup=new THREE.Group();head.add(beardGroup);
  makePart(beardGroup,new THREE.SphereGeometry(.13,16,12),hairMat,[0,-.145,.075],[.88,.45,.7]);
  beardGroup.visible=true;
  // Optional role headwear sits above, not instead of, the detailed hairstyle.
  const builderHelmet=new THREE.Mesh(new THREE.CylinderGeometry(.225,.245,.12,20),new THREE.MeshStandardMaterial({color:'#e6b63e',roughness:.62}));
  builderHelmet.position.y=2.12;builderHelmet.visible=false;avatar.add(builderHelmet);
  const farmerHatBrim=makePart(avatar,new THREE.CylinderGeometry(.33,.34,.055,24),new THREE.MeshStandardMaterial({color:'#8a6a42',roughness:1}),[0,2.08,0]);farmerHatBrim.visible=false;
  const farmerHat=new THREE.Mesh(new THREE.CylinderGeometry(.19,.22,.14,20),new THREE.MeshStandardMaterial({color:'#8a6a42',roughness:1}));
  farmerHat.position.y=2.14;farmerHat.visible=false;avatar.add(farmerHat);
  avatar.position.set(2,0,18);scene.add(avatar);
  let visitorMeshCount=0;avatar.traverse(object=>{if(object.isMesh)visitorMeshCount++;});
  window.__boatswainAvatarAppearance={kind:'detailed-procedural-full-body',hair:true,face:true,clothing:['polo','cargo-trousers','belt','boots'],hands:true,rig:'procedural-limb-pivots',meshCount:visitorMeshCount,hairStyles:['short','long','bald']};
  // Optional MakeHuman character export (FBX -> Blender -> GLB). Keep the
  // avatar root so existing walking, collision and spawn-point code controls it.
  let makeHumanMixer=null;
  let makeHumanActions={idle:null,walk:null};
  let makeHumanActiveAction=null;
  // The renderer's timestamp is the single authoritative simulation clock.
  function setMakeHumanMotion(moving){
    const next=moving?makeHumanActions.walk:makeHumanActions.idle;
    if(!next||next===makeHumanActiveAction)return;
    next.reset().play();
    if(makeHumanActiveAction)makeHumanActiveAction.crossFadeTo(next,.22,false);
    makeHumanActiveAction=next;
  }
  authoredLoader.load('./assets/3d/characters/runtime/visitor.glb',gltf=>{
    const model=gltf.scene;
    const box=new THREE.Box3().setFromObject(model);
    const size=box.getSize(new THREE.Vector3());
    const height=Math.max(size.y,.01);
    model.scale.setScalar(1.82/height);
    const normalizedBox=new THREE.Box3().setFromObject(model);
    model.position.y-=normalizedBox.min.y;
    avatar.children.forEach(child=>{child.visible=false;});
    model.traverse(object=>{if(object.isMesh){object.castShadow=true;object.receiveShadow=true;}});
    avatar.add(model);
    if(gltf.animations.length){
      makeHumanMixer=new THREE.AnimationMixer(model);
      const idle=gltf.animations.find(clip=>/idle|stand/i.test(clip.name))||gltf.animations[0];
      const walk=gltf.animations.find(clip=>/walk|run|locomotion/i.test(clip.name));
      makeHumanActions.idle=makeHumanMixer.clipAction(idle);
      makeHumanActions.walk=walk?makeHumanMixer.clipAction(walk):makeHumanActions.idle;
      makeHumanActiveAction=makeHumanActions.idle;
      makeHumanActions.idle.play();
    }
    window.__boatswainMakeHumanCharacter={loaded:true,height:1.82,clips:gltf.animations.map(clip=>clip.name),locomotionAvailable:gltf.animations.some(clip=>/walk|run|locomotion/i.test(clip.name))};
    if(detail)detail.textContent='MakeHuman character loaded and fitted to the game avatar. Walking controls remain active.';
  },undefined,error=>{
    window.__boatswainMakeHumanCharacter={loaded:false,error:String(error)};
    console.info('[Boatswain 3D] No visitor.glb MakeHuman export found; built-in avatar retained.',error);
  });
  const avatarRoles={resident:{shirt:'#315c48',trousers:'#34424a'},builder:{shirt:'#d49a38',trousers:'#4c5154'},farmer:{shirt:'#567d3e',trousers:'#6a4933'}};
  function setAvatarRole(role){const style=avatarRoles[role]||avatarRoles.resident;shirtMat.color.set(style.shirt);trouserMat.color.set(style.trousers);builderHelmet.visible=role==='builder';farmerHat.visible=role==='farmer';farmerHatBrim.visible=role==='farmer';}
  function setAvatarSkin(tone){const tones={warm:'#a96f4e',deep:'#70432f',light:'#d7a47d',golden:'#bd875e'};skinMat.color.set(tones[tone]||tones.warm);}
  function setAvatarBuild(build){const options={slim:{torsoX:.84,torsoZ:.9,shoulder:.29,stance:.12},average:{torsoX:1,torsoZ:1,shoulder:.34,stance:.14},athletic:{torsoX:1.2,torsoZ:1.12,shoulder:.39,stance:.16}};const style=options[build]||options.average;torso.scale.set(style.torsoX,1,style.torsoZ);armPivots.forEach((arm,index)=>{arm.position.x=(index===0?-1:1)*style.shoulder});legPivots.forEach((leg,index)=>{leg.position.x=(index===0?-1:1)*style.stance});}
  function setAvatarHair(style){hairGroup.visible=style!=='bald';longHairGroup.visible=style==='long';beardGroup.visible=style!=='bald';hairGroup.scale.set(1,style==='long'?1.08:style==='short'?.9:style==='afro'?1.22:1,1);}
  let avatarWalking=false;const movementKeys=new Set();let walkHeading=0,walkPitch=0;
  function syncWalkControls(){const shell=document.querySelector('.estate-experience .experience-shell');shell?.classList.toggle('is-walking',avatarWalking);const button=document.querySelector('#estateWalkToggle');if(button){button.textContent=avatarWalking?'Stop walking':'Walk as visitor';button.setAttribute('aria-pressed',String(avatarWalking));}const hint=document.querySelector('#estateSceneHint');if(hint)hint.textContent=avatarWalking?'Hold the on-screen pad or use WASD / arrow keys · Drag to look around':'Drag to orbit · Pinch to zoom · Select a plot to inspect';}
  const animalStatus=document.querySelector('#estateAnimalStatus');
  const animalPicker=document.querySelector('#estateAnimalPicker');
  let activeAnimal=null;
  function getUniqueAnimalTargets(){
    const unique=new Map();
    animalTargets.forEach(mesh=>{
      const id=mesh?.userData?.animalId;
      if(id&&!unique.has(id))unique.set(id,mesh);
    });
    return [...unique.values()];
  }
  function refreshAnimalPicker(){
    if(!animalPicker)return;
    const previous=animalPicker.value;
    const animals=getUniqueAnimalTargets()
      .sort((a,b)=>String(a.userData.animalType).localeCompare(String(b.userData.animalType))||String(a.userData.animalName).localeCompare(String(b.userData.animalName),undefined,{numeric:true}));
    const groups=new Map();
    animals.forEach(mesh=>{
      const type=mesh.userData.animalType||'Other';
      if(!groups.has(type))groups.set(type,[]);
      groups.get(type).push(mesh);
    });
    animalPicker.replaceChildren();
    const placeholder=document.createElement('option');
    placeholder.value='';
    placeholder.textContent=animals.length?'Choose an animal in the world…':'No interactive animals loaded';
    animalPicker.append(placeholder);
    groups.forEach((members,type)=>{
      const group=document.createElement('optgroup');
      group.label=type+' · '+members.length;
      members.forEach(mesh=>{
        const option=document.createElement('option');
        option.value=mesh.userData.animalId;
        option.textContent=mesh.userData.animalName||mesh.userData.animalId;
        group.append(option);
      });
      animalPicker.append(group);
    });
    animalPicker.disabled=animals.length===0;
    if(animals.some(mesh=>mesh.userData.animalId===previous))animalPicker.value=previous;
    const summary=[...groups.entries()].map(([type,members])=>members.length+' '+type.toLowerCase()+(members.length===1?'':'s')).join(' · ');
    if(animalStatus&&animals.length&&!activeAnimal)animalStatus.textContent=animals.length+' interactive animals loaded · '+summary+'. Select one to inspect or interact.';
  }
  function getAnimalMeshes(animalId){
    return animalTargets.filter(mesh=>mesh?.userData?.animalId===animalId);
  }
  function selectAnimal(mesh){
    activeAnimal=mesh;
    const info=mesh.userData;
    if(animalPicker&&info.animalId)animalPicker.value=info.animalId;
    const parts=getAnimalMeshes(info.animalId);
    if(animalStatus)animalStatus.textContent=info.animalName+' selected · '+info.animalType+' · '+parts.length+' Blender model part(s) linked to this animal. Feed, water, inspect or pet acts on the complete model. Operational livestock records are unchanged.';
  }
  async function careForAnimal(action){
    if(!activeAnimal){if(animalStatus)animalStatus.textContent='Select an animal in the 3D farm first.';return;}
    const info=activeAnimal.userData;
    const parts=getAnimalMeshes(info.animalId);
    const pulseUntil=performance.now()+850;
    parts.forEach(part=>{
      const partInfo=part.userData;
      partInfo[action+'Count']=(partInfo[action+'Count']||0)+1;
      partInfo.careBaseScale=partInfo.careBaseScale||part.scale.clone();
      partInfo.carePulseUntil=pulseUntil;
    });
    window.__boatswainAnimalWorld=window.__boatswainAnimalWorld||{};
    window.__boatswainAnimalWorld.lastCareAction={animalId:info.animalId,action,targetMeshes:parts.length,affectedMeshes:parts.filter(part=>part.userData.carePulseUntil===pulseUntil).length};
    const actionLabels={feed:'Fed',water:'Water provided',inspect:'Inspected',pet:'Petted'};
    const token=window.BoatswainGetAccessToken?.();
    if(!token){
      if(animalStatus)animalStatus.textContent=info.animalName+' · '+(actionLabels[action]||'Interacted')+' in this visit. Sign in to save this interaction to your account; this does not update operational farm records.';
      return;
    }
    if(animalStatus)animalStatus.textContent='Saving '+action+' interaction for '+info.animalName+'…';
    try{
      const response=await fetch(apiBase+'/api/me/farm-world/interactions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({animalReference:info.animalId,animalType:info.animalType.toUpperCase(),actionType:action.toUpperCase()})});
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error||'Interaction could not be saved.');
      if(animalStatus)animalStatus.textContent=info.animalName+' · '+(actionLabels[action]||'Interacted')+' · saved to your 3D world history. This is a virtual interaction and does not change real livestock records.';
    }catch(error){
      if(animalStatus)animalStatus.textContent=info.animalName+' · interaction shown in this visit but not saved: '+error.message;
    }
  }
  function setStartPoint(value){
    const spawn=(districtId,offsetX=0,offsetZ=0)=>{const target=districtTargets.get(districtId);if(!target)return false;avatar.position.set(THREE.MathUtils.clamp(target.x+offsetX,siteBounds.minX,siteBounds.maxX),0,THREE.MathUtils.clamp(target.z+offsetZ,siteBounds.minZ,siteBounds.maxZ));return true;};
    if(value==='farm'){if(!spawn('livestock-aquaculture',-12,12))avatar.position.set(-22,0,0);setStage(3);setCameraPreset('farm');}
    else if(value==='community'){if(!spawn('community-training',-12,12))avatar.position.set(0,0,-12);setStage(3);setCameraPreset('community');}
    else if(value==='plot'&&selectedLivePlot){
      const spatial=selectedLivePlot.spatialVerified&&Number.isFinite(selectedLivePlot.worldX)&&Number.isFinite(selectedLivePlot.worldZ);
      if(spatial)avatar.position.set(selectedLivePlot.worldX,0,selectedLivePlot.worldZ+3);
      else{const target=districtTargets.get('residential-estates');if(target)avatar.position.set(target.x,0,target.z);}
      setStage(3);cameraGoal.set(avatar.position.x,0,avatar.position.z);distanceGoal=spatial?45:650;
    }else{avatar.position.set(2,0,18);setStage(2);setCameraPreset('estate');}
    avatarWalking=true;
    syncWalkControls();
  }
  const movementObstacles=[];
  const siteBounds={minX:-499.25,maxX:499.25,minZ:-302.75,maxZ:302.75};
  const avatarCollisionRadius=.58;
  function pointBlocked(x,z){
    if(x<siteBounds.minX||x>siteBounds.maxX||z<siteBounds.minZ||z>siteBounds.maxZ)return true;
    const footY=avatar.position.y||0;
    return movementObstacles.some(box=>{
      if(box.max.y<footY+.05||box.min.y>footY+1.85)return false;
      return x>box.min.x-avatarCollisionRadius&&x<box.max.x+avatarCollisionRadius&&z>box.min.z-avatarCollisionRadius&&z<box.max.z+avatarCollisionRadius;
    });
  }
  function movementBlocked(dx,dz){return pointBlocked(avatar.position.x+dx,avatar.position.z+dz);}
  function moveAvatar(delta){
    let strafe=0,forward=0;
    if(movementKeys.has('w')||movementKeys.has('arrowup'))forward+=1;
    if(movementKeys.has('s')||movementKeys.has('arrowdown'))forward-=1;
    if(movementKeys.has('a')||movementKeys.has('arrowleft'))strafe-=1;
    if(movementKeys.has('d')||movementKeys.has('arrowright'))strafe+=1;
    if(!strafe&&!forward)return false;
    const length=Math.hypot(strafe,forward);strafe/=length;forward/=length;
    const speed=4.2*delta,fx=-Math.sin(walkHeading),fz=-Math.cos(walkHeading),rx=Math.cos(walkHeading),rz=-Math.sin(walkHeading);
    const dx=(fx*forward+rx*strafe)*speed,dz=(fz*forward+rz*strafe)*speed;
    if(!movementBlocked(dx,dz)){avatar.position.x=THREE.MathUtils.clamp(avatar.position.x+dx,siteBounds.minX,siteBounds.maxX);avatar.position.z=THREE.MathUtils.clamp(avatar.position.z+dz,siteBounds.minZ,siteBounds.maxZ);}
    else{if(!movementBlocked(dx,0))avatar.position.x=THREE.MathUtils.clamp(avatar.position.x+dx,siteBounds.minX,siteBounds.maxX);if(!movementBlocked(0,dz))avatar.position.z=THREE.MathUtils.clamp(avatar.position.z+dz,siteBounds.minZ,siteBounds.maxZ);}
    if(Math.abs(dx)+Math.abs(dz)>.0001)avatar.rotation.y=walkHeading;
    const swing=Math.sin(performance.now()*.012)*.62;armPivots[0].rotation.x=swing;armPivots[1].rotation.x=-swing;legPivots[0].rotation.x=-swing;legPivots[1].rotation.x=swing;
    return true;
  }

  const raycaster=new THREE.Raycaster(), pointer=new THREE.Vector2();
  let selected=null, stage=0, dragging=false, dragMoved=false, dragButton=0, lastX=0, lastY=0, orbit=0, tilt=.62, distance=34;
  let cameraTarget=new THREE.Vector3(0,0,0), cameraGoal=new THREE.Vector3(0,0,0), orbitGoal=0, tiltGoal=.62, distanceGoal=34, tourTimer=null, tourIndex=0, pinching=false, pinchDistance=0;
  let panoramicLook=false, panoramaYaw=0, panoramaPitch=0;
  const detail=document.querySelector('#estatePlotSelection');
  const inventoryNote=document.querySelector('#estateInventoryNote');
  const estatePicker=document.querySelector('#estateModelEstate');
  const plotPicker=document.querySelector('#estateModelPlot');
  const refreshInventoryButton=document.querySelector('#estateRefreshInventory');
  const designHomeButton=document.querySelector('#estateDesignHome');
  if(designHomeButton)designHomeButton.disabled=true;
  let liveEstate=null,livePlots=[],selectedLivePlot=null;
  const livePlotMeshes=[];
  function snapVerifiedPlotMarkerToTerrain(marker){
    if(!authoredEnvironment||!marker)return;
    const terrain=authoredEnvironment.getObjectByName('Site | contoured terrain');
    if(!terrain)return;
    const ray=new THREE.Raycaster();ray.set(new THREE.Vector3(marker.position.x,30,marker.position.z),new THREE.Vector3(0,-1,0));
    const hit=ray.intersectObject(terrain,false)[0];if(hit)marker.position.y=hit.point.y+.24;
  }
  const plotPickerSpatialFields=['worldX','worldZ','worldRotation','spatialReference','spatialVerified'];
  const formatNaira=kobo=>{const amount=Number(kobo);return Number.isFinite(amount)?new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2}).format(amount/100):'Price on request';};
  function choose(mesh){
    if(selected)selected.material.color.set(selected.userData.source==='live'?colors.available:colors.concept);
    selected=mesh;selected.material.color.set(colors.selected);
    if(mesh.userData.source==='live'){selectedLivePlot={id:mesh.userData.id,code:mesh.userData.code,sizeSqm:mesh.userData.sizeSqm,priceKobo:mesh.userData.priceKobo,worldX:mesh.userData.worldX,worldZ:mesh.userData.worldZ,spatialVerified:mesh.userData.spatialVerified===true,spatialReference:mesh.userData.spatialReference||null};if(designHomeButton)designHomeButton.disabled=false;
      const item=mesh.userData;
      if(plotPicker&&item.id)plotPicker.value=item.id;
      const size=item.sizeSqm?item.sizeSqm+' m²':'Size not published';
      const price=item.priceKobo!=null?formatNaira(item.priceKobo):'Price on request';
      const spatialNote=item.spatialVerified?'Spatially verified ('+item.spatialReference+')':'Spatial coordinates not verified';
      if(detail)detail.textContent=(liveEstate?.name||'Published estate')+' · '+item.code+' · Available · '+size+' · '+price+' · '+spatialNote+'.';
    }else if(detail){selectedLivePlot=null;if(designHomeButton)designHomeButton.disabled=true;
      detail.textContent=mesh.userData.code+' · Concept-only plot placement. No live plot record is connected to this position; choose a published plot from the inventory selectors.';
    }
  }
  async function loadEstatePlots(slug){
    if(!apiBase||!slug)return;
    if(plotPicker){plotPicker.disabled=true;plotPicker.replaceChildren();}
    if(detail)detail.textContent='Loading published available plots…';
    try{
      const response=await fetch(apiBase+'/api/estates/'+encodeURIComponent(slug)+'/plots',{cache:'no-store',headers:{Accept:'application/json'}});
      if(!response.ok)throw new Error('Estate inventory request failed ('+response.status+')');
      const payload=await response.json();
      liveEstate=payload.estate||null;livePlots=Array.isArray(payload.plots)?payload.plots:[];
      const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent=livePlots.length?'Choose an available plot…':'No available plots published';plotPicker?.append(placeholder);
      livePlots.forEach(item=>{
        const option=document.createElement('option');option.value=item.id;
        const size=item.sizeSqm?' · '+item.sizeSqm+' m²':'';
        const price=item.priceKobo!=null?' · '+formatNaira(item.priceKobo):'';
        option.textContent=item.plotCode+size+price;plotPicker?.append(option);
      });
      if(plotPicker)plotPicker.disabled=livePlots.length===0;
      selected=null;selectedLivePlot=null;if(designHomeButton)designHomeButton.disabled=true;
      plots.forEach((mesh,index)=>{mesh.userData={code:'MODEL-'+String(index+1).padStart(2,'0'),status:'concept',source:'concept'};mesh.material.color.set(colors.concept);});
      // A business record is not a spatial plot. Only a survey-verified worldX/worldZ pair may create a live 3D parcel marker.
      livePlotMeshes.forEach(mesh=>plotGroup.remove(mesh));livePlotMeshes.length=0;
      livePlots.filter(item=>item.spatialVerified===true&&Number.isFinite(Number(item.worldX))&&Number(item.worldX)>=-500&&Number(item.worldX)<=500&&Number.isFinite(Number(item.worldZ))&&Number(item.worldZ)>=-303.514&&Number(item.worldZ)<=303.514&&typeof item.spatialReference==='string'&&item.spatialReference.trim()).forEach(item=>{
        const marker=new THREE.Mesh(new THREE.CylinderGeometry(1.35,1.35,.42,16),new THREE.MeshStandardMaterial({color:colors.available,roughness:.82,metalness:.08}));
        marker.position.set(Number(item.worldX),.22,Number(item.worldZ));marker.userData={code:item.plotCode,id:item.id,status:item.status,source:'live',sizeSqm:item.sizeSqm,priceKobo:item.priceKobo,worldX:Number(item.worldX),worldZ:Number(item.worldZ),worldRotation:Number(item.worldRotation)||0,spatialVerified:true,spatialReference:item.spatialReference,markerType:'verified-location-pin'};marker.rotation.y=THREE.MathUtils.degToRad(Number(item.worldRotation)||0);snapVerifiedPlotMarkerToTerrain(marker);
        marker.castShadow=true;marker.receiveShadow=true;plotGroup.add(marker);livePlotMeshes.push(marker);
      });
      if(detail)detail.textContent=livePlots.length?livePlots.length+' published available plot record(s) loaded; '+livePlotMeshes.length+' have verified spatial positions. Unmapped plots remain in the selector only.':(liveEstate?.name||'This estate')+' has no available plots published at the moment. Concept markers are not allocations.';
      if(inventoryNote)inventoryNote.textContent=liveEstate?.name?liveEstate.name+': '+livePlots.length+' available plot record(s) loaded. Refreshed '+new Date().toLocaleTimeString()+'. Plot positions in this 3D concept are illustrative and are not surveyed boundaries.':'No published estate inventory is available. Showing concept placeholders only.';
    }catch(error){
      liveEstate=null;livePlots=[];if(plotPicker){plotPicker.disabled=true;const option=document.createElement('option');option.value='';option.textContent='Inventory unavailable';plotPicker.append(option);}
      plots.forEach(mesh=>{mesh.userData={code:mesh.userData.code,status:'concept',source:'concept'};mesh.material.color.set(colors.concept);});
      if(detail)detail.textContent='Live plot inventory could not be loaded. No plot availability is being represented as verified.';
      if(inventoryNote)inventoryNote.textContent='Live inventory connection unavailable. Please refresh later or contact Boatswain. The 3D scene remains a concept model.';
      console.warn('[Boatswain 3D] Estate inventory unavailable:',error);
    }
  }
  async function loadOperationalFarmStock(){
    const panel=document.createElement('div');panel.id='boatswainOperationalStockStatus';panel.setAttribute('role','status');panel.style.cssText='position:absolute;z-index:6;left:12px;bottom:12px;max-width:min(420px,calc(100% - 24px));padding:8px 11px;border-radius:9px;background:#102a24e8;border:1px solid #d9b85d88;color:#fff;font:12px/1.4 system-ui;pointer-events:none;';panel.textContent='Operational farm ledger: checking verified stock…';mount.append(panel);
    if(!apiBase){panel.textContent='Operational farm ledger is not connected. Visible animals are demonstration models only.';window.__boatswainOperationalFarmStock={status:'unavailable',source:null,items:[]};return;}
    try{
      const response=await fetch(apiBase+'/api/farm/market',{cache:'no-store',headers:{Accept:'application/json'}});
      if(!response.ok)throw new Error('Farm inventory request failed ('+response.status+')');
      const payload=await response.json();const assets=Array.isArray(payload.assets)?payload.assets:[];
      const items=assets.map(asset=>({assetId:asset.id,code:asset.code,name:asset.displayName,category:asset.category,unit:asset.unit,onHandQuantity:Number(asset.balance?.onHandQuantity||0),lastMovementAt:asset.balance?.lastMovementAt||null}));
      window.__boatswainOperationalFarmStock={status:'loaded-read-only',source:'FarmInventoryBalance',updatedAt:new Date().toISOString(),items};
      const stocked=items.filter(item=>Number.isFinite(item.onHandQuantity)&&item.onHandQuantity>0);
      panel.textContent=stocked.length?'Operational farm ledger · recorded on-hand: '+stocked.map(item=>item.name+': '+item.onHandQuantity+' '+item.unit).join(' · ')+'. Physical counts are not independently confirmed by this screen.':'Operational farm ledger connected · no positive on-hand quantities are currently recorded. All visible animals are illustrative models, not physical stock.';
    }catch(error){
      window.__boatswainOperationalFarmStock={status:'unavailable',source:null,items:[],error:error.message};
      panel.textContent='Operational farm ledger unavailable · visible animals are illustrative only; no stock or ownership is inferred.';
      console.warn('[Boatswain 3D] Operational farm stock unavailable:',error);
    }
  }
  async function loadEstateInventory(){
    if(!apiBase){if(estatePicker){estatePicker.disabled=true;estatePicker.replaceChildren();const option=document.createElement('option');option.value='';option.textContent='Live inventory not configured';estatePicker.append(option);}if(inventoryNote)inventoryNote.textContent='Live estate inventory is not configured for this preview. Concept placeholders only; no live availability is shown.';return;}
    try{
      const response=await fetch(apiBase+'/api/estates',{cache:'no-store',headers:{Accept:'application/json'}});
      if(!response.ok)throw new Error('Published estate request failed ('+response.status+')');
      const payload=await response.json();const estates=Array.isArray(payload.estates)?payload.estates:[];
      if(estatePicker)estatePicker.replaceChildren();
      if(!estates.length){if(estatePicker){const option=document.createElement('option');option.value='';option.textContent='No published estates';estatePicker.append(option);estatePicker.disabled=true;}if(inventoryNote)inventoryNote.textContent='No published estates are available in the live inventory. Concept placeholders only.';return;}
      estates.forEach(estate=>{const option=document.createElement('option');option.value=estate.slug;option.textContent=estate.name+(estate.location?' · '+estate.location:'');estatePicker?.append(option);});
      if(estatePicker){estatePicker.disabled=false;estatePicker.value=estates[0].slug;}
      await loadEstatePlots(estates[0].slug);
    }catch(error){
      if(estatePicker){estatePicker.disabled=true;estatePicker.replaceChildren();const option=document.createElement('option');option.value='';option.textContent='Inventory unavailable';estatePicker.append(option);}
      if(inventoryNote)inventoryNote.textContent='Live estate inventory could not be reached. Concept placeholders only; no live availability is shown.';
      console.warn('[Boatswain 3D] Published estates unavailable:',error);
    }
  }
  document.querySelector('#estateExploreDistrict')?.addEventListener('click',()=>{
    const id=document.querySelector('#estateDistrictSelect')?.value,definition=districtDefinitions.find(item=>item.id===id),target=districtTargets.get(id);
    if(!definition||!target)return;
    stopTour();avatarWalking=false;movementKeys.clear();syncWalkControls();setStage(3);cameraGoal.copy(target);cameraGoal.y=.7;orbitGoal=0;tiltGoal=.7;distanceGoal=680;
    syncWalkControls();
    const status=document.querySelector('#estateDistrictStatus');if(status)status.textContent=definition.description+' Gross zone overview · internal blocks and access are conceptual planning geometry, not surveyed boundaries.';
  });
  document.querySelector('#estateMasterplanOverview')?.addEventListener('click',()=>{
    stopTour();avatarWalking=false;movementKeys.clear();syncWalkControls();setStage(3);cameraGoal.set(0,0,0);orbitGoal=0;tiltGoal=.9;distanceGoal=1120;
    const walkButton=document.querySelector('#estateWalkToggle');if(walkButton){walkButton.textContent='Walk as visitor';walkButton.setAttribute('aria-pressed','false');}
    const status=document.querySelector('#estateDistrictStatus');if(status)status.textContent='Whole estate overview · 150 proposed acres · 13 districts. Acreage follows the supplied concept schedule; site shape and exact positions await survey confirmation.';
  });
  estatePicker?.addEventListener('change',()=>loadEstatePlots(estatePicker.value));
  refreshInventoryButton?.addEventListener('click',async()=>{refreshInventoryButton.disabled=true;refreshInventoryButton.textContent='Refreshing…';try{await loadEstateInventory();}finally{refreshInventoryButton.disabled=false;refreshInventoryButton.textContent='Refresh inventory';}});
  plotPicker?.addEventListener('change',()=>{
    const item=livePlots.find(plot=>plot.id===plotPicker.value);
    if(!item)return;
    const mapped=livePlotMeshes.find(mesh=>mesh.userData.id===item.id);
    if(mapped){choose(mapped);return;}
    if(selected)selected.material.color.set(selected.userData.source==='live'?colors.available:colors.concept);
    selected=null;selectedLivePlot={id:item.id,code:item.plotCode,sizeSqm:item.sizeSqm,priceKobo:item.priceKobo,spatialVerified:false};
    if(designHomeButton)designHomeButton.disabled=false;
    const target=districtTargets.get('residential-estates');if(target){cameraGoal.copy(target);distanceGoal=680;setStage(3);}
    if(detail)detail.textContent=(liveEstate?.name||'Estate')+' · '+item.plotCode+' · Published available record. No verified spatial coordinates are recorded, so the 3D view shows the residential district overview only; this record is not placed on a concept marker.';
  });
  renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());
  renderer.domElement.addEventListener('pointerdown',e=>{dragging=true;dragMoved=false;dragButton=e.button;lastX=e.clientX;lastY=e.clientY;renderer.domElement.setPointerCapture?.(e.pointerId);});
  const endDrag=()=>{dragging=false;};
  renderer.domElement.addEventListener('pointerup',endDrag);
  renderer.domElement.addEventListener('pointercancel',endDrag);
  window.addEventListener('pointerup',endDrag);
  renderer.domElement.addEventListener('wheel',e=>{e.preventDefault();if(panoramicLook){camera.fov=Math.max(45,Math.min(90,camera.fov+e.deltaY*.035));camera.updateProjectionMatrix();}else distanceGoal=Math.max(10,Math.min(1400,distanceGoal+e.deltaY*.55));},{passive:false});
  renderer.domElement.addEventListener('touchstart',e=>{if(e.touches.length===2){pinching=true;pinchDistance=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);}},{passive:false});
  renderer.domElement.addEventListener('touchmove',e=>{if(e.touches.length===2){e.preventDefault();pinching=true;const next=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);if(panoramicLook){camera.fov=Math.max(45,Math.min(90,camera.fov+(pinchDistance-next)*.045));camera.updateProjectionMatrix();}else distanceGoal=Math.max(10,Math.min(1400,distanceGoal+(pinchDistance-next)*.12));pinchDistance=next;}},{passive:false});
  renderer.domElement.addEventListener('touchend',e=>{if(e.touches.length<2){pinching=false;pinchDistance=0;}},{passive:true});
  window.addEventListener('pointermove',e=>{
    if(!dragging||renderer.xr.isPresenting||pinching)return;
    const dx=e.clientX-lastX,dy=e.clientY-lastY;lastX=e.clientX;lastY=e.clientY;
    if(Math.abs(dx)+Math.abs(dy)>5)dragMoved=true;
    if(panoramicLook){panoramaYaw-=dx*.0045;panoramaPitch=Math.max(-Math.PI/2+.08,Math.min(Math.PI/2-.08,panoramaPitch+dy*.0045));camera.rotation.order='YXZ';camera.rotation.set(panoramaPitch,panoramaYaw,0);}
    else if(e.pointerType==='touch'||dragButton===0){if(avatarWalking){walkHeading-=dx*.005;walkPitch=Math.max(-.32,Math.min(.42,walkPitch+dy*.003));}else{orbitGoal-=dx*.006;tiltGoal=Math.max(.2,Math.min(1.2,tiltGoal+dy*.004));}}else if(dragButton===2){const pan=Math.max(.12,distance*.00065);cameraGoal.x=THREE.MathUtils.clamp(cameraGoal.x-dx*pan*Math.cos(orbit),-480,480);cameraGoal.z=THREE.MathUtils.clamp(cameraGoal.z+dx*pan*Math.sin(orbit),-285,285);cameraGoal.y+=dy*pan;}
  });
  renderer.domElement.addEventListener('click',e=>{
    if(dragMoved){dragMoved=false;return;}
    const rect=renderer.domElement.getBoundingClientRect();pointer.x=((e.clientX-rect.left)/rect.width)*2-1;pointer.y=-((e.clientY-rect.top)/rect.height)*2+1;
    raycaster.setFromCamera(pointer,camera);const animalHit=raycaster.intersectObjects(animalTargets,false)[0];if(animalHit){selectAnimal(animalHit.object);return;}const hit=raycaster.intersectObjects(plots)[0];if(hit)choose(hit.object);
  });
  const stageNames=['Natural site','Roads & infrastructure','Estate plots','Homes & farm community'];
  function setStage(value){
    stage=Math.max(0,Math.min(3,Number(value)||0));
    const slider=document.querySelector('#estateStage');if(slider)slider.value=String(stage);
    const label=document.querySelector('#estateStageLabel');if(label)label.textContent=stageNames[stage];
    plotGroup.visible=stage>=2;
    road.visible=stage>=1;
    farmAccessRoad.visible=stage>=1;
    footpath.visible=stage>=1;
    streetLights.visible=stage>=1;
    communityGroup.visible=stage>=3;
    farm.visible=stage>=3;
    landscapeGroup.visible=true;
  }
  function setCameraPreset(preset){
    avatarWalking=false;movementKeys.clear();syncWalkControls();
    const district=(id,fallback)=>districtTargets.get(id)||fallback;
    const presets={
      estate:{target:new THREE.Vector3(0,0,0),orbit:0,tilt:.78,distance:1120},
      farm:{target:district('livestock-aquaculture',new THREE.Vector3(-22,0,0)),orbit:-.25,tilt:.72,distance:185},
      community:{target:district('community-training',new THREE.Vector3(0,0,-10)),orbit:.25,tilt:.68,distance:145},
      plots:{target:district('residential-estates',new THREE.Vector3(0,0,0)),orbit:0,tilt:.78,distance:380}
    };
    const view=presets[preset]||presets.estate;cameraGoal.copy(view.target);orbitGoal=view.orbit;tiltGoal=view.tilt;distanceGoal=view.distance;
  }
  const tourStops=['estate','farm','community','plots'];
  function stopTour(){if(tourTimer){clearInterval(tourTimer);tourTimer=null;}const button=document.querySelector('#estateTour');if(button){button.textContent='Start guided tour';button.setAttribute('aria-pressed','false');}}
  function startTour(){if(tourTimer){stopTour();return;}tourIndex=0;const button=document.querySelector('#estateTour');if(button){button.textContent='Stop guided tour';button.setAttribute('aria-pressed','true');}const visit=()=>{const stop=tourStops[tourIndex%tourStops.length];setStage(stop==='farm'||stop==='community'?3:2);setCameraPreset(stop);tourIndex++;};visit();tourTimer=setInterval(visit,6500);}
  document.querySelector('#estateStage')?.addEventListener('input',e=>setStage(e.target.value));
  document.querySelector('#estateViewReset')?.addEventListener('click',()=>{stopTour();panoramicLook=false;const panoramaButton=document.querySelector('#estate360Toggle');if(panoramaButton){panoramaButton.textContent='Enter 360° view';panoramaButton.setAttribute('aria-pressed','false');}camera.fov=48;camera.updateProjectionMatrix();setCameraPreset('estate');setStage(2)});
  document.querySelector('#estate360Toggle')?.addEventListener('click',()=>{
    const button=document.querySelector('#estate360Toggle');panoramicLook=!panoramicLook;
    if(panoramicLook){
      stopTour();avatarWalking=false;movementKeys.clear();syncWalkControls();
      const direction=new THREE.Vector3();camera.getWorldDirection(direction);
      panoramaYaw=Math.atan2(-direction.x,-direction.z);panoramaPitch=Math.asin(Math.max(-1,Math.min(1,direction.y)));
      camera.fov=75;camera.updateProjectionMatrix();camera.rotation.order='YXZ';camera.rotation.set(panoramaPitch,panoramaYaw,0);
      if(button){button.textContent='Exit 360° view';button.setAttribute('aria-pressed','true');}
      if(detail)detail.textContent='360° look-around active from this viewpoint. Drag or swipe to look in every direction; use the wheel to adjust field of view.';
    }else{
      camera.fov=48;camera.updateProjectionMatrix();
      if(button){button.textContent='Enter 360° view';button.setAttribute('aria-pressed','false');}
      if(detail)detail.textContent='Interactive estate and farm view restored.';
    }
  });
  document.querySelector('#estateViewPlots')?.addEventListener('click',()=>{stopTour();setCameraPreset('plots');setStage(2)});
  document.querySelector('#estateViewFarm')?.addEventListener('click',()=>{stopTour();setCameraPreset('farm');setStage(3)});
  document.querySelector('#estateTour')?.addEventListener('click',startTour);
  document.querySelector('#estateWalkToggle')?.addEventListener('click',()=>{avatarWalking=!avatarWalking;if(!avatarWalking)movementKeys.clear();else{walkHeading=avatar.rotation.y||0;walkPitch=0;}syncWalkControls();if(avatarWalking){cameraGoal.set(avatar.position.x,0,avatar.position.z);distanceGoal=11;tiltGoal=.34;}else{distanceGoal=160;tiltGoal=.62;}});
  document.querySelector('#estateStartPoint')?.addEventListener('change',e=>setStartPoint(e.target.value));
  document.querySelector('#estateAvatarRole')?.addEventListener('change',e=>setAvatarRole(e.target.value));
  document.querySelector('#estateAvatarSkin')?.addEventListener('change',e=>setAvatarSkin(e.target.value));
  document.querySelector('#estateAvatarBuild')?.addEventListener('change',e=>setAvatarBuild(e.target.value));
  document.querySelector('#estateAvatarHair')?.addEventListener('change',e=>setAvatarHair(e.target.value));
  document.querySelector('#estateDesignHome')?.addEventListener('click',()=>{
    const plot=selectedLivePlot||(selected?.userData.source==='live'?{id:selected.userData.id,code:selected.userData.code,sizeSqm:selected.userData.sizeSqm}:null);
    if(!plot||!liveEstate){if(detail)detail.textContent='Choose a published live plot first, then open Home Designer. Concept-only plot markers cannot be attached to a property design.';return;}
    const params=new URLSearchParams({estateId:liveEstate.id||'',estateName:liveEstate.name||'',plotId:plot.id||'',plotCode:plot.code||'',plotSizeSqm:String(plot.sizeSqm||'')});
    window.location.href='./home-designer.html?'+params.toString();
  });
  refreshAnimalPicker();
  document.querySelector('#estateAnimalPicker')?.addEventListener('change',e=>{const target=animalTargets.find(mesh=>mesh.userData.animalId===e.target.value);if(target)selectAnimal(target);else activeAnimal=null;});
  document.querySelector('#estateFeedAnimal')?.addEventListener('click',()=>{void careForAnimal('feed')});
  document.querySelector('#estateWaterAnimal')?.addEventListener('click',()=>{void careForAnimal('water')});
  document.querySelector('#estateInspectAnimal')?.addEventListener('click',()=>{void careForAnimal('inspect')});
  document.querySelector('#estatePetAnimal')?.addEventListener('click',()=>{void careForAnimal('pet')});
  document.querySelector('#estateLoadCareHistory')?.addEventListener('click',async()=>{
    const list=document.querySelector('#estateCareHistory'),token=window.BoatswainGetAccessToken?.();
    if(!list)return;
    if(!token){list.replaceChildren(Object.assign(document.createElement('li'),{textContent:'Sign in to view your saved virtual farm interactions.'}));return;}
    list.replaceChildren(Object.assign(document.createElement('li'),{textContent:'Loading your saved activity…'}));
    try{
      const response=await fetch(apiBase+'/api/me/farm-world/interactions?limit=20',{headers:{Authorization:'Bearer '+token,Accept:'application/json'}});
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error||'Activity history could not be loaded.');
      const entries=Array.isArray(result.interactions)?result.interactions:[];
      list.replaceChildren();
      if(!entries.length){list.append(Object.assign(document.createElement('li'),{textContent:'No saved virtual farm interactions yet.'}));return;}
      entries.forEach(entry=>{
        const item=document.createElement('li');
        const when=entry.createdAt?new Date(entry.createdAt).toLocaleString():'Date unavailable';
        item.textContent=entry.animalType+' · '+entry.animalReference+' · '+entry.actionType+' · '+when;
        list.append(item);
      });
    }catch(error){list.replaceChildren(Object.assign(document.createElement('li'),{textContent:error.message}));}
  });
  document.querySelectorAll('[data-avatar-move]').forEach(button=>{const key=button.dataset.avatarMove;const release=()=>movementKeys.delete(key);button.addEventListener('pointerdown',e=>{e.preventDefault();movementKeys.add(key);if(avatarWalking)moveAvatar(1/30);try{button.setPointerCapture?.(e.pointerId)}catch(error){/* Pointer capture is optional in embedded and synthetic-input browsers. */}});['pointerup','pointercancel','lostpointercapture'].forEach(type=>button.addEventListener(type,release));window.addEventListener('pointerup',release);window.addEventListener('pointercancel',release);});
  window.addEventListener('keydown',e=>{const key=e.key.toLowerCase();if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(key)&&avatarWalking){movementKeys.add(key);e.preventDefault();}});
  window.addEventListener('keyup',e=>movementKeys.delete(e.key.toLowerCase()));
  document.querySelector('#estateFullscreen')?.addEventListener('click',async()=>{try{if(!document.fullscreenElement)await mount.requestFullscreen?.();else await document.exitFullscreen?.();}catch{if(detail)detail.textContent='Full-screen mode is not available in this browser.';}});
  const landscapeButton=document.querySelector('#estateLandscapeMode');
  const landscapeHint=document.querySelector('#estateLandscapeHint');
  const experienceShell=document.querySelector('.estate-experience .experience-shell');
  async function setLandscapeMode(enabled){
    if(!experienceShell||!landscapeButton)return;
    if(enabled){
      experienceShell.classList.add('landscape-mode');
      document.body.style.overflow='hidden';
      landscapeButton.textContent='Exit landscape mode';
      landscapeButton.setAttribute('aria-pressed','true');
      if(landscapeHint)landscapeHint.textContent='Landscape workspace is active. Rotate your phone sideways for the widest view; all controls remain available.';
      try{
        if(!document.fullscreenElement&&experienceShell.requestFullscreen)await experienceShell.requestFullscreen();
      }catch{}
      try{
        if(screen.orientation?.lock)await screen.orientation.lock('landscape');
      }catch{
        if(landscapeHint)landscapeHint.textContent='Landscape workspace is active. If your screen has not rotated, turn your device sideways manually. Your browser may not permit automatic orientation locking.';
      }
      resize();
    }else{
      experienceShell.classList.remove('landscape-mode');
      document.body.style.overflow='';
      landscapeButton.textContent='Enter landscape mode';
      landscapeButton.setAttribute('aria-pressed','false');
      try{screen.orientation?.unlock?.();}catch{}
      try{if(document.fullscreenElement)await document.exitFullscreen();}catch{}
      resize();
    }
  }
  landscapeButton?.addEventListener('click',()=>setLandscapeMode(!experienceShell?.classList.contains('landscape-mode')));
  document.addEventListener('fullscreenchange',()=>{
    if(!document.fullscreenElement&&experienceShell?.classList.contains('landscape-mode')){
      experienceShell.classList.remove('landscape-mode');
      document.body.style.overflow='';
      if(landscapeButton){landscapeButton.textContent='Enter landscape mode';landscapeButton.setAttribute('aria-pressed','false');}
      try{screen.orientation?.unlock?.();}catch{}
      resize();
    }
  });
  window.addEventListener('orientationchange',resize);
  window.addEventListener('keydown',e=>{
    if(e.key.toLowerCase()==='e'&&nearbyWorldAnchor&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)){
      e.preventDefault();window.__boatswainActivateWorldAnchor?.(nearbyWorldAnchor);return;
    }
  });
  window.addEventListener('keydown',e=>{if(!mount.contains(document.activeElement))return;const step=Math.max(2,Math.min(40,distance*.025));if(e.key==='ArrowLeft')cameraGoal.x=THREE.MathUtils.clamp(cameraGoal.x-step,-480,480);if(e.key==='ArrowRight')cameraGoal.x=THREE.MathUtils.clamp(cameraGoal.x+step,-480,480);if(e.key==='ArrowUp')cameraGoal.z=THREE.MathUtils.clamp(cameraGoal.z-step,-285,285);if(e.key==='ArrowDown')cameraGoal.z=THREE.MathUtils.clamp(cameraGoal.z+step,-285,285);if(e.key==='+'||e.key==='=')distanceGoal=Math.max(10,distanceGoal-10);if(e.key==='-')distanceGoal=Math.min(1400,distanceGoal+10);});
  const vrHost=document.querySelector('#estateVrButton');
  renderer.xr.addEventListener('sessionstart',()=>{
    panoramicLook=false;camera.fov=48;camera.updateProjectionMatrix();
    const panoramaButton=document.querySelector('#estate360Toggle');
    if(panoramaButton){panoramaButton.textContent='Enter 360° view';panoramaButton.setAttribute('aria-pressed','false');}
    if(detail)detail.textContent='VR session active. Look around by moving your headset; use the headset controls supported by your device to move through the scene.';
  });
  renderer.xr.addEventListener('sessionend',()=>{if(detail)detail.textContent='VR session ended. Standard estate controls are available again.';});
  if(vrHost){
    vrHost.textContent='Checking VR support…';
    if(!window.isSecureContext||!navigator.xr){vrHost.textContent='VR requires HTTPS and a WebXR-compatible browser/headset';vrHost.setAttribute('aria-disabled','true');}
    else if(typeof navigator.xr.isSessionSupported==='function'){
      navigator.xr.isSessionSupported('immersive-vr').then(supported=>{
        if(!supported){vrHost.textContent='No compatible VR headset detected';vrHost.setAttribute('aria-disabled','true');return;}
        vrHost.replaceChildren(VRButton.createButton(renderer));
      }).catch(()=>{vrHost.textContent='VR capability check failed; use 360° view instead';vrHost.setAttribute('aria-disabled','true');});
    }else{try{vrHost.append(VRButton.createButton(renderer));}catch{vrHost.textContent='VR unavailable in this browser';vrHost.setAttribute('aria-disabled','true');}}
  }
  function resize(){const w=mount.clientWidth||800,h=mount.clientHeight||470;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  new ResizeObserver(resize).observe(mount);resize();
  let previousFrameTimestamp=null;
  let smoothedFrameTimeMs=1000/60;
  let slowFrameSamples=0,healthyFrameSamples=0,qualityScale=1;
  const maximumPixelRatio=Math.min(devicePixelRatio,compactDevice?1.0:2);
  renderer.setAnimationLoop((timestamp)=>{
    if(isCompactPhonePortrait()){previousFrameTimestamp=Number.isFinite(timestamp)?timestamp:performance.now();return;}
    // Drive every moving system from elapsed wall-clock time, not a fixed
    // per-frame increment. Clamp long background-tab pauses to avoid jumps.
    const frameTimestamp=Number.isFinite(timestamp)?timestamp:performance.now();
    const rawFrameTimeMs=previousFrameTimestamp===null?1000/60:Math.max(0,frameTimestamp-previousFrameTimestamp);
    previousFrameTimestamp=frameTimestamp;
    const deltaSeconds=THREE.MathUtils.clamp(rawFrameTimeMs/1000,0,0.05);
    if(rawFrameTimeMs>0)smoothedFrameTimeMs+=(rawFrameTimeMs-smoothedFrameTimeMs)*0.12;
    if(smoothedFrameTimeMs>34){slowFrameSamples++;healthyFrameSamples=0;}else if(smoothedFrameTimeMs<23){healthyFrameSamples++;slowFrameSamples=0;}else{slowFrameSamples=0;healthyFrameSamples=0;}
    if(slowFrameSamples>=120&&qualityScale>.78){qualityScale=Math.max(.78,qualityScale-.1);renderer.setPixelRatio(maximumPixelRatio*qualityScale);slowFrameSamples=0;}
    if(healthyFrameSamples>=600&&qualityScale<1){qualityScale=Math.min(1,qualityScale+.1);renderer.setPixelRatio(maximumPixelRatio*qualityScale);healthyFrameSamples=0;}
    window.__boatswainFrameStats={
      frameTimeMs:rawFrameTimeMs,
      deltaSeconds,
      fps:smoothedFrameTimeMs>0?1000/smoothedFrameTimeMs:0,
      deltaClamped:rawFrameTimeMs>50,
      qualityScale,
      pixelRatio:renderer.getPixelRatio()
    };
    windmill.rotation.z-=0.72*deltaSeconds;
    fishSchool.rotation.y+=0.108*deltaSeconds;
    const animationSeconds=frameTimestamp/1000;
    animalRoots.forEach(root=>{
      const {object,animalType,basePosition,baseRotation,phase}=root;
      object.rotation.y=baseRotation.y+Math.sin(animationSeconds*.55+phase)*.035;
      if(animalType==='Fish'){object.position.x=basePosition.x+Math.sin(animationSeconds*.8+phase)*.12;object.position.z=basePosition.z+Math.cos(animationSeconds*.65+phase)*.08;}
      else object.position.y=basePosition.y+Math.sin(animationSeconds*1.4+phase)*.012;
    });
    if(worldInteractionPrompt&&window.__boatswainWorldAnchors?.length){
      const avatarPosition=avatar.getWorldPosition(new THREE.Vector3());
      const candidates=window.__boatswainWorldAnchors.map(anchor=>({anchor,position:anchor.object.getWorldPosition(new THREE.Vector3())}))
        .map(item=>({...item,distance:Math.hypot(item.position.x-avatarPosition.x,item.position.z-avatarPosition.z)}))
        .sort((left,right)=>left.distance-right.distance);
      const nearest=candidates[0];
      nearbyWorldAnchor=nearest&&nearest.distance<3.4?nearest.anchor:null;
      if(nearbyWorldAnchor){
        const data=nearbyWorldAnchor.object.userData||{};
        const label=({'home-design':'Home Designer','farm-zone':'Farm Barn','livestock-care':'Livestock Pens','crop-management':'Crop Fields','academy':'Farm Academy','property-management':'Property Desk','plot-selection':'Estate plot'})[data.boatswain_interaction_type]||'Estate facility';
        worldInteractionPrompt.firstChild.textContent='E · Interact with '+label;
        worldInteractionPrompt.style.display='flex';
      }else worldInteractionPrompt.style.display='none';
    }
    const careNow=performance.now();
    animalTargets.forEach(mesh=>{
      const info=mesh.userData;
      if(!info.carePulseUntil||!info.careBaseScale)return;
      const remaining=info.carePulseUntil-careNow;
      if(remaining<=0){mesh.scale.copy(info.careBaseScale);info.carePulseUntil=0;return;}
      const progress=1-remaining/850;
      mesh.scale.copy(info.careBaseScale).multiplyScalar(1+Math.sin(progress*Math.PI*4)*.065);
    });
    const target=new THREE.Vector3(0,0,0);
    let visitorMoving=false;
    if(!renderer.xr.isPresenting&&!panoramicLook){
      if(avatarWalking){visitorMoving=moveAvatar(deltaSeconds);cameraTarget.lerp(new THREE.Vector3(avatar.position.x,avatar.position.y+1.1,avatar.position.z),.16);camera.position.set(avatar.position.x+Math.sin(walkHeading)*4.2,avatar.position.y+2.35,avatar.position.z+Math.cos(walkHeading)*4.2);camera.lookAt(avatar.position.x-Math.sin(walkHeading)*2.2,avatar.position.y+1.48+walkPitch,avatar.position.z-Math.cos(walkHeading)*2.2);}
      else{cameraTarget.lerp(cameraGoal,.085);orbit+=(orbitGoal-orbit)*.085;tilt+=(tiltGoal-tilt)*.085;distance+=(distanceGoal-distance)*.085;camera.position.set(cameraTarget.x+Math.sin(orbit)*Math.cos(tilt)*distance,cameraTarget.y+Math.sin(tilt)*distance,cameraTarget.z+Math.cos(orbit)*Math.cos(tilt)*distance);camera.lookAt(cameraTarget);}
    }
    if(makeHumanMixer){setMakeHumanMotion(visitorMoving);makeHumanMixer.update(deltaSeconds);}
    if(window.__boatswainWorldMetrics)window.__boatswainWorldMetrics.overviewDistanceM=distanceGoal;
    renderer.render(scene,camera);
  });
  setStage(2);
  setCameraPreset('estate');
  // Start the authored GLB only after every runtime registry, collision list,
  // plot marker helper and animation callback has been initialized.
  window.addEventListener('resize',startAuthoredWorldLoad);
  window.addEventListener('orientationchange',startAuthoredWorldLoad);
  startAuthoredWorldLoad();
  window.__boatswainEstateAvatar=avatar;
  window.__boatswainEstateReady=true;
  void loadEstateInventory();
  void loadOperationalFarmStock();
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stopTour();movementKeys.clear();avatarWalking=false;syncWalkControls();}});
  } catch (error) {
    console.error('[Boatswain 3D] Unable to initialize the interactive scene:', error);
    mount.replaceChildren();
    const fallback = document.createElement('p');
    fallback.style.cssText = 'padding:24px;color:#173c2d;background:#f5f7f2;border-radius:12px';
    fallback.textContent = 'The 3D experience could not start on this device. Please enable WebGL, update your browser, or use a device with graphics acceleration. You can still browse the estate and farm pages below.';
    mount.append(fallback);
  }
}
