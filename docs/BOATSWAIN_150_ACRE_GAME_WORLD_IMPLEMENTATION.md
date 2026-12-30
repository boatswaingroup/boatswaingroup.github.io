# Boatswain 150-Acre Game World — Implementation Notes

**Landholding:** 500 acres total.  
**Current digital-twin project:** 150 acres only (1,000 m × 607.028 m, 1:1 metric planning envelope).  
**Outside current scope:** 350 acres. No geometry or land-use assumptions are made for those 350 acres.

## Implemented in this change set

### Full-scale navigation and camera
- Three.js camera far plane: 3,200 m.
- Estate overview starts at approximately 1,120 m, so the complete project envelope can be framed.
- Movement bounds cover X ±499.25 m and Z ±302.75 m, with a small safety inset from the perimeter.
- District overview navigation reads the 13 Blender-authored district-entry anchors instead of using the former 76 m demonstration coordinates.
- Wheel, pinch, keyboard pan and district overview zoom operate across the expanded world range.

### Static collision
- Blender exports `boatswain_collision` extras on tagged building walls, selected fence components, gate piers and perimeter walls.
- The runtime turns those tagged meshes into simplified world-space AABBs.
- Visitor movement checks a 0.58 m horizontal clearance radius, respects the site boundary and slides along an unblocked axis when diagonal movement is obstructed.
- Roads and ground surfaces are intentionally not collision obstacles.

**Not yet implemented:** Rapier physics, capsule grounding, slope/stair handling, dynamic rigid bodies, navmesh/pathfinding, camera collision and complete gate-state logic. Static AABBs are the current foundation, not a finished physics engine.

### Internal district programme
The gross district bands still sum to exactly 150 acres. Internal facilities and access are built inside those bands, not added as extra land. The generator now adds:
- Crop production beds and irrigation laterals.
- Residential home clusters and shared access courts.
- Green-corridor planting nodes.
- Livestock shelters, paddock rails and troughs.
- Feed-mill hall and silos.
- Greenhouse bays and growing benches.
- Produce-market halls, covered stalls and a separate abattoir service block.
- Farm-input/veterinary store.
- Cold-chain warehouses and reserve silos.
- Solar-panel arrays.
- Water reservoir, biogas tanks and pump house.
- Waste sorting shed and compost bays.
- Farm academy and community classroom.

These are **conceptual internal layouts**. Exact block areas, road hierarchy, environmental setbacks, drainage, utilities and final facility counts still need a professional masterplan review. They are not survey or construction drawings.

## Verified business data

### Estate plots
Migration `20261230130000_boatswain_plot_spatial_verification.sql` adds optional `worldX`, `worldZ`, `worldRotation`, `spatialReference`, `spatialVerified`, verification timestamp and verifier fields to `Plot`. All plots default to unverified. The plot API exposes those fields.

An active administrator can save or verify a plot's position through:

`PATCH /api/staff/estates/:estateId/plots/:plotId/spatial-location`

The API rejects coordinates outside the 1,000 m × 607.028 m project envelope and requires a spatial reference before verification. The 3D client creates a small verified-location pin only when the record has verified coordinates and a spatial reference. This is a point location, not a surveyed parcel boundary or polygon; the plot area is not used to invent a square shape. Published but unmapped plots remain selectable in the business inventory and are shown only with a district overview. They are never assigned to illustrative parcel markers.

No plot coordinates have been fabricated. Existing plot records remain unmapped until an approved measured/verified schedule is entered.

### Farm stock
The Game World reads the existing read-only `/api/farm/market` endpoint. Recorded on-hand quantities come from `FarmInventoryBalance`. The Game World labels them as ledger quantities; this read-only display does not independently confirm a physical stocktake. Blender animal models are explicitly `visualOnly`; names such as Cow 1 or Fish 1 do not represent physical livestock IDs, holdings or available stock. When the ledger is unavailable or has no positive stock, the UI says so instead of displaying demonstration counts.

The Game World does not itself execute purchases, sales or care completion. Those remain authenticated backend transactions and operational records.

## Animation and mobile performance
- Blender animal root groups receive small procedural idle movement for visual life.
- Renderer pixel ratio is reduced after sustained frame times above approximately 34 ms and restored only after sustained frame times below approximately 23 ms.
- Frame-time and quality-scale diagnostics remain available in `window.__boatswainFrameStats`.

This does not mean species-specific skeletal rigs or MakeHuman production character assets are complete. Nor does CI prove real iPhone Safari or Android hardware performance.

## Automated acceptance added
Repository regression checks cover:
- 1:1 project camera and movement bounds.
- Static collision metadata and collision probes.
- Thirteen district anchors.
- The 500 / 150 / 350 acre scope distinction.
- Internal district programme generation without changing gross acreages.
- Plot spatial verification defaults and admin-only verification route.
- Farm ledger read-only integration and the no-fabricated-stock fallback.

CI browser tests use desktop Chromium/SwiftShader and simulated conditions. Physical iOS Safari, physical Android, sustained thermal/performance testing, complete navigation routes and professional survey sign-off remain separate acceptance tasks.
