# Boatswain Group — Blender 3D production pipeline

## Production standard

- **`.blend`** is the editable source of truth for every master scene.
- **`.glb` (glTF 2.0 binary)** is the delivery format for the browser, Three.js and supported mobile clients.
- **`.mhm`** may be used as an upstream MakeHuman character authoring file, but characters must be rigged, textured and exported as `.glb` for runtime use.
- **FBX** is an interchange format when a specialist character/animation pipeline requires it; it is not the preferred web delivery format.

Do not attempt to load `.blend` files in the browser. Blender is the authoring and baking environment; Three.js loads optimized `.glb` assets.

## Generate the starter master scene

Install Blender 4.2 or newer, then run from the repository root:

```bash
npm run build:3d
```

The command writes:
- `assets/3d/boatswain-estate.blend` — editable Blender master.
- `assets/3d/boatswain-estate.glb` — runtime scene for Three.js.

Equivalent direct command:

```bash
blender --background --python blender/boatswain_estate_scene.py -- \
  --blend-output assets/3d/boatswain-estate.blend \
  --glb-output assets/3d/boatswain-estate.glb
```

The generated scene contains a metric site base, access roads, conceptual plot grid, representative residences, community pavilion, tropical landscape, farm compound, barn, crop rows, pond and demonstration livestock pens. It is a procedural starter scene, not a finished surveyed development or a substitute for architect-approved construction drawings.

## Asset rules for production

1. Keep one editable master `.blend` per estate, building, farm zone or character.
2. Apply transforms, use real-world metre dimensions and name objects/collections semantically.
3. Use PBR materials; pack or explicitly document external textures before delivery.
4. Use glTF-compatible materials and avoid Blender-only shader nodes in runtime assets.
5. Export separate logical assets where practical (site, buildings, vegetation, props, characters) so mobile clients can stream or hide zones.
6. Create LODs and texture atlases for mobile; keep high-resolution hero assets separate from low-cost distant assets.
7. Rig animated people and animals with glTF-compatible skeletons and animation clips. Use consistent naming such as `Idle`, `Walk`, `Work`, `Feed`, and `Interact`.
8. Keep plot IDs and inventory status in application data, not embedded as authoritative values in the model.
9. Do not present conceptual plot positions as surveyed coordinates. Import verified survey/CAD/GIS geometry before using the scene for allocation, legal documents or construction.
10. Optimize and validate each GLB on desktop, iOS Safari, Android Chrome and the target WebXR headset.

## Recommended asset structure

```text
blender/
  boatswain_estate_scene.py
assets/3d/
  estate/
    source/       # editable .blend masters (artist-managed)
    runtime/      # optimized .glb assets
  farm/
    source/
    runtime/
  characters/
    source/
    runtime/
```

The starter generator currently writes into `assets/3d/` for simplicity. As production assets are approved, move them into the domain folders and update the asset manifest.

## Current implementation boundary

The Blender-authored estate master is committed at `assets/3d/boatswain-estate.blend`, with its runtime delivery at `assets/3d/boatswain-estate.glb` and a preview render beside them. `assets/estate-experience.js` loads this GLB as the primary environment and hides the older procedural estate/farm geometry after a successful load. The procedural scene remains a compatibility fallback if the GLB cannot be fetched or parsed; the visitor avatar and live plot-selection proxies remain application-controlled.

The estate scene has been further developed with a subdivided, gently contoured terrain surface, an articulated arrival opening in the perimeter boundary, gate piers and sign panel, facade surrounds and porch elements for the representative buildings, tropical palms and layered ornamental planting, and additional barn cladding/roof details. These authored details improve the visual language and spatial readability, but they do not turn the starter scene into a construction-ready architectural model.

The committed model is still a concept scene, not a surveyed cadastral plan. Do not use its plot geometry for legal allocation, pricing, construction or title documents. Replace conceptual geometry only with approved survey/CAD/GIS data.

### MakeHuman character runtime

The browser loader requests `assets/3d/characters/runtime/visitor.glb` and mounts it under the existing avatar movement root. The Blender importer accepts MakeHuman-exported FBX/OBJ/GLB files; `.mhm` is an authoring descriptor and must first be opened/exported from MakeHuman. When no `visitor.glb` is present, the built-in avatar remains the fallback. The repository currently contains the importer and source instructions, but no visitor character export.


## Lifelike estate and farmland production standard

The Game World is being developed as a walkable, cinematic-realism environment. Its geometry must be three-dimensional throughout: the terrain has relief; each residential parcel has a raised land surface, curbs and corner markers; streets have a sub-base, asphalt wearing course, kerbs, pavements, lane markings, crossings and drainage details; and agricultural areas use raised beds, furrows, irrigation channels and crop meshes. Buildings, boundary walls, gates, street furniture, water and vegetation are authored geometry rather than flat map symbols.

The current authored scene pass adds:
- 25 raised 3D residential concept parcels, with visible perimeter curbs, posts, planting and entrance aprons.
- Dark tarred carriageways, secondary residential streets, sidewalks, kerbs, centre/edge markings, a pedestrian crossing and storm drains.
- Warm LED streetlight housings and diffusers on modeled poles.
- Raised cultivated soil beds, crop foliage, visible irrigation furrows and machinery headlands.
- Embedded UV-mapped surface colour maps for grass, asphalt, soil, concrete, rendered walls, terracotta roofing and barn finishes.
- More complete house openings and facade details: window frames, glazing, mullions, sills, lintels, door surround/leaf, roof ridge, fascia, foundation and damp-proof course.
- A dedicated 3D Home Designer walkthrough with textured wall/floor/roof finishes, extruded floor slabs, detailed door/window openings and walk-mode exploration.

**Scale limitation that must remain visible:** the current detailed local scene spans approximately 76 m × 58 m (about 1.09 acres). It is not the complete 150-acre development. The wider masterplan must be built as a separate site-scale terrain and district layout, using the verified site boundary and the approved land-use plan. Do not stretch this small local scene and present it as a 150-acre model.

### Reference-led modelling approach

Real-world reference images guide proportions, materials, planting patterns, road details and environmental composition. The team should use photographs and scans only when the source licence and capture permissions allow it. A photograph can guide a model or be converted into a PBR material; a single image does not provide reliable hidden geometry or measured dimensions. For geometry reconstruction, use multiple overlapping views, photogrammetry or LiDAR/depth capture where available, then clean and retopologize the result in Blender. Keep the editable .blend, source images, licence/provenance notes, texture maps and optimized GLB together in the asset pipeline.

The reference direction is tropical contemporary residential architecture, Nigerian estate streetscapes, integrated crop-and-water farm layouts, and the layered set construction used in high-quality animated environments. Do not copy copyrighted film/cartoon characters, proprietary assets or exact movie scenes. Build original Boatswain assets with a coherent material palette and a slightly cinematic, approachable presentation while retaining believable human scale and architecture.

Useful workflow references:
- Blender's Photorealistic Environments and Photogrammetry conference talk explains photo-to-3D reconstruction and PBR surface workflows: https://www.youtube.com/watch?v=flb8RP8F8_E
- Blender Studio's Assembling the World documents modular set layers and procedural geometry for paths and water: https://studio.blender.org/blog/dogwalk-assembling-the-world/
- A practical large-world Blender breakdown covers reference gathering, terrain, buildings, roads, atmosphere and vegetation scattering: https://www.youtube.com/watch?v=DiUf4D8ICnk
- Realistic Nigerian estate streetscape references: https://www.thisdaylive.com/2024/07/15/ogun-state-releases-limited-units-of-the-pmb-estate-out-for-subscription/
- Integrated agricultural beds, greenhouses and water reference: https://agriscapeicl.co.tz/

### Home design and physical-build alignment

The Home Designer is intended to take a user from plot selection and measured floor plan through walls, doors, windows, room finishes, floor levels, stairs, roof form, furniture, lighting, landscape and a navigable 3D walkthrough. The 3D model should be generated from the same dimensional design data used for the plan and quantities, rather than maintained as a separate illustration. The user's model should be exportable as a GLB for presentation and as structured design data for later BIM/CAD and quantity-surveyor workflows.

A near-identical physical result requires a verified site survey and plot polygon, correct scale, architect-approved plans, structural and MEP coordination, specified materials, a reviewed BOQ, and construction QA. Until those are supplied and professionally checked, the in-app design remains a visual/concept model. Do not claim it is construction-ready or guarantee that a rendered result will match a completed building.

### Performance and acceptance gates

- Check that every parcel is selectable and has visible volumetric geometry, not only an invisible hit target.
- Check asphalt, paving, curbs, road markings, drainage, water, crop beds, boundary details, buildings and streetlights in both daylight and night presets.
- Keep hero assets detailed; use LODs, instancing, texture atlases and streamed districts for distant vegetation and mobile devices.
- Test the same exported GLB in desktop Chromium, iOS Safari and Android Chrome. Verify mobile frame rate, memory use, load time, touch controls and WebGL context recovery.
- Keep surveyed parcel dimensions, legal availability and ownership in the application database; GLB geometry and interaction extras are not an authority for allocation or title.
