"""Photographs house fronts (facades.py) into one picture.
Day: RGB is colour under a white sky, alpha is sunlight (0.45..1) or, below 0.4, how mirror-like glass is.
Night: RGB is the lit front itself, alpha how much brighter than white it shines."""
import os

import bpy
import numpy as np
from mathutils import Vector

import signs
from facades import lin

GAP = 0.25      # metres between neighbours in the picture


def layout(fronts, size, ppm):
    """Shelves, tallest first. Returns pixel boxes (x, y from the top, w, h)."""
    order = sorted(range(len(fronts)), key=lambda i: -fronts[i].h)
    x = y = shelf = 0
    out = [None] * len(fronts)
    for i in order:
        w, h = int(np.ceil(fronts[i].w * ppm)), int(np.ceil(fronts[i].h * ppm))
        g = int(GAP * ppm)
        if x + w > size:
            x, y, shelf = 0, y + shelf + g, 0
        if y + h > size:
            raise ValueError(f'atlas full at front {i}: {[(round(f.w, 1), round(f.h, 1)) for f in fronts]}')
        out[i] = (x, y, w, h)
        x, shelf = x + w + g, max(shelf, h)
    return out, y + shelf


def node_material(kind, sheet, night, photos=None):
    m = bpy.data.materials.new(kind)
    m.use_nodes = True
    t, l = m.node_tree.nodes, m.node_tree.links
    t.clear()
    out = t.new('ShaderNodeOutputMaterial')
    at = t.new('ShaderNodeVertexColor')
    at.layer_name = 'Col'
    col = at.outputs['Color']
    if kind in ('sign', 'photo'):
        im = t.new('ShaderNodeTexImage')
        im.image = sheet if kind == 'sign' else photos
        im.interpolation = 'Cubic'
        col = im.outputs['Color']
    if kind in ('plaster', 'tile', 'paint', 'metal2', 'sign', 'cloth'):
        # Soot in the corners, streaks where rain runs down, blotches.
        k = {'plaster': 1.0, 'tile': 0.8, 'paint': 0.45, 'metal2': 0.7, 'sign': 0.25, 'cloth': 0.4}[kind]
        geo = t.new('ShaderNodeNewGeometry')
        def noise(scale, sx, sz, detail=5, seed=0):
            mp = t.new('ShaderNodeMapping')
            mp.inputs['Scale'].default_value = (sx, sx, sz)
            mp.inputs['Location'].default_value = (seed, seed * 2.3, seed * 0.7)
            l.new(geo.outputs['Position'], mp.inputs['Vector'])
            n = t.new('ShaderNodeTexNoise')
            n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Roughness'].default_value = scale, detail, 0.62
            l.new(mp.outputs[0], n.inputs['Vector'])
            return n.outputs[0]
        def ramp(x, a, b, lo, hi):
            r = t.new('ShaderNodeMapRange')
            r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = a, b
            r.inputs['To Min'].default_value, r.inputs['To Max'].default_value = lo, hi
            l.new(x, r.inputs['Value'])
            return r.outputs[0]
        def math(op, a, b):
            n = t.new('ShaderNodeMath')
            n.operation = op
            for i, q in enumerate((a, b)):
                if isinstance(q, (int, float)): n.inputs[i].default_value = q
                else: l.new(q, n.inputs[i])
            return n.outputs[0]
        ao = t.new('ShaderNodeAmbientOcclusion')
        ao.samples = 6
        ao.inputs['Distance'].default_value = 0.45
        big = ramp(noise(0.55, 1, 1), 0.35, 0.65, 0.0, 1.0)
        streak = ramp(noise(1.0, 5.5, 0.32, 6, 3.1), 0.50, 0.74, 0.0, 1.0)
        fine = ramp(noise(14, 1, 1, 3, 7.7), 0.3, 0.7, 0.93, 1.05)
        dirt = math('MULTIPLY', at.outputs['Alpha'], k)
        soot = math('MAXIMUM', math('MULTIPLY', ramp(ao.outputs['AO'], 0.25, 0.95, 0.75, 0.0), 1.0), math('MULTIPLY', math('MULTIPLY', streak, ramp(big, 0, 1, 0.35, 1.0)), 0.62))
        soot = math('MULTIPLY', math('ADD', soot, math('MULTIPLY', big, 0.16)), dirt)
        soot = math('MINIMUM', soot, 0.82)
        mx = t.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        l.new(soot, mx.inputs['Factor'])
        l.new(col, mx.inputs['A'])
        mx.inputs['B'].default_value = (0.105, 0.098, 0.080, 1)
        hs = t.new('ShaderNodeHueSaturation')
        l.new(mx.outputs['Result'], hs.inputs['Color'])
        l.new(fine, hs.inputs['Value'])
        col = hs.outputs['Color']
    glow = {'tube': 16.0 if night else 7.0, 'neon': 5.0, 'lamp': 0.85, 'sign': 2.6 if night else None}.get(kind)
    if glow:
        sh = t.new('ShaderNodeEmission')
        sh.inputs['Strength'].default_value = glow
        l.new(col, sh.inputs['Color'])
    elif kind == 'veil':
        a, b = t.new('ShaderNodeBsdfTransparent'), t.new('ShaderNodeBsdfDiffuse')
        l.new(col, b.inputs['Color'])
        sh = t.new('ShaderNodeMixShader')
        sh.inputs['Fac'].default_value = 0.16
        l.new(a.outputs[0], sh.inputs[1])
        l.new(b.outputs[0], sh.inputs[2])
    elif kind == 'photo':      # something with an outline
        a, b = t.new('ShaderNodeBsdfTransparent'), t.new('ShaderNodeBsdfDiffuse')
        l.new(col, b.inputs['Color'])
        sh = t.new('ShaderNodeMixShader')
        l.new(im.outputs['Alpha'], sh.inputs['Fac'])
        l.new(a.outputs[0], sh.inputs[1])
        l.new(b.outputs[0], sh.inputs[2])
    else:
        sh = t.new('ShaderNodeBsdfDiffuse')
        l.new(col, sh.inputs['Color'])
    l.new(sh.outputs[0], out.inputs['Surface'])
    mask = t.new('ShaderNodeEmission')
    mask.name = 'mask'
    mask.inputs['Color'].default_value = (1, 0, 0, 1) if kind in ('glass', 'veil') else (0, 0, 0, 1)
    m['kind'] = kind
    return m, sh, mask, out


def shoot(path, samples, size):
    s = bpy.context.scene
    s.cycles.samples = samples
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path)
    px = np.empty(size * size * 4, np.float32)
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    os.remove(path)
    return px.reshape(size, size, 4)[::-1, :, :3].copy()


def bake(fronts, name, size=2048, ppm=44, night=False, samples=40, tmp='/tmp', photos=None):
    """photos: a square RGBA picture for quads of the material `photo`. Returns the RGBA picture. relief.py cuts the game's boxes out of it."""
    place, _ = layout(fronts, size, ppm)
    jobs, seen = [], {}
    for i, f in enumerate(fronts):
        for j, (x0, z0, x1, z1, y, shop) in enumerate(f.boards):
            w, h = int((x1 - x0) * ppm), int((z1 - z0) * ppm)
            jobs.append(((i, j), shop, max(8, w), max(8, h), f.night))
    dim = 1024
    while True:
        try:
            picture, uv = signs.sheet_of(jobs, dim)
            break
        except ValueError:
            dim *= 2
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    im = bpy.data.images.new('signs', dim, dim)
    im.pixels.foreach_set(np.dstack([np.asarray(picture)[::-1] / 255.0, np.ones((dim, dim))]).astype(np.float32).ravel())
    pasted = None
    if photos is not None:
        n = len(photos)
        pasted = bpy.data.images.new('photos', n, n, alpha=True)
        pasted.pixels.foreach_set((photos[::-1] / 255.0).astype(np.float32).ravel())
    span = size / ppm

    faces = {}
    for i, f in enumerate(fronts):
        px, py, pw, ph = place[i]
        off = np.array([span - px / ppm - f.w, -40.0 * i, (size - py - ph) / ppm])
        for (x0, z0, x1, z1, y, _), j in zip(f.boards, range(99)):
            u0, v0, u1, v1 = uv[i, j]
            f.quad((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), 'sign', 0xffffff, ((u1, v0), (u0, v0), (u0, v1), (u1, v1)))
        for mat, qs in f.q.items():
            v, c, u = faces.setdefault(mat, ([], [], []))
            v.append(np.array([q[0] for q in qs], float) + off)
            c.append(np.array([(*lin(q[1]), q[2]) for q in qs], np.float32))
            u.append(np.array([q[3] or ((0, 0),) * 4 for q in qs], np.float32))
    mats = {}
    for mat, (v, c, u) in faces.items():
        v, c, u = np.concatenate(v), np.concatenate(c), np.concatenate(u)
        n = len(v)
        me = bpy.data.meshes.new(mat)
        me.vertices.add(4 * n)
        me.vertices.foreach_set('co', v.ravel())
        me.loops.add(4 * n)
        me.loops.foreach_set('vertex_index', np.arange(4 * n))
        me.polygons.add(n)
        me.polygons.foreach_set('loop_start', np.arange(n) * 4)
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        a.data.foreach_set('color', np.repeat(c, 4, 0).ravel())
        t = me.uv_layers.new(name='uv')
        t.data.foreach_set('uv', u.ravel())
        me.update(calc_edges=True)
        mats[mat] = node_material(mat, im, night, pasted)
        me.materials.append(mats[mat][0])
        sc.collection.objects.link(bpy.data.objects.new(mat, me))

    sc.render.engine = 'CYCLES'
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.cycles.diffuse_bounces = 3
    sc.cycles.transparent_max_bounces = 12
    sc.cycles.sample_clamp_indirect = 4
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_depth = '16'
    sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.cameras.new('cam')
    cam.type, cam.ortho_scale, cam.clip_end = 'ORTHO', span, 1e5
    co = bpy.data.objects.new('cam', cam)
    co.location = (span / 2, 60, span / 2)
    co.rotation_euler = (np.pi / 2, 0, np.pi)      # along -y, z up: x runs to the left
    sc.collection.objects.link(co)
    sc.camera = co
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    t, l = w.node_tree.nodes, w.node_tree.links
    co_ = t.new('ShaderNodeTexCoord')
    sp = t.new('ShaderNodeSeparateXYZ')
    l.new(co_.outputs['Generated'], sp.inputs[0])
    r = t.new('ShaderNodeMapRange')
    r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = -0.25, 0.25
    r.inputs['To Min'].default_value, r.inputs['To Max'].default_value = (0.42, 1.12) if not night else (0.34, 0.05)
    l.new(sp.outputs['Z'], r.inputs['Value'])
    bg = t['Background']
    bg.inputs['Color'].default_value = (1.0, 0.66, 0.60, 1) if night else (1, 1, 1, 1)
    l.new(r.outputs[0], bg.inputs['Strength'])

    path = f'{tmp}/{name}'
    rgb = shoot(path + '-colour.exr', samples, size)
    # Masks.
    for m, sh, mask, out in mats.values():
        m.node_tree.links.new(mask.outputs[0], out.inputs['Surface'])
    for k in list(r.outputs[0].links):
        l.remove(k)
    bg.inputs['Strength'].default_value = 0
    sc.cycles.use_denoising = False
    glass = shoot(path + '-mask.exr', 6, size)[..., 0]
    if night:
        lum = rgb.max(2)
        a = np.clip((lum - 0.75) / 5, 0, 1)
        k = 1 + 4 * a
        rgb = rgb / k[..., None]
    else:
        over = bpy.data.materials.new('white')
        over.use_nodes = True
        over.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (1, 1, 1, 1)
        over.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1
        over.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0
        sc.view_layers[0].material_override = over
        lamp = bpy.data.lights.new('sun', 'SUN')
        lamp.energy, lamp.angle = np.pi, np.radians(1.2)
        so = bpy.data.objects.new('sun', lamp)
        el, az = np.radians(46), np.radians(28)
        to = Vector((-np.sin(az) * np.cos(el), np.cos(az) * np.cos(el), np.sin(el)))
        so.rotation_euler = to.to_track_quat('Z', 'Y').to_euler()
        sc.collection.objects.link(so)
        sc.cycles.max_bounces = sc.cycles.diffuse_bounces = 0
        sun = shoot(path + '-sun.exr', 12, size)[..., 0] / (np.cos(az) * np.cos(el))
        sun = np.clip(sun, 0, 1)
        a = np.where(glass > 0.5, 0.40 * (1 - 0.8), 0.45 + 0.55 * sun)
    srgb = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.clip(rgb, 1e-6, None) ** (1 / 2.4) - 0.055)
    out = np.dstack([np.clip(srgb, 0, 1), np.clip(a, 0, 1)])
    return np.round(out * 255).astype(np.uint8)
