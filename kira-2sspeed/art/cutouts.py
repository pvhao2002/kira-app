"""One picture of everything cut out by its alpha: leaf clusters on the left, people and the crowd barrier on the right."""
import bpy
import numpy as np

import people
import studio
import trees
from props import fence
from shape import *

# column, row and size of a person's cell in 1/8 of the right half
PEOPLE = 16


def crowd():
    """Sixteen onlookers, as (pieces, clothes, extras)."""
    rng = np.random.default_rng(5)
    tops = [0xd8d4cc, 0xb03a34, 0x2f5f8f, 0xe0b23a, 0x3b3f46, 0x5f8a5a, 0xd98aa0, 0xf1efe9, 0x7a4a6a, 0x4a90a4, 0xc9602e, 0x8a9aa6, 0x20262e, 0xe6d3b8, 0x9a2f3f, 0x6d7f3a]
    legs = [0x2b3a50, 0x1f2226, 0x6b5a48, 0x3f4a58, 0x8a8a86, 0x26324a, 0x4a3a34, 0x59616b]
    out, base = [], {}
    for i in range(PEOPLE):
        male, pose = i % 2 == 0, (0, 1, 2, 3)[(i // 2) % 4]
        if (male, pose) not in base:
            base[male, pose] = people.standing(male, False, False, pose)
        tint = {'jacket': tops[i], 'jeans': legs[int(rng.integers(len(legs)))], 'shoe': [0xe6e4de, 0x2a2c30, 0x8a5a3a][i % 3], 'skin': [0xc78f6b, 0xb87f5c, 0xd6a27e][i % 3]}
        ps = [p.copy() for p in base[male, pose]]
        head = np.concatenate([p.v for p in ps if p.mat == 'hair' and p.part == 6])
        top = head[:, 2].max()
        c = np.array([head[head[:, 2] > top - 0.06][:, 0].mean(), head[head[:, 2] > top - 0.06][:, 1].mean() + 0.01])
        hat = (None, 'non', 'cap', None, 'non', None, 'cap', 'helmet')[(i * 3 + i // 8) % 8]
        if hat == 'non':      # conical leaf hat
            ps.append(lathe([(top + 0.055, 0.004), (top - 0.095, 0.205), (top - 0.10, 0.205), (top + 0.045, 0.004)], 'non', 6, 24, 'z', (*c, 0)))
        elif hat == 'cap':
            ps.append(solid(lambda x, y, z: smin(np.maximum(blob(x, y, z, (*c, top - 0.075), (0.096, 0.115, 0.100)), top - 0.075 - z), box(x, y, z, (c[0], c[1] + 0.14, top - 0.070), (0.065, 0.07, 0.006), 0.005), 0.01),
                            (c[0] - 0.15, c[1] - 0.15, top - 0.12), (c[0] + 0.15, c[1] + 0.25, top + 0.06), 0.008, 'cap', 6, 300))
        elif hat == 'helmet':
            ps.append(solid(lambda x, y, z: np.maximum(blob(x, y, z, (*c, top - 0.085), (0.118, 0.140, 0.125)), top - 0.10 - z), (c[0] - 0.16, c[1] - 0.18, top - 0.14), (c[0] + 0.16, c[1] + 0.18, top + 0.08), 0.009, 'cap', 6, 300))
        tint['cap'] = [0xb03a34, 0x2a4a7a, 0xe8e6e0, 0x2f6b46][i % 4]
        out.append((ps, tint))
    return out


def picture(size=1024):
    """RGBA of size x size: 4 x 4 people, each in a cell 1/4 wide and high (2 m tall), and the barrier across the bottom."""
    from palette import PALETTE
    PALETTE.update({'non': (0xe3d2a0, 0.8, 0, 0, 0), 'cap': (0xffffff, 0.7, 0, 0, 0), 'steel_': (0xa9afb2, 0.5, 0.3, 0, 0)})
    folk = crowd()
    s = studio.reset(56, (size, size))
    s.cycles.use_denoising = False
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.image_settings.color_mode = 'RGBA'
    cell = 2.0      # metres
    high = 0.88     # share of the picture for people
    span = 4 * cell / 1.0
    for i, (ps, tint) in enumerate(folk):
        cx, row = i % 4, i // 4
        x = span - (cx + 0.5) * cell
        z = span * (1 - high * (row + 1) / 4) + 0.02
        for p in ps:
            if p.mat not in PALETTE:
                raise KeyError(p.mat)
        before = set(bpy.data.materials.keys())
        k = high      # squeezed a little to make room for the barrier
        studio.add([p.moved(np.diag([k, k, k]) @ people.rot((0, 0, 1), -32 if i % 3 else 28)) for p in ps], f'p{i}', tint, at=(x, -6.0 * i, z))
        for m in set(bpy.data.materials.keys()) - before:
            bpy.data.materials[m].name = f'{m}~{i}'
    bar = [p.moved(np.diag([span / 2.2, 1, span * (1 - high) / 1.12]), (0, -120, 0.0)).copy(mat='steel_') for p in tidy(fence())]
    studio.add(bar, 'bar')
    cam = bpy.data.cameras.new('cam')
    cam.type, cam.ortho_scale, cam.clip_end = 'ORTHO', span, 1e4
    co = bpy.data.objects.new('cam', cam)
    co.location, co.rotation_euler = (span / 2, 40, span / 2), (np.pi / 2, 0, np.pi)
    s.collection.objects.link(co)
    s.camera = co
    w = bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 1, 1, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6
    d = bpy.data.lights.new('sun', 'SUN')
    d.energy, d.angle = 1.6, 0.2
    o = bpy.data.objects.new('sun', d)
    o.rotation_euler = (np.radians(-48), 0, np.radians(20))
    s.collection.objects.link(o)
    s.render.filepath = '/tmp/people.exr'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load('/tmp/people.exr')
    px = np.empty(size * size * 4, np.float32)
    im.pixels.foreach_get(px)
    return finish(px.reshape(size, size, 4)[::-1])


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
    a, b = trees.picture(1024), picture(1024)
    Image.fromarray(np.hstack([a, b])).save(OUT / 'streets/cutouts.webp', quality=82, alpha_quality=90, method=6, exact=True)
