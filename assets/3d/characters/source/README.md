# MakeHuman character source assets

Keep editable MakeHuman `.mhm` projects and their required MakeHuman asset references in this folder when supplied.

For automated Blender conversion, export the character from MakeHuman as **FBX** (preferred, with armature/skin and animation) and name the export `visitor.fbx`. Place it here. The build workflow imports it through `blender/import_makehuman_character.py` and exports:

`assets/3d/characters/runtime/visitor.glb`

The game runtime automatically loads that GLB into its existing avatar movement root. If no character export is present, the built-in placeholder avatar remains as a compatibility fallback.

Do not commit licensed third-party character packs unless their licence permits redistribution. Keep original `.mhm` files for editing; Blender does not treat `.mhm` as a mesh interchange format.
