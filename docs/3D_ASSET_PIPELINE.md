# Boatswain 3D asset production standard

## Source of truth and coordinate convention

- **Blender is the master scene and rendering environment.** Editable scenes are saved as `.blend`; browser/mobile runtime assets are exported as glTF 2.0 binary `.glb`.
- Blender authoring coordinates are metric: **X = east/west, Y = north/south, Z = elevation (Z-up)**. Keep this convention for estate survey points, plot corners, building footprints, doors, furniture, crops, animal pens and avatar spawn points.
- The glTF exporter converts Blender's Z-up scene to glTF's Y-up convention. Three.js/glTF runtime coordinates therefore use X = east/west, Y = elevation, Z = north/south. Do not manually rotate exported GLBs a second time.
- Plot boundaries and district footprints currently marked *concept* are not cadastral survey data. Replace them with approved survey coordinates before allocation or legal documents refer to them.

## MakeHuman (.mhm) character workflow

A `.mhm` file is a MakeHuman character project/configuration file. It stores character choices and references to MakeHuman assets; it is not a standalone polygon mesh that Blender can directly import as geometry.

1. Open the project in MakeHuman and confirm the correct body, clothes, hair, materials and rig.
2. Export the character to **FBX with skeleton/skin and animation data** where available. OBJ is acceptable for static props but does not preserve a character rig. GLB is also accepted.
3. Put the export in `assets/3d/characters/source/`. Keep the original `.mhm` and any required source project assets alongside it for repeatability.
4. Run:

   `blender --background --factory-startup --python blender/import_makehuman_character.py -- --input-dir assets/3d/characters/source --output-dir assets/3d/characters/runtime`

5. Review the resulting GLB in Blender and in the game before promoting it. Verify feet contact the ground, scale, rig deformation, materials, facial details, animation clips and mobile performance.

The importer accepts FBX, OBJ, GLB and glTF exports. It deliberately reports `.mhm` files rather than pretending that Blender natively imports them.

## Realistic render standard

Use Blender for authored geometry, UVs, PBR materials, physically based lighting, camera composition, shadows, ambient occlusion and still/animation rendering. Keep high-detail source meshes in `.blend`; create game-ready LODs and compressed textures for GLB. Prefer baked lighting/lightmaps or carefully budgeted real-time lights on mobile. The game renderer should load GLB assets; it must not attempt to load a `.blend` or `.mhm` file.

## Validation gates before publishing

- Blender background build exits successfully and produces non-empty `.blend` and `.glb` files.
- Validate GLB JSON header/version and verify at least one scene, node and mesh exist.
- Check bounding boxes, dimensions, material slots, texture references, skeletons and animation clips.
- Run Selenium Chromium checks for asset loading, orientation gate, 3D viewport, touch navigation and no console errors.
- Test iOS Safari and Android devices separately; WebGL/WebXR support varies. Do not promise VR on unsupported browsers.
- Treat animals and inventory as visual props only unless they are explicitly connected to verified operational inventory records. Do not infer stock or prices from 3D models.
