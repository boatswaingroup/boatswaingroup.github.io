# Boatswain 13-District Digital Twin — Production Architecture

**Status:** engineering blueprint and first runtime timing correction  
**Scope:** a 150-acre development portion within the owner's 500-acre total landholding; Game World runtime; human and livestock animation; asset production, delivery and data integration. The remaining 350 acres are outside this project's current development scope.

This document separates what the repository currently contains from what must be produced and verified. It is not a claim that the complete estate, survey, rigs or live operational data already exist.

## 1. Production software strategy

Use a single source-of-truth pipeline rather than four competing scene projects.

| Tool | Boatswain responsibility | Authoritative output |
|---|---|---|
| Blender | Master estate scene, terrain, roads, parcels, buildings, farm structures, vegetation, modular props, procedural district generation, UVs, PBR materials, asset validation and packaging | Editable .blend source; USD for scene exchange; GLB/glTF for web runtime |
| Autodesk Maya | Specialist biped/quadruped/bird/fish rigging, skin weighting, motion-capture cleanup, animation retargeting, corrective deformation and animation review | USD/FBX animation interchange; baked GLB clips for runtime |
| Cinema 4D | Optional motion-design, animated wayfinding/signage, investor/estate presentation sequences and selected art-directed animation | USD/FBX/GLB as supported; rendered video for non-interactive marketing |
| MakeHuman | Parametric human base meshes and proportion variants; exported character source is passed through Blender/Maya for production rigging and retargeting | Versioned, rigged humanoid GLB with named animation clips |
| Three.js runtime | Browser/mobile renderer, input, physics integration, district streaming, animation state machines, picking and interaction UI | Runtime only; never the authoring source of geometry or legal property facts |

### Interchange rules

- **OpenUSD** is the editable interchange format for scene composition and layered artist handoffs. Preserve source units, transforms, hierarchy, material assignments and animation intent.
- **GLB/glTF** is the delivery format for browser and mobile runtime. Export only optimized runtime-ready geometry, textures, skeletons, animation clips and named interaction metadata.
- Use FBX only when a specialist tool's rig or motion workflow requires it. Treat FBX as an interchange file, not the final runtime package.
- Use Alembic only for baked vertex caches where skeletal animation is not appropriate.
- Every deliverable keeps its editable source, export settings, dependencies, licence/provenance and validation report.

No proprietary software subscription or third-party asset purchase is assumed. Maya and Cinema 4D are optional production workstations; Blender remains sufficient for the base pipeline and must keep working if those applications are unavailable.

## 2. The 13 proposed districts

The total real landholding is 500 acres (approximately 2,023,428.21 m²). This project develops only a 150-acre portion (approximately 607,028.46 m²); the remaining 350 acres (approximately 1,416,399.75 m²) are not part of the current development scope. The following 13-district schedule applies only to that 150-acre portion. The owner has authorized a 1,000 m × 607.028 m 1:1 metric reference envelope for this project area. The Blender scene uses that exact area, a perimeter, 12 m collector-road framework, entrance boulevard and district wayfinding anchors. This authorization establishes the dimensional reference; it does not provide corner coordinates, a coordinate reference system, surveyed contours or cadastral district polygons. Those details must not be invented or represented as surveyed. The current rectangle is the agreed modelling envelope, while its placement and internal district geometry remain design geometry pending coordinate control.

| ID | District | Proposed acres |
|---|---|---:|
| crop-plantations | Crop plantations | 62 |
| residential-estates | Residential estates | 25 |
| roads-green-corridors | Roads and green corridors | 18 |
| livestock-aquaculture | Livestock and aquaculture | 10 |
| feed-mill | Feed mill | 4 |
| greenhouse-nursery | Greenhouse and nursery | 5 |
| market-abattoir | Market and abattoir | 6 |
| farm-input-market | Farm input market | 2 |
| storage-cold-chain | Storage and cold chain | 5 |
| energy-farm | Energy farm | 3 |
| water-biogas | Water and biogas | 3 |
| waste-management | Waste management | 2 |
| community-training | Community and training | 5 |
| **Total** | | **150** |

### District construction requirement

Each district must become a genuine navigable spatial cell, not a floating label or a small pad. Each district needs:

1. A surveyed/georeferenced boundary polygon and elevation surface.
2. Terrain mesh with correct height, drainage and walkable slope data.
3. Connected roads, paths, bridges and service access.
4. Authored buildings and infrastructure with interior/exterior entry points where appropriate.
5. Vegetation, farm beds, water, utilities and site furniture appropriate to its use.
6. A collision/navigation representation separate from high-detail render geometry.
7. Named, stable interaction anchors and a data binding to the corresponding application records.
8. District-level LODs, occlusion and independently loadable asset bundles.

Do not stretch the current 76 m × 58 m local demonstration scene to imply it represents the entire 150-acre site. The approved 150-acre dimensions can be used now for 1:1 modelling. Coordinate reference system, corner coordinates, plot schedule and elevation data are still needed before the model can be georeferenced or its internal parcel geometry certified.

### District streaming layout

Recommended runtime package structure:

- `assets/3d/world/site-manifest.json`: site version, CRS, unit scale, origin, district bounds and package hashes.
- `assets/3d/world/districts/<district-id>/district.json`: district metadata, bounds, spawn points, routes, interaction IDs and asset bundle references.
- `assets/3d/world/districts/<district-id>/lod0.glb`: nearby/high detail.
- `assets/3d/world/districts/<district-id>/lod1.glb`: mid-distance.
- `assets/3d/world/districts/<district-id>/lod2.glb`: distant simplified geometry.
- `assets/3d/world/shared/...`: reusable materials, vegetation, furniture and shared props.
- `assets/3d/characters/...`: humanoids and rigs.
- `assets/3d/animals/<species>/<asset-version>/...`: species models, rigs and animation clips.

The runtime loads the start district and adjacent cells first, then streams cells based on avatar position and camera visibility. It unloads distant high-detail geometry while retaining lightweight navigation and district metadata. Use hysteresis to avoid repeated load/unload thrashing.

## 3. Humanoid movement and physics

The runtime now uses measured renderer frame time with a bounded delta, and the visitor movement controller is constrained to the full 1,000 m × 607.028 m project envelope. Blender-authored collision metadata is exported with static building/fence meshes and converted to simplified world-space AABBs in Three.js. The controller performs horizontal clearance checks and allows axis sliding when a diagonal move is blocked. The camera far plane is 3,200 m, the estate overview starts at approximately 1,120 m, and district overview views use Blender-authored district-entry anchors rather than the old 76 m demonstration coordinates.

This is a meaningful full-scale navigation foundation, not a complete physics or pathfinding system. The current collision implementation is static AABB clearance, not Rapier, a full capsule controller, a navmesh or dynamic rigid-body simulation.

### Required production implementation

- Use a fixed-step physics simulation (target 60 Hz) with an accumulator; render/interpolate at the actual display frame rate. Clamp catch-up steps after tab suspension.
- Integrate a maintained browser physics engine such as Rapier 3D for rigid bodies, capsule character controller, slopes, steps, grounding, friction, collision groups and trigger volumes.
- Use a capsule collider for the humanoid, not the visual mesh. Keep the capsule grounded and prevent penetration through buildings, fences, animals and terrain.
- Build a simplified collision mesh or authored collider volumes from Blender metadata. Never use every high-poly render mesh as a physics collider.
- Use navigation meshes or validated walkable surfaces for pathfinding and guided tours. District boundaries, closed gates and restricted operational areas must be respected.
- Implement acceleration, deceleration, turn smoothing, gravity, jump only if designed, stair/step handling, slope limits, fall recovery, animation root-motion policy and camera collision.
- Keep keyboard, touch joystick, gamepad and future XR input mapped to one normalized movement command interface.
- Pause or reset the accumulator when the tab is hidden; do not allow a large time jump on return.
- Expose diagnostics for frame time, simulation steps, dropped/capped time, collider contacts and current district.

### Humanoid asset and animation requirements

- Generate approved human proportions and appearance variants in MakeHuman.
- Rig and clean the skeleton in Blender or Maya. Standardize bone names, axes, bind pose, scale and root orientation.
- Deliver at minimum: idle, walk, fast walk/run, start, stop, turn-in-place, turn-left/right, crouch, inspect, point, interact, carry, climb/step and fall/recover where needed.
- Use animation retargeting and foot-contact correction. Prevent foot sliding and ground penetration.
- Keep the avatar root controlled by the physics controller. Do not allow animation root motion to fight the physics controller.
- Blend actions using a state machine and measured simulation velocity, with cross-fades and upper-body action layers.
- Do not report MakeHuman as active until the actual rigged runtime GLB and required clips load successfully.

## 4. Livestock animation system

The current Blender scene contains demonstration animal meshes but does not create armatures, weighted skins or animation actions. Selection and a scale pulse are not a production animal animation system.

### Species-specific asset requirements

| Species | Core animation states |
|---|---|
| Cattle | idle breathing, head turn, graze, chew, drink, walk, trot, turn, lie down, rise, feed interaction |
| Horses | idle, ear/head movement, graze, walk, trot, canter, turn, drink, grooming and handling |
| Chickens | peck, scratch, idle, walk, run, wing flap, drink, feed and perch |
| Fish | swim cycle, tail/body undulation, turn, schooling, surface/feed response |

Each animal needs a real rig (or a documented efficient procedural rig for small schooling fish), weighted deformation, species-appropriate animation clips, contact points and collision bounds. Use animation LOD: full skeletal animation nearby, reduced-rate/simple cycles at medium distance, and impostor/instanced representation at far distance.

### Operational data contract

A rendered animal must carry a stable `animal_id` and a species/type. The runtime may display operational state supplied by the backend, but it must never invent inventory, ownership, health or care completion. Virtual feed/water animations are presentation events only. A real care record must be submitted through an authenticated, authorized API action and saved with actor, timestamp, animal/lot, care type and evidence where required.

The existing demonstration animals must remain explicitly marked as non-operational visual assets until matched to verified farm inventory.

## 5. True digital-twin data model

The 3D world is a spatial view of authoritative business records, not the source of truth for them.

Every world object receives a stable ID and typed relation:

- Site → district → block/zone → parcel/plot → building/unit.
- Farm zone → pen/pond/field → livestock lot/individual animal or crop batch.
- Infrastructure → asset record → maintenance/work order.
- Human character → authenticated user or staff profile only when authorized.
- Interaction anchor → application route/API resource and required permission.

For every parcel, keep surveyed polygon, area, plot number, title/ownership status, allocation status, price/payment plan and documents in the database. The 3D scene displays this data; it cannot make an unavailable plot available or assign ownership.

For livestock, the backend remains authoritative for physical stock, lot/individual IDs, location, care plan, status, purchase, sale and ledger entries. Customer buy/sell quantities must be validated transactionally against available operational stock.

### Spatial coordinate contract

- Authoring units: metres.
- Blender authoring axes: X/Y horizontal, Z up.
- Runtime glTF axes: Y up, with a documented export transform.
- Site coordinates: retain the official survey CRS and a local origin transform. Never silently discard georeferencing.
- Every asset manifest records unit scale, origin, axis conversion, bounds and source survey revision.

### Digital-twin status labels

Show whether data is **survey verified**, **business-system verified**, **illustrative**, **pending review** or **stale**. The UI must distinguish a visual concept from an approved parcel, actual inventory or verified asset. Display last synchronization time and data-source health.

## 6. Asset delivery and quality gates

Every asset pull request must include:

- Editable source file and deterministic export recipe.
- Runtime GLB, textures and animation clips.
- Stable object IDs and required custom metadata.
- Polygon/vertex/texture budgets and LODs.
- File-size report and dependency list.
- Preview render and turntable/animation review where applicable.
- Automated validation report: missing textures, invalid transforms, non-manifold geometry where relevant, missing rigs/clips, duplicate IDs, scale errors and out-of-bounds objects.
- Licence/provenance record for purchased, scanned or externally sourced material.

Use content hashes and semantic asset versions. Do not replace a working asset with an unreviewed export. Keep the previous approved version available for rollback. Use compressed textures (KTX2/Basis where the runtime pipeline supports them), mesh compression and instancing where suitable.

## 7. Performance targets and testing

These are engineering targets to validate on real devices, not current measured results:

- Desktop: target 60 FPS at the agreed quality profile.
- Recent mid-range mobile: target stable 30 FPS minimum, with 60 FPS as an optimization goal.
- Frame-time diagnostics: 16.7 ms budget for 60 FPS; 33.3 ms for 30 FPS.
- No unbounded frame delta after background/foreground transitions.
- Stream the start district without downloading the full estate.
- Provide low/medium/high quality presets, dynamic resolution and reduced shadow/foliage density on constrained devices.
- Test iOS Safari, Android Chrome, desktop Chromium, keyboard, touch, gamepad and supported XR headsets separately.
- Test navigation routes through all 13 districts, blocked paths, slopes, gates, stairs, water boundaries, collision, respawn and district transitions.
- Test animal animation states and care-record authorization independently of the renderer.
- Verify the digital twin against survey and business records; screenshot similarity alone is not proof.

## 8. Delivery phases

1. **Foundation and correctness:** real frame-time diagnostics, fixed-step physics, capsule controller, collider pipeline, MakeHuman runtime asset contract and animation test harness.
2. **Survey and masterplan ingestion:** establish site CRS/origin, import approved boundary/elevation/road/plot data, reconcile the 13-district schedule.
3. **District production:** build each district as modular, separately streamable Blender assets with LODs and interaction metadata.
4. **Character production:** MakeHuman base assets, Maya/Blender rig cleanup, retargeting, locomotion and interaction state machine.
5. **Animal production:** species rigs and animation libraries, runtime state machines and operational-care API events.
6. **Digital twin integration:** bind parcels, facilities, inventory and work orders to authenticated backend records.
7. **Optimization and device validation:** profiling, memory budgets, real iPhone/Android checks, recovery and XR validation.
8. **Production acceptance:** route and task tests, artist sign-off, data reconciliation and rollback rehearsal.

## 9. Blocking source data and acceptance dependencies

The following cannot responsibly be fabricated by an animation script:

- Official site boundary and survey CRS.
- Topographic/elevation survey and drainage constraints.
- Approved 13-district masterplan with measured polygons and road/access plan.
- Verified plot/parcel schedule and property records.
- Building drawings/BIM/CAD references where physical accuracy is required.
- Approved livestock species/breeds, reference footage and operational stock mapping.
- MakeHuman character direction and approved animation/motion references.
- Device performance baseline and minimum supported phone specifications.

The user has instructed the team not to wait for survey uploads. Work therefore proceeds using the 1,000 m × 607.028 m planning envelope and clearly marked concept geometry. The team can build a true-scale-by-area navigable concept and robust engine, but cannot certify cadastral accuracy, legal plot boundaries, exact district footprints, contours or drainage without authoritative survey data.

## 10. Immediate repository implementation

The current branch begins with the first correctness fix: the Game World renderer now measures elapsed frame time, clamps unusually large deltas, reports frame-time/FPS diagnostics, and uses the same delta for humanoid movement, fish/windmill motion and MakeHuman animation mixer updates. The browser smoke test checks that measured frame timing is present and valid.

This is the start of the production migration, not a claim that the physics engine, 13 completed districts, MakeHuman character or animal rigs are already delivered.

## 10. Owner-approved 150-acre gross zoning model

The full real landholding is 500 acres. The estate master scene models only the current 150-acre development portion, using the owner's authorized 1:1 metric planning envelope of 1,000 m × 607.028 m (approximately 607,028.46 m²). The remaining 350 acres are excluded from this project's current 3D development scope. The Blender scene now creates 13 contiguous conceptual land-use bands. Each band's depth is derived from its assigned acreage using 1 acre = 4,046.8564224 m² and the fixed 1,000 m site width. The 13 gross allocations total exactly 150 acres and their footprints close over the 607.028 m site depth. They do not represent or allocate the other 350 acres of the 500-acre holding.

| District | Gross allocation |
|---|---:|
| Crop Plantations | 62 acres |
| Residential Estates | 25 acres |
| Roads & Green Corridors | 18 acres |
| Livestock & Aquaculture | 10 acres |
| Feed Mill | 4 acres |
| Greenhouse & Nursery | 5 acres |
| Market & Abattoir | 6 acres |
| Farm Input Market | 2 acres |
| Storage & Cold Chain | 5 acres |
| Energy Farm | 3 acres |
| Water & Biogas | 3 acres |
| Waste Management | 2 acres |
| Community & Training | 5 acres |
| **Total** | **150 acres** |

These are **gross concept zoning footprints**, not surveyed parcel boundaries. The collector roads, secondary access, drainage, green corridors and service routes must be coordinated inside this gross land-use budget; they must not be counted as additional land outside the 150-acre envelope. The bands provide a first area-proportional spatial framework, not the final best-fit site masterplan: individual districts still require internal subdivision into operational blocks, roads, setbacks, buffers, building pads, drainage and landscape zones. Final geometry must be refined for practical adjacency, access, environmental separation and operational flow while preserving each approved area allocation.

The synthetic terrain mesh and zoning surfaces use the same procedural relief function so the coloured district footprints follow the rendered ground. This relief is a visualization aid, not measured topography. The 1:1 dimensions and gross acreage totals are owner-authorized implementation references for the 150-acre project portion only; the remaining 350 acres are out of scope; georeferenced boundary bearings, corner coordinates, levels and cadastral parcel lines have not been provided.

