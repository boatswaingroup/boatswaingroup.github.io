"""Import MakeHuman-exported characters into Blender and publish runtime GLB assets.

MakeHuman .mhm files are character-project descriptors, not mesh interchange files.
Open the .mhm in MakeHuman, export the character as FBX (preferred) or OBJ/GLB,
then place the export in assets/3d/characters/source. This script performs the
Blender-side import, scene cleanup, axis/unit normalization and GLB export.
"""
import argparse
import os
import sys
from pathlib import Path
import bpy

SUPPORTED = {".fbx", ".obj", ".glb", ".gltf"}


def args_after_double_dash():
    raw = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--input-dir", default="assets/3d/characters/source")
    parser.add_argument("--output-dir", default="assets/3d/characters/runtime")
    return parser.parse_args(raw)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def import_model(path: Path):
    ext = path.suffix.lower()
    if ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=str(path), use_anim=True)
    elif ext == ".obj":
        if hasattr(bpy.ops.wm, "obj_import"):
            bpy.ops.wm.obj_import(filepath=str(path))
        else:
            bpy.ops.import_scene.obj(filepath=str(path))
    elif ext in {".glb", ".gltf"}:
        bpy.ops.import_scene.gltf(filepath=str(path))
    else:
        raise ValueError("Unsupported character export: " + ext)


def export_character(source: Path, output: Path):
    clear_scene()
    import_model(source)
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError("No mesh found after importing " + str(source))
    # Blender scene convention: X east/west, Y north/south, Z elevation;
    # glTF exporter performs the required Y-up runtime coordinate conversion.
    for obj in bpy.context.scene.objects:
        if obj.type in {"MESH", "ARMATURE"}:
            obj["boatswain_source"] = "MakeHuman export" if "human" in source.name.lower() else source.name
            obj["coordinate_system"] = "Blender XYZ metres; Z-up; glTF Y-up on export"
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(output), export_format="GLB", export_apply=False,
        export_skins=True, export_animations=True, export_morph=True,
        export_materials="EXPORT", export_yup=True,
    )
    print("CHARACTER_GLTF_EXPORT_OK", source, "->", output)


def main():
    args = args_after_double_dash()
    source_dir = Path(args.input_dir)
    output_dir = Path(args.output_dir)
    source_dir.mkdir(parents=True, exist_ok=True)
    inputs = sorted(p for p in source_dir.iterdir() if p.is_file() and p.suffix.lower() in SUPPORTED)
    mhm_files = sorted(source_dir.glob("*.mhm"))
    if mhm_files:
        print("MakeHuman project files found. Export each .mhm from MakeHuman to FBX/OBJ first:")
        for item in mhm_files:
            print("MAKEHUMAN_PROJECT_REQUIRES_EXPORT", item)
    if not inputs:
        print("No exported character meshes found; MakeHuman source projects are preserved.")
        return
    # The browser runtime requests one stable canonical avatar path. Prefer
    # an explicitly named visitor export; otherwise use the first sorted export
    # as the default visitor while preserving every source-specific GLB too.
    visitor_source = next((p for p in inputs if p.stem.lower() == "visitor"), inputs[0])
    for source in inputs:
        export_character(source, output_dir / (source.stem + ".glb"))
    visitor_output = output_dir / "visitor.glb"
    source_output = output_dir / (visitor_source.stem + ".glb")
    if source_output != visitor_output:
        import shutil
        shutil.copy2(source_output, visitor_output)
        print("CANONICAL_VISITOR_GLTF_OK", source_output, "->", visitor_output)
    if not visitor_output.is_file() or visitor_output.stat().st_size < 20:
        raise RuntimeError("MakeHuman runtime did not produce assets/3d/characters/runtime/visitor.glb")


if __name__ == "__main__":
    main()
