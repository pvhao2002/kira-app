"""Quick looks at models with Cycles."""
import bpy
import numpy as np
from palette import PALETTE


def linear(c):
    v = np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255]) / 255
    return tuple(np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)) + (1.0,)


def reset(samples=32, size=(960, 640), exposure=0.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 5
    s.render.threads_mode = 'AUTO'
    s.render.resolution_x, s.render.resolution_y = size
    s.render.image_settings.file_format = 'JPEG'
    s.render.image_settings.quality = 88
    s.view_settings.view_transform = 'AgX'
    s.view_settings.exposure = exposure
    return s


def material(name, tint=None):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    c, rough, metal, coat, glow = PALETTE[name]
    c = (tint or {}).get(name, c)
    b.inputs['Base Color'].default_value = linear(c)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.03
    if name == 'window':
        b.inputs['Alpha'].default_value = 0.45
    if glow:
        b.inputs['Emission Color'].default_value = linear(c)
        b.inputs['Emission Strength'].default_value = 1.5 if name == 'tail' else 4
    return m


def add(pieces, name='model', tint=None, at=(0, 0, 0), turn=0.0):
    col = bpy.context.scene.collection
    for i, p in enumerate(pieces):
        me = bpy.data.meshes.new(f'{name}{i}')
        me.from_pydata(p.v.tolist(), [], p.f.tolist())
        me.polygons.foreach_set('use_smooth', np.ones(len(p.f), bool))
        me.normals_split_custom_set_from_vertices(p.n.tolist())
        me.materials.append(material(p.mat, tint))
        o = bpy.data.objects.new(f'{name}{i}', me)
        o.location, o.rotation_euler = at, (0, 0, turn)
        col.objects.link(o)


def daylight(sun=(-35, 55), strength=3.2, floor=0x8b8d90):
    w = bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    sky = n.new('ShaderNodeTexSky')
    sky.sky_type = [t for t in ('MULTIPLE_SCATTERING', 'NISHITA', 'SINGLE_SCATTERING') if t in sky.bl_rna.properties['sky_type'].enum_items][0]
    sky.sun_disc = False
    sky.sun_elevation, sky.sun_rotation = np.radians(sun[1]), np.radians(sun[0])
    n['Background'].inputs['Strength'].default_value = 0.16
    hsv = n.new('ShaderNodeHueSaturation')
    hsv.inputs['Saturation'].default_value = 0.45
    l.new(sky.outputs[0], hsv.inputs['Color'])
    l.new(hsv.outputs[0], n['Background'].inputs['Color'])
    d = bpy.data.lights.new('sun', 'SUN')
    d.energy, d.angle = strength, np.radians(2)
    o = bpy.data.objects.new('sun', d)
    o.rotation_euler = (np.radians(90 - sun[1]), 0, np.radians(-sun[0]))
    bpy.context.scene.collection.objects.link(o)
    if floor is not None:
        bpy.ops.mesh.primitive_plane_add(size=60)
        m = bpy.data.materials.new('floor')
        m.use_nodes = True
        m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = linear(floor)
        m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.6
        bpy.context.object.data.materials.append(m)


def shoot(path, eye, target, lens=50):
    from mathutils import Vector
    s = bpy.context.scene
    c = bpy.data.cameras.new('cam')
    c.lens = lens
    o = bpy.data.objects.new('cam', c)
    o.location = eye
    o.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
    s.collection.objects.link(o)
    s.camera = o
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
