"""The workshop behind the menu: one picture from the spot where the game's camera stands (src/view/garage.ts), and what the
paint of a vehicle in the middle of the room mirrors. Usage: python garage.py [quick]"""
import sys

import bpy
import numpy as np
from PIL import Image

import cars
import people
import scooters
import shape
import signs
import sky
import studio
from palette import PALETTE
from shape import *
from tools import OUT

EYE, AIM = (-1.1, 7.6, 1.75), (0.0, 0.0, 0.95)      # the game's (1.1, 1.75, 7.6) and (0, 0.95, 0)
WIDE, TALL = 1.25, 0.90


def surface(colour, rough=0.7, metal=0.0, glow=0.0, grain=0.0, scale=3.0, picture=None):
    m = bpy.data.materials.new('m')
    m.use_nodes = True
    t, l = m.node_tree.nodes, m.node_tree.links
    b = t['Principled BSDF']
    b.inputs['Base Color'].default_value = studio.linear(colour)
    b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = rough, metal
    if picture:
        im = t.new('ShaderNodeTexImage')
        im.image = picture
        l.new(im.outputs[0], b.inputs['Base Color'])
        if glow:
            l.new(im.outputs[0], b.inputs['Emission Color'])
    elif glow:
        b.inputs['Emission Color'].default_value = studio.linear(colour)
    b.inputs['Emission Strength'].default_value = glow
    if grain:
        geo, n, r, hsv = t.new('ShaderNodeNewGeometry'), t.new('ShaderNodeTexNoise'), t.new('ShaderNodeMapRange'), t.new('ShaderNodeHueSaturation')
        n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Roughness'].default_value = scale, 8, 0.65
        l.new(geo.outputs['Position'], n.inputs['Vector'])
        r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = 0.3, 0.7
        r.inputs['To Min'].default_value, r.inputs['To Max'].default_value = 1 - grain, 1 + grain
        l.new(n.outputs[0], r.inputs['Value'])
        hsv.inputs['Color'].default_value = studio.linear(colour)
        l.new(r.outputs[0], hsv.inputs['Value'])
        l.new(hsv.outputs[0], b.inputs['Base Color'])
        r2 = t.new('ShaderNodeMapRange')
        r2.inputs['From Min'].default_value, r2.inputs['From Max'].default_value = 0.3, 0.7
        r2.inputs['To Min'].default_value, r2.inputs['To Max'].default_value = rough * 0.8, min(1, rough * 1.35)
        l.new(n.outputs[0], r2.inputs['Value'])
        l.new(r2.outputs[0], b.inputs['Roughness'])
    return m


def put(p, m, at=(0, 0, 0), turn=0.0, uv=None):
    me = bpy.data.meshes.new('p')
    me.from_pydata(p.v.tolist(), [], p.f.tolist())
    me.polygons.foreach_set('use_smooth', np.ones(len(p.f), bool))
    me.normals_split_custom_set_from_vertices(p.n.tolist())
    me.materials.append(m)
    if uv is not None:
        me.uv_layers.new(name='uv').data.foreach_set('uv', np.asarray(uv, np.float32)[p.f.ravel()].ravel())
    o = bpy.data.objects.new('p', me)
    o.location, o.rotation_euler = at, (0, 0, turn)
    bpy.context.scene.collection.objects.link(o)
    return o


def box(x0, x1, y0, y1, z0, z1, m, bevel=0.0):
    return put(slab([(y0, z0), (y1, z0), (y1, z1), (y0, z1)], x0, x1, 'x', 0, bevel), m)


def board(x0, x1, z0, z1, y, image, glow=0.0):
    im = bpy.data.images.new('b', image.width, image.height)
    im.pixels.foreach_set(np.dstack([np.asarray(image.convert('RGB'))[::-1] / 255, np.ones((image.height, image.width))]).astype(np.float32).ravel())
    v = np.array([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], float)
    # Seen from +y, so x runs to the left.
    return put(Piece(v, [(0, 2, 1), (0, 3, 2)], np.tile([0, 1.0, 0], (4, 1))), surface(0xffffff, 0.5, 0, glow, picture=im), uv=[(1, 0), (0, 0), (0, 1), (1, 1)])


def model(pieces, tint, at, turn):
    for p in tidy(pieces):
        c, rough, metal, coat, glow = PALETTE[p.mat]
        put(p, surface(tint.get(p.mat, c), rough, metal, glow * 0.0), at, turn)


def room():
    rng = np.random.default_rng(4)
    concrete, wall, dark = surface(0x8b8a86, 0.24, 0, 0, 0.16, 1.4), surface(0x59636b, 0.85, 0, 0, 0.10, 2.0), surface(0x22272c, 0.6)
    box(-8, 8, -5.2, 11, -0.1, 0, concrete)
    box(-8, 8, -5.4, -5.2, 0, 5, wall)
    box(-8.2, -8, -5.2, 11, 0, 5, surface(0x747b7e, 0.9, 0, 0, 0.12, 2.5))
    box(8, 8.2, -5.2, 11, 0, 5, surface(0x747b7e, 0.9, 0, 0, 0.12, 2.5))
    box(-8, 8, -5.2, 11, 5, 5.1, surface(0x59626a, 0.9))
    # Painted band and floor lines.
    box(-8, 8, -5.2, -5.185, 0, 1.15, surface(0x0b4ea2, 0.55, 0, 0, 0.06))
    box(-8, 8, -5.2, -5.18, 1.15, 1.22, surface(0xf1f3f4, 0.6))
    line = surface(0xe4b81f, 0.45, 0, 0, 0.18, 6)
    for x in (-3.0, 2.92):
        box(x, x + 0.08, -4.4, 6.0, 0, 0.002, line)
    box(-3.0, 3.0, -4.48, -4.40, 0, 0.002, line)
    # Beams and lamps.
    for y in (-3.6, -0.6, 2.4, 5.4):
        box(-8, 8, y - 0.09, y + 0.09, 4.72, 5.0, dark)
    for x in (-3.4, 0.0, 3.4):
        for y in (-2.1, 0.9, 3.9):
            box(x - 1.15, x + 1.15, y - 0.07, y + 0.07, 4.30, 4.36, surface(0xfff3e0, 0.5, 0, 16))
            box(x - 1.2, x + 1.2, y - 0.10, y + 0.10, 4.36, 4.42, dark)
            for s in (-1, 1):
                put(tube(np.array([(x + s, y, 4.42), (x + s, y, 5.0)]), 0.008), dark)
    # Roller door on the right (camera's left), half open on a bright street.
    box(4.1, 7.6, -5.21, -5.18, 1.7, 4.0, surface(0x9aa3a8, 0.45, 0.6))
    for z in np.arange(1.7, 4.0, 0.115):
        put(tube(np.array([(4.1, -5.16, z), (7.6, -5.16, z)]), 0.045, 'x', 0, 6), surface(0x9aa3a8, 0.42, 0.6))
    box(4.1, 7.6, -5.19, -5.17, 0, 1.7, surface(0xfff0d8, 1, 0, 3.4))
    for x in (4.0, 7.6):
        box(x, x + 0.1, -5.2, -5.05, 0, 4.1, dark)
    # Name of the place, lit.
    box(-1.95, 1.95, -5.2, -5.12, 3.02, 3.98, surface(0x0b1c33, 0.4))
    im = signs.sign(('KIRA 2S', 'Xe chạy là chính', 0x0b1c33, 0xf6f8fa, 0xffc526, 'block'), 780, 190, True)
    board(-1.9, 1.9, 3.06, 3.94, -5.115, im, 0.55)
    # A warm line of light along the top of the wall, a cool one under the shelf.
    box(-7.9, 7.9, -5.17, -5.14, 4.42, 4.46, surface(0xffb866, 1, 0, 9))
    box(-2.85, 2.85, -4.98, -4.96, 1.585, 1.60, surface(0x9fd0ff, 1, 0, 7))
    # Shelf of helmets.
    shelf = surface(0x6b4a30, 0.6, 0, 0, 0.2, 5)
    for z in (1.62, 2.22):
        box(-2.9, 2.9, -5.18, -4.80, z, z + 0.05, shelf)
        for i, x in enumerate(np.linspace(-2.6, 2.6, 9)):
            c = [0xd8261c, 0xf1f2ef, 0x1f58a8, 0x1a1b1e, 0xffc526, 0x128a86, 0xe9ebee, 0xd9718f, 0x3b3f46][(i + int(z * 10)) % 9]
            for p in people.helmet((0, 0, 0), np.eye(3)):
                put(p, surface(c if p.mat == 'helmet' else PALETTE[p.mat][0], 0.22 if p.mat != 'inside' else 0.9), (x, -4.98, z + 0.17), rng.uniform(-0.5, 0.5))
    # Pegboard with tools (camera's right).
    box(-7.4, -3.6, -5.2, -5.15, 1.5, 3.7, surface(0xc9ccca, 0.7, 0, 0, 0.05))
    steel = surface(0xb9bec1, 0.3, 1.0)
    for i, x in enumerate(np.linspace(-7.1, -3.9, 13)):
        ln = 0.28 + 0.045 * (i % 5)
        put(tube(np.array([(x, -5.12, 3.35), (x, -5.12, 3.35 - ln)]), 0.013), steel)
        put(lathe([(-0.012, 0.0), (-0.012, 0.045), (0.012, 0.045), (0.012, 0.0)], 'x', 0, 10, 'y', (x, -5.12, 3.35)), steel)
        if i % 2 == 0:
            box(x - 0.035, x + 0.035, -5.14, -5.09, 2.05, 2.45, surface([0xc8261c, 0xf0b51e, 0x1f58a8][i % 3], 0.5))
            put(tube(np.array([(x, -5.115, 2.45), (x, -5.115, 2.75)]), 0.010), steel)
    # Tool chest, bench, tyres, cans, compressor.
    red = surface(0xb01f1a, 0.28)
    box(-6.6, -5.0, -5.1, -4.45, 0.12, 1.12, red, 0.02)
    for z in (0.22, 0.42, 0.62, 0.82, 0.99):
        box(-6.5, -5.1, -4.452, -4.435, z, z + 0.012, dark)
        box(-6.1, -5.5, -4.45, -4.42, z + 0.06, z + 0.08, steel)
    box(-4.8, -3.3, -5.1, -4.5, 0.80, 0.86, shelf)
    for x in (-4.75, -3.4):
        box(x, x + 0.06, -5.05, -4.55, 0, 0.8, dark)
    for i in range(7):
        x = -4.65 + 0.2 * i
        put(lathe([(0, 0.05), (0.19, 0.05), (0.21, 0.02), (0.24, 0.02)], 'x', 0, 12, 'z', (x, -4.85, 0.86)), surface([0xf0b51e, 0x1f58a8, 0xe9ebee, 0xc8261c][i % 4], 0.4))
    rubber = surface(0x191a1c, 0.85)
    for x, y, n in ((6.6, -3.9, 5), (5.8, -4.4, 4), (7.3, -3.0, 3), (-7.3, -3.2, 4)):
        for k in range(n):
            put(lathe([(0.0, 0.20), (0.02, 0.29), (0.07, 0.315), (0.14, 0.315), (0.19, 0.29), (0.21, 0.20), (0.0, 0.20)], 'x', 0, 32, 'z', (x + rng.uniform(-0.03, 0.03), y, 0.21 * k), 50), rubber)
    # Two of our own scooters waiting at the back.
    shape.DETAIL = 1.0
    model(scooters.sen(), {'paint': 0xffc526}, (3.35, -3.5, 0), np.radians(28))
    model(scooters.ha_long(), {'paint': 0x128a86}, (-3.6, -2.9, 0), np.radians(-24))
    model(cars.bao(), {'paint': 0xc8261c}, (-6.0, -0.9, 0), np.radians(-28))
    model(cars.thang_long(), {'paint': 0xe9ebee}, (6.1, -0.7, 0), np.radians(30))
    # Street light falling in from behind the camera.
    box(-7.9, 7.9, 10.9, 11.0, 0.0, 4.4, surface(0xfff6ea, 1, 0, 3.2))


def main(quick):
    studio.reset(40 if quick else 72, (960, 691) if quick else (2400, 1728))
    s = bpy.context.scene
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.view_settings.view_transform = 'Standard'
    s.cycles.max_bounces = 6
    w = bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
    room()
    from mathutils import Vector
    cam = bpy.data.cameras.new('cam')
    cam.sensor_width = 36
    cam.lens = 18 / WIDE
    cam.dof.use_dof = True
    cam.dof.focus_distance = 7.6
    cam.dof.aperture_fstop = 0.45
    o = bpy.data.objects.new('cam', cam)
    o.location = EYE
    o.rotation_euler = (Vector(AIM) - Vector(EYE)).to_track_quat('-Z', 'Y').to_euler()
    s.collection.objects.link(o)
    s.camera = o

    def shoot(path):
        s.render.filepath = path
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(path)
        px = np.empty(im.size[0] * im.size[1] * 4, np.float32)
        im.pixels.foreach_get(px)
        return px.reshape(im.size[1], im.size[0], 4)[::-1, :, :3]
    px = shoot('/tmp/room.exr') * 0.78
    film = np.clip((px * (2.51 * px + 0.03)) / (px * (2.43 * px + 0.59) + 0.14), 0, 1) ** 0.4545
    (OUT / 'garage').mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.round(film * 255).astype(np.uint8)).save(OUT / 'garage/room.webp', quality=80, method=6)

    pano = bpy.data.cameras.new('pano')
    pano.type = 'PANO'
    pano.panorama_type = 'EQUIRECTANGULAR'
    q = bpy.data.objects.new('pano', pano)
    q.location, q.rotation_euler = (0, 0, 1.0), (np.pi / 2, 0, 0)
    s.collection.objects.link(q)
    s.camera = q
    s.render.resolution_x, s.render.resolution_y = 1024, 512
    s.cycles.samples = 30 if quick else 64
    eq = shoot('/tmp/pano.exr')
    d = sky.dirs(1024, 256)
    az, el = np.arctan2(d[..., 0], d[..., 1]), np.arcsin(np.clip(d[..., 2], -1, 1))
    x, y = ((0.5 + az / (2 * np.pi)) % 1) * 1023, (0.5 - el / np.pi) * 511
    dome = eq[np.round(y).astype(int), np.round(x).astype(int)]
    Image.fromarray(np.round(np.sqrt(np.clip(dome / 2.5, 0, 1)) * 255).astype(np.uint8)).save(OUT / 'garage/dome.webp', quality=82, method=6)
    print({f.name: f'{f.stat().st_size // 1024} KB' for f in (OUT / 'garage').iterdir()})


if __name__ == '__main__':
    main('quick' in sys.argv)
