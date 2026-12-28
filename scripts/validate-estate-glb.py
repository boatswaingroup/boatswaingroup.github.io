#!/usr/bin/env python3
"""Validate the authored Boatswain estate GLB and its interaction metadata."""
import json
import struct
import sys
from collections import Counter
from pathlib import Path

path = Path(sys.argv[1] if len(sys.argv) > 1 else "assets/3d/boatswain-estate.glb")
data = path.read_bytes()
if len(data) < 20 or data[:4] != b"glTF":
    raise SystemExit("Invalid GLB header")
version, declared_length = struct.unpack_from("<II", data, 4)
if version != 2 or declared_length != len(data):
    raise SystemExit(f"Invalid GLB version/length: version={version}, declared={declared_length}, actual={len(data)}")
json_length, chunk_type = struct.unpack_from("<I4s", data, 12)
if chunk_type != b"JSON" or 20 + json_length > len(data):
    raise SystemExit("GLB JSON chunk is missing or malformed")
document = json.loads(data[20:20 + json_length].decode("utf-8").rstrip(" \\t\\r\\n"))
if document.get("asset", {}).get("version") != "2.0":
    raise SystemExit("GLB asset version must be 2.0")
nodes = document.get("nodes", [])
meshes = document.get("meshes", [])
if not nodes or not meshes:
    raise SystemExit("Authored estate GLB must contain scene nodes and meshes")
animal_ids = {}
animal_types = Counter()
anchor_ids = set()
for node in nodes:
    extras = node.get("extras") or {}
    animal_id = extras.get("animalId")
    animal_type = str(extras.get("animalType", "")).upper()
    if animal_id and animal_type:
        animal_ids[str(animal_id)] = animal_type
    anchor_id = extras.get("boatswain_interaction_id")
    if anchor_id:
        anchor_ids.add(str(anchor_id))
for animal_type in animal_ids.values():
    animal_types[animal_type] += 1
expected = {"COW": 4, "HORSE": 3, "CHICKEN": 20, "FISH": 24}
if animal_types != Counter(expected):
    raise SystemExit(f"Unexpected authored animal metadata: {dict(animal_types)}; expected {expected}")
if len(anchor_ids) < 6:
    raise SystemExit(f"Expected at least 6 named interaction anchors, found {len(anchor_ids)}")

# Visual-production acceptance checks: every residential concept parcel must be
# exported as volumetric geometry, with real tarred streets, crop beds and lights.
names = [str(node.get("name", "")) for node in nodes]
parcel_count = sum("raised 3D land parcel" in name for name in names)
if parcel_count < 25:
    raise SystemExit(f"Expected at least 25 volumetric residential parcels, found {parcel_count}")
for required in (
    "Road | dark asphalt wearing course",
    "Main entrance | estate name sign",
    "Farm pond | water surface",
):
    if not any(required in name for name in names):
        raise SystemExit(f"Missing required 3D estate feature: {required}")
crop_beds = sum("Crop field | raised loam bed" in name for name in names)
if crop_beds < 7:
    raise SystemExit(f"Expected at least 7 raised crop beds, found {crop_beds}")
street_lamps = sum("Street light | glowing diffuser" in name for name in names)
if street_lamps < 6:
    raise SystemExit(f"Expected at least 6 3D streetlight diffusers, found {street_lamps}")
if not document.get("images") or not document.get("textures"):
    raise SystemExit("GLB must embed PBR surface images and textures")
print(
    f"Validated GLB: {len(nodes)} nodes, {len(meshes)} meshes, "
    f"{len(anchor_ids)} interaction anchors, {parcel_count} volumetric plots, "
    f"{crop_beds} raised crop beds, {street_lamps} streetlights, "
    f"{len(document.get('textures', []))} PBR textures, animals={dict(animal_types)}"
)
