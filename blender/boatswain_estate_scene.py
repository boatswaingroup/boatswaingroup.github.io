"""
Boatswain Group — procedural Blender master scene
Run:
  blender --background --python blender/boatswain_estate_scene.py -- \
    --blend-output assets/3d/boatswain-estate.blend \
    --glb-output assets/3d/boatswain-estate.glb

The .blend is the editable source of truth. The .glb is the optimized runtime
handoff for Three.js. The owner's total landholding is 500 acres; this scene
models only the 150-acre current development portion. Dimensions are in metres;
internal parcel geometry remains conceptual design geometry.
"""
import argparse
import math
import os
import sys
import bpy
from mathutils import Vector


def args_after_double_dash():
    raw = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--blend-output", default="assets/3d/boatswain-estate.blend")
    parser.add_argument("--glb-output", default="assets/3d/boatswain-estate.glb")
    parser.add_argument("--render-output", default="assets/3d/boatswain-estate-preview.png")
    parser.add_argument("--skip-render", action="store_true", help="Skip the non-runtime preview render")
    return parser.parse_args(raw)


def material(name, color, roughness=0.72, metallic=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def assign(obj, mat):
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_baked_surface_texture(mat, name, base_rgb, roughness, variation=.07):
    """Create a small tileable photo-like colour texture embedded in the GLB."""
    import random
    size=256
    image=bpy.data.images.new(name+" | baked PBR colour",width=size,height=size,alpha=True)
    rng=random.Random(sum(ord(ch) for ch in name))
    pixels=[]
    for py in range(size):
        for px in range(size):
            u=px/size;v=py/size
            wave=(math.sin(math.tau*u*9)+math.sin(math.tau*v*7)+math.sin(math.tau*(u+v)*13))/3
            grain=(rng.random()-.5)*variation
            shade=max(.62,min(1.35,1+wave*variation*.55+grain))
            pixels.extend((min(1,base_rgb[0]*shade),min(1,base_rgb[1]*shade),min(1,base_rgb[2]*shade),1.0))
    image.pixels.foreach_set(pixels)
    image.update()
    tex=bpy.data.materials.get(mat.name).node_tree.nodes.new("ShaderNodeTexImage")
    tex.name=name+" | packed surface map"
    tex.image=image
    tex.interpolation="Linear"
    uv=mat.node_tree.nodes.new("ShaderNodeTexCoord")
    mat.node_tree.links.new(uv.outputs["UV"],tex.inputs["Vector"])
    bsdf=mat.node_tree.nodes.get("Principled BSDF")
    mat.node_tree.links.new(tex.outputs["Color"],bsdf.inputs["Base Color"])
    # Keep a physically sensible roughness for each surface class.
    bsdf.inputs["Roughness"].default_value=roughness
    try:
        image.pack()
    except RuntimeError:
        # Generated images are already stored inside the .blend datablock.
        pass
    return image


def bevel(obj, amount=0.08, segments=3):
    mod = obj.modifiers.new("Soft manufactured edges", "BEVEL")
    mod.width = amount
    mod.segments = segments
    obj.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL")
    return obj


def cube(name, location, scale, mat, bevel_amount=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    assign(obj, mat)
    lower_name = name.lower()
    if ("collision |" in lower_name or " | walls" in lower_name or
            "farm barn | body" in lower_name or "farm fence" in lower_name or
            "pen | gate" in lower_name or "perimeter | low rendered wall" in lower_name or
            "stone gate pier" in lower_name):
        obj["boatswain_collision"] = True
        obj["boatswain_collision_kind"] = "static-aabb"
    if bevel_amount:
        bevel(obj, bevel_amount)
    return obj


def cylinder(name, location, radius, depth, mat, vertices=24):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=location)
    obj = bpy.context.object
    obj.name = name
    assign(obj, mat)
    lower_name = name.lower()
    if "farm fence" in lower_name or "perimeter" in lower_name or "gate pier" in lower_name:
        obj["boatswain_collision"] = True
        obj["boatswain_collision_kind"] = "static-aabb"
    return obj


def cone(name, location, radius1, radius2, depth, mat, vertices=8):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius1, radius2=radius2, depth=depth, location=location)
    obj = bpy.context.object
    obj.name = name
    assign(obj, mat)
    return obj


def create_house(name, x, y, width, depth, wall, roof):
    # Metric residential shell with a raised plinth, rendered facade and pitched roof.
    cube(name + " | foundation", (x, y, 0.2), (width + .55, depth + .55, .4), concrete, .07)
    cube(name + " | damp proof course", (x, y, .43), (width + .12, depth + .12, .09), roof_dark, .018)
    cube(name + " | walls", (x, y, 1.95), (width, depth, 3.0), wall, .045)
    # Gabled roof planes and visible ridge cap.
    ridge = 4.05
    half = depth / 2 + .22
    for sign in (-1, 1):
        panel = cube(name + " | pitched roof", (x, y + sign * half / 2, ridge - .16),
                     (width + .72, half * 1.48, .24), roof, .035)
        panel.rotation_euler[0] = math.radians(sign * 34)
        cube(name + " | roof fascia", (x, y + sign * (depth / 2 + .12), 3.55),
             (width + .78, .16, .22), timber, .025)
    cube(name + " | ridge cap", (x, y, 4.12), (width + .78, .18, .16), roof_dark, .04)
    # Front door with surround, step and transom.
    cube(name + " | entrance step", (x, y - depth / 2 - .35, .24), (1.45, .62, .22), path_mat, .035)
    cube(name + " | entrance surround", (x, y - depth / 2 - .075, 1.45), (1.16, .16, 2.2), timber, .025)
    cube(name + " | entrance door", (x, y - depth / 2 - .17, 1.42), (.92, .075, 2.0), timber, .025)
    cylinder(name + " | door handle", (x + .34, y - depth / 2 - .23, 1.4), .035, .06, selected_mat, 12)
    # Proper recessed glazing with frames, mullions and sills.
    for side in (-1, 1):
        wx = x + side * width * .28
        wy = y - depth / 2 - .085
        cube(name + " | window frame", (wx, wy, 2.15), (1.12, .16, 1.02), timber, .025)
        cube(name + " | window glazing", (wx, wy - .09, 2.15), (.91, .045, .81), glass, .012)
        cube(name + " | window mullion vertical", (wx, wy - .12, 2.15), (.045, .035, .82), path_mat)
        cube(name + " | window mullion horizontal", (wx, wy - .12, 2.15), (.92, .035, .045), path_mat)
        cube(name + " | window sill", (wx, wy - .14, 1.62), (1.2, .26, .12), concrete, .025)
        cube(name + " | window lintel", (wx, wy - .10, 2.68), (1.2, .18, .12), concrete, .025)
    # Gutters and downpipes make the roofline read as a buildable house.
    for side in (-1, 1):
        cylinder(name + " | rainwater downpipe", (x + side * (width / 2 + .12), y - depth / 2 - .13, 1.75), .045, 3.15, roof_dark, 12)




def create_plot_parcel(row, col, x, y):
    """A volumetric, walkable parcel with raised soil, curbs, corner posts and entry path."""
    # Slightly crown the soil surface so each parcel reads as a real land surface.
    half_x, half_y = 1.92, 1.86
    verts = [
        (x-half_x,y-half_y,.17),(x+half_x,y-half_y,.17),
        (x+half_x,y+half_y,.17),(x-half_x,y+half_y,.17),
        (x-half_x,y-half_y,.30),(x+half_x,y-half_y,.30),
        (x+half_x,y+half_y,.30),(x-half_x,y+half_y,.30),
        (x,y,.36)
    ]
    faces = [(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),
             (4,5,8),(5,6,8),(6,7,8),(7,4,8),(0,3,2,1)]
    mesh=bpy.data.meshes.new("Residential plot %02d-%02d parcel mesh"%(row,col))
    mesh.from_pydata(verts,[],faces);mesh.materials.append(plot_mat);mesh.update()
    uv_layer=mesh.uv_layers.new(name="UVMap")
    for polygon in mesh.polygons:
        for loop_index in polygon.loop_indices:
            vertex_index=mesh.loops[loop_index].vertex_index
            vx,vy,_=verts[vertex_index]
            uv_layer.data[loop_index].uv=((vx-(x-half_x))/ (2*half_x),(vy-(y-half_y))/(2*half_y))
    parcel=bpy.data.objects.new("Plot %02d-%02d | raised 3D land parcel"%(row,col),mesh)
    bpy.context.collection.objects.link(parcel)
    bevel_mod=parcel.modifiers.new("Parcel softened earth edge","BEVEL");bevel_mod.width=.025;bevel_mod.segments=2
    # Four substantial corner markers and a low concrete boundary curb.
    for dx in (-half_x,half_x):
        for dy in (-half_y,half_y):
            cube("Plot %02d-%02d | corner boundary post"%(row,col),(x+dx,y+dy,.58),(.13,.13,.82),concrete,.018)
    for dy in (-half_y,half_y):
        cube("Plot %02d-%02d | concrete boundary curb"%(row,col),(x,y+dy,.34),(3.86,.09,.22),concrete,.025)
    for dx in (-half_x,half_x):
        cube("Plot %02d-%02d | concrete boundary curb"%(row,col),(x+dx,y,.34),(.09,3.72,.22),concrete,.025)
    # A visible paved pedestrian threshold connects each plot to the estate path.
    cube("Plot %02d-%02d | entrance apron"%(row,col),(x,y-half_y-.30,.22),(1.35,.62,.12),path_mat,.025)
    # Low hedging on the rear and side edges, leaving the front access open.
    for dx in (-1.25,0,1.25):
        create_shrub(x+dx,y+half_y+.16,.32)
    for dy in (-.7,.7):
        create_shrub(x-half_x-.14,y+dy,.30)
        create_shrub(x+half_x+.14,y+dy,.30)


def create_asphalt_road():
    """Layered tarred carriageway with kerbs, pedestrian sidewalks and road markings."""
    cube("Road | compacted sub-base",(0,0,-.12),(6.2,55,.24),concrete)
    cube("Road | dark asphalt wearing course",(0,0,.015),(5.6,54,.12),asphalt_mat,.025)
    for side in (-1,1):
        x=side*3.0
        cube("Road | raised concrete kerb",(x,0,.12),(.22,54,.24),concrete,.035)
        cube("Road | paved sidewalk",(side*4.0,0,.06),(1.65,54,.12),path_mat,.025)
        cube("Road | verge",(side*5.05,0,.015),(.48,54,.05),grass,.02)
        # Tactile/visual edge stripe on each side of the asphalt.
        cube("Road | edge line",(side*2.55,0,.083),(.075,53,.012),road_line_mat)
    for z in range(-25,26,5):
        cube("Road | broken centre line",(0,z,.083),(.10,2.25,.014),road_line_mat)
    # Raised pedestrian crossing at the main entrance.
    for x in (-1.8,-1.2,-.6,0,.6,1.2,1.8):
        cube("Road | entrance zebra crossing",(x,-22.8,.09),(.34,2.1,.018),road_line_mat)
    # Stormwater drains and grates along the carriageway edges.
    for z in (-18,-6,6,18):
        for side in (-1,1):
            cube("Road | storm drain",(side*2.78,z,.10),(.22,.62,.035),roof_dark,.015)
            for n in range(4):
                cube("Road | drain grate",(side*2.78-.08+n*.052,z,.125),(.018,.52,.012),concrete)


def create_crop_field():
    """Raised cultivation beds, furrows, irrigation laterals and visibly varied crop canopies."""
    soil_mat=material("Farm | rich cultivated loam",(.22,.13,.065),.98)
    leaf_a=material("Farm | young crop leaves",(.12,.31,.075),.91)
    leaf_b=material("Farm | mature crop leaves",(.22,.43,.10),.9)
    for row in range(7):
        y=-1+row*1.25
        cube("Crop field | raised loam bed",(-27.3,y,.20),(9.4,.78,.30),soil_mat,.12)
        cube("Crop field | irrigation furrow",(-27.3,y+.52,.105),(9.4,.20,.08),water,.025)
        for col in range(12):
            x=-31.7+col*.8
            stem=cylinder("Crop | stem",(x,y,.63),.035,.78,leaf_a,7)
            for side in (-1,1):
                leaf=None
                bpy.ops.mesh.primitive_uv_sphere_add(segments=8,ring_count=5,radius=1,location=(x+side*.16,y,.62+((col+row)%3)*.035))
                leaf=bpy.context.object;leaf.name="Crop | broad leaf";leaf.scale=(.24,.09,.055)
                leaf.rotation_euler[1]=side*.35;assign(leaf,leaf_a if (row+col)%2 else leaf_b)
        # End-of-row field access track.
    cube("Farm | machinery headland",(-27.3,-2.0,.09),(10.8,.75,.16),road_mat,.04)
    cube("Farm | machinery headland",(-27.3,7.5,.09),(10.8,.75,.16),road_mat,.04)


def sphere_obj():
    return None

def create_tree(x, y, scale=1.0):
    cylinder("Tree trunk", (x, y, .8 * scale), .17 * scale, 1.6 * scale, bark, 10)
    for z, radius in ((1.75, 1.0), (2.45, .78), (3.0, .52)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=radius * scale,
                                             location=(x, y, z * scale))
        crown = bpy.context.object
        crown.name = "Broadleaf canopy"
        crown.scale.z = 1.15
        assign(crown, foliage)



def create_site_terrain():
    """A gently contoured, subdivided tropical site surface with a natural edge."""
    verts, faces = [], []
    # Owner-approved 150-acre 1:1 metric modelling envelope: 1,000 m x 607.028 m.
    # No georeferenced corner coordinates or surveyed elevation surface were supplied.
    site_width, site_depth = 1000.0, 607.028
    nx, ny = 160, 98
    for j in range(ny + 1):
        y = -site_depth/2 + site_depth * j / ny
        for i in range(nx + 1):
            x = -site_width/2 + site_width * i / nx
            # Low-relief tropical planning terrain; synthetic until surveyed contours arrive.
            z = .85 * math.sin(x * .0065) * math.cos(y * .008) + .42 * math.sin((x + y) * .011)
            z *= min(1.0, max(.2, (site_width/2 - abs(x)) / 35), max(.2, (site_depth/2 - abs(y)) / 28))
            verts.append((x, y, z - .015))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + 1, a + nx + 2, a + nx + 1))
    mesh = bpy.data.meshes.new("Contoured tropical terrain mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(grass)
    mesh.update()
    uv_layer=mesh.uv_layers.new(name="UVMap")
    for polygon in mesh.polygons:
        for loop_index in polygon.loop_indices:
            vertex_index=mesh.loops[loop_index].vertex_index
            vx,vy,_=verts[vertex_index]
            uv_layer.data[loop_index].uv=((vx+500)/1000*24,(vy+303.514)/607.028*15)
    terrain = bpy.data.objects.new("Site | contoured terrain", mesh)
    bpy.context.collection.objects.link(terrain)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    solid = terrain.modifiers.new("Terrain depth", "SOLIDIFY")
    solid.thickness = .22
    terrain["surface_type"] = "owner-approved 150-acre 1:1 metric envelope; synthetic relief pending georeferenced elevation data"
    return terrain


def create_shrub(x, y, scale=1.0):
    for dx, dy, radius in ((0, 0, .52), (.34, .08, .39), (-.31, .12, .42)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=radius * scale,
                                             location=(x + dx * scale, y + dy * scale, .48 * scale))
        obj = bpy.context.object
        obj.name = "Landscape | clipped ornamental shrub"
        obj.scale.z = .78
        assign(obj, foliage)


def create_palm(x, y, scale=1.0):
    cylinder("Landscape | palm trunk", (x, y, 2.0 * scale), .19 * scale, 4.0 * scale, bark, 12)
    for index in range(9):
        angle = math.tau * index / 9
        frond = cube("Landscape | palm frond", (x + math.cos(angle) * 1.0 * scale,
                    y + math.sin(angle) * 1.0 * scale, 3.75 * scale),
                    (2.25 * scale, .12 * scale, .075 * scale), foliage)
        frond.rotation_euler[1] = math.sin(angle) * .42
        frond.rotation_euler[2] = angle


def create_site_edge():
    """Owner-approved 150-acre 1:1 metric envelope perimeter and controlled entrance."""
    half_w, half_d = 500.0, 303.514
    for x in range(-496, 497, 16):
        if abs(x) > 12:
            cylinder("Estate perimeter | masonry post", (x, -half_d, .72), .13, 1.45, concrete, 12)
        cylinder("Estate perimeter | masonry post", (x, half_d, .72), .13, 1.45, concrete, 12)
    for y in range(-296, 297, 16):
        for x in (-half_w, half_w):
            cylinder("Estate perimeter | masonry post", (x, y, .72), .13, 1.45, concrete, 12)
    cube("Estate perimeter | front wall west", (-256, -half_d, .48), (488, .22, .9), wall_mat, .04)
    cube("Estate perimeter | front wall east", (256, -half_d, .48), (488, .22, .9), wall_mat, .04)
    cube("Estate perimeter | rear wall", (0, half_d, .48), (1000, .22, .9), wall_mat, .04)
    for x in (-half_w, half_w):
        cube("Estate perimeter | low rendered wall", (x, 0, .48), (.22, 607.028, .9), wall_mat, .04)
    for x in (-7.0, 7.0):
        cube("Main entrance | stone gate pier", (x, -half_d, 1.55), (.9, 1.1, 3.1), concrete, .08)
        cube("Main entrance | pier cap", (x, -half_d, 3.15), (1.2, 1.2, .18), path_mat, .05)
    for x in range(-6, 7, 2):
        cylinder("Main entrance | metal gate vertical", (x, -half_d, 1.35), .035, 2.4, timber, 8)
    cube("Main entrance | gate top rail", (0, -half_d, 2.48), (12.0, .08, .08), timber)
    cube("Main entrance | gate bottom rail", (0, -half_d, .22), (12.0, .08, .08), timber)
    cube("Main entrance | estate name sign", (0, -half_d, 3.65), (8.0, .18, .72), timber, .08)
    cube("Main entrance | sign inset", (0, -half_d-.11, 3.65), (7.5, .035, .48), selected_mat, .025)


def create_150_acre_district_framework():
    """Conceptual district road framework and stable district interaction anchors."""
    asphalt = asphalt_mat
    laterite = road_mat
    # Main east-west and north-south collector roads: 12 m carriageway.
    for x in (-250.0, 0.0, 250.0):
        cube("Masterplan | 12m collector road subbase", (x, 0, -.11), (12.0, 590.0, .22), concrete, .04)
        cube("Masterplan | 12m collector road asphalt", (x, 0, .015), (11.0, 588.0, .12), asphalt, .04)
        for side in (-1, 1):
            cube("Masterplan | collector road shoulder", (x+side*7.2, 0, .02), (2.0, 588.0, .08), laterite, .03)
    for y in (-150.0, 0.0, 150.0):
        cube("Masterplan | 12m cross collector subbase", (0, y, -.11), (988.0, 12.0, .22), concrete, .04)
        cube("Masterplan | 12m cross collector asphalt", (0, y, .015), (986.0, 11.0, .12), asphalt, .04)
        for side in (-1, 1):
            cube("Masterplan | cross collector shoulder", (0,y+side*7.2,.02), (986.0,2.0,.08), laterite,.03)
    # Continuous 12 m entrance boulevard connects the south gate to the central spine.
    cube("Masterplan | entrance boulevard subbase",(0,-151.5,-.11),(12.0,303.0,.22),concrete,.04)
    cube("Masterplan | entrance boulevard asphalt",(0,-151.5,.015),(11.0,303.0,.12),asphalt,.04)
    for side in (-1,1):
        cube("Masterplan | entrance boulevard shoulder",(side*7.2,-151.5,.02),(2.0,303.0,.08),laterite,.03)

    # Gross land-use zoning: 13 contiguous bands span the approved 1,000 m
    # project-area length (150 acres only, within the 500-acre holding).
    # Roads and green corridors are layered within these gross allocations,
    # not added as extra acreage outside the 150-acre site.
    districts = [
        ("crop-plantations","Crop Plantations",62),
        ("residential-estates","Residential Estates",25),
        ("roads-green-corridors","Roads & Green Corridors",18),
        ("livestock-aquaculture","Livestock & Aquaculture",10),
        ("feed-mill","Feed Mill",4),
        ("greenhouse-nursery","Greenhouse & Nursery",5),
        ("market-abattoir","Market & Abattoir",6),
        ("farm-input-market","Farm Input Market",2),
        ("storage-cold-chain","Storage & Cold Chain",5),
        ("energy-farm","Energy Farm",3),
        ("water-biogas","Water & Biogas",3),
        ("waste-management","Waste Management",2),
        ("community-training","Community & Training",5),
    ]
    site_width, site_depth = 1000.0, 607.028
    acres_to_m2 = 4046.8564224
    palette = [
        (.25,.43,.18),(.72,.61,.38),(.37,.47,.34),(.48,.34,.22),
        (.58,.39,.25),(.24,.48,.29),(.55,.31,.22),(.63,.48,.27),
        (.42,.45,.43),(.30,.42,.25),(.18,.39,.48),(.39,.34,.30),(.48,.43,.29)
    ]
    y_cursor = -site_depth/2
    for index, (district_id, label, acres) in enumerate(districts):
        band_depth = acres * acres_to_m2 / site_width
        y0, y1 = y_cursor, y_cursor + band_depth
        zone_mat = material("District zoning | "+label, palette[index], .92)
        # Conform the conceptual district footprint to the same synthetic
        # terrain function used by the master terrain mesh.
        nx_zone, ny_zone = 40, max(2, int(round(band_depth/8)))
        verts, faces = [], []
        for j in range(ny_zone+1):
            y = y0 + band_depth*j/ny_zone
            for i in range(nx_zone+1):
                x = -site_width/2 + site_width*i/nx_zone
                z = .85*math.sin(x*.0065)*math.cos(y*.008) + .42*math.sin((x+y)*.011)
                z *= min(1.0,max(.2,(site_width/2-abs(x))/35),max(.2,(site_depth/2-abs(y))/28))
                verts.append((x,y,z+.045))
        for j in range(ny_zone):
            for i in range(nx_zone):
                a=j*(nx_zone+1)+i
                faces.append((a,a+1,a+nx_zone+2,a+nx_zone+1))
        mesh=bpy.data.meshes.new("District footprint | "+district_id)
        mesh.from_pydata(verts,[],faces);mesh.materials.append(zone_mat);mesh.update()
        zone=bpy.data.objects.new("District land-use zone | "+label,mesh)
        bpy.context.collection.objects.link(zone)
        zone["district_id"]=district_id
        zone["district_name"]=label
        zone["gross_area_acres"]=acres
        zone["gross_area_m2"]=round(acres*acres_to_m2,3)
        zone["area_method"]="1,000 m site width multiplied by derived band depth; conceptual gross allocation"
        marker_x, marker_y = -430.0, (y0+y1)/2
        marker=interaction_marker("District | "+label,"district-"+district_id,
                                  "district-entry",(marker_x,marker_y,3.0))
        marker["district_id"]=district_id
        marker["district_name"]=label
        marker["proposed_area_acres"]=acres
        marker["gross_area_m2"]=round(acres*acres_to_m2,3)
        curve=bpy.data.curves.new("District sign | "+label,"FONT")
        curve.body=label.upper()+"\\n"+str(acres)+" GROSS ACRES"
        curve.size=5.0
        curve.extrude=.018
        obj=bpy.data.objects.new("District wayfinding | "+district_id,curve)
        bpy.context.collection.objects.link(obj)
        obj.location=(marker_x,marker_y,4.0)
        obj.rotation_euler[0]=math.radians(90)
        obj["district_id"]=district_id
        obj["gross_area_acres"]=acres
        y_cursor=y1
    if abs(y_cursor-site_depth/2) > .01:
        raise RuntimeError("District gross acreage bands do not fill the approved 150-acre envelope")



def add_building_facade_details(name, x, y, width, depth):
    """Fine-scale facade elements that break up the starter block silhouettes."""
    for side in (-1, 1):
        wx = x + side * width * .28
        wy = y - depth / 2 - .105
        cube(name + " | window surround", (wx, wy, 2.05), (.96, .13, .88), timber, .025)
        cube(name + " | window glazing inset", (wx, wy - .075, 2.05), (.78, .035, .68), glass, .015)
        cube(name + " | window sill", (wx, wy - .11, 1.61), (1.02, .22, .10), path_mat, .025)
    cube(name + " | entrance canopy", (x, y - depth / 2 - .52, 2.35), (1.7, .95, .14), roof_mat, .04)
    for dx in (-.68, .68):
        cylinder(name + " | porch column", (x + dx, y - depth / 2 - .72, 1.2), .07, 2.3, concrete, 12)
    cube(name + " | eaves fascia", (x, y, 3.32), (width + .45, depth + .45, .12), timber, .025)


def create_barn():
    cube("Farm barn | body", (-22, -5, 1.65), (8, 6, 3.3), barn_red, .08)
    cube("Farm barn | sliding door", (-22, -8.06, 1.45), (2.5, .12, 2.6), timber, .04)
    # Two roof slabs create a legible pitched roof silhouette.
    for sign in (-1, 1):
        roof = cube("Farm barn | roof", (-22, -5 + sign * 1.7, 3.65), (8.8, 3.8, .28), roof_dark, .05)
        roof.rotation_euler[0] = math.radians(sign * 28)
    for x in (-25, -19):
        cube("Barn ventilation", (x, -8.08, 2.7), (.65, .1, .42), glass, .02)
    # Visible vertical cladding, roof seams and eaves make the barn read as a working facility.
    for x in range(-25, -18):
        cube("Farm barn | timber cladding seam", (x, -8.115, 1.65), (.035, .035, 3.0), timber)
    for sign in (-1, 1):
        for offset in (-1.1, 0, 1.1):
            seam = cube("Farm barn | roof standing seam", (-22, -5 + sign * 1.7 + offset, 3.81),
                        (8.65, .045, .035), timber)
        cube("Farm barn | eaves fascia", (-22, -5 + sign * 1.7, 3.48), (8.9, .12, .16), timber, .025)


def interaction_marker(name, marker_id, marker_type, location):
    marker = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(marker)
    marker.location = location
    marker.empty_display_type = "SPHERE"
    marker.empty_display_size = 0.55
    marker["boatswain_interaction_id"] = marker_id
    marker["boatswain_interaction_type"] = marker_type
    marker["coordinate_system"] = "Blender XYZ metres; Z-up"
    return marker


def create_demo_livestock():
    """Low-poly authored animal meshes; operational stock remains database-controlled."""
    cow_mat = material("Livestock | dairy coat", (.82, .78, .67), .88)
    patch_mat = material("Livestock | coat markings", (.16, .12, .09), .92)
    muzzle_mat = material("Livestock | muzzle", (.62, .38, .32), .9)
    horse_mat = material("Livestock | chestnut coat", (.32, .15, .075), .88)
    mane_mat = material("Livestock | mane", (.075, .045, .025), .95)
    chicken_mat = material("Poultry | feather", (.88, .82, .68), .92)
    beak_mat = material("Poultry | beak", (.85, .42, .08), .78)
    fish_mat = material("Aquaculture | scaled silver", (.36, .56, .62), .42, .12)
    fish_fin = material("Aquaculture | fins", (.78, .42, .18), .55)

    def sphere(name, loc, scale, mat, parent=None, seg=12):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=8, radius=1, location=loc)
        obj=bpy.context.object; obj.name=name; obj.scale=scale; assign(obj,mat)
        if parent:
            obj.parent=parent
            obj.matrix_parent_inverse.identity()
            for key in ("animalId", "animalType", "animalName", "boatswain_interaction_type"):
                if key in parent:
                    obj[key] = parent[key]
        return obj

    def animal_root(name, animal_id, kind, loc):
        root=bpy.data.objects.new(name,None);bpy.context.collection.objects.link(root)
        root.location=loc;root.empty_display_type="PLAIN_AXES";root.empty_display_size=.4
        root["animalId"]=animal_id;root["animalType"]=kind;root["animalName"]=name
        root["boatswain_interaction_type"]="animal-care"
        return root

    # Cattle in the livestock demonstration pens.
    for i in range(4):
        x=-29+i*2.0
        root=animal_root("Blender Cow %02d"%(i+1),"cow-%d"%(i+1),"Cow",(x,7.2,.0))
        sphere("Cow body",(0,0,.95),(1.0,.48,.52),cow_mat,root)
        sphere("Cow head",(.83,-.02,1.2),(.34,.34,.38),cow_mat,root)
        sphere("Cow muzzle",(1.08,-.02,1.05),(.2,.24,.17),muzzle_mat,root)
        sphere("Cow marking",(-.12,-.43,1.1),(.38,.055,.3),patch_mat,root)
        for lx in (-.62,.55):
            for ly in (-.27,.27):
                cube_obj=cube("Cow leg",(lx,ly,.42),(.16,.17,.78),cow_mat)
                cube_obj.parent=root;cube_obj.matrix_parent_inverse.identity()
        for hx in (-.12,.12):
            cone_obj=cone("Cow horn",(.78+hx,-.12,1.55),.09,.015,.3,material("Horn ivory",(.78,.7,.52),.85),8)
            cone_obj.parent=root;cone_obj.matrix_parent_inverse.identity()

    # Horses near the paddock.
    for i in range(3):
        x=-30+(i%2)*2.8;y=2.0+(i//2)*2.2
        root=animal_root("Blender Horse %02d"%(i+1),"horse-%d"%(i+1),"Horse",(x,y,0))
        sphere("Horse torso",(0,0,1.0),(1.0,.42,.52),horse_mat,root)
        sphere("Horse neck",(.65,0,1.35),(.28,.32,.72),horse_mat,root)
        sphere("Horse head",(.82,0,1.85),(.24,.25,.34),horse_mat,root)
        sphere("Horse mane",(.57,-.12,1.75),(.13,.09,.55),mane_mat,root)
        for lx in (-.65,.62):
            for ly in (-.23,.23):
                leg=cube("Horse leg",(lx,ly,.43),(.13,.14,.86),horse_mat)
                leg.parent=root;leg.matrix_parent_inverse.identity()

    # Poultry flock: repeated low-poly meshes grouped under individual care IDs.
    for i in range(20):
        x=-34+(i%5)*.72;y=-2+(i//5)*.72
        root=animal_root("Blender Chicken %02d"%(i+1),"chicken-%d"%(i+1),"Chicken",(x,y,0))
        sphere("Chicken body",(0,0,.34),(.27,.2,.25),chicken_mat,root,10)
        sphere("Chicken head",(.18,0,.55),(.12,.12,.13),chicken_mat,root,10)
        beak=cone("Chicken beak",(.3,0,.53),.07,.005,.15,beak_mat,6)
        beak.rotation_euler[1]=math.radians(90);beak.parent=root;beak.matrix_parent_inverse.identity()

    # Fish in the aquaculture pond; visual specimens are not live stock records.
    for i in range(24):
        angle=(i%8)*math.tau/8;radius=.55+(i//8)*.58
        x=-12+math.cos(angle)*radius;y=6+math.sin(angle)*radius
        root=animal_root("Blender Pond Fish %02d"%(i+1),"fish-%d"%(i+1),"Fish",(x,y,.28))
        sphere("Fish body",(0,0,0),(.28,.12,.1),fish_mat,root,10)
        tail=cone("Fish tail",(-.29,0,0),.14,.01,.22,fish_fin,6)
        tail.rotation_euler[1]=math.radians(90);tail.parent=root;tail.matrix_parent_inverse.identity()



def create_district_facility(name, district_id, facility_type, x, y, width, depth, height=5.0):
    """Build a walkable facility shell with door access and simplified collision walls."""
    cube("District facility | %s | foundation" % name, (x,y,.18), (width+.8,depth+.8,.36), concrete, .06)
    wall_t = .32
    door_w = min(3.2, width*.22)
    side_w = max(.8, (width-door_w)/2)
    front_y = y-depth/2
    cube("Collision | %s | front wall left" % name, (x-(door_w+side_w)/2,front_y,height/2), (side_w,wall_t,height), wall_mat,.035)
    cube("Collision | %s | front wall right" % name, (x+(door_w+side_w)/2,front_y,height/2), (side_w,wall_t,height), wall_mat,.035)
    cube("Collision | %s | rear wall" % name, (x,y+depth/2,height/2), (width,wall_t,height), wall_mat,.035)
    for side in (-1,1):
        cube("Collision | %s | side wall" % name, (x+side*width/2,y,height/2), (wall_t,depth,height), wall_mat,.035)
    cube("District facility | %s | roof" % name, (x,y,height+.18), (width+.65,depth+.65,.36), roof_mat,.05)
    facility_anchor_id="facility-%s-%s-%d-%d"%(district_id,facility_type,int(round(x+500)),int(round(y+303.514)))
    anchor=interaction_marker(name+" | facility entry",facility_anchor_id,"facility-entry",(x,front_y-.3,.5))
    anchor["district_id"]=district_id
    anchor["facility_type"]=facility_type
    anchor["spatial_status"]="illustrative-concept"
    return anchor


def create_district_internal_layouts():
    """Create conceptual internal blocks and access within (not outside) the 150-acre gross bands."""
    districts=[
        ("crop-plantations","Crop Plantations",62),
        ("residential-estates","Residential Estates",25),
        ("roads-green-corridors","Roads & Green Corridors",18),
        ("livestock-aquaculture","Livestock & Aquaculture",10),
        ("feed-mill","Feed Mill",4),
        ("greenhouse-nursery","Greenhouse & Nursery",5),
        ("market-abattoir","Market & Abattoir",6),
        ("farm-input-market","Farm Input Market",2),
        ("storage-cold-chain","Storage & Cold Chain",5),
        ("energy-farm","Energy Farm",3),
        ("water-biogas","Water & Biogas",3),
        ("waste-management","Waste Management",2),
        ("community-training","Community & Training",5),
    ]
    site_width,site_depth=1000.0,607.028
    acres_to_m2=4046.8564224
    y_cursor=-site_depth/2
    collector_y=(-150.0,0.0,150.0)
    block_centres=(-375.0,-125.0,125.0,375.0)
    for district_id,label,acres in districts:
        depth=acres*acres_to_m2/site_width
        y0,y1=y_cursor,y_cursor+depth
        centre=(y0+y1)/2
        # Secondary 6 m access links are placed inside the gross district band.
        # Existing 12 m collector roads remain the primary north/south/east/west network.
        road_candidates=[]
        if depth>=32:
            road_candidates=[y0+depth*.34,y0+depth*.66] if depth>=80 else [centre]
        for road_index,road_y in enumerate(road_candidates):
            if min(abs(road_y-main_y) for main_y in collector_y)<8.5:
                continue
            cube("Internal access | %s | subbase %d"%(district_id,road_index+1),(0,road_y,-.09),(988.0,6.8,.18),concrete,.025)
            cube("Internal access | %s | asphalt %d"%(district_id,road_index+1),(0,road_y,.015),(986.0,5.8,.12),asphalt_mat,.025)
            for side in (-1,1):
                cube("Internal access | %s | shoulder %d"%(district_id,road_index+1),(0,road_y+side*3.7,.015),(986.0,1.2,.06),road_mat,.02)
        if district_id=="livestock-aquaculture":
            # Keep paddocks clear of the existing east-west collector at Z≈150 m.
            feature_y=(y0+depth*.20,y0+depth*.32)
        elif depth>=80:
            feature_y=(y0+depth*.18,y0+depth*.82)
        elif depth>=32:
            feature_y=(y0+depth*.25,y0+depth*.75)
        else:
            feature_y=(centre,)
        if district_id=="crop-plantations":
            soil=material("District crop loam | "+district_id,(.24,.15,.075),.98)
            for block_index,x in enumerate(block_centres):
                fy=feature_y[block_index%len(feature_y)]
                for row in range(7):
                    row_y=fy+(row-3)*3.2
                    cube("Crop production bed | %s | %02d-%02d"%(district_id,block_index+1,row+1),(x,row_y,.18),(150.0,.95,.28),soil,.07)
                    cube("Crop irrigation lateral | %s | %02d-%02d"%(district_id,block_index+1,row+1),(x,row_y+1.05,.08),(150.0,.16,.08),water,.025)
                for tree_index in (-2,2):
                    create_tree(x+tree_index*22,fy+15,1.1)
                marker=interaction_marker("Plantation block | %02d"%(block_index+1),"block-"+district_id+"-"+str(block_index+1),"crop-block",(x,fy-18,.5))
                marker["district_id"]=district_id;marker["gross_area_acres"]=acres/4
        elif district_id=="residential-estates":
            for block_index,x in enumerate(block_centres):
                fy=feature_y[block_index%len(feature_y)]
                create_house("Residential cluster %02d | home A"%(block_index+1),x-12,fy,8.5,7.5,wall_mat,roof_mat)
                create_house("Residential cluster %02d | home B"%(block_index+1),x+12,fy,8.5,7.5,wall_mat,roof_mat)
                cube("Residential block | %02d | shared access court"%(block_index+1),(x,fy-11,.08),(48.0,5.0,.16),path_mat,.025)
                anchor=interaction_marker("Residential block %02d"%(block_index+1),"block-"+district_id+"-"+str(block_index+1),"residential-block",(x,fy-15,.5))
                anchor["district_id"]=district_id;anchor["spatial_status"]="illustrative-concept"
        elif district_id=="roads-green-corridors":
            for block_index,x in enumerate(block_centres):
                fy=feature_y[0]
                for tree_index in range(7):
                    create_tree(x-42+tree_index*14,fy+(-8 if block_index%2 else 8),1.25 if tree_index%2 else 1.05)
                marker=interaction_marker("Green corridor node %02d"%(block_index+1),"block-"+district_id+"-"+str(block_index+1),"green-corridor",(x,fy,.5))
                marker["district_id"]=district_id
        elif district_id=="livestock-aquaculture":
            for block_index,x in enumerate(block_centres):
                fy=feature_y[block_index%len(feature_y)]
                create_district_facility("Livestock shelter %02d"%(block_index+1),district_id,"livestock-shelter",x,fy,20.0,12.0,4.2)
                for side in (-1,1):
                    cube("Farm fence | livestock paddock rail",(x+side*18,fy,1.0),(.14,16.0,1.0),timber,.025)
                    cube("Farm fence | livestock paddock end",(x,fy+side*8,1.0),(36.0,.14,1.0),timber,.025)
                cube("Livestock water trough | %02d"%(block_index+1),(x+13,fy+4,.45),(4.0,1.2,.9),water,.06)
                marker=interaction_marker("Livestock paddock %02d"%(block_index+1),"paddock-livestock-"+str(block_index+1),"livestock-paddock",(x-12,fy-18,.5))
                marker["district_id"]=district_id;marker["operational_stock_link"]="none-until-verified"
        elif district_id=="feed-mill":
            x=-125.0;fy=centre
            create_district_facility("Feed mill processing hall",district_id,"feed-mill",x,fy,34.0,12.0,7.0)
            for offset in (24,34,44):
                cylinder("Feed mill silo | storage tank",(x+offset,fy,5.0),3.2,9.0,concrete,24)
        elif district_id=="greenhouse-nursery":
            for block_index,x in enumerate(block_centres):
                fy=feature_y[block_index%len(feature_y)]
                for bay in range(2):
                    gx=x+(bay-.5)*16
                    cube("Greenhouse | foundation",(gx,fy,.12),(14.0,12.0,.24),concrete,.04)
                    for side in (-1,1):
                        cube("Greenhouse | frame post",(gx+side*6.7,fy,2.0),(.16,12.0,4.0),timber)
                    cube("Greenhouse | translucent roof",(gx,fy,4.0),(14.0,12.0,.12),glass)
                    for row in (-1,1):
                        cube("Greenhouse | growing bench",(gx,fy+row*2.8,.75),(11.0,1.0,.12),road_mat,.025)
                marker=interaction_marker("Nursery block %02d"%(block_index+1),"block-"+district_id+"-"+str(block_index+1),"greenhouse-block",(x,fy-9,.5));marker["district_id"]=district_id
        elif district_id=="market-abattoir":
            for block_index,x in enumerate((-250.0,125.0)):
                fy=feature_y[block_index%len(feature_y)]
                create_district_facility("Produce market hall %02d"%(block_index+1),district_id,"market-hall",x,fy,32.0,18.0,5.5)
                for stall in range(4):
                    cube("Market | covered produce stall",(x-18+stall*12,fy+10.5,.12),(8.0,3.0,.24),timber,.04)
            create_district_facility("Abattoir service block",district_id,"abattoir",375.0,centre,28.0,16.0,5.0)
        elif district_id=="farm-input-market":
            x=125.0;fy=centre
            create_district_facility("Farm input and veterinary supply store",district_id,"farm-input-store",x,fy,18.0,6.0,4.0)
        elif district_id=="storage-cold-chain":
            for block_index,x in enumerate((-375.0,125.0)):
                fy=feature_y[block_index%len(feature_y)]
                create_district_facility("Cold-chain warehouse %02d"%(block_index+1),district_id,"cold-chain",x,fy,34.0,16.0,6.0)
                for silo_index in range(2):
                    cylinder("Storage silo | cold-chain reserve",(x+22+silo_index*9,fy,4.2),2.6,7.8,concrete,20)
        elif district_id=="energy-farm":
            x=125.0;fy=centre
            for row in range(4):
                for col in range(12):
                    panel=cube("Solar array | panel",(x-35+col*6,fy-4.5+row*3,.85),(4.8,2.2,.12),glass,.025)
                    panel.rotation_euler[0]=math.radians(-12)
            marker=interaction_marker("Solar energy field","block-"+district_id,"solar-field",(x,fy-22,.5));marker["district_id"]=district_id
        elif district_id=="water-biogas":
            x=-125.0;fy=centre
            bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=4.5,depth=.7,location=(x,fy,.35))
            reservoir=bpy.context.object;reservoir.name="Water services | reservoir";assign(reservoir,water)
            for offset in (-15,15):
                cylinder("Biogas digester tank",(x+offset,fy,2.2),3.2,4.0,concrete,24)
            create_district_facility("Water treatment and pump house",district_id,"water-treatment",x+35,fy,20.0,10.0,4.5)
        elif district_id=="waste-management":
            x=125.0;fy=centre
            create_district_facility("Waste sorting and recycling shed",district_id,"waste-sorting",x,fy,20.0,6.0,4.0)
            for bay in range(3):
                cube("Waste management | compost bay",(x-15+bay*15,fy+0,.65),(12.0,3.0,1.3),road_mat,.06)
        elif district_id=="community-training":
            x=125.0;fy=centre
            create_district_facility("Farm academy and training hall",district_id,"academy",x,fy,28.0,18.0,5.5)
            create_district_facility("Community classroom",district_id,"classroom",-125.0,fy,18.0,12.0,4.2)
        y_cursor=y1
    if abs(y_cursor-site_depth/2)>.01:
        raise RuntimeError("Internal district layout generator changed the 150-acre gross area envelope")



def build_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        # Keep datablock cleanup deterministic between repeated runs.
        pass

    global grass, road_mat, path_mat, plot_mat, selected_mat, wall_mat, roof_mat, asphalt_mat, road_line_mat
    global concrete, timber, glass, bark, foliage, barn_red, roof_dark, crop_mat, water
    grass = material("Landscape | warm tropical grass", (.24, .39, .22), .96)
    road_mat = material("Farm | compacted laterite", (.39, .27, .17), .95)
    asphalt_mat = material("Road | tarred asphalt", (.055, .065, .07), .94)
    road_line_mat = material("Road | traffic marking", (.92, .90, .78), .72)
    path_mat = material("Walkway | pale stone", (.63, .59, .48), .88)
    plot_mat = material("Plots | warm earth", (.48, .38, .25), .92)
    selected_mat = material("Plot selection | gold", (.95, .58, .12), .48, .08)
    wall_mat = material("Architecture | ivory render", (.78, .75, .66), .72)
    roof_mat = material("Architecture | terracotta roof", (.28, .12, .075), .78)
    concrete = material("Foundation | concrete", (.37, .38, .34), .9)
    timber = material("Joinery | dark timber", (.16, .085, .045), .62)
    glass = material("Glazing | blue tinted", (.12, .34, .39), .2, .25)
    bark = material("Trees | bark", (.19, .11, .06), .98)
    foliage = material("Trees | deep green canopy", (.075, .23, .11), .92)
    barn_red = material("Farm | barn red", (.48, .16, .09), .86)
    roof_dark = material("Farm | roof charcoal", (.12, .13, .12), .78)
    # Embedded UV colour maps give the exported GLB real surface variation, not flat viewport colours.
    add_baked_surface_texture(grass,"Tropical grass",(.24,.39,.22),.96,.12)
    add_baked_surface_texture(asphalt_mat,"Tarred asphalt",(.055,.065,.07),.94,.08)
    add_baked_surface_texture(plot_mat,"Residential plot soil",(.48,.38,.25),.96,.13)
    add_baked_surface_texture(concrete,"Cast concrete",(.37,.38,.34),.9,.07)
    add_baked_surface_texture(wall_mat,"Ivory exterior render",(.78,.75,.66),.86,.035)
    add_baked_surface_texture(roof_mat,"Terracotta roof tile",(.28,.12,.075),.88,.09)
    add_baked_surface_texture(barn_red,"Farm barn painted timber",(.48,.16,.09),.9,.08)
    crop_mat = material("Farm | crop foliage", (.18, .36, .12), .9)
    water = material("Pond | water", (.035, .25, .31), .18, .12)

    # Site base and circulation.
    create_site_terrain()
    create_150_acre_district_framework()
    create_district_internal_layouts()
    create_asphalt_road()
    # Secondary paved streets give the residential blocks proper three-dimensional access.
    for y in (-10.5,10.5):
        cube("Road | residential cross street sub-base",(0,y,-.10),(37,4.0,.20),concrete)
        cube("Road | residential cross street asphalt",(0,y,.015),(36.5,3.65,.12),asphalt_mat,.025)
        for side in (-1,1):
            cube("Road | residential cross street kerb",(0,y+side*1.95,.12),(36.5,.18,.22),concrete,.025)
    cube("Estate | farm access road", (-14, 0, .025), (29, 3.2, .09), road_mat,.025)
    cube("Estate | pedestrian promenade", (6.1, 0, .04), (1.8, 46, .08), path_mat,.025)

    # A clear, six-column by five-row plot framework; the road corridor stays empty.
    for row in range(5):
        for col in range(6):
            if col == 2:
                continue
            x = (col - 2.5) * 4.3
            y = (row - 2) * 4.2
            create_plot_parcel(row + 1, col + 1, x, y)

    # Stable XYZ plot anchors are exported as glTF nodes/extras.
    for row in range(5):
        for col in range(6):
            if col == 2:
                continue
            x = (col - 2.5) * 4.3
            y = (row - 2) * 4.2
            interaction_marker("Plot interaction | %02d-%02d" % (row + 1, col + 1),
                               "plot-%02d-%02d" % (row + 1, col + 1),
                               "plot-selection", (x, y, 0.45))

    # Representative residential and community buildings.
    create_house("Residence A", -14, -14, 6.2, 5.2, wall_mat, roof_mat)
    create_house("Residence B", 14, -14, 5.6, 4.8, wall_mat, roof_mat)
    create_house("Community pavilion", 14, 13, 7.2, 5.8, wall_mat, roof_mat)
    add_building_facade_details("Residence A", -14, -14, 6.2, 5.2)
    add_building_facade_details("Residence B", 14, -14, 5.6, 4.8)
    add_building_facade_details("Community pavilion", 14, 13, 7.2, 5.8)

    # Street furniture and perimeter lighting.
    lamp_glow=material("Street lighting | warm LED diffuser",(1.0,.78,.42),.28,.05)
    lamp_bsdf=lamp_glow.node_tree.nodes.get("Principled BSDF")
    emission_socket=lamp_bsdf.inputs.get("Emission Color") or lamp_bsdf.inputs.get("Emission")
    if emission_socket:
        emission_socket.default_value=(1.0,.55,.19,1.0)
    if lamp_bsdf.inputs.get("Emission Strength"):
        lamp_bsdf.inputs["Emission Strength"].default_value=1.8
    for y in range(-22, 23, 8):
        cylinder("Street light | footing",(3.0,y,.20),.22,.36,concrete,16)
        cylinder("Street light | tapered steel pole",(3.0,y,1.95),.065,3.5,timber,16)
        cube("Street light | outreach arm",(3.22,y,3.56),(.55,.075,.075),timber,.025)
        cube("Street light | LED housing",(3.48,y,3.50),(.48,.30,.15),roof_dark,.045)
        cube("Street light | glowing diffuser",(3.48,y,3.405),(.36,.22,.035),lamp_glow,.025)

    # Tropical landscape rows, keeping central circulation clear.
    for row in range(4):
        for col in range(7):
            x = -29 + col * 8.8
            y = -21 + row * 13.5
            if abs(x) < 5:
                continue
            create_tree(x, y, .82 + .08 * ((row + col) % 3))

    # Site boundary, arrival sequence and layered tropical planting.
    create_site_edge()
    for x in (-31, -25, -8, 8, 25, 31):
        for y in (-24, 24):
            create_palm(x, y, .82 + .08 * ((int(x) + int(y)) % 3))
    for x in range(-30, 31, 3):
        create_shrub(x, -25.0, .75)
        create_shrub(x, 25.0, .75)
    # Farm compound and barn.
    create_barn()
    for side in (-1, 1):
        for x in range(-34, -8, 2):
            cylinder("Farm fence | post", (x, side * 10, .72), .07, 1.45, timber, 8)
        cube("Farm fence | rail", (-21, side * 10, .82), (26, .12, .12), timber)
    for y in range(-10, 11, 2):
        for x in (-34, -8):
            cylinder("Farm fence | side post", (x, y, .72), .07, 1.45, timber, 8)
    create_crop_field()

    # Pond, edge and a small service deck.
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=3.2, depth=.12, location=(-12, 6, .08))
    pond = bpy.context.object
    pond.name = "Farm pond | water surface"
    pond.scale.y = .72
    assign(pond, water)
    bpy.ops.mesh.primitive_torus_add(major_radius=3.2, minor_radius=.16, major_segments=48,
                                    minor_segments=8, location=(-12, 6, .12))
    assign(bpy.context.object, path_mat)
    cube("Pond | timber service deck", (-7.8, 6, .22), (3.2, 1.2, .24), timber, .05)

    # Asset staging pads: these are visual examples, not live livestock inventory.
    for idx, x in enumerate((-29, -26, -23, -20)):
        cube("Livestock demonstration pen", (x, 7.4, .16), (2.4, 2.4, .2), path_mat, .04)
        cube("Pen | gate", (x, 6.15, .75), (2.2, .08, 1.1), timber, .025)

    create_demo_livestock()

    # District/service interaction anchors for game-world entry points.
    for marker_id, label, location, kind in [
        ("home-designer", "Home Designer", (-14, -14, 0.5), "home-design"),
        ("farm-barn", "Farm Barn", (-22, -5, 0.5), "farm-zone"),
        ("livestock-pens", "Livestock Pens", (-26, 7.4, 0.5), "livestock-care"),
        ("crop-fields", "Crop Fields", (-27, 15, 0.5), "crop-management"),
        ("community-academy", "Academy", (14, 13, 0.5), "academy"),
        ("property-desk", "Property Desk", (14, -14, 0.5), "property-management"),
    ]:
        interaction_marker(label + " | interaction", marker_id, kind, location)

    # Camera and physically-based lighting.
    bpy.ops.object.camera_add(location=(640, -820, 760))
    camera = bpy.context.object
    camera.name = "Boatswain | hero camera"
    target = Vector((0, 0, 0))
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.lens = 42
    bpy.context.scene.camera = camera

    bpy.ops.object.light_add(type="AREA", location=(-12, -18, 34))
    key = bpy.context.object
    key.name = "Sunlit softbox"
    key.data.energy = 4200
    key.data.shape = "DISK"
    key.data.size = 18
    key.rotation_euler = (Vector((0, 0, 0)) - key.location).to_track_quat("-Z", "Y").to_euler()

    bpy.ops.object.light_add(type="AREA", location=(24, 12, 18))
    fill = bpy.context.object
    fill.name = "Sky fill"
    fill.data.energy = 1800
    fill.data.size = 22
    fill.rotation_euler = (Vector((0, 0, 0)) - fill.location).to_track_quat("-Z", "Y").to_euler()

    scene = bpy.context.scene
    try:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    except TypeError:
        # Ubuntu runners may package Blender 4.0; keep the scene exportable there.
        scene.render.engine = "BLENDER_EEVEE"
    # The preview is a review thumbnail; keep CI rendering fast without
    # reducing the geometry/material fidelity of the exported GLB.
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 60
    try:
        scene.eevee.taa_render_samples = 16
    except (AttributeError, TypeError):
        pass
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.world.color = (.22, .22, .22)
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    if background:
        background.inputs["Color"].default_value = (.42, .48, .40, 1.0)
        background.inputs["Strength"].default_value = 0.55
    scene.view_settings.view_transform = "AgX"
    scene.render.filepath = "//boatswain-estate-preview.png"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.render.image_settings.color_mode = "RGBA"
    scene["project"] = "Boatswain Group"
    scene["asset_status"] = "Detailed concept for the 150-acre development portion only — not the complete 500-acre landholding"
    scene["runtime_export"] = "glTF 2.0 binary (.glb)"
    scene["units"] = "metres"
    scene["current_visual_scene_extent_m"] = "1000 x 607.028"
    scene["total_landholding_acres"] = 500.0
    scene["current_project_area_acres"] = 150.0
    scene["remaining_land_outside_current_scope_acres"] = 350.0
    scene["approved_site_area_acres"] = 150.0
    scene["approved_site_length_m"] = 1000.0
    scene["approved_site_width_m"] = 607.028
    scene["runtime_unit_scale"] = "1 Blender unit = 1 metre"
    scene["full_development_reference_area_acres"] = 150
    scene["total_landholding_area_acres"] = 500
    scene["remaining_land_area_outside_scope_acres"] = 350
    scene["site_dimension_assumption"] = "150-acre project portion within 500-acre total landholding; 1000 m x 607.028 m planning envelope; remaining 350 acres excluded from current project"
    scene["full_site_geometry_status"] = "Owner-approved 1:1 metric envelope for 150-acre project portion only; total holding 500 acres; remaining 350 acres out of scope; georeferenced cadastral boundaries not supplied"
    scene["district_schedule_status"] = "13 owner-approved planning allocations totalling 150 acres; internal district polygons remain design geometry"
    scene["terrain_status"] = "Synthetic low-relief tropical terrain for visualization; not topographic survey"

    # Set a useful material-preview viewport for artists opening the .blend.
    for area in bpy.context.screen.areas if bpy.context.screen else []:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_distance = 820
            area.spaces.active.shading.type = "MATERIAL"

    return scene


def main():
    args = args_after_double_dash()
    blend_path = os.path.abspath(args.blend_output)
    glb_path = os.path.abspath(args.glb_output)
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)
    render_path = os.path.abspath(args.render_output)
    os.makedirs(os.path.dirname(render_path), exist_ok=True)
    build_scene()
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_apply=True,
        export_materials="EXPORT",
        export_cameras=True,
        export_lights=True,
        export_extras=True,
    )
    print("Boatswain Blender master saved:", blend_path)
    if not args.skip_render:
        bpy.context.scene.render.filepath = render_path
        bpy.ops.render.render(write_still=True)
        print("Boatswain Blender render saved:", render_path)
    else:
        print("Skipping non-runtime preview render for pull-request asset validation.")
    print("Boatswain GLB runtime export saved:", glb_path)


if __name__ == "__main__":
    main()
