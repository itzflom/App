"""
Head of a traditional Chinese dragon: deer antlers, ruyi nose, round eyes,
flame brows, fanned cheek fins. The one departure is the mouth, which has gums
and no teeth. +z forward, +y up.
"""
import numpy as np
from sdf import *

A0 = 0.36  # the jaw is sculpted part open, then posed at runtime
HINGE = np.array([0, -0.06, -0.38], F)
EYE = np.array([0.68, 0.62, 0.62], F)
EYE_R = 0.33
EYE_D = np.array([0.62, 0.10, 0.78], F)
EYE_D /= np.linalg.norm(EYE_D)


def rot(P, a):
    q = P - HINGE
    c, s = np.cos(a), np.sin(a)
    out = q.copy()
    out[..., 1] = q[..., 1] * c - q[..., 2] * s
    out[..., 2] = q[..., 1] * s + q[..., 2] * c
    return out + HINGE


LIP = curve([[0, 0.10, 2.62], [0.27, 0.05, 2.52], [0.49, -0.14, 2.20], [0.56, -0.02, 1.74], [0.64, -0.21, 1.26], [0.70, -0.14, 0.80], [0.84, 0.06, 0.30], [0.92, 0.22, 0.02]], 34)
LIPR = np.interp(np.linspace(0, 1, 34), [0, 0.3, 0.7, 1], [0.10, 0.115, 0.105, 0.07])
GUMU = curve([[0, 0.02, 2.42], [0.22, -0.02, 2.32], [0.37, -0.18, 2.02], [0.43, -0.10, 1.6], [0.49, -0.21, 1.1], [0.53, -0.19, 0.5]], 22)
LIPL = curve([[0, -0.22, 2.52], [0.22, -0.22, 2.42], [0.38, -0.26, 2.08], [0.47, -0.24, 1.5], [0.59, -0.26, 0.9], [0.72, -0.12, 0.35], [0.8, 0.02, 0.05]], 30)
GUML = curve([[0, -0.19, 2.34], [0.17, -0.2, 2.26], [0.29, -0.21, 1.94], [0.35, -0.21, 1.4], [0.42, -0.21, 0.8], [0.48, -0.17, 0.45]], 22)


BROW = curve([[0.24, 0.96, 1.16], [0.52, 1.10, 1.02], [0.90, 1.04, 0.62], [1.08, 0.86, 0.14]], 16)
BROWR = np.interp(np.linspace(0, 1, 16), [0, 0.35, 0.7, 1], [0.07, 0.13, 0.12, 0.05])
_t = np.linspace(0, 1, 18)
_a = 2.2 - _t * 5.4
_r = 0.21 - 0.115 * _t
WING = np.stack([0.43 + 0.16 * _t * (1 - _t) + 0.02, 0.56 + np.sin(_a) * _r, 2.16 - np.cos(_a) * _r * 1.05], -1).astype(F)
WINGR = 0.072 - 0.022 * _t
BEAM = curve([[0.44, 1.12, -0.55], [0.60, 1.62, -1.02], [0.98, 2.26, -1.46], [1.22, 2.98, -1.62], [1.12, 3.72, -1.50], [0.90, 4.26, -1.34]], 26)
TINES = [
    curve([[0.56, 1.50, -0.92], [0.74, 1.84, -0.62], [0.80, 2.26, -0.42]], 9),
    curve([[0.96, 2.22, -1.44], [1.36, 2.62, -1.24], [1.60, 3.14, -1.10]], 10),
    curve([[1.21, 2.94, -1.62], [1.52, 3.36, -1.80], [1.66, 3.88, -1.88]], 9),
    curve([[1.14, 3.62, -1.52], [1.34, 3.96, -1.34], [1.40, 4.30, -1.22]], 7),
]


def antler(P):
    d = poly(P, BEAM, np.interp(np.linspace(0, 1, 26), [0, 0.08, 0.6, 1], [0.21, 0.155, 0.115, 0.028]))
    for t, r in zip(TINES, (0.105, 0.10, 0.085, 0.07)):
        d = smin(d, poly(P, t, np.linspace(r, 0.022, len(t))), 0.07)
    return d


RIBS = 9.4
FO = np.array([0.80, 0.16, -0.34], F)
FU = np.array([0.62, 0.05, -0.78], F)
FU /= np.linalg.norm(FU)
FV = np.array([0.12, 0.99, 0.10], F)
FV = FV - FU * (FU @ FV)
FV /= np.linalg.norm(FV)
FW = np.cross(FU, FV)


def fin_uv(P):
    q = P - FO
    u, v, w = q @ FU, q @ FV, q @ FW
    return np.hypot(u, v), np.arctan2(v, u), w


def fins(P):
    """A scalloped fan behind the jaw, five ribs with skin between them."""
    r, a, w = fin_uv(P)
    k = np.cos(a * RIBS + 0.3)
    edge = 1.30 + 0.20 * np.abs(k) ** 0.6 * np.sign(k) + 0.10 * np.cos(a * 2.2) - 0.34 * np.abs(a)
    bow = 0.16 * np.clip(r, 0, 2) ** 2 * 0.5 + 0.03 * k * r
    thick = 0.030 + 0.030 * smooth(0.55, 1.0, k) * (1 - 0.5 * np.clip(r / 1.5, 0, 1)) + 0.10 * smooth(0.55, 0.0, r)
    body = np.abs(w - bow) - thick
    d = smax(body, (r - edge) * 0.72, 0.03)
    return smax(d, (np.abs(a) - 1.12) * np.maximum(r, 0.05), 0.04)


def lobes(P):
    return 0.010 * np.cos((P[..., 2] + P[..., 0] * 1.3) * 17)


def gum_u(P):
    return poly(P, GUMU, 0.095) + lobes(P)


def gum_l_rest(P):
    return poly(P, GUML, 0.088) + lobes(P)


def cavity(P):
    return ell(P, [0, -0.24, 1.15], [0.40, 0.22, 1.42])


def upper(P):
    d = ell(P, [0, 0.42, -0.72], [0.98, 0.80, 1.18])
    d = smin(d, ell(P, [0, 0.66, 0.05], [0.66, 0.42, 0.85]), 0.35)
    # snout: a long wedge with a dip behind the nose
    d = smin(d, cap(P, [0, 0.56, 0.45], [0, 0.34, 1.75], 0.50, 0.32), 0.30)
    d = smin(d, ell(P, [0, 0.10, 1.20], [0.72, 0.38, 1.30]), 0.26)
    d = smin(d, ell(P, [0, 0.20, 2.10], [0.54, 0.26, 0.46]), 0.2)
    # ruyi nose: a raised bulb with two wings that curl over themselves
    d = smin(d, ell(P, [0, 0.62, 2.16], [0.34, 0.31, 0.36]), 0.16)
    d = smin(d, ell(P, [0.30, 0.56, 2.18], [0.25, 0.235, 0.27]), 0.09)
    d = smin(d, poly(P, WING, WINGR), 0.05)
    d = smin(d, cap(P, [0, 0.86, 1.98], [0, 0.72, 1.55], 0.09, 0.05), 0.2)
    # a pad over the lip where the whiskers root
    d = smin(d, ell(P, [0.42, 0.10, 2.05], [0.20, 0.17, 0.36]), 0.16)
    # low crest along the bridge
    d = smin(d, cap(P, [0, 0.70, 1.45], [0, 1.10, 0.75], 0.06, 0.14), 0.24)
    d = smin(d, cap(P, [0, 1.10, 0.75], [0, 1.22, -0.3], 0.14, 0.14), 0.24)
    # cheek and jaw muscle
    d = smin(d, ell(P, [0.70, 0.12, -0.02], [0.36, 0.36, 0.62]), 0.26)
    d = smin(d, cap(P, [0.56, 0.30, 1.3], [0.90, 0.26, 0.34], 0.08, 0.15), 0.2)
    d = smin(d, cap(P, [0.90, 0.26, 0.34], [1.02, 0.46, -0.65], 0.15, 0.1), 0.2)
    # brow: heavy, but falling at the outside so it reads calm
    d = smin(d, ell(P, [0.52, 0.80, 0.36], [0.40, 0.28, 0.52]), 0.16)
    d = smin(d, near(P, [0.1, 0.7, 0], [1.3, 1.3, 1.3], lambda q: poly(q, BROW, BROWR)), 0.10)
    d = smin(d, ball(P, [0.44, 1.10, -0.55], 0.22), 0.2)
    d = smin(d, near(P, [0.2, 0.8, -2.0], [1.75, 4.4, -0.3], antler), 0.08)
    d = smin(d, near(P, [0.6, -1.4, -2.0], [2.3, 1.7, 0.1], fins), 0.05)
    d = smin(d, cap(P, [0, 0.10, -1.0], [0, 0, -2.7], 0.92, 0.92), 0.4)
    # eye: a full orbit, opened only where the ball looks out, then two lids
    d = smin(d, ball(P, EYE, EYE_R + 0.075), 0.12)
    q = P - EYE
    al = q @ EYE_D
    v = q - al[..., None] * EYE_D
    d = np.maximum(d, -(np.linalg.norm(q, axis=-1) - EYE_R * 1.01))
    d = smax(d, -np.maximum(np.linalg.norm(v, axis=-1) - EYE_R * 0.90, 0.06 - al), 0.05)
    vy = v[..., 1] / EYE_R
    # the upper lid sits forward and low, the lower lid is a soft pouch
    lid = 0.055 + 0.035 * smooth(0.0, 0.9, vy) + 0.02 * smooth(0.2, -0.9, vy)
    ring = np.hypot(np.linalg.norm(v, axis=-1) - EYE_R * (0.90 - 0.10 * smooth(-0.1, 0.9, vy)), al - 0.13 - 0.05 * smooth(0, 0.9, vy)) - lid
    d = smin(d, ring, 0.07)
    # nostril, lifted wing
    d = smax(d, -ell(P, [0.30, 0.545, 2.46], [0.10, 0.082, 0.17]), 0.05)
    # underside of the snout, then the palate
    lip = np.interp(P[..., 2], [-0.6, 0.0, 0.30, 0.80, 1.26, 1.74, 2.20, 2.60], [-2, 0.12, 0.0, -0.18, -0.25, -0.06, -0.10, 0.10]).astype(F)
    d = smax(d, lip - P[..., 1], 0.05)
    d = smax(d, -cavity(P), 0.05)
    d = smin(d, poly(P, LIP, LIPR), 0.20)
    return smin(d, gum_u(P), 0.04)


def lower_rest(P):
    d = ell(P, [0, -0.43, 1.0], [0.50, 0.23, 1.5])
    d = smin(d, ell(P, [0, -0.44, 2.08], [0.36, 0.22, 0.46]), 0.2)
    d = smin(d, cap(P, [0.50, -0.34, 1.0], [0.72, -0.24, -0.1], 0.15, 0.24), 0.2)
    d = smin(d, ell(P, [0, -0.42, -0.6], [0.80, 0.42, 0.9]), 0.3)
    d = smax(d, P[..., 1] + 0.23 - 0.26 * smooth(0.6, -0.2, P[..., 2]), 0.05)
    d = smax(d, -ell(P, [0, -0.22, 1.1], [0.33, 0.17, 1.3]), 0.05)
    d = smin(d, poly(P, LIPL, 0.062), 0.08)
    return smin(d, gum_l_rest(P), 0.04)


def lower(P):
    return lower_rest(rot(P, -A0))


def gum_l(P):
    return gum_l_rest(rot(P, -A0))


def tongue(P):
    R = rot(P, -A0)
    z = R[..., 2]
    R = R.copy()
    R[..., 1] -= 0.10 * smooth(1.1, 2.3, z) + 0.05 * np.sin(z * 2.2)
    # fused to the floor of the mouth, so nothing hides underneath it
    R[..., 1] = np.where(R[..., 1] < -0.19, -0.19 + (R[..., 1] + 0.19) * 0.40, R[..., 1])
    d = ell(R, [0, -0.19, 1.10], [0.28, 0.095, 1.18])
    return d + 0.022 * np.exp(-(R[..., 0] ** 2) / 0.003) * smooth(0, 0.5, z)


def full(P):
    Q = mirror(P)
    u, l = upper(Q), lower(Q)
    k = 0.015 + 0.30 * smooth(0.75, -0.15, Q[..., 2])
    d = smin(u, l, k)
    return smin(d, tongue(Q), 0.02 + 0.08 * smooth(0.7, 0.2, Q[..., 2]))


def jaw_weight(P):
    """0 = skull, 1 = jaw. Wide blend at the corner of the mouth."""
    Q = mirror(P)
    u, l = upper(Q), np.minimum(lower(Q), tongue(Q))
    b = 0.012 + 0.34 * smooth(0.95, -0.1, Q[..., 2])
    w = smooth(-b, b, u - l)
    return w * smooth(-1.5, -0.35, Q[..., 2])


# ---------- surface detail and paint, evaluated on the dense mesh ----------
def hexc(h):
    c = np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)]) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


INK, SLATE, JADE, CELADON, BONE = map(hexc, ("#101c20", "#1d3a3b", "#3a6a5f", "#8fa590", "#cfc4a6"))
GUM, TONGUE, THROAT, GOLD, VERM = map(hexc, ("#c4726c", "#bf6266", "#3a1220", "#c39a55", "#8e2a1c"))


def detail(P, N):
    """Returns displacement along the normal, linear RGB, roughness, and the jaw weight."""
    Q = mirror(P)
    x, y, z = Q[:, 0], Q[:, 1], Q[:, 2]
    w = jaw_weight(P)
    R = rot(Q, -A0)
    R = np.where(w[:, None] > 0.5, R, Q)
    yr, zr = R[:, 1], R[:, 2]
    dgu, dgl, dt = gum_u(Q), gum_l(Q), tongue(Q)
    dl_u, dl_l = poly(Q, LIP, LIPR), poly(rot(Q, -A0), LIPL, 0.062)
    # ---- masks
    gum = np.maximum(smooth(0.035, 0.0, dgu) * (w < 0.5), smooth(0.035, 0.0, dgl) * (w >= 0.5))
    ton = smooth(0.03, 0.0, dt)
    inside_u = (w < 0.5) * smooth(0.05, 0.0, np.abs(cavity(Q))) * smooth(0.1, -0.2, N[:, 1])
    inside_l = (w >= 0.5) * smooth(0.40, 0.34, x) * smooth(0.2, 0.5, N[:, 1]) * smooth(2.35, 2.25, zr) * smooth(-0.40, -0.34, yr)
    deep = smooth(0.75, 0.25, z) * smooth(0.62, 0.5, x) * (np.abs(y + 0.35) < 0.6) * smooth(-0.6, -0.2, z)
    wet = np.clip(np.maximum.reduce([gum, ton, inside_u, inside_l, deep * (N[:, 2] > -0.2)]), 0, 1)
    lip = np.maximum(smooth(0.05, 0.0, dl_u) * (w < 0.5), smooth(0.05, 0.0, dl_l) * (w >= 0.5)) * (1 - wet)
    nose = smooth(0.62, 0.42, np.linalg.norm((Q - [0.20, 0.58, 2.18]) * [0.9, 1, 1], axis=-1))
    horn = smooth(0.06, 0.0, antler(Q)) * smooth(1.2, 1.36, y)
    fr, fa, _ = fin_uv(Q)
    fin = smooth(0.05, 0.0, fins(Q)) * smooth(0.50, 0.72, fr) * (w < 0.5)
    e = Q - EYE
    eye = np.linalg.norm(e, axis=-1)
    lidm = smooth(0.46, 0.34, eye)
    skin = 1 - wet
    # ---- scales: big plates on the brow and bridge, pebbles on the cheek, none on lip or nose
    warp = (np.stack([vnoise(P * 3.1, 3), vnoise(P * 3.1, 4), vnoise(P * 3.1, 5)], -1) - 0.5) * 0.10
    S = P + warp
    top = smooth(0.45, 0.95, y) * smooth(2.3, 1.6, z)
    f1, f2, ra = cells(S * np.array([8.5, 8.5, 6.2]))
    g1, g2, rb = cells(S * np.array([17.0, 17.0, 14.0]) + 7.7)
    big = smooth(0.0, 0.42, f2 - f1) * (1.0 - 0.35 * f1)
    fine = smooth(0.0, 0.40, g2 - g1) * (1.0 - 0.35 * g1)
    mix = np.clip(top + 0.5 * smooth(-0.3, -1.4, z), 0, 1)
    sc = big * mix + fine * (1 - mix)
    rnd = ra * mix + rb * (1 - mix)
    plain = np.clip(np.maximum(horn, fin), 0, 1)
    amt = skin * (1 - 0.92 * lip) * (1 - 0.9 * nose) * (1 - 0.7 * lidm) * (1 - plain)
    disp = amt * (sc - 0.6) * (0.027 * mix + 0.014 * (1 - mix))
    # ---- wrinkles: across the bridge, round the eye, down the lip
    br = smooth(0.4, 0.6, y) * smooth(0.55, 0.3, x) * smooth(0.95, 1.2, z) * smooth(1.95, 1.75, z)
    disp += skin * br * 0.022 * np.sin(z * 30 + 5 * x + 3 * vnoise(P * 4, 8))
    disp += skin * smooth(0.60, 0.36, eye) * smooth(0.27, 0.33, eye) * 0.010 * np.sin(eye * 95 + 2 * vnoise(P * 6, 9))
    lipz = np.where(w > 0.5, zr, z)
    disp += lip * 0.007 * np.sin(lipz * 46 + 4 * vnoise(P * 5, 2)) + skin * (1 - lip) * smooth(0.22, 0.05, np.minimum(dl_u, dl_l)) * 0.010 * np.sin(np.minimum(dl_u, dl_l) * 70)
    n1 = fbm(P * 9, 4, 6) - 0.47
    # antler grain, fin ribs
    disp += horn * (0.022 * (fbm(Q * np.array([16, 2.2, 16]), 4, 3) - 0.47) * 2)
    disp += fin * 0.008 * np.sin(fa * 60 + 2 * vnoise(Q * 4, 4))
    disp += skin * n1 * 0.016 + wet * (fbm(P * 13, 3, 2) - 0.45) * 0.012
    disp += (nose + lip) * skin * 0.006 * smooth(0.0, 0.35, cells(P * 34)[1] - cells(P * 34)[0])
    # ---- paint
    n = fbm(P * 2.2, 4, 11)
    h = y + 0.25 * N[:, 1] + (n - 0.47) * 0.7
    c = CELADON[None] * smooth(0.35, -0.15, h)[:, None] + JADE[None] * (1 - smooth(0.35, -0.15, h))[:, None]
    k = smooth(0.25, 0.85, h)[:, None]
    c = c * (1 - k) + SLATE * k
    k = (smooth(0.7, 1.15, h) * 0.85)[:, None]
    c = c * (1 - k) + INK * k
    k = (w * smooth(-0.22, -0.42, yr))[:, None]
    c = c * (1 - k) + BONE * k
    c *= (0.62 + 0.62 * rnd * amt + 0.30 * (1 - amt))[:, None]
    c *= (0.35 + 0.65 * np.clip(sc * 1.25, 0, 1) * amt + 0.65 * (1 - amt))[:, None]
    # worn gold on the crowns of the largest plates and the brow line
    k = (amt * mix * smooth(0.80, 0.98, sc) * 0.35 + skin * smooth(0.03, -0.02, poly(Q, BROW, BROWR)) * 0.25 * n)[:, None]
    c = c * (1 - k) + GOLD * k
    k = (nose * 0.55 + lip * 0.45)[:, None] * skin[:, None]
    c = c * (1 - k) + INK * 1.6 * k
    k = lidm[:, None] * 0.6 * skin[:, None]
    c = c * (1 - k) + INK * k
    # fins run from slate through vermilion to a gold rim, antlers are old ivory
    rib = smooth(0.35, 0.95, np.cos(fa * RIBS + 0.3))[:, None]
    rim = smooth(1.02, 1.42, fr)[:, None]
    fc = (SLATE * 1.2) * (1 - smooth(0.6, 0.95, fr)[:, None]) + VERM * smooth(0.6, 0.95, fr)[:, None]
    fc = fc * (1 - 0.8 * np.maximum(rib * 0.6, rim)) + GOLD * 1.15 * 0.8 * np.maximum(rib * 0.6, rim)
    c = c * (1 - fin[:, None]) + fc * (0.65 + 0.6 * fbm(Q * 7, 3, 5))[:, None] * fin[:, None]
    hk = smooth(1.3, 4.2, y)[:, None]
    hc = (INK * 2.6) * (1 - smooth(1.15, 1.9, y)[:, None]) + (GOLD * 0.55 * (1 - hk) + BONE * 1.1 * hk) * smooth(1.15, 1.9, y)[:, None]
    c = c * (1 - horn[:, None]) + hc * (0.55 + 0.9 * fbm(Q * np.array([16, 2.2, 16]), 4, 3))[:, None] * horn[:, None]
    # gold line along the lip and the curl of the nose
    trim = np.maximum(smooth(0.016, 0.0, np.abs(poly(Q, WING, WINGR))) * nose, 0) * skin
    trim = np.maximum(trim, smooth(0.030, 0.010, np.abs(np.minimum(dl_u, dl_l) - 0.055)) * skin * 0.8 * smooth(0.1, 0.5, z))
    c = c * (1 - 0.75 * trim[:, None]) + GOLD * 0.75 * trim[:, None]
    c = np.where(w[:, None] > 2, c, c)
    m = np.clip(gum, 0, 1)[:, None]
    dk = np.clip(np.maximum(inside_u, inside_l) * (1 - gum) + deep, 0, 1)[:, None]
    mouth = GUM * (0.75 + 0.5 * fbm(P * 7, 3, 1))[:, None]
    mouth = mouth * (1 - dk) + THROAT * dk
    tk = (ton * (1 - gum))[:, None]
    mouth = mouth * (1 - tk) + TONGUE * (0.7 + 0.55 * fbm(P * 11, 3, 1))[:, None] * tk
    c = c * (1 - wet[:, None]) + mouth * wet[:, None]
    ro = 0.52 - 0.14 * sc * amt + 0.10 * n1
    ro = ro + 0.12 * plain
    ro = ro * (1 - np.clip(nose + lip * 0.5, 0, 1)) + 0.34 * np.clip(nose + lip * 0.5, 0, 1)
    ro = ro * (1 - wet) + 0.24 * wet
    return disp, np.clip(c, 0, 1), np.clip(ro, 0.08, 1), w
