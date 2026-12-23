"""Quick clay or textured previews. The lookdev skill's grey pass."""
import bpy, numpy as np, math
from mathutils import Vector


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.view_settings.view_transform = "AgX"
    w = bpy.data.worlds.new("W")
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.32, 0.38, 0.46, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.35
    return s


def to_b(v):
    """three.js (y up) to Blender (z up)."""
    v = np.asarray(v)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def make(name, v, t, smooth=True):
    m = bpy.data.meshes.new(name)
    m.vertices.add(len(v))
    m.vertices.foreach_set("co", to_b(v).astype(np.float32).ravel())
    m.loops.add(len(t) * 3)
    m.loops.foreach_set("vertex_index", t.astype(np.int32).ravel())
    m.polygons.add(len(t))
    m.polygons.foreach_set("loop_start", np.arange(0, len(t) * 3, 3, dtype=np.int32))
    m.update(calc_edges=True)
    if smooth:
        m.polygons.foreach_set("use_smooth", np.ones(len(t), bool))
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o


def clay(o, col=(0.34, 0.34, 0.33), rough=0.55):
    m = bpy.data.materials.new("MAT_Clay")
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*col, 1)
    b.inputs["Roughness"].default_value = rough
    o.data.materials.append(m)
    return m


def area(name, loc, size, power, col, at=(0, 0, 0)):
    l = bpy.data.lights.new(name, "AREA")
    l.size, l.energy, l.color = size, power, col
    o = bpy.data.objects.new(name, l)
    o.location = to_b(loc)
    o.rotation_euler = (Vector(to_b(at)) - o.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)


def rig(at=(0, 0, 0)):
    area("LGT_Key_Main", (-5, 6, 6), 3, 700, (1, 0.93, 0.84), at)
    area("LGT_Rim_Back", (4, 5, -6), 3, 1100, (0.75, 0.86, 1), at)
    area("LGT_Fill_Soft", (6, 0, 6), 6, 140, (0.75, 0.85, 1), at)


def shoot(path, eye, at, lens=70, res=(720, 640), spp=24):
    s = bpy.context.scene
    c = bpy.data.cameras.new("CAM_Look")
    c.lens = lens
    o = bpy.data.objects.new("CAM_Look", c)
    o.location = to_b(eye)
    o.rotation_euler = (Vector(to_b(at)) - o.location).to_track_quat("-Z", "Y").to_euler()
    s.collection.objects.link(o)
    s.camera = o
    s.render.resolution_x, s.render.resolution_y = res
    s.cycles.samples = spp
    s.cycles.use_denoising = True
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)


def paint(o, col, rough=None):
    """Vertex colours to a Principled material."""
    me = o.data
    a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.concatenate([col, (np.full(len(col), 0.5) if rough is None else rough)[:, None]], -1).astype(np.float32).ravel())
    m = bpy.data.materials.new("MAT_Paint")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    n = nt.nodes.new("ShaderNodeVertexColor")
    n.layer_name = "Col"
    nt.links.new(n.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(n.outputs["Alpha"], b.inputs["Roughness"])
    b.inputs["Coat Weight"].default_value = 0.15
    me.materials.append(m)
    return m
