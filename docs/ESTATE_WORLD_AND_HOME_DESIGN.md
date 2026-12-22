# Boatswain Estate World and Home Design

## Visitor experience
The estate experience provides a landscape-mode workspace, estate/plot selectors, a procedural visitor avatar, selectable starting locations (entrance, selected plot, farm compound and home community), keyboard movement (W/A/S/D or arrow keys), and a touch direction pad. Visitor appearance controls change the avatar's work role and skin tone.

## Farm interaction
The 3D farm contains selectable cow, chicken, horse and fish demonstration meshes. Selecting an animal and using Feed, Give Water, Inspect or Pet changes its local visual state and records an interaction count. Signed-in customers can save and view these virtual actions in their private account history. This is a browser demonstration only: it does not write livestock inventory, health, feeding schedules, water records, costs or wallet transactions to the backend.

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

## Estate district navigation update

The interactive estate scene now includes a conceptual 13-district layer using the supplied 150-acre allocation schedule: crop plantations (62 acres), residential estates (25), roads/green corridors (18), livestock/aquaculture (10), feed mill (4), greenhouse/nursery (5), market/abattoir (6), farm input market (2), storage/cold chain (5), energy farm (3), water/biogas (3), waste management (2), and community/training (5). Users can choose a district, fly the camera to its concept marker, or return to the whole-estate overview.

These are navigable concept markers and simple illustrative facility forms, not a survey-derived layout. The source reference's stated 150-acre total is approximately 607,028 m²; another supplied graphic's 1,500,000 m² label conflicts and requires owner/survey confirmation. The 13 acreage figures are the concept schedule, not proof of actual site dimensions or facility construction.

## Linked cloud home design

The Home Designer cloud payload now carries estate ID and plot ID. The Supabase API validates that the estate is published and that the plot belongs to that estate, then stores the relationship on the customer's design project. Project lists show the linked plot code, and loading a saved project restores its estate/plot banner and metadata.

## Virtual animal interactions

Signed-in visitors can save FEED/WATER/INSPECT/PET interactions for the demonstration animals to a private append-only account history through the authenticated API. This is a record of a virtual world action only; it does not update the operational farm inventory, animal health, feed stores, staff activity or service-cost ledgers. The new Supabase migration must be applied and the Edge Function redeployed before this account-history route is available in production.
