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
