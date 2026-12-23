"""
Quick clay renders of the dragon's head or leg, to judge a change to head_form.py or leg_form.py before baking.
  python look_head.py <out dir> head|leg [grid size]
"""
import sys, time
sys.path.insert(0, __file__.rsplit("/", 1)[0])
import numpy as np
import bpy
from view import *
from sdf import mesh, grad, over
import head_form as H
import leg_form as L

out, which = sys.argv[1], sys.argv[2]
h = float(sys.argv[3]) if len(sys.argv) > 3 else 0.03
t = time.time()
M, lo, hi = (H, [-2.4, -2.2, -2.7], [2.4, 4.5, 3.0]) if which == "head" else (L, [-1.3, -2.7, -1.3], [1.3, 0.8, 1.6])
v, f = mesh(M.full, lo, hi, h)
print("mesh", len(v), time.time() - t)
N = grad(M.full, v)
d, c, r, w = over(lambda i: M.detail(v[i], N[i]), np.arange(len(v)))
v = v + N * d[:, None]
print("detail", time.time() - t)
reset(); rig((0, 0.2, 1))
o = make("SM_Look", v, f); paint(o, c, r)
if which == "head":
    for s in (1, -1):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=H.EYE_R, segments=48, ring_count=24, location=to_b(H.EYE * [s, 1, 1]))
        e = bpy.context.object; bpy.ops.object.shade_smooth(); clay(e, (0.6, 0.3, 0.04), 0.1)
    shoot(out + "/h34.png", (6.6, 2.6, 11.4), (0, 1.0, 0.1), res=(900, 860))
    shoot(out + "/hf.png", (0, 1.6, 13.4), (0, 1.0, 0.2), res=(900, 860))
else:
    shoot(out + "/leg.png", (5, 0.4, 8), (0, -0.9, 0), res=(700, 860))
print("done", time.time() - t)
