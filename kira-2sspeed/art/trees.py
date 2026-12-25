"""Street trees: a picture of leaf clusters, trunks and branches as tubes, crowns as cards that carry the clusters."""
import bpy
import numpy as np

from facades import lin, mix

CELLS = 4      # clusters per side of the picture


def leaf(c, along, up, size, width, rng):
    """Two quads folded along the middle."""
    a = along / (np.linalg.norm(along) + 1e-9)
    n = up - a * (up @ a)
    n /= np.linalg.norm(n) + 1e-9
    b = np.cross(n, a)
    p = [c, c + a * size * 0.32 - n * size * 0.02, c + a * size * 0.68 - n * size * 0.08, c + a * size - n * size * 0.18]
    out = []
    for s in (-1, 1):
        e1, e2 = s * b * width * size + n * size * 0.08, s * b * width * size * 0.72 + n * size * 0.05
        out += [(p[0], p[1] + e1, p[1] + e1, p[1]), (p[1], p[1] + e1, p[2] + e2, p[2]), (p[2], p[2] + e2, p[3], p[3])]
    return out


def cluster(kind, rng):
    """Leaves in a unit cell, seen from +y. Returns quads and colours."""
    q, c = [], []
    greens = {'broad': (0x4c6b2a, 0x5f7f34, 0x3c5a24, 0x74913f), 'fine': (0x5c7d33, 0x6f9040, 0x4a6b2a, 0x87a352), 'willow': (0x6d8a3c, 0x84a04c, 0x587634, 0x97ac5c),
              'palm': (0x4f7432, 0x638a3e, 0x3d5e28, 0x7b9a4a), 'bush': (0x44652a, 0x587a34, 0x365424, 0x6b8a40), 'flower': (0xd43a22, 0xe85a2a, 0xb82a1c, 0xf07a3a)}[kind]

    def add(faces, tone):
        for f in faces:
            q.append(f)
            c.append(tone)

    def tone():
        return mix(greens[rng.integers(4)], greens[rng.integers(4)], rng.random())
    if kind == 'willow':
        for _ in range(15):
            x, z, y = rng.uniform(0.10, 0.90), rng.uniform(0.80, 1.0), rng.uniform(-0.2, 0.2)
            sway, n = rng.normal(0, 0.10), int(rng.integers(26, 40))
            for i in range(n):
                t = i / n
                p = np.array([x + sway * t * t, y, z - t * z * 0.96])
                s = 1 if i % 2 else -1
                add(leaf(p, np.array([s * 0.5, rng.normal(0, 0.4), -1.0]), np.array([0, 1.0, 0.3]), 0.105 * rng.uniform(0.7, 1.2), 0.10, rng), tone())
        return q, c
    if kind == 'palm':
        for s in (-1, 1):
            for i in range(44):
                t = i / 44
                p = np.array([0.5, 0, 0.02 + 0.93 * t])
                ln = 0.42 * np.sin(np.pi * (0.10 + 0.86 * t)) ** 0.7
                add(leaf(p, np.array([s * 1.0, rng.normal(0, 0.12), 0.75 + 0.5 * t]), np.array([0, 1.0, 0]), ln * rng.uniform(0.85, 1.05), 0.026, rng), tone())
        q.append((np.array([0.492, 0, 0]), np.array([0.508, 0, 0]), np.array([0.503, 0, 0.97]), np.array([0.497, 0, 0.97])))
        c.append(0x8a8a4a)
        return q, c
    twigs, per, size, width = {'broad': (40, 10, 0.098, 0.24), 'fine': (52, 18, 0.042, 0.26), 'bush': (46, 10, 0.070, 0.30), 'flower': (50, 10, 0.050, 0.46)}[kind]
    for _ in range(twigs):
        a = rng.uniform(0, 2 * np.pi)
        r = rng.uniform(0.12, 0.40)
        k = max(0.0, r - rng.uniform(0.12, 0.26))
        o = np.array([0.5 + k * np.cos(a), rng.normal(0, 0.12), 0.5 + k * np.sin(a) * 0.95])
        e = np.array([0.5 + r * np.cos(a), o[1] + rng.normal(0, 0.1), 0.5 + r * np.sin(a) * 0.95])
        q.append((o - (0.003, 0, 0.003), o + (0.003, 0, 0.003), e + (0.002, 0, 0.002), e - (0.002, 0, 0.002)))
        c.append(0x4a3c2a)
        for i in range(per):
            p = o + (e - o) * (0.35 + 0.65 * i / per)
            d = (e - o) / np.linalg.norm(e - o)
            side = np.array([-d[2], 0, d[0]]) * (1 if i % 2 else -1)
            add(leaf(p, d * rng.uniform(0.3, 1.0) + side * rng.uniform(0.5, 1.2) + np.array([0, rng.normal(0, 0.5), -0.25]), np.array([rng.normal(0, 0.5), 1.0, 0.6]), size * rng.uniform(0.7, 1.25), width, rng), tone())
    return q, c


KINDS = ['broad', 'broad', 'broad', 'broad', 'fine', 'fine', 'fine', 'fine', 'willow', 'willow', 'palm', 'palm', 'bush', 'bush', 'flower', 'flower']


def picture(size=1024, samples=48):
    """RGBA picture of all clusters, light from above and in front."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    V, C = [], []
    for i, k in enumerate(KINDS):
        q, c = cluster(k, np.random.default_rng(40 + i))
        # The camera looks along -y, so x runs to the left in the picture.
        o = np.array([CELLS - 1 - i % CELLS, -3.0 * i, CELLS - 1 - i // CELLS])
        V.append(np.array(q) * (0.98, 1, 0.98) + (0.01, 0, 0.01) + o)
        C.append(np.array([(*lin(x), 1) for x in c], np.float32))
    v, c = np.concatenate(V), np.concatenate(C)
    n = len(v)
    me = bpy.data.meshes.new('leaves')
    me.vertices.add(4 * n)
    me.vertices.foreach_set('co', v.ravel())
    me.loops.add(4 * n)
    me.loops.foreach_set('vertex_index', np.arange(4 * n))
    me.polygons.add(n)
    me.polygons.foreach_set('loop_start', np.arange(n) * 4)
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    a.data.foreach_set('color', np.repeat(c, 4, 0).ravel())
    me.update(calc_edges=True)
    m = bpy.data.materials.new('leaf')
    m.use_nodes = True
    t, l = m.node_tree.nodes, m.node_tree.links
    t.clear()
    col = t.new('ShaderNodeVertexColor')
    col.layer_name = 'Col'
    d, tr, ad, out = t.new('ShaderNodeBsdfDiffuse'), t.new('ShaderNodeBsdfTranslucent'), t.new('ShaderNodeMixShader'), t.new('ShaderNodeOutputMaterial')
    ad.inputs['Fac'].default_value = 0.35
    l.new(col.outputs['Color'], d.inputs['Color']); l.new(col.outputs['Color'], tr.inputs['Color'])
    l.new(d.outputs[0], ad.inputs[1]); l.new(tr.outputs[0], ad.inputs[2]); l.new(ad.outputs[0], out.inputs['Surface'])
    me.materials.append(m)
    sc.collection.objects.link(bpy.data.objects.new('leaves', me))
    sc.render.engine = 'CYCLES'
    sc.cycles.use_denoising = False
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.cameras.new('cam')
    cam.type, cam.ortho_scale, cam.clip_end = 'ORTHO', CELLS, 1e4
    co = bpy.data.objects.new('cam', cam)
    co.location, co.rotation_euler = (CELLS / 2, 40, CELLS / 2), (np.pi / 2, 0, np.pi)
    sc.collection.objects.link(co)
    sc.camera = co
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 1, 1, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.55
    lamp = bpy.data.lights.new('sun', 'SUN')
    lamp.energy, lamp.angle = 2.2, 0.15
    so = bpy.data.objects.new('sun', lamp)
    so.rotation_euler = (np.radians(-50), 0, 0)
    sc.collection.objects.link(so)
    sc.cycles.samples = samples
    sc.render.filepath = '/tmp/leaves.exr'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load('/tmp/leaves.exr')
    px = np.empty(size * size * 4, np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(size, size, 4)[::-1]
    rgb = px[..., :3] / np.maximum(px[..., 3:], 1e-3)
    # Colour bleeds outwards so that edges do not go dark when the picture is scaled down.
    import cv2
    a = px[..., 3]
    full, wt = rgb * a[..., None], a.copy()
    for s in (3, 9, 27, 81):
        f, g = cv2.GaussianBlur(full, (0, 0), s), cv2.GaussianBlur(wt, (0, 0), s)
        hole = wt < 0.02
        full[hole], wt[hole] = f[hole] / np.maximum(g[hole, None], 1e-5), np.where(g[hole] > 1e-4, 1, 0)
    rgb = np.where(a[..., None] > 0.05, rgb, full)
    s = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.clip(rgb, 1e-6, None) ** (1 / 2.4) - 0.055)
    return np.round(np.dstack([np.clip(s, 0, 1), np.clip(a, 0, 1)]) * 255).astype(np.uint8)


# name: trunk radius, height of the first fork, crown centre height, crown radii (wide, high), cards near / far, card size, cells, bark, crown gaps
SPECIES = {
    'dau': dict(r=0.36, fork=8.5, mid=13.0, wide=4.6, high=4.2, near=120, far=26, card=2.0, cells=(0, 1, 2, 3), bark=0x8a8172),
    'xa-cu': dict(r=0.55, fork=4.2, mid=9.8, wide=6.6, high=4.4, near=170, far=34, card=2.3, cells=(0, 1, 2, 3), bark=0x6e6354),
    'sau': dict(r=0.42, fork=4.6, mid=9.4, wide=5.2, high=4.0, near=140, far=28, card=2.1, cells=(0, 1, 2, 3), bark=0x71675a),
    'me': dict(r=0.34, fork=3.6, mid=7.6, wide=5.0, high=3.2, near=130, far=28, card=1.9, cells=(4, 5, 6, 7), bark=0x5f5548),
    'phuong': dict(r=0.30, fork=3.2, mid=6.6, wide=5.4, high=2.4, near=130, far=28, card=1.8, cells=(4, 5, 14, 15), bark=0x7a7060),
    'lieu': dict(r=0.30, fork=3.0, mid=6.4, wide=3.8, high=2.6, near=96, far=26, card=2.6, cells=(8, 9), bark=0x5c5244),
    'cau': dict(r=0.17, fork=8.6, mid=9.0, wide=2.6, high=1.2, near=30, far=14, card=3.1, cells=(10, 11), bark=0xa39a86),
    # The edge of a wood some way off: crowns that hide what is behind them, no trunks.
    'rung': dict(r=0, fork=0, mid=3.3, wide=7.6, high=3.5, near=24, far=20, card=4.6, cells=(0, 1, 2, 3), bark=0x5c5244),
    'bui': dict(r=0, fork=0, mid=0.55, wide=0.9, high=0.55, near=22, far=8, card=0.95, cells=(12, 13), bark=0x5c5244),
}


def tube_(path, r, sides):
    path, r = np.array(path, float), np.array(r, float)
    v, n, f = [], [], []
    d = np.gradient(path, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    side = np.cross(d[0], (0.3, 1, 0.2))
    a = np.arange(sides) * 2 * np.pi / sides
    for i in range(len(path)):
        side = side - d[i] * (side @ d[i])
        side /= np.linalg.norm(side)
        b = np.cross(d[i], side)
        ring = np.cos(a)[:, None] * side + np.sin(a)[:, None] * b
        v.append(path[i] + ring * r[i])
        n.append(ring)
    for i in range(len(path) - 1):
        for k in range(sides):
            p, q = i * sides + k, i * sides + (k + 1) % sides
            f += [(p, q, q + sides), (p, q + sides, p + sides)]
    return np.concatenate(v), np.concatenate(n), np.array(f)


def grow(name, seed, near=True):
    """{'wood': (v, n, f, colour), 'leaves': (v, n, f, uv, shade)}. Shade: 0 deep inside, 1 on the sunny shell."""
    s = SPECIES[name]
    rng = np.random.default_rng(seed)
    wood = []
    centre = np.array([0, 0, s['mid']])
    size = np.array([s['wide'], s['wide'], s['high']])
    if s['r']:
        lean = rng.normal(0, 0.03, 2)
        sides = 9 if near else 5
        zs = np.linspace(0, s['fork'], 7 if near else 3)
        path = np.c_[lean[0] * zs + 0.05 * np.sin(zs * 0.9), lean[1] * zs + 0.05 * np.cos(zs * 0.7), zs]
        flare = 1 + 0.9 * np.exp(-zs / 0.45)
        wood.append(tube_(path, s['r'] * flare * (1 - 0.30 * zs / s['fork']), sides))
        top = path[-1]
        if name == 'cau':
            pass
        else:
            m = int(rng.integers(4, 7)) if near else 3
            for i in range(m):
                a = 2 * np.pi * (i + rng.uniform(-0.25, 0.25)) / m
                e = centre + size * np.array([np.cos(a) * 0.62, np.sin(a) * 0.62, rng.uniform(-0.25, 0.45)])
                k = top + (e - top) * 0.5 + np.array([0, 0, 0.10 * np.linalg.norm(e - top)])
                t = np.linspace(0, 1, 5 if near else 3)[:, None]
                p = (1 - t) ** 2 * top + 2 * t * (1 - t) * k + t ** 2 * e
                wood.append(tube_(p, s['r'] * 0.55 * (1 - 0.78 * t[:, 0]), 6 if near else 3))
    else:
        top = np.zeros(3)
    n = s['near'] if near else s['far']
    card = s['card'] * (1.0 if near else 1.75)
    V, N, U, S, F = [], [], [], [], []
    for i in range(n):
        if name == 'cau':
            a = 2 * np.pi * i / n * 2.4 + rng.uniform(-0.2, 0.2)
            el = rng.uniform(-0.35, 1.05)
            along = np.array([np.cos(a) * np.cos(el), np.sin(a) * np.cos(el), np.sin(el)])
            p0, p2 = top, top + along * s['card'] - np.array([0, 0, 0.55 * np.cos(el)])
            p1 = top + along * s['card'] * 0.5 + np.array([0, 0, 0.10])
            b = np.cross(along, (0, 0, 1)); b = b / np.linalg.norm(b) * s['card'] * 0.24
            cell = s['cells'][i % 2]
            u0, v0 = (cell % CELLS) / CELLS, 1 - (cell // CELLS + 1) / CELLS
            base = len(V)
            for p, t in ((p0, 0), (p1, 0.5), (p2, 1)):
                for sd in (-1, 1):
                    V.append(p + b * sd)
                    N.append((along + np.array([0, 0, 1.5])) / np.linalg.norm(along + np.array([0, 0, 1.5])))
                    U.append((u0 + (0.5 + sd * 0.49) / CELLS, v0 + (0.01 + 0.98 * t) / CELLS))
                    S.append(0.55 + 0.45 * t)
            F += [(base, base + 1, base + 3), (base, base + 3, base + 2), (base + 2, base + 3, base + 5), (base + 2, base + 5, base + 4)]
            continue
        # Points on lumpy shells: a few big boughs, each a ball of cards.
        g = (i + 0.5) / n
        th, ph = 2 * np.pi * i * 0.618034 + rng.uniform(-0.3, 0.3), np.arccos(1 - 1.80 * g)
        d = np.array([np.sin(ph) * np.cos(th), np.sin(ph) * np.sin(th), np.cos(ph)])
        lump = 0.80 + 0.20 * np.sin(3 * th + seed) * np.sin(2.3 * ph + seed * 2)
        rad = lump * (rng.uniform(0.80, 1.0) if rng.random() < 0.72 else rng.uniform(0.35, 0.75))
        c = centre + d * size * rad
        nn = d / size
        nn = nn / np.linalg.norm(nn)
        # The card faces roughly outwards, tilted at random; willow curtains hang.
        if name == 'lieu':
            face = np.array([d[0], d[1], 0.02]) + rng.normal(0, 0.25, 3) * (1, 1, 0)
        else:
            face = nn + rng.normal(0, 0.55, 3)
        face /= np.linalg.norm(face)
        up = np.array([0, 0, 1.0]) if name == 'lieu' else rng.normal(0, 1, 3)
        u = np.cross(up, face); u /= np.linalg.norm(u)
        w = np.cross(face, u)
        k = card * rng.uniform(0.8, 1.2)
        kz = k * (1.5 if name == 'lieu' else 1.0)
        if name == 'lieu':
            c = c - np.array([0, 0, kz * 0.35])
        cell = s['cells'][int(rng.integers(len(s['cells'])))]
        u0, v0 = (cell % CELLS) / CELLS, 1 - (cell // CELLS + 1) / CELLS
        base = len(V)
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            p = c + u * a * k / 2 + w * b * kz / 2
            out = (p - centre) / size
            V.append(p)
            m = nn * 0.8 + out / (np.linalg.norm(out) + 1e-9) * 0.5 + np.array([0, 0, 0.25])
            N.append(m / np.linalg.norm(m))
            U.append((u0 + (0.5 + a * 0.485) / CELLS, v0 + (0.5 + b * 0.485) / CELLS))
            S.append(np.clip(0.25 + 0.75 * np.clip(np.linalg.norm(out), 0, 1) ** 2 * (0.72 + 0.28 * out[2]), 0, 1))
        F += [(base, base + 1, base + 2), (base, base + 2, base + 3)]
    out = {'leaves': dict(v=np.array(V), n=np.array(N), uv=np.array(U), f=np.array(F), shade=np.array(S))}
    if wood:
        base, v, nn, f = 0, [], [], []
        for a, b, c in wood:
            v.append(a); nn.append(b); f.append(c + base)
            base += len(a)
        v = np.concatenate(v)
        k = 0.82 + 0.18 * np.sin(v[:, 2] * 7 + np.arctan2(v[:, 1], v[:, 0]) * 5) * np.sin(v[:, 2] * 2.3)
        out['wood'] = dict(v=v, n=np.concatenate(nn), f=np.concatenate(f), colour=np.outer(k, np.array([(s['bark'] >> 16) & 255, (s['bark'] >> 8) & 255, s['bark'] & 255])).clip(0, 255))
    return out
