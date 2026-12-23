"""Foreleg with a five-clawed eagle foot, as on an imperial dragon."""
import numpy as np
from sdf import *
from head_form import BONE, CELADON, GOLD, INK, JADE, SLATE, VERM

HIP, KNEE, HEEL = [0, 0, 0], [0, -0.80, -0.62], [0, -1.62, 0.02]
TOES = [
    # (spread in x, forward z, length)
    curve([[0.02, -1.72, 0.10], [0.02, -1.74, 0.50], [0.02, -1.92, 0.82], [0.02, -2.10, 0.98]], 9),
    curve([[0.14, -1.72, 0.08], [0.34, -1.72, 0.40], [0.50, -1.90, 0.66], [0.58, -2.08, 0.78]], 9),
    curve([[0.16, -1.72, 0.00], [0.52, -1.72, 0.14], [0.76, -1.90, 0.26], [0.88, -2.08, 0.30]], 9),
]
SPUR = curve([[0.06, -1.70, -0.10], [0.12, -1.72, -0.38], [0.16, -1.88, -0.60], [0.18, -2.06, -0.70]], 8)


def claw(t):
    a, b = t[-1], t[-1] - t[-3]
    b = b / np.linalg.norm(b)
    return curve([a - b * 0.06, a + b * 0.17 + [0, -0.03, 0], a + b * 0.30 + [0, -0.17, 0], a + b * 0.30 + [0, -0.36, 0]], 9)


ALL = TOES + [SPUR]
CLAWS = [claw(t) for t in ALL]
CR = np.linspace(0.088, 0.010, 9)


def toes(Q):
    d = None
    for t in ALL:
        n = len(t)
        u = np.linspace(0, 1, n)
        e = poly(Q, t, 0.115 + 0.022 * np.cos(u * 6.283 * 2) - 0.012 * u)
        d = e if d is None else smin(d, e, 0.07)
    return d


def claws(Q):
    d = None
    for c in CLAWS:
        e = poly(Q, c, CR)
        d = e if d is None else np.minimum(d, e)
    return d


def full(P):
    Q = mirror(P)
    d = ell(P, [0, -0.05, -0.05], [0.44, 0.56, 0.56])
    d = smin(d, cap(P, HIP, KNEE, 0.36, 0.23), 0.25)
    d = smin(d, ell(P, [0, -0.86, -0.70], [0.20, 0.22, 0.22]), 0.14)
    d = smin(d, cap(P, KNEE, HEEL, 0.225, 0.145), 0.14)
    d = smin(d, ell(P, [0, -1.66, 0.06], [0.24, 0.17, 0.26]), 0.14)
    d = smin(d, toes(Q), 0.10)
    return np.minimum(d, claws(Q))


def detail(P, N):
    Q = mirror(P)
    y = P[:, 1]
    cl = smooth(0.02, -0.01, claws(Q)) * smooth(-0.03, 0.03, toes(Q))
    foot = smooth(-1.25, -1.5, y)
    f1, f2, ra = cells(P * np.array([6.4, 5.0, 6.4]))
    g1, g2, rb = cells(P * 13.0 + 3.1)
    a = smooth(0, 0.42, f2 - f1) * (1 - 0.35 * f1)
    b = smooth(0, 0.40, g2 - g1) * (1 - 0.35 * g1)
    sc, rnd = a * (1 - foot) + b * foot, ra * (1 - foot) + rb * foot
    # broad scutes over the top of each toe
    band = 0.5 + 0.5 * np.cos((Q[:, 2] + Q[:, 0] - y * 0.8) * 30)
    t = foot * smooth(0.1, 0.6, N[:, 1]) * (1 - cl)
    sc = sc * (1 - t) + band * t
    skin = 1 - cl
    disp = skin * (sc - 0.6) * (0.040 * (1 - foot) + 0.018 * foot) + cl * 0.006 * (fbm(P * np.array([20, 3, 20]), 3) - 0.45)
    disp += skin * (fbm(P * 8, 4) - 0.47) * 0.016
    h = smooth(-0.9, 0.2, y + N[:, 2] * 0.1 + 0.4 * (fbm(P * 2.4, 3) - 0.45))
    c = JADE * (1 - h)[:, None] + SLATE * h[:, None]
    under = (foot * smooth(0.0, -0.7, N[:, 1]) + (1 - foot) * 0.6 * smooth(0.2, 0.9, N[:, 2]))[:, None]
    c = c * (1 - under) + CELADON * under
    c = c * (0.5 + 0.8 * rnd)[:, None] * (0.35 + 0.65 * np.clip(sc * 1.25, 0, 1))[:, None]
    k = (skin * smooth(0.8, 0.98, sc) * 0.4)[:, None]
    c = c * (1 - k) + GOLD * k
    d = claws(Q)
    ck = smooth(-1.95, -2.45, y)[:, None]
    cc = GOLD * 0.7 * (1 - ck) + INK * 1.4 * ck
    c = c * (1 - cl[:, None]) + cc * cl[:, None]
    return disp, np.clip(c, 0, 1), np.clip(0.5 - 0.14 * sc * skin - 0.18 * cl, 0.1, 1), np.zeros(len(P))
