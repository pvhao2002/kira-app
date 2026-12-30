"""One picture of everything cut out by its alpha: leaf clusters on the left; on the right, one above the other, what runs along a road for
miles: the crowd barrier, the guard rail, the railing round a campus, a hedge, wild growth, the edge of a bridge. Those but the first repeat
without a seam."""
import bpy
import numpy as np

import trees
from facades import lin, mix
from props import STEEL, fence
from shape import *

# name, lower and upper edge in the picture, metres long and high, 1 if it has leaves. A street names them as -1, -2, ... in its list `cards`: append only.
STRIPS = [('barrier', 0.0, 0.12, 2.2, 1.12, 0), ('guard', 0.135, 0.215, 4.0, 0.86, 0), ('railing', 0.23, 0.455, 4.0, 2.30, 0), ('hedge', 0.47, 0.625, 4.0, 1.35, 1), ('wild', 0.64, 0.895, 4.0, 2.9, 1),
          ('parapet', 0.91, 1.0, 4.0, 1.28, 0),
          # Under the picture: walls of stones piled up without mortar, as in Đồng Văn; the marker stones of a mountain road; its low wall with gaps.
          ('da xep', -0.112, -0.004, 4.0, 1.05, 0), ('coc', -0.176, -0.118, 4.0, 0.86, 0), ('lan can', -0.246, -0.182, 4.0, 0.80, 0)]
UNDER = 0.25      # so much taller than wide is the picture with the row under it


def table():
    return [[onto(v0), onto(v1), *row] for _, v0, v1, *row in STRIPS]


def onto(v):
    """Height in the whole picture of a height in its upper, square part; below that it is negative."""
    return np.round((v + UNDER) / (1 + UNDER), 5)


def bar(x0, x1, y0, y1, z0, z1, col):
    return slab([(y0, z0), (y1, z0), (y1, z1), (y0, z1)], x0, x1, col)


def guard():
    """A steel guard rail as on every big road, posts two metres apart, a reflector on each."""
    w = [(-0.02, 0.40), (0.05, 0.44), (0.05, 0.50), (-0.02, 0.555), (-0.02, 0.585), (0.05, 0.64), (0.05, 0.70), (-0.02, 0.74)]
    out = [slab(w + [(y - 0.012, z) for y, z in w[::-1]], -0.1, 4.1, 0xc3c8ca)]
    for x in (0.0, 2.0, 4.0):
        out += [bar(x - 0.075, x + 0.075, -0.20, -0.08, 0, 0.80, 0x9aa0a3), bar(x - 0.05, x + 0.05, 0.052, 0.062, 0.545, 0.60, 0xe8b72c)]
    return out


def railing():
    """The fence of a school: a low wall, pillars, iron spears."""
    c, trim, iron = 0xd9cfb4, 0xe9e3d2, 0x3a5a56
    out = [bar(-0.1, 4.1, -0.12, 0.10, 0, 0.55, c), bar(-0.1, 4.1, -0.15, 0.13, 0.55, 0.62, trim), bar(-0.1, 4.1, -0.12, 0.115, 0, 0.12, 0x9a9484)]
    for x in (0.0, 4.0):
        out += [bar(x - 0.19, x + 0.19, -0.21, 0.19, 0, 2.12, c), bar(x - 0.24, x + 0.24, -0.26, 0.24, 2.12, 2.20, trim), bar(x - 0.16, x + 0.16, -0.18, 0.16, 2.20, 2.27, c)]
    out += [bar(-0.1, 4.1, -0.02, 0.02, z, z + 0.045, iron) for z in (0.76, 1.85)]
    for x in np.arange(0.26, 3.8, 0.125):
        out += [tube(np.array([(x, 0, 0.62), (x, 0, 2.06)]), 0.0125, iron, 0, 6), lathe([(2.04, 0.022), (2.14, 0.0)], iron, 0, 6, 'z', (x, 0, 0))]
    return out


def parapet():
    """The edge of a bridge: a concrete kerb, steel posts two metres apart, four rails."""
    out = [bar(-0.1, 4.1, -0.14, 0.12, 0, 0.36, 0xbdb9ac), bar(-0.1, 4.1, -0.17, 0.15, 0.36, 0.42, 0xd8d4c8)]
    out += [bar(-0.1, 4.1, -0.035, 0.035, z, z + 0.06, 0xcfd6d8) for z in (0.58, 0.78, 0.98)] + [bar(-0.1, 4.1, -0.05, 0.05, 1.17, 1.25, 0xdfe4e5)]
    return out + [bar(x - 0.07, x + 0.07, -0.09, 0.07, 0.42, 1.21, 0x93a2a8) for x in (0.0, 2.0, 4.0)]


def stones():
    """A wall of grey stones, waist high."""
    rng = np.random.default_rng(12)
    out, z = [bar(-0.1, 4.1, -0.2, -0.05, 0, 0.86, 0x3c3a36)], 0.0
    while z < 0.92:
        high, x = rng.uniform(0.12, 0.21), -rng.uniform(0, 0.3)
        while x < 4.0:
            w = rng.uniform(0.16, 0.42)
            lift, d = rng.uniform(-0.03, 0.03, 2), rng.uniform(0.0, 0.12)
            col = mix(0x8d8a82, 0x5f5d58, rng.random()) if rng.random() < 0.85 else 0x7a7a5c
            out.append(bar(x + 0.012, x + w - 0.012, -0.05, d, z + lift[0], z + high + lift[1] - 0.012, col))
            x += w
        z += high * 0.94
    return out


def posts():
    """Marker stones: white posts two metres apart, red on top."""
    out = []
    for x in (1.0, 3.0):
        out += [bar(x - 0.085, x + 0.085, -0.08, 0.08, 0, 0.58, 0xe9e7df), bar(x - 0.085, x + 0.085, -0.08, 0.08, 0.58, 0.80, 0xc02a22), bar(x - 0.07, x + 0.07, -0.07, 0.07, 0.80, 0.83, 0xb0261f),
                bar(x - 0.03, x + 0.03, 0.08, 0.088, 0.44, 0.52, 0xf0c030)]
    return out


def blocks():
    """A low wall of concrete in pieces, painted white and red."""
    out = []
    for i, x in enumerate((0.0, 2.0)):
        out += [bar(x + 0.22, x + 1.78, -0.16, 0.16, 0, 0.66, 0xdcd9cf), bar(x + 0.19, x + 1.81, -0.19, 0.19, 0.66, 0.76, 0xc9c5b8)]
        out += [bar(x + 0.41 + 0.46 * k, x + 0.41 + 0.46 * k + 0.26, 0.16, 0.166, 0.20, 0.50, 0xb93026) for k in range(3)]
    return out


def leaves_of(points, along, size, width, tones, rng):
    """Leaves at the points: quads and their colours."""
    q, c = [], []
    for p, a, s, w in zip(points, along, size, width):
        tone = mix(tones[rng.integers(len(tones))], tones[rng.integers(len(tones))], rng.random())
        for f in trees.leaf(p, a, np.array([0, 1.0, 0.35]) + rng.normal(0, 0.3, 3), s, w, rng):
            q.append(f)
            c.append(tone)
    return q, c


def shrub(rng, n, high, deep, size, tones, long=4.0, ragged=0.10):
    """A clipped hedge or a thicket: n leaves on the outside of a long heap, darker further in."""
    x, u = rng.uniform(0, long, n), rng.uniform(0, 1, n)
    top = high * (1 - ragged) + ragged * high * np.sin(x * 2 * np.pi / long * 3 + 1) * 0.5 + rng.normal(0, ragged * high * 0.35, n)
    z = top * u ** 0.8
    y = deep * np.sqrt(np.clip(1 - (z / high) ** 6, 0, 1)) * rng.uniform(0.35, 1.0, n)
    p = np.c_[x, y, z]
    a = np.c_[rng.normal(0, 0.8, n), rng.uniform(0.1, 1.0, n), rng.normal(0.25, 0.6, n)]
    return leaves_of(p, a, size * rng.uniform(0.7, 1.3, n), np.full(n, 0.27), tones, rng)


def core(high, ragged, col):
    """The dark inside, so that nobody looks through."""
    x = np.linspace(0, 4, 41)
    top = high * (1 - ragged) * (0.90 + 0.05 * np.sin(x * 2 * np.pi / 4 * 3 + 1))
    q = [(np.array([a, -0.1, 0.0]), np.array([b, -0.1, 0.0]), np.array([b, -0.1, d]), np.array([a, -0.1, c])) for a, b, c, d in zip(x, x[1:], top, top[1:])]
    return q, [col] * len(q)


def hedge(rng):
    q, c = shrub(rng, 9500, 1.28, 0.35, 0.066, (0x3f5f28, 0x51752f, 0x33502a, 0x66893b), ragged=0.06)
    f, g = core(1.28, 0.06, 0x1a2714)
    return q + f, c + g


def wild(rng):
    """What grows where nobody mows: bushes and elephant grass with its plumes."""
    q, c = shrub(rng, 5200, 1.25, 0.45, 0.105, (0x4a6a2c, 0x5f7f36, 0x3a5526, 0x7b9444), ragged=0.45)
    f, g = core(0.95, 0.30, 0x1c2814)
    q += f; c += g
    for _ in range(150):      # tufts
        x, tall = rng.uniform(0, 4), rng.uniform(1.3, 2.5)
        for _ in range(9):
            a = np.array([rng.normal(0, 0.30), rng.uniform(-0.1, 0.25), 1.0])
            f, g = leaves_of([np.array([x + rng.normal(0, 0.05), rng.uniform(-0.1, 0.3), 0.0])], [a], [tall * rng.uniform(0.6, 1.05)], [0.0055 + 0.0035 * rng.random()], (0x8a9a4a, 0x6f8638, 0xa9a860, 0x587030), rng)
            q += f; c += g
    for _ in range(22):      # plumes
        x, k = rng.uniform(0, 4), rng.uniform(2.1, 2.75)
        lean = rng.normal(0, 0.10)
        f, g = leaves_of([np.array([x + lean * t, 0.32, k * t]) for t in np.linspace(0.78, 1.0, 34)], [np.array([rng.normal(0, 0.5), 0.2, 1.0]) for _ in range(34)], [0.12] * 34, [0.05] * 34, (0xd8c9a4, 0xe6dcc0, 0xc9b48c), rng)
        q += f; c += g
    return q, c


def photographed(quads, colours, long, high, size, leafy):
    """Seen straight from the road, `size` pixels: linear, premultiplied."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    v, col = np.array(quads, float), np.array([(*lin(x), 1) for x in colours], np.float32)
    # Beyond both ends it goes on, so that the next one joins.
    v = np.concatenate([v + (k * long, 0, 0) for k in (-1, 0, 1)]) if leafy else v
    col = np.tile(col, (3, 1)) if leafy else col
    n = len(v)
    me = bpy.data.meshes.new('m')
    me.vertices.add(4 * n); me.vertices.foreach_set('co', v.ravel())
    me.loops.add(4 * n); me.loops.foreach_set('vertex_index', np.arange(4 * n))
    me.polygons.add(n); me.polygons.foreach_set('loop_start', np.arange(n) * 4)
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    a.data.foreach_set('color', np.repeat(col, 4, 0).ravel())
    me.update(calc_edges=True)
    m = bpy.data.materials.new('m')
    m.use_nodes = True
    t, l = m.node_tree.nodes, m.node_tree.links
    t.clear()
    src, d, tr, mx, out = (t.new(k) for k in ('ShaderNodeVertexColor', 'ShaderNodeBsdfDiffuse', 'ShaderNodeBsdfTranslucent', 'ShaderNodeMixShader', 'ShaderNodeOutputMaterial'))
    src.layer_name = 'Col'
    mx.inputs['Fac'].default_value = 0.35 if leafy else 0.0
    l.new(src.outputs['Color'], d.inputs['Color']); l.new(src.outputs['Color'], tr.inputs['Color'])
    l.new(d.outputs[0], mx.inputs[1]); l.new(tr.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], out.inputs['Surface'])
    me.materials.append(m)
    sc.collection.objects.link(bpy.data.objects.new('m', me))
    sc.render.engine = 'CYCLES'
    sc.cycles.samples, sc.cycles.use_denoising, sc.render.film_transparent = 48, False, True
    sc.render.resolution_x, sc.render.resolution_y = size
    # The picture is squeezed upright: pixels need not be square.
    sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = 1, (high / size[1]) / (long / size[0])
    if sc.render.pixel_aspect_y < 1:
        sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = 1 / sc.render.pixel_aspect_y, 1
    sc.render.image_settings.file_format, sc.render.image_settings.color_mode = 'OPEN_EXR', 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.cameras.new('cam')
    cam.type, cam.sensor_fit, cam.ortho_scale, cam.clip_end = 'ORTHO', 'HORIZONTAL', long, 1e3
    co = bpy.data.objects.new('cam', cam)
    co.location, co.rotation_euler = (long / 2, 30, high / 2), (np.pi / 2, 0, np.pi)
    sc.collection.objects.link(co)
    sc.camera = co
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value, w.node_tree.nodes['Background'].inputs['Strength'].default_value = (1, 1, 1, 1), 0.6
    lamp = bpy.data.lights.new('sun', 'SUN')
    lamp.energy, lamp.angle = 2.2 if leafy else 1.6, 0.2
    so = bpy.data.objects.new('sun', lamp)
    so.rotation_euler = (np.radians(-48), 0, np.radians(20))
    sc.collection.objects.link(so)
    sc.render.filepath = '/tmp/strip.exr'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load('/tmp/strip.exr')
    px = np.empty(size[0] * size[1] * 4, np.float32)
    im.pixels.foreach_get(px)
    return px.reshape(size[1], size[0], 4)[::-1]


def picture(size=1024):
    """RGBA: the strips, each as wide as the picture."""
    rng = np.random.default_rng(8)
    out = np.zeros((int(size * (1 + UNDER)), size, 4), np.uint8)
    for name, v0, v1, long, high, _ in STRIPS:
        y0, y1 = int(round((1 - v1) * size)), int(round((1 - v0) * size))
        if name in ('hedge', 'wild'):
            q, c = {'hedge': hedge, 'wild': wild}[name](rng)
            px = photographed(q, c, long, high, (size, y1 - y0), True)
        else:
            ps = tidy({'barrier': fence, 'guard': guard, 'railing': railing, 'parapet': parapet, 'da xep': stones, 'coc': posts, 'lan can': blocks}[name]())
            q = [(*p.v[f], p.v[f[2]]) for p in ps for f in p.f]
            c = [0xa9afb2 if p.mat == STEEL else p.mat for p in ps for _ in p.f]
            px = photographed(q, c, long, high, (size, y1 - y0), False)
        out[y0:y1] = finish(px)
    return out


def finish(px):
    """Straight alpha, colours grown past the edges."""
    import cv2
    a = np.ascontiguousarray(px[..., 3])
    rgb = px[..., :3] / np.maximum(px[..., 3:], 1e-3)
    full, wt = np.ascontiguousarray(rgb * a[..., None]), a.copy()
    for s in (2, 6, 20, 60):
        f, g = cv2.GaussianBlur(full, (0, 0), s), cv2.GaussianBlur(wt, (0, 0), s)
        hole = wt < 0.02
        full[hole], wt[hole] = f[hole] / np.maximum(g[hole, None], 1e-5), np.where(g[hole] > 1e-4, 1, 0)
    rgb = np.where(a[..., None] > 0.05, rgb, full)
    s = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.clip(rgb, 1e-6, None) ** (1 / 2.4) - 0.055)
    return np.round(np.dstack([np.clip(s, 0, 1), np.clip(a, 0, 1)]) * 255).astype(np.uint8)


if __name__ == '__main__':
    from PIL import Image

    from tools import OUT
    path = OUT / 'streets/cutouts.webp'
    leaves = np.vstack([trees.picture(1024), trees.picture(1024, kinds=trees.MORE)[:int(1024 * UNDER)]])
    Image.fromarray(np.hstack([leaves, picture(1024)])).save(path, quality=82, alpha_quality=90, method=6, exact=True)
    print(path.stat().st_size // 1024, 'KB')
