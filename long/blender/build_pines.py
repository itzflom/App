"""
Four snow-laden pines as relightable cards.
  python build_pines.py <asset dir> [px per tree]
Real branches and needles, seen side on. Same layout idea as build_range.py:
  top half R,G normal, B occlusion;  bottom half R snow, G tint, B coverage
"""
import os, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from PIL import Image
from scipy.ndimage import grey_dilation
from view import reset, make

assets = sys.argv[1]
PX = int(sys.argv[2]) if len(sys.argv) > 2 else 512
T = time.time()
say = lambda *a: print(f"[pines {time.time() - T:4.0f}s]", *a, flush=True)
nrm = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def tube(path, rad, seg=5):
    path = np.asarray(path, float)
    t = nrm(np.gradient(path, axis=0))
    a = nrm(np.cross(t, [0.3, 1, 0.2]))
    b = np.cross(t, a)
    q = np.arange(seg) / seg * 2 * np.pi
    v = path[:, None] + (a[:, None] * np.cos(q)[None, :, None] + b[:, None] * np.sin(q)[None, :, None]) * np.asarray(rad)[:, None, None]
    n = len(path)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(seg), indexing="ij")
    o = lambda x, y: x * seg + y % seg
    return v.reshape(-1, 3), np.concatenate([np.stack([o(i, j), o(i + 1, j), o(i, j + 1)], -1).reshape(-1, 3), np.stack([o(i, j + 1), o(i + 1, j), o(i + 1, j + 1)], -1).reshape(-1, 3)])


def tree(seed):
    """Unit height. Whorls of drooping boughs, twigs along each, needles along each twig."""
    r = np.random.default_rng(seed)
    V, F, K = [], [], []  # kind: 0 bark, 1 needles, 2 lying snow
    n0 = 0

    def add(v, f, k):
        nonlocal n0
        V.append(v); F.append(f + n0); K.append(np.full(len(v), k)); n0 += len(v)

    lean = r.normal(0, 0.012, 2)
    y = np.linspace(-0.02, 0.985, 24)
    axis = lambda q: np.stack([lean[0] * np.sin(q * 5), q, lean[1] * np.sin(q * 4)], -1)
    add(*tube(axis(y), 0.0115 * (1 - y) ** 0.8 + 0.0012, 8), 0)
    twigs = [(axis(np.array([q]))[0], axis(np.array([q + 0.03]))[0], 0.004) for q in np.linspace(0.90, 0.965, 5)]
    h = 0.13 + 0.05 * r.random()
    while h < 0.955:
        k = (h - 0.13) / 0.835
        R = (0.215 * (1 - k) ** 0.78 + 0.012) * (0.85 + 0.25 * r.random())
        n = int(np.round(6.5 - 2.6 * k + r.random()))
        a0 = r.random() * 6.28
        for b in range(n):
            if r.random() < 0.10:
                continue
            a = a0 + b / n * 6.2832 + r.normal(0, 0.16)
            L = R * r.uniform(0.62, 1.12)
            up = 0.42 * k + 0.06 + r.normal(0, 0.07)
            s = np.linspace(0, 1, 9)
            d, side = np.array([np.cos(a), 0, np.sin(a)]), np.array([-np.sin(a), 0, np.cos(a)])
            # out, sagging under snow, tip lifting again
            hb = min(h + r.uniform(-0.016, 0.016), 0.972)
            P = axis(np.array([hb]))[0] + d * (s * L)[:, None] + np.array([0, 1, 0]) * (L * (up * s - 0.72 * s**2 + 0.36 * s**4))[:, None] + side * (L * 0.12 * np.sin(s * 3 + b) * s)[:, None]
            add(*tube(P, 0.0035 * (1 - s * 0.85) * (1.15 - k)), 0)
            m = max(5, int(26 * L / 0.2))
            for q in range(m):
                t = 0.10 + 0.90 * (q + r.random() * 0.5) / m
                p = np.array([np.interp(t, s, P[:, c]) for c in range(3)])
                sg = -1 if q % 2 else 1
                l = L * (0.40 * np.sin(np.pi * min(1, t * 0.92 + 0.10)) + 0.07) * r.uniform(0.7, 1.15)
                w = nrm(side * sg * r.uniform(0.75, 1) + d * r.uniform(0.5, 0.95) + np.array([0, r.uniform(-0.42, 0.05), 0]))
                twigs.append((p, p + w * l + np.array([0, -0.16 * l, 0]), l))
            twigs.append((P[-3], P[-1] + d * 0.012, L * 0.3))
        h += (0.031 + 0.014 * r.random()) * (1.12 - 0.42 * k)
    A, B, Ln = np.array([t[0] for t in twigs]), np.array([t[1] for t in twigs]), np.array([t[2] for t in twigs])
    # needles: thin blades all round the twig
    c = 44
    u = r.random((len(A), c, 1)) ** 0.85
    base = A[:, None] * (1 - u) + B[:, None] * u
    ax = nrm(B - A)[:, None]
    rd = r.normal(0, 1, (len(A), c, 3))
    rd = nrm(rd - ax * (rd * ax).sum(-1, keepdims=True))
    dr = nrm(rd * 0.9 + ax * 0.75)
    ln = r.uniform(0.009, 0.0155, (len(A), c, 1))
    wd = nrm(np.cross(dr, r.normal(0, 1, dr.shape))) * 0.00105
    tri = np.stack([base - wd, base + wd, base + dr * ln], 2).reshape(-1, 3)
    add(tri, np.arange(len(tri)).reshape(-1, 3), 1)
    # snow lying along the top of the twigs, broken up
    keep = (r.random(len(A)) < 0.46) & (Ln > 0.014)
    for p, q, l in zip(A[keep], B[keep], Ln[keep]):
        s = np.linspace(0.08, 0.92, 5)[:, None]
        add(*tube(p * (1 - s) + q * s + [0, 0.0058, 0], np.array([0.0008, 0.0046, 0.0056, 0.0042, 0.0008]) * r.uniform(0.6, 1.3), 6), 2)
    return np.concatenate(V).astype(np.float32), np.concatenate(F), np.concatenate(K)


reset()
scn = bpy.context.scene
scn.view_settings.view_transform = "Raw"
scn.render.film_transparent = True
scn.render.image_settings.file_format = "OPEN_EXR"
scn.render.image_settings.color_depth = "32"
CW = 0.52  # card width per unit height
N = 4
for t in range(N):
    v, f, k = tree(101 + t * 7)
    v = v * [1, 1, 1] + np.array([(t + 0.5) * CW, 0, 0], np.float32)
    o = make(f"SM_Pine_{t}", v, f, smooth=False)
    a = o.data.color_attributes.new("K", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.stack([k == 0, k == 1, k == 2, np.ones(len(k))], -1).astype(np.float32).ravel())
    say("tree", t, len(f), "tris")
cam = bpy.data.cameras.new("CAM_Card")
cam.type, cam.ortho_scale = "ORTHO", N * CW
co = bpy.data.objects.new("CAM_Card", cam)
co.location, co.rotation_euler = (N * CW / 2, -5, 0.5), (np.pi / 2, 0, 0)
scn.collection.objects.link(co)
scn.camera = co
W, H = N * PX, int(PX * 1.03 / CW)
cam.shift_y = 0
scn.render.resolution_x, scn.render.resolution_y = W, H


def mat(second):
    m = bpy.data.materials.new("MAT_Data")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    L, new = nt.links.new, lambda t: nt.nodes.new("ShaderNode" + t)
    em, out, comb = new("Emission"), new("OutputMaterial"), new("CombineXYZ")
    L(em.outputs[0], out.inputs[0]); L(comb.outputs[0], em.inputs[0])
    if not second:
        g, s, ao = new("NewGeometry"), new("SeparateXYZ"), new("AmbientOcclusion")
        ao.samples = 8
        ao.inputs["Distance"].default_value = 0.11
        L(g.outputs["Normal"], s.inputs[0])
        for i, c in ((0, 0), (2, 1)):
            q = new("Math"); q.operation = "MULTIPLY_ADD"
            q.inputs[1].default_value = q.inputs[2].default_value = 0.5
            L(s.outputs[i], q.inputs[0]); L(q.outputs[0], comb.inputs[c])
        L(ao.outputs["AO"], comb.inputs[2])
    else:
        vc, s = new("VertexColor"), new("SeparateColor")
        vc.layer_name = "K"
        L(vc.outputs[0], s.inputs[0]); L(s.outputs[2], comb.inputs[0]); L(s.outputs[1], comb.inputs[1])
    L(comb.outputs[0], em.inputs[0])
    return m


def render(second, spp):
    m = mat(second)
    for o in scn.objects:
        if o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(m)
    scn.cycles.samples, scn.cycles.max_bounces, scn.cycles.use_denoising = spp, 0, False
    p = f"{tempfile.gettempdir()}/pines_{int(second)}.exr"
    scn.render.filepath = p
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(p)
    b = np.empty(W * H * 4, np.float32)
    im.pixels.foreach_get(b)
    b = b.reshape(H, W, 4)[::-1]
    al = b[..., 3]
    c = b[..., :3] / np.maximum(al[..., None], 1e-3)
    ok = al > 0.03
    for _ in range(8):
        g = np.stack([grey_dilation(np.where(ok, c[..., k], 0), (3, 3)) for k in range(3)], -1)
        c = np.where(ok[..., None], c, g)
        ok = ok | (g.sum(-1) > 0)
    say("rendered", int(second))
    return c, al


A, cov = render(False, 40)
B, _ = render(True, 24)
B[..., 2] = cov
Image.fromarray((np.clip(np.concatenate([A, B], 0), 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{assets}/pines.webp", quality=84, method=5)
NN = A[..., :2] * 2 - 1
nz = np.sqrt(np.clip(1 - (NN**2).sum(-1), 0, 1))
lit = np.clip(NN[..., 0] * -0.55 + NN[..., 1] * 0.6 + nz * 0.45, 0, 1)[..., None]
alb = np.array([0.03, 0.055, 0.045]) * (1 - B[..., :1]) + np.array([0.8, 0.85, 0.9]) * B[..., :1]
col = alb * (lit * [1.1, 1, 0.9] + 0.5 * A[..., 2:] ** 1.3 * np.array([0.7, 0.85, 1]))
col = col * cov[..., None] + np.array([0.42, 0.5, 0.56]) * (1 - cov[..., None])
Image.fromarray((np.clip(col, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(f"{tempfile.gettempdir()}/pines.jpg", quality=92)
say("done", W, H * 2)
