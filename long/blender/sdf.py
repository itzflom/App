"""Vectorised signed-distance sculpting: masses in, watertight mesh out."""
import multiprocessing as mp
import os
import numpy as np
from skimage.measure import marching_cubes

F = np.float32


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def ell(P, c, r):
    q = P - np.asarray(c, F)
    r = np.asarray(r, F)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def ball(P, c, r):
    return np.linalg.norm(P - np.asarray(c, F), axis=-1) - r


def cap(P, a, b, ra, rb=None):
    rb = ra if rb is None else rb
    a, b = np.asarray(a, F), np.asarray(b, F)
    ab = b - a
    h = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(P - a - h[..., None] * ab, axis=-1) - (ra + (rb - ra) * h)


def poly(P, pts, r):
    """Tube through points. r is a number or one radius per point."""
    rs = [r] * len(pts) if np.isscalar(r) else r
    d = None
    for i in range(len(pts) - 1):
        c = cap(P, pts[i], pts[i + 1], rs[i], rs[i + 1])
        d = c if d is None else np.minimum(d, c)
    return d


def mirror(P):
    Q = P.copy()
    Q[..., 0] = np.abs(Q[..., 0])
    return Q


def curve(pts, n=24):
    """Catmull-Rom resample, so tubes bend instead of kink."""
    p = np.asarray(pts, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    m = len(p) - 3
    for s in np.linspace(0, m - 1e-6, n):
        i = int(s)
        t = s - i
        a, b, c, d = p[i : i + 4]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    return np.array(out, F)


def mesh(f, lo, hi, h, B=8):
    """Marching cubes over the blocks that touch the surface only."""
    lo, hi = np.asarray(lo, F), np.asarray(hi, F)
    n = (np.ceil((hi - lo) / h / B).astype(int)) * B + 1
    ax = [lo[i] + np.arange(n[i]) * h for i in range(3)]
    nb = (n - 1) // B
    c = np.stack(np.meshgrid(*[lo[i] + (np.arange(nb[i]) + 0.5) * B * h for i in range(3)], indexing="ij"), -1).astype(F)
    dc = f(c.reshape(-1, 3)).reshape(nb)
    V = np.where(np.repeat(np.repeat(np.repeat(dc, B, 0), B, 1), B, 2) > 0, 1.0, -1.0).astype(F)
    V = np.pad(V, ((0, 1),) * 3, mode="edge")
    live = np.argwhere(np.abs(dc) < B * h * 1.5)
    o = np.stack(np.meshgrid(*[np.arange(B + 1)] * 3, indexing="ij"), -1).reshape(-1, 3)
    jobs = []
    for s in range(0, len(live), 400):
        idx = (live[s : s + 400, None] * B + o[None]).reshape(-1, 3)
        jobs.append((idx, np.stack([ax[i][idx[:, i]] for i in range(3)], -1).astype(F)))
    for (idx, _), val in zip(jobs, pmap(f, [j[1] for j in jobs])):
        V[idx[:, 0], idx[:, 1], idx[:, 2]] = val
    v, t, _, _ = marching_cubes(V, 0.0, spacing=(h,) * 3)
    v = (v + lo).astype(F)
    # Face outward: a closed outward surface has positive signed volume.
    vol = np.einsum("ij,ij->", v[t[:, 0]].astype(float), np.cross(v[t[:, 1]], v[t[:, 2]]).astype(float))
    return v, (t if vol > 0 else t[:, ::-1]).astype(np.int32)


def _call(P):
    return _FN(P)


def pmap(f, parts):
    """Run f over chunks on every core. Forked, so closures are fine."""
    global _FN
    _FN = f
    with mp.get_context("fork").Pool(os.cpu_count()) as p:
        return p.map(_call, parts, chunksize=1)


def over(f, P, n=40000):
    parts = [P[i : i + n] for i in range(0, len(P), n)]
    r = pmap(f, parts)
    return tuple(np.concatenate(c) for c in zip(*r)) if isinstance(r[0], tuple) else np.concatenate(r)


def near(P, lo, hi, f, pad=0.25):
    """Skip a costly part away from its bounding box."""
    lo, hi = np.asarray(lo, F), np.asarray(hi, F)
    d = np.linalg.norm(np.maximum(np.maximum(lo - P, P - hi), 0), axis=-1)
    out = d + pad * 0.5
    m = d < pad
    if m.any():
        out[m] = f(P[m])
    return out.astype(F)


def grad(f, P, e=0.004):
    g = np.stack([over(f, P + d) - over(f, P - d) for d in np.eye(3, dtype=F) * e], -1)
    return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-9)


# ---------- noise ----------
def _h(i, s):
    x = np.sin(i @ np.array([127.1, 311.7, 74.7]) + s * 19.19) * 43758.5453
    return x - np.floor(x)


def vnoise(P, s=0):
    i = np.floor(P)
    f = P - i
    f = f * f * (3 - 2 * f)
    r = 0
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
        r = r + np.prod(np.where(o, f, 1 - f), -1) * _h(i + o, s)
    return r


def fbm(P, o=4, s=0):
    a, r = 0.5, 0
    for k in range(o):
        r = r + a * vnoise(P * 2.03**k + 5.1 * k, s)
        a *= 0.5
    return r


def cells(P, jitter=0.85):
    """Worley F1, F2 and a random value for the nearest cell."""
    i = np.floor(P)
    f1 = np.full(len(P), 9.0)
    f2 = np.full(len(P), 9.0)
    rid = np.zeros(len(P))
    for x in (-1, 0, 1):
        for y in (-1, 0, 1):
            for z in (-1, 0, 1):
                c = i + np.array([x, y, z])
                q = c + 0.5 + (np.stack([_h(c, 1), _h(c, 2), _h(c, 3)], -1) - 0.5) * jitter
                d = np.linalg.norm(P - q, axis=-1)
                n = d < f1
                f2 = np.where(n, f1, np.minimum(f2, d))
                rid = np.where(n, _h(c, 4), rid)
                f1 = np.where(n, d, f1)
    return f1, f2, rid
