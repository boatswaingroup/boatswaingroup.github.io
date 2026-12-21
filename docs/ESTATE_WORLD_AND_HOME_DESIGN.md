# Boatswain Estate World and Home Design

## Visitor experience
The estate experience provides a landscape-mode workspace, estate/plot selectors, a procedural visitor avatar, selectable starting locations (entrance, selected plot, farm compound and home community), keyboard movement (W/A/S/D or arrow keys), and a touch direction pad. Visitor appearance controls change the avatar's work role and skin tone.

## Farm interaction
The 3D farm contains selectable cow, chicken, horse and fish demonstration meshes. Selecting an animal and using Feed or Give Water changes its local visual state and shows an interaction count. This is a browser demonstration only: it does not write livestock inventory, health, feeding schedules, water records, costs or wallet transactions to the backend.

## Plot-linked home design
A published live plot selected from the estate inventory can be passed to `home-designer.html`. The designer receives estate ID/name, plot ID/code and published plot area in its URL context, displays the selected plot and carries that context into local design JSON. The 3D walkthrough displays an approximate square area outline when plot area is available.

The outline is derived from area only. It is not the actual plot width/depth, surveyed boundary, orientation, setback plan or cadastral geometry. Concept markers without a live plot record cannot be passed as a property selection.

## Home-design capabilities
The existing designer supports multi-level concept plans, wall segments, room boundaries and polygons, doors, windows, room labels, furniture, stairs, voids, indicative area and cost summaries, local drafts, cloud project integration when configured, imported GLB assets, 3D walkthrough, scene animation and GLB export.

## Production requirements still outstanding
- Replace procedural estate props and visitor avatar with professionally authored, optimized PBR/GLB assets and rigged human/animal animation.
- Load a verified site survey, terrain model, road layout, plot polygons, utilities, building footprints and georeferenced coordinates.
- Connect animal care to authenticated livestock records, inventory, feed stock, schedules, staff permissions and audit events.
- Connect home designs to live plot ownership/reservation rules, survey dimensions, architect review and construction estimates.
- Validate performance and interaction on physical iOS/Android devices, desktop browsers and supported VR headsets.
- Obtain qualified architect, surveyor and structural engineer review before treating any design as build-ready.

The 3D scene, plot outline and home designer are concept tools; none certifies plot boundaries, legal title, planning approval, structural safety or construction documentation.
