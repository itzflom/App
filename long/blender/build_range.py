"""
Two mountain backdrops, sculpted once and relit live.
  python build_range.py house|lake <asset dir> [grid] [px wide]
An eroded heightfield with forest on it, seen through a cylindrical camera from
where the site's own camera stands. The output is data, not a picture:
  top half    R,G normal in the cylinder's frame, B occlusion
  bottom half R distance, G snow, B coverage
"""
import os, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from PIL import Image
from scipy.ndimage import gaussian_filter, grey_dilation, map_coordinates
from view import reset, make

which, assets = sys.argv[1:3]
G = int(sys.argv[3]) if len(sys.argv) > 3 else 1100
W = int(sys.argv[4]) if len(sys.argv) > 4 else 4096
T = time.time()
say = lambda *a: print(f"[{which} {time.time() - T:4.0f}s]", *a, flush=True)
# eye height, half angle, tan(elevation) range, floor of the valley, seed
EYE, HALF, V0, V1, FLOOR, SEED = {"house": (3.0, 100, -0.16, 0.62, -52, 5), "lake": (-40.0, 82, -0.035, 0.56, -47, 23)}[which]
SIZE = 1300.0
rs = np.random.default_rng(SEED)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def perlin(x, y, seed):
    r = np.random.default_rng(seed)
    a = r.random((256, 256)) * 6.2832
    gx, gy = np.cos(a), np.sin(a)
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - xi, y - yi
    u, v = (t * t * t * (t * (t * 6 - 15) + 10) for t in (fx, fy))
    g = lambda i, j: gx[(xi + i) & 255, (yi + j) & 255] * (fx - i) + gy[(xi + i) & 255, (yi + j) & 255] * (fy - j)
    return ((g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v) * 1.5


def ridged(x, y, seed, oct=7, gain=0.52):
    s, a, w = 0, 0.5, 1
    for o in range(oct):
        n = (1 - np.abs(perlin(x * 2.03**o + 17 * o, y * 2.03**o - 9 * o, seed + o))) ** 2 * w
        s, w, a = s + a * n, np.clip(n * 1.7, 0, 1), a * gain
    return s


# ---------- form ----------
c = (np.arange(G) + 0.5) / G * SIZE - SIZE / 2
X, Z = np.meshgrid(c, c)  # row = z (toward the view), col = x
wx, wz = perlin(X / 190, Z / 190, SEED + 40) * 46, perlin(X / 190 + 9, Z / 190, SEED + 41) * 46
R = np.hypot(X, Z)
B = np.degrees(np.arctan2(X, -Z if which == "house" else Z))  # 0 = straight ahead
rg = ridged((X + wx) / 250 + SEED, (Z + wz) / 250, SEED)
rf = ridged((X + wz) / 96 + SEED, (Z + wx) / 96, SEED + 60, 6)
# steep-sided shan: power for the walls, fluting for the gullies
H = 235 * np.clip(rg - 0.30, 0, None) ** 1.55 * (0.72 + 0.62 * rf)
H *= smooth(150, 330, R) * (0.55 + 0.75 * smooth(240, 620, R))
if which == "lake":  # open water ahead, where the moon rises
    H *= 0.16 + 0.84 * smooth(14, 46, np.abs(B - 3) + perlin(X / 120, Z / 120, 3) * 9)
else:
    H *= 0.55 + 0.45 * smooth(6, 40, np.abs(B + 16))
H = H * 1.35 + FLOOR


def erode(h, n, steps, k=1.0):
    """Many droplets at once. Each carries sediment downhill and drops it where it slows."""
    cell = SIZE / G
    for b in range(5):
        p = rs.random((n, 2)) * (G - 3) + 1
        d, vel, wat, sed = np.zeros((n, 2)), np.ones(n), np.ones(n), np.zeros(n)
        for s in range(steps):
            i = p.astype(int)
            f = p - i
            a, b_, c_, e = h[i[:, 0], i[:, 1]], h[i[:, 0], i[:, 1] + 1], h[i[:, 0] + 1, i[:, 1]], h[i[:, 0] + 1, i[:, 1] + 1]
            gx = (b_ - a) * (1 - f[:, 0]) + (e - c_) * f[:, 0]
            gz = (c_ - a) * (1 - f[:, 1]) + (e - b_) * f[:, 1]
            h0 = (a * (1 - f[:, 1]) + b_ * f[:, 1]) * (1 - f[:, 0]) + (c_ * (1 - f[:, 1]) + e * f[:, 1]) * f[:, 0]
            d = d * 0.12 - np.stack([gz, gx], -1) * 0.88
            d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-6
            q = np.clip(p + d, 1, G - 3)
            h1 = map_coordinates(h, q.T, order=1)
            dh = h1 - h0
            cap = np.maximum(-dh, 0.01) * vel * wat * 5.0
            dep = np.where((sed > cap) | (dh > 0), np.where(dh > 0, np.minimum(dh, sed), (sed - cap) * 0.25), -np.minimum((cap - sed) * 0.32, np.maximum(-dh, 0))) * k
            w4 = np.stack([(1 - f[:, 0]) * (1 - f[:, 1]), (1 - f[:, 0]) * f[:, 1], f[:, 0] * (1 - f[:, 1]), f[:, 0] * f[:, 1]])
            o = i[:, 0] * G + i[:, 1]
            o = np.concatenate([o, o + 1, o + G, o + G + 1])
            # Droplets that share a cell are averaged, or a crowd would dig a pit in one step.
            h += (np.bincount(o, (w4 * dep).ravel(), G * G) / np.maximum(np.bincount(o, w4.ravel(), G * G), 1)).reshape(G, G)
            sed -= dep
            vel = np.sqrt(np.maximum(vel * vel - dh * 0.35 / cell, 0.02))
            wat *= 0.985
            p = q
    return h


H = erode(H, G * G // 10, 42)
H = gaussian_filter(H, 0.45)
say("eroded", H.min(), H.max())
nx, nz = -np.gradient(H, SIZE / G, axis=1), -np.gradient(H, SIZE / G, axis=0)
ny = 1 / np.sqrt(nx * nx + nz * nz + 1)
i, j = np.meshgrid(np.arange(G - 1), np.arange(G - 1))
a = (j * G + i).ravel()
gv = np.stack([X, H, Z], -1).reshape(-1, 3).astype(np.float32)
gt = np.concatenate([np.stack([a, a + G, a + 1], -1), np.stack([a + 1, a + G, a + G + 1], -1)])

# ---------- forest ----------
n = 760000
p = (rs.random((n, 2)) - 0.5) * SIZE * 0.98
at = lambda m: map_coordinates(m, ((p[:, 1] + SIZE / 2) / SIZE * G - 0.5, (p[:, 0] + SIZE / 2) / SIZE * G - 0.5), order=1, mode="nearest")
sl, el, rr = at(ny), at(H), np.hypot(p[:, 0], p[:, 1])
ahead = np.abs(np.degrees(np.arctan2(p[:, 0], -p[:, 1] if which == "house" else p[:, 1]))) < HALF + 3
keep = (sl > 0.44) & (sl < 0.93) & ahead & (rr > 205) & (rr < 560) & (el > FLOOR + 2.5) & (perlin(p[:, 0] / 38, p[:, 1] / 38, 90) + 0.62 * smooth(FLOOR + 150, FLOOR + 20, el) > 0.16 + rs.random(n) * 0.8)
p, el = p[keep], el[keep]
say("trees", len(p))
tv, tt = [], []
for t in range(3):
    b = len(tv)
    y0, y1, r = 0.12 + t * 0.26, 0.56 + t * 0.24, 0.165 - t * 0.047
    tv += [[np.cos(q) * r, y0, np.sin(q) * r] for q in np.arange(5) * 1.2566 + t] + [[0, y1, 0]]
    tt += [[b + (q + 1) % 5, b + q, b + 5] for q in range(5)]
tv, tt = np.array(tv), np.array(tt)
hh, ang = rs.uniform(3.2, 7.4, len(p)) * (0.8 + 0.35 * smooth(200, 420, np.hypot(p[:, 0], p[:, 1]))), rs.random(len(p)) * 6.28
cs, sn = np.cos(ang)[:, None], np.sin(ang)[:, None]
fv = np.stack([(tv[:, 0] * cs - tv[:, 2] * sn) * hh[:, None] + p[:, :1], tv[:, 1] * hh[:, None] + el[:, None] - 0.8, (tv[:, 0] * sn + tv[:, 2] * cs) * hh[:, None] + p[:, 1:]], -1).reshape(-1, 3).astype(np.float32)
ft = (tt[None] + (np.arange(len(p)) * len(tv))[:, None, None]).reshape(-1, 3)

# ---------- render the data ----------
reset()
scn = bpy.context.scene
scn.view_settings.view_transform = "Raw"
scn.render.film_transparent = True
scn.render.image_settings.file_format = "OPEN_EXR"
scn.render.image_settings.color_depth = "32"
land, wood = make("SM_Range", gv, gt), make("SM_Forest", fv, ft, smooth=False)
cam = bpy.data.cameras.new("CAM_Range")
cam.type, cam.panorama_type, cam.clip_end = "PANO", "CENTRAL_CYLINDRICAL", 5000
cam.central_cylindrical_range_u_min, cam.central_cylindrical_range_u_max = np.radians(-HALF), np.radians(HALF)
cam.central_cylindrical_range_v_min, cam.central_cylindrical_range_v_max, cam.central_cylindrical_radius = V0, V1, 1.0
co = bpy.data.objects.new("CAM_Range", cam)
co.location = (0, 0, EYE)
co.rotation_euler = (np.pi / 2, 0, 0 if which == "house" else np.pi)
scn.collection.objects.link(co)
scn.camera = co
HP = int(round(W * (V1 - V0) / np.radians(2 * HALF)))
scn.render.resolution_x, scn.render.resolution_y = W, HP


def material(tree, second):
    m = bpy.data.materials.new("MAT_Data")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = lambda t, **k: (lambda q: ([setattr(q, a, b) for a, b in k.items()], q)[1])(nt.nodes.new("ShaderNode" + t))
    L = nt.links.new
    geo, out, em = N("NewGeometry"), N("OutputMaterial"), N("Emission")
    L(em.outputs[0], out.inputs[0])
    nrm = geo.outputs["Normal"]
    if not tree:
        # strata and cracks finer than the mesh
        mp, no, bp = N("Mapping"), N("TexNoise"), N("Bump")
        mp.inputs["Scale"].default_value = (0.11, 0.11, 0.26)
        no.inputs["Detail"].default_value, no.inputs["Roughness"].default_value = 3.2, 0.55
        bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = 0.7, 4.5
        L(geo.outputs["Position"], mp.inputs[0]); L(mp.outputs[0], no.inputs["Vector"]); L(no.outputs[0], bp.inputs["Height"])
        nrm = bp.outputs[0]
    ao = N("AmbientOcclusion", samples=8)
    ao.inputs["Distance"].default_value = 5 if tree else 45
    L(nrm, ao.inputs["Normal"])
    comb = N("CombineXYZ")
    sep = N("SeparateXYZ")
    L(nrm, sep.inputs[0])
    if not second:
        # into the cylinder's frame: x along the wall, z up
        vt = N("VectorMath", operation="CROSS_PRODUCT")
        vt.inputs[1].default_value = (0, 0, 1)
        L(geo.outputs["Incoming"], vt.inputs[0])
        vn, dt = N("VectorMath", operation="NORMALIZE"), N("VectorMath", operation="DOT_PRODUCT")
        L(vt.outputs[0], vn.inputs[0]); L(vn.outputs[0], dt.inputs[0]); L(nrm, dt.inputs[1])
        for src, k in ((dt.outputs["Value"], 0), (sep.outputs[2], 1)):
            q = N("Math", operation="MULTIPLY_ADD")
            q.inputs[1].default_value, q.inputs[2].default_value = 0.5, 0.5
            L(src, q.inputs[0]); L(q.outputs[0], comb.inputs[k])
        L(ao.outputs["AO"], comb.inputs[2])
    else:
        cd, dv = N("CameraData"), N("Math", operation="DIVIDE")
        dv.inputs[1].default_value = 900
        L(cd.outputs["View Distance"], dv.inputs[0]); L(dv.outputs[0], comb.inputs[0])
        no, ad, sm = N("TexNoise"), N("Math", operation="MULTIPLY_ADD"), N("MapRange", interpolation_type="SMOOTHSTEP")
        no.inputs["Scale"].default_value, no.inputs["Detail"].default_value = 0.09 if not tree else 0.6, 3
        ad.inputs[1].default_value = 0.42
        L(geo.outputs["Position"], no.inputs["Vector"]); L(no.outputs[0], ad.inputs[0]); L(sep.outputs[2], ad.inputs[2])
        sm.inputs["From Min"].default_value, sm.inputs["From Max"].default_value = (0.66, 0.88) if not tree else (0.62, 1.05)
        sm.inputs["To Max"].default_value = 1.0 if not tree else 0.34
        L(ad.outputs[0], sm.inputs[0]); L(sm.outputs[0], comb.inputs[1])
    L(comb.outputs[0], em.inputs[0])
    return m


def render(second, spp):
    for o, t in ((land, False), (wood, True)):
        o.data.materials.clear()
        o.data.materials.append(material(t, second))
    scn.cycles.samples = spp
    scn.cycles.use_denoising = False
    scn.cycles.max_bounces = 0
    f = f"{tempfile.gettempdir()}/range_{which}_{int(second)}.exr"
    scn.render.filepath = f
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(f)
    b = np.empty(W * HP * 4, np.float32)
    im.pixels.foreach_get(b)
    b = b.reshape(HP, W, 4)[::-1]
    al = b[..., 3:]
    c = b[..., :3] / np.maximum(al, 1e-3)
    # bleed colour past the skyline so filtering never picks up black
    for _ in range(3):
        g = np.stack([grey_dilation(np.where(al[..., 0] > 0.02, c[..., k], 0), (5, 5)) for k in range(3)], -1)
        c = np.where(al > 0.02, c, g)
        al = np.where(al > 0.02, al, np.where(g.sum(-1, keepdims=True) > 0, 0.021, 0))
    say("rendered", int(second))
    return c, b[..., 3]


A, cov = render(False, 20)
B2, _ = render(True, 12)
B2[..., 2] = cov
out = np.concatenate([A, B2], 0)
Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{assets}/range-{which}.webp", quality=86, method=5)
say("done", W, HP)

# a quick relight, to judge it by eye
N = np.stack([A[..., 0] * 2 - 1, A[..., 1] * 2 - 1], -1)
nz = np.sqrt(np.clip(1 - (N**2).sum(-1), 0, 1))
lit = np.clip(N[..., 0] * -0.6 + N[..., 1] * 0.5 + nz * 0.35, 0, 1)
alb = np.array([0.05, 0.06, 0.07]) * (1 - B2[..., 1:2]) + np.array([0.75, 0.8, 0.86]) * B2[..., 1:2]
col = alb * (lit[..., None] * np.array([1.0, 0.9, 0.78]) + 0.32 * A[..., 2:] * np.array([0.6, 0.75, 1]))
hz = 1 - np.exp(-((B2[..., :1] * 900 / 480) ** 2))
col = col * (1 - hz) + np.array([0.42, 0.5, 0.57]) * hz
col = col * cov[..., None] + np.array([0.52, 0.59, 0.64]) * (1 - cov[..., None])
Image.fromarray((np.clip(col, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(f"{tempfile.gettempdir()}/range-{which}.jpg", quality=90)
