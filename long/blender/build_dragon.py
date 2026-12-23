"""
Sculpt, retopologise, unwrap and bake one dragon part.
  python build_dragon.py head|leg <work dir> <asset dir> [fine] [coarse] [tris] [px]
Dense sculpt -> decimated game mesh, with object-space normals, colour and an
ORM-style map (R occlusion, G roughness, B wetness) baked in Cycles.
"""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from PIL import Image
from view import reset, make, to_b
from sdf import mesh, grad, over
import head_form, leg_form

part, work, assets = sys.argv[1:4]
fine, coarse, tris, px = (float(sys.argv[4]), float(sys.argv[5]), int(sys.argv[6]), int(sys.argv[7])) if len(sys.argv) > 7 else (0.012, 0.024, 26000, 2048)
M, lo, hi = (head_form, [-2.4, -2.2, -2.7], [2.4, 4.5, 3.0]) if part == "head" else (leg_form, [-1.3, -2.7, -1.3], [1.3, 0.8, 1.6])
T = time.time()
say = lambda *a: print(f"[{part} {time.time() - T:5.0f}s]", *a, flush=True)


def surface(h):
    v, f = mesh(M.full, lo, hi, h)
    n = grad(M.full, v)
    d, c, r, w = over(lambda i: M.detail(v[i], n[i]), np.arange(len(v)))
    return v, f, n, d, c, r, w


v, f, n, d, c, r, w = surface(fine)
say("sculpt", len(v), "verts", len(f), "tris")
reset()
scn = bpy.context.scene
high = make(f"SM_Dragon_{part}_High", v + n * d[:, None], f)
wet = (r < 0.27).astype(np.float32) if part == "head" else np.zeros(len(v))
for name, col in (("Col", c), ("Aux", np.zeros((len(v), 3)))):
    a = high.data.color_attributes.new(name, "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.concatenate([col, np.ones((len(v), 1))], -1).astype(np.float32).ravel())
mat = bpy.data.materials.new("MAT_BakeSource")
mat.use_nodes = True
nt = mat.node_tree
nt.nodes.clear()
em, out, vc = nt.nodes.new("ShaderNodeEmission"), nt.nodes.new("ShaderNodeOutputMaterial"), nt.nodes.new("ShaderNodeVertexColor")
nt.links.new(vc.outputs[0], em.inputs[0])
nt.links.new(em.outputs[0], out.inputs[0])
high.data.materials.append(mat)
del f, n, d, c

# Occlusion is baked on the sculpt alone, so the low mesh cannot shadow it.
scn.world.light_settings.distance = 0.9
ao = high.data.color_attributes.new("AO", "FLOAT_COLOR", "POINT")
high.data.color_attributes.active_color = ao
scn.render.bake.target = "VERTEX_COLORS"
scn.cycles.samples = 40
bpy.context.view_layer.objects.active = high
high.select_set(True)
bpy.ops.object.bake(type="AO")
buf = np.empty(len(v) * 4, np.float32)
ao.data.foreach_get("color", buf)
aux = high.data.color_attributes["Aux"]
aux.data.foreach_set("color", np.stack([buf[0::4], r, wet, np.ones(len(v))], -1).astype(np.float32).ravel())
high.select_set(False)
scn.render.bake.target = "IMAGE_TEXTURES"
say("occlusion", float(buf[0::4].mean()))
del v, r, w

v, f = mesh(M.full, lo, hi, coarse)
low = make(f"SM_Dragon_{part}", v, f)
bpy.context.view_layer.objects.active = low
low.select_set(True)
m = low.modifiers.new("Decimate", "DECIMATE")
m.ratio = min(1, tris / len(f))
bpy.ops.object.modifier_apply(modifier="Decimate")
co = np.empty(len(low.data.vertices) * 3, np.float32)
low.data.vertices.foreach_get("co", co)
co = co.reshape(-1, 3)
P = np.stack([co[:, 0], co[:, 2], -co[:, 1]], -1).astype(np.float32)
if part == "head":
    a = low.data.attributes.new("_JAW", "FLOAT", "POINT")
    a.data.foreach_set("value", M.jaw_weight(P).astype(np.float32))
say("low", len(low.data.polygons), "tris")
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=np.radians(72), island_margin=0.0015, area_weight=0.2)
bpy.ops.object.mode_set(mode="OBJECT")
say("unwrapped")

lm = bpy.data.materials.new("MAT_BakeTarget")
lm.use_nodes = True
tex = lm.node_tree.nodes.new("ShaderNodeTexImage")
lm.node_tree.nodes.active = tex
low.data.materials.append(lm)
b = scn.render.bake
b.use_selected_to_active = True
b.cage_extrusion, b.max_ray_distance = 0.03, 0.09
b.margin = 10
b.normal_space = "OBJECT"
b.normal_r, b.normal_g, b.normal_b = "POS_X", "POS_Z", "NEG_Y"  # into three.js axes
high.select_set(True)


def bake(kind, name, spp, layer=None):
    img = bpy.data.images.new(name, px, px, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    tex.image = img
    if layer:
        vc.layer_name = layer
    scn.cycles.samples = spp
    bpy.ops.object.bake(type=kind)
    buf = np.empty(px * px * 4, np.float32)
    img.pixels.foreach_get(buf)
    bpy.data.images.remove(img)
    say("baked", name)
    return buf.reshape(px, px, 4)[::-1, :, :3]


srgb = lambda x: np.where(x <= 0.0031308, x * 12.92, 1.055 * np.maximum(x, 1e-6) ** (1 / 2.4) - 0.055)
save = lambda x, n, q: Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{assets}/dragon-{part}-{n}.webp", quality=q, method=6)
save(bake("NORMAL", "T_N", 4), "normal", 92)
save(srgb(bake("EMIT", "T_C", 4, "Col")), "color", 88)
save(bake("EMIT", "T_ORM", 4, "Aux"), "orm", 86)

high.select_set(False)
low.data.materials.clear()
bpy.ops.export_scene.gltf(filepath=f"{assets}/dragon-{part}.glb", use_selection=True, export_attributes=True, export_normals=False, export_materials="NONE", export_yup=True)
say("done", os.path.getsize(f"{assets}/dragon-{part}.glb") // 1024, "KB")
