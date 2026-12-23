"""
Path-traced light for the assembled hall: occlusion and bounced lantern light.
  python bake_house.py <dump dir> <asset dir>
Every timber face gets four values, every tile one, the snow gets a map.
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from PIL import Image
from scipy.ndimage import gaussian_filter
from view import reset, make, to_b

src, assets = sys.argv[1:3]
T = time.time()
say = lambda *a: print(f"[house {time.time() - T:5.0f}s]", *a, flush=True)
rd = lambda n, t=np.float32: np.fromfile(f"{src}/{n}", t)
L = json.load(open(f"{src}/layout.json"))
SUB, G = L["SUB"], L["G"]
reset()
scn = bpy.context.scene
scn.world.node_tree.nodes["Background"].inputs[1].default_value = 0
v, t = rd("pos.f32").reshape(-1, 3), rd("tri.u32", np.uint32).reshape(-1, 3)
house = make("SM_House", v, t, smooth=False)
gh = rd("gh.f32").reshape(G["n"], G["n"])
n = G["n"]
c = (np.arange(n) + 0.5) / n * G["size"]
X, Z = np.meshgrid(G["x0"] + c, G["z0"] + c)
gv = np.stack([X, gh, Z], -1).reshape(-1, 3).astype(np.float32)
i, j = np.meshgrid(np.arange(n - 1), np.arange(n - 1))
a = (j * n + i).ravel()
gt = np.concatenate([np.stack([a, a + n, a + 1], -1), np.stack([a + 1, a + n, a + n + 1], -1)])
ground = make("SM_Snow", gv, gt)


def surf(o, alb, emi):
    me = o.data
    at = me.color_attributes.new("S", "FLOAT_COLOR", "POINT")
    at.data.foreach_set("color", np.stack([alb, alb, alb, emi], -1).astype(np.float32).ravel())
    m = bpy.data.materials.new("MAT_" + o.name)
    m.use_nodes = True
    nt = m.node_tree
    b, vc = nt.nodes["Principled BSDF"], nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "S"
    b.inputs["Specular IOR Level"].default_value = 0
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = 6.0
    nt.links.new(vc.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(vc.outputs["Alpha"], mul.inputs[0])
    nt.links.new(mul.outputs[0], b.inputs["Emission Strength"])
    b.inputs["Emission Color"].default_value = (1, 1, 1, 1)
    me.materials.append(m)


surf(house, rd("alb.f32"), rd("emi.f32"))
surf(ground, np.full(len(gv), 0.82), np.zeros(len(gv)))

# Probes are millimetre triangles just off each surface. They receive light, never block it.
def probes(name, p, nr, off=0.012):
    up = np.where(np.abs(nr[:, 1:2]) > 0.9, [[1.0, 0, 0]], [[0, 1.0, 0]])
    a = np.cross(up, nr)
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(nr, a)
    p = p + nr * off
    e = 0.002
    V = np.stack([p - a * e - b * e, p + a * e - b * e, p + b * e], 1).reshape(-1, 3).astype(np.float32)
    o = make(name, V, np.arange(len(V)).reshape(-1, 3), smooth=False)
    m = bpy.data.materials.new("MAT_Probe")
    m.use_nodes = True
    b_ = m.node_tree.nodes["Principled BSDF"]
    b_.inputs["Base Color"].default_value = (1, 1, 1, 1)
    b_.inputs["Specular IOR Level"].default_value = 0
    o.data.materials.append(m)
    for f in ("camera", "diffuse", "glossy", "transmission", "volume_scatter", "shadow"):
        setattr(o, "visible_" + f, False)
    return o


gn = np.stack([-np.gradient(gh, axis=1), np.full_like(gh, G["size"] / n), -np.gradient(gh, axis=0)], -1).reshape(-1, 3)
gn /= np.linalg.norm(gn, axis=1, keepdims=True)
sets = {"parts": probes("Probe_Parts", rd("pp.f32").reshape(-1, 3), rd("pn.f32").reshape(-1, 3)), "snow": probes("Probe_Snow", gv, gn, 0.03)}
scn.render.bake.target = "VERTEX_COLORS"
scn.world.light_settings.distance = 3.0
scn.cycles.max_bounces = scn.cycles.diffuse_bounces = 4
scn.cycles.sample_clamp_indirect = 4
R = {}
for name, o in sets.items():
    at = o.data.color_attributes.new("B", "FLOAT_COLOR", "CORNER")
    o.data.color_attributes.active_color = at
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    for kind, spp in (("AO", 24 if name == "parts" else 64), ("DIFFUSE", 48 if name == "parts" else 160)):
        scn.cycles.samples = spp
        kw = {} if kind == "AO" else {"pass_filter": {"DIRECT", "INDIRECT"}}
        bpy.ops.object.bake(type=kind, **kw)
        buf = np.empty(len(o.data.loops) * 4, np.float32)
        at.data.foreach_get("color", buf)
        R[name, kind] = buf.reshape(-1, 3, 4)[..., :3].mean((1, 2))
        say(name, kind, "mean", float(R[name, kind].mean()), "p99", float(np.percentile(R[name, kind], 99)))

LMAX = 6.0  # light is stored as sqrt(v / LMAX)
enc = lambda x: (np.sqrt(np.clip(x / LMAX, 0, 1)) * 255 + 0.5).astype(np.uint8)
ao = R["parts", "AO"].reshape(-1, SUB).mean(1)
li = R["parts", "DIFFUSE"].reshape(-1, SUB).mean(1)
np.stack([(np.clip(ao, 0, 1) * 255 + 0.5).astype(np.uint8), enc(li)], -1).tofile(f"{assets}/house-light.bin")
ga = gaussian_filter(R["snow", "AO"].reshape(n, n), 0.7)
gl = gaussian_filter(R["snow", "DIFFUSE"].reshape(n, n), 1.0)
img = np.stack([(np.clip(ga, 0, 1) * 255 + 0.5).astype(np.uint8), (np.cbrt(np.clip(gl, 0, 1)) * 255 + 0.5).astype(np.uint8), np.zeros((n, n), np.uint8)], -1)  # snow light is cube-rooted: most of it is faint
Image.fromarray(img).save(f"{assets}/snow-light.webp", quality=97, method=6)
say("done")
