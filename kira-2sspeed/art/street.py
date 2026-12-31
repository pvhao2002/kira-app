"""Builds one street: photographs its houses, sets everything out along the road, works out the light and writes the files
the game loads. Usage: python street.py <map id> [quick]"""
import hashlib
import json
import pickle
import sys
import time

import bpy  # before the ray tracer: both bring their own copy of Embree
import cv2
import numpy as np
from PIL import Image

import atlas
import ba_son
import crowd
import cutouts
import langdaihoc
import mountains
import plans
import routes
import props
import relief
import roadmarks
import roadside
import sky
import trees
import wild
from denoise import denoise
from facades import rgb
from layout import Road, Street, bundled, spin
from pack import pack, to_game
from shape import coarse
from tools import CACHE, HERE, OUT, TRACKS

STREETS = OUT / 'streets'
PLANS = {**plans.PLANS, **routes.ROUTES, **mountains.ROUTES, 'lang-dai-hoc': langdaihoc.PLAN, 'ben-thanh-ba-son': ba_son.PLAN}      # in the order of MAPS
# Landmarks that stand alone, made for one street or another.
FREE = {f.__name__: f for f in (props.turtle_tower, props.the_huc, props.tran_quoc, props.water_tower, props.pylon, props.but_tower)} | wild.WILD
# Seen from far away and at 150 km/h.
LARGER = {'turtle_tower': 1.6, 'tran_quoc': 1.45}


def thing(name, st):
    """The pieces of whatever stands along this road: made for it alone, a landmark, or something every street has."""
    r = st.r
    if name in st.plan.get('own', {}):
        return st.plan['own'][name]()
    if name.startswith('gate '):
        q = r.start if name == 'gate start' else r.finish
        return roadside.arch({'gate start': 'XUẤT PHÁT', 'gate finish': 'VỀ ĐÍCH'}[name], 2 * float(r.width(q)), st.plan.get('gate', 0x0b4ea2))
    if name.startswith('plate '):
        return roadside.nameplate(name[6:])
    if name in st.cliffs:
        return wild.cliffs(*st.cliffs[name])
    if name.startswith('viaduct '):
        return roadside.viaduct(float(name[8:]))
    return (FREE.get(name) or props.KIT[name])()


# --- light

MARGIN = 4      # doubled pixels at both ends of a row of the light picture


class Light:
    """The picture of the light: the road cut into rows one below the other, `reach` metres to either side of it."""

    def __init__(s, length):
        long = length > 3000
        s.rows, s.wide, s.high, s.reach = (12, 2048, 3072, 26.0) if long else (6, 2048, 2048, 22.0)


def material(name, picture=None, colour=None, glow=0.0, attr=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t, l = m.node_tree.nodes, m.node_tree.links
    t.clear()
    out, d = t.new('ShaderNodeOutputMaterial'), t.new('ShaderNodeBsdfDiffuse')
    src = None
    if picture is not None:
        im = t.new('ShaderNodeTexImage')
        im.image = picture
        src = im.outputs['Color']
    elif attr:
        a = t.new('ShaderNodeVertexColor')
        a.layer_name = attr
        src = a.outputs['Color']
    if src is not None:
        l.new(src, d.inputs['Color'])
    else:
        d.inputs['Color'].default_value = (*colour, 1)
    if glow and picture is not None:
        e, add, mul = t.new('ShaderNodeEmission'), t.new('ShaderNodeAddShader'), t.new('ShaderNodeMath')
        mul.operation = 'MULTIPLY_ADD'
        mul.inputs[1].default_value, mul.inputs[2].default_value = 4 * glow, glow
        l.new(im.outputs['Alpha'], mul.inputs[0])
        l.new(src, e.inputs['Color'])
        l.new(mul.outputs[0], e.inputs['Strength'])
        l.new(d.outputs[0], add.inputs[0]); l.new(e.outputs[0], add.inputs[1]); l.new(add.outputs[0], out.inputs['Surface'])
    else:
        l.new(d.outputs[0], out.inputs['Surface'])
    return m


def to_blender(name, v, f, mat, uv=None):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v)); me.vertices.foreach_set('co', np.asarray(v, np.float32).ravel())
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', np.asarray(f, np.int32).ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(len(f)) * f.shape[1])
    if uv is not None:
        u = me.uv_layers.new(name='uv')
        u.data.foreach_set('uv', np.asarray(uv, np.float32)[f.ravel()].ravel())
    me.update(calc_edges=True)
    me.materials.append(mat)
    return me


def ground(st, lay):
    """Strip mesh of road and pavements cut into the rows of the light picture: vertices, quads, uv."""
    road, pave = st.r, st.pave
    V, F, U = [], [], []
    for row in range(lay.rows):
        a, b = road.L * row / lay.rows, road.L * (row + 1) / lay.rows
        q = np.linspace(a, b, int((b - a) / 2) + 1)
        hw = road.width(q)
        cols = [(-lay.reach * np.ones_like(q), 0.15), (-(hw + pave), 0.15), (-(hw + 0.42), 0.15), (-(hw + 0.40), 0.0), (0 * q, 0.0), (hw + 0.40, 0.0), (hw + 0.42, 0.15), (hw + pave, 0.15), (lay.reach * np.ones_like(q), 0.15)]
        if st.hills:      # the picture is taken on the slopes themselves
            beside = [[(hw + pave + o, np.array([st.level(sd, x, w + pave + o) for x, w in zip(q, hw)]) - road.high(q) + 0.14) for o in (0.6, 1.6, 3.4, 6, 10, 14, 19)] for sd in (-1, 1)]
            cols = [(-np.maximum(d, 0), h) for d, h in beside[0][::-1] if (d < lay.reach).all()] + cols[1:-1] + [(d, h) for d, h in beside[1] if (d < lay.reach).all()]
        base = sum(len(x) for x in V)
        n, m = len(q), len(cols)
        for d, h in cols:
            V.append(road.at(q, d, h))
            u = (MARGIN + (q - a) / (b - a) * (lay.wide - 2 * MARGIN)) / lay.wide
            v = 1 - (row + 0.5 + d / lay.reach * 0.5) / lay.rows
            U.append(np.c_[u, v])
        i, j = np.meshgrid(np.arange(m - 1), np.arange(n - 1), indexing='ij')
        k = base + i * n + j
        F.append(np.stack([k, k + 1, k + n + 1, k + n], -1).reshape(-1, 4))
    return np.concatenate(V), np.concatenate(F)[:, ::-1], np.concatenate(U)


def leafy(kind, v):
    """The crown as loose leaves for the light: small tilted squares that let dapples through."""
    t = trees.grow(kind, 10 + v)
    lv = t['leaves']['v'].reshape(-1, 4, 3) if kind != 'cau' else t['leaves']['v'].reshape(-1, 6, 3)[:, [0, 1, 5, 4]]
    rng = np.random.default_rng(v)
    out = []
    for c in lv:
        m, u, w = c.mean(0), (c[1] - c[0]), (c[3] - c[0])
        for _ in range(9 if kind != 'cau' else 6):
            a, b = rng.uniform(-0.45, 0.45, 2)
            p = m + u * a + w * b
            n = rng.normal(0, 1, (2, 3))
            n /= np.linalg.norm(n, axis=1, keepdims=True)
            r = rng.uniform(0.10, 0.24)
            out.append([p + n[0] * r, p + n[1] * r, p - n[0] * r, p - n[1] * r])
    q = np.array(out).reshape(-1, 3)
    return q, np.arange(len(q)).reshape(-1, 4), t.get('wood')


def picture_of(name, rgba):
    im = bpy.data.images.new(name, rgba.shape[1], rgba.shape[0], alpha=True)
    im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set((rgba[::-1] / 255).astype(np.float32).ravel())
    return im


def bake_ground(st, lay, lows, atlas_rgba, mark_lows, mark_rgba, side_uv, samples):
    """Light that falls on road and pavements, linear."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    night = st.plan.get('night')
    L = st.plan['light']
    fm = material('fronts', picture_of('fronts', atlas_rgba), glow=2.2 if night else 0)
    mm = material('marks', picture_of('marks', mark_rgba)) if mark_rgba is not None else None
    col = sc.collection

    def put(me, p, a=0.0, k=1.0):
        o = bpy.data.objects.new(me.name, me)
        o.location, o.rotation_euler, o.scale = p, (0, 0, a), (k, k, k)
        col.objects.link(o)
    ms = [to_blender(f'f{i}', m['v'], m['f'], fm, side_uv(m)) for i, m in enumerate(lows)]
    for f in st.fronts:
        put(ms[f['i']], f['p'], f['a'])
    for m, low in zip(st.marks, mark_lows):
        put(to_blender('mark', low['v'], low['f'], mm, np.clip(low['uv'], 0, 1)), m['p'], m['a'], m['k'])
    green, bark = material('leaf', colour=(0.10, 0.16, 0.05)), material('bark', colour=(0.16, 0.13, 0.10))
    if st.plan.get('leaf'):
        green = material('leaf', colour=(0.40, 0.25, 0.06))
    made = {}
    for t in st.trees:
        key = (t['kind'], t['v'])
        if key not in made:
            v, f, wood = leafy(*key)
            made[key] = [to_blender('leaf', v, f, green)] + ([to_blender('wood', wood['v'], wood['f'], bark)] if wood else [])
        for me in made[key]:
            put(me, t['p'], t['a'], t['k'])
    grey = material('grey', colour=(0.35, 0.34, 0.32))
    kit = {}
    for p in st.props:
        if p['kind'] in ('lantern',):
            continue
        if p['kind'] not in kit:
            m = st.kit[p['kind']]
            kit[p['kind']] = to_blender(p['kind'], m['v'], m['f'], grey)
        put(kit[p['kind']], p['p'], p['a'], p['k'])
    for fr in st.free:
        m = st.kit[fr['name']]
        put(to_blender(fr['name'], m['v'], m['f'], grey), fr['p'], fr['a'])
    for t in st.towers:
        v, f, *_ = tower_box(t)
        put(to_blender('tower', v, f, grey), (0, 0, 0))
    v, f, uv = ground(st, lay)
    gm = material('ground', colour=(0.16, 0.155, 0.15))
    im = bpy.data.images.new('light', lay.wide, lay.high, float_buffer=True)
    nt = gm.node_tree.nodes.new('ShaderNodeTexImage')
    nt.image = im
    gm.node_tree.nodes.active = nt
    go = bpy.data.objects.new('ground', to_blender('ground', v, f, gm, uv))
    col.objects.link(go)
    if st.hills:
        hv, hf = st.hills.solid()
        put(to_blender('hills', hv - (0, 0, 0.25), hf, material('hills', colour=(0.12, 0.14, 0.08))), (0, 0, 0))
    half = np.ptp(st.r.p[:, :2], axis=0).max() / 2 + 900
    c = (st.r.p[:, :2].max(0) + st.r.p[:, :2].min(0)) / 2
    far = to_blender('far', np.array([[-half, -half, -0.06], [half, -half, -0.06], [half, half, -0.06], [-half, half, -0.06]]) + [*c, 0], np.array([[0, 1, 2, 3]]), material('far', colour=(0.14, 0.14, 0.13)))
    if not st.hills:
        put(far, (0, 0, 0))
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value, bg.inputs['Strength'].default_value = (*L['sky'], 1), 1.0
    if max(L['sunCol']) > 0:
        d = bpy.data.lights.new('sun', 'SUN')
        top = max(L['sunCol'])
        d.color, d.energy, d.angle = [c / top for c in L['sunCol']], top * np.pi, np.radians(1.6)
        o = bpy.data.objects.new('sun', d)
        from mathutils import Vector
        o.rotation_euler = Vector(L['sun']).to_track_quat('Z', 'Y').to_euler()
        col.objects.link(o)
    if night:
        for p in st.props:
            if p['kind'].startswith('lamp') or p['kind'] == 'pole':
                d = bpy.data.lights.new('lamp', 'POINT')
                d.color, d.energy, d.shadow_soft_size = (1.0, 0.72, 0.42), 520, 0.25
                o = bpy.data.objects.new('lamp', d)
                y = np.array([-np.sin(p['a']), np.cos(p['a']), 0])
                o.location = p['p'] + y * 1.6 + np.array([0, 0, 6.8])
                col.objects.link(o)
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.max_bounces = sc.cycles.diffuse_bounces = 3
    sc.cycles.sample_clamp_indirect = 3
    sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = True
    sc.render.bake.use_pass_color = False
    sc.render.bake.margin = 2
    go.select_set(True)
    bpy.context.view_layer.objects.active = go
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'})
    px = np.empty(lay.wide * lay.high * 4, np.float32)
    im.pixels.foreach_get(px)
    return clean(np.ascontiguousarray(px.reshape(lay.high, lay.wide, 4)[::-1, :, :3]), lay, st.r.open)


def clean(px, lay, open_, more=96):
    """Takes the grain out, one row at a time. Each row sees how the road goes on at both of its ends, so they join."""
    size = lay.wide
    at = [int(round(r * lay.high / lay.rows)) for r in range(lay.rows)]
    high = lay.high - at[-1]
    rows = [px[a:a + high] for a in at]
    out = px.copy()
    for r, a in enumerate(at):
        before, after = rows[r - 1][:, size - MARGIN - more:size - MARGIN], rows[(r + 1) % lay.rows][:, MARGIN:MARGIN + more]
        if open_:      # its first row has nothing before it, its last one nothing after it
            before = before if r else rows[r][:, MARGIN:MARGIN + more][:, ::-1]
            after = after if r + 1 < lay.rows else rows[r][:, size - MARGIN - more:size - MARGIN][:, ::-1]
        strip = np.hstack([before, rows[r][:, MARGIN:size - MARGIN], after])
        out[a:a + high] = denoise(np.ascontiguousarray(strip))[:, more - MARGIN:more - MARGIN + size]
    return out


def tower_box(t):
    """A tower's four faces, tiled with its picture; uv from corner to corner of each tile."""
    w, d, h = t['w'] / 2, t['d'] / 2, t['h']
    c = np.array([(-w, -d), (w, -d), (w, d), (-w, d)])
    v, f, uv, n = [], [], [], []
    rows = max(1, int(round(h / 12.6)))
    for i in range(4):
        a, b = c[i], c[(i + 1) % 4]
        k = np.hypot(*(b - a))
        e = (b - a) / k
        cols = max(1, int(round(k / 10.5)))
        for x in range(cols):
            p, q = a + e * k * x / cols, a + e * k * (x + 1) / cols
            for r in range(rows):
                z0, z1 = h * r / rows, h * (r + 1) / rows
                base = len(v)
                v += [(*p, z0), (*q, z0), (*q, z1), (*p, z1)]
                f.append([base, base + 1, base + 2, base + 3])
                uv += [(0, 0), (1, 0), (1, 1), (0, 1)]
                n += [(e[1], -e[0], 0)] * 4
    base = len(v)
    v += [(*q, h) for q in c]
    f.append([base, base + 1, base + 2, base + 3])
    uv += [(0.5, 0.02)] * 4
    n += [(0, 0, 1)] * 4
    return spin(np.array(v, float), t['a']) + t['p'], np.array(f), np.array(uv), spin(np.array(n, float), t['a'])


class Rays:
    """Everything solid, for light on houses, trees and furniture and for the picture of the street walls."""

    def __init__(s, st, lows, side_uv, mark_lows):
        from embreex import rtcore_scene as rts
        from embreex.mesh_construction import TriangleMesh
        tri, uv, kind = [], [], []

        def add(v, f, u, k):
            tri.append(v[f]); kind.append(np.full(len(f), k))
            uv.append(u[f] if u is not None else np.zeros((len(f), 3, 2)))
        for f in st.fronts:
            m = lows[f['i']]
            add(spin(m['v'], f['a']) + f['p'], m['f'], side_uv(m), 0)
        for m, low in zip(st.marks, mark_lows):
            add(spin(low['v'] * m['k'], m['a']) + m['p'], low['f'], np.clip(low['uv'], 0, 1), 1)
        for fr in st.free:
            m = st.kit[fr['name']]
            add(spin(m['v'], fr['a']) + fr['p'], m['f'], None, 2)
        for t in st.towers:
            v, f, *_ = tower_box(t)
            add(v, np.r_[f[:, :3], f[:, [0, 2, 3]]], None, 3)
        if st.hills:
            v, f = st.hills.solid()
            add(v - (0, 0, 0.1), f, None, 4)
        s.uv, s.kind = np.concatenate(uv), np.concatenate(kind)
        s.scene = rts.EmbreeScene()
        TriangleMesh(s.scene, np.concatenate(tri).astype(np.float32))
        import trimesh
        ball = trimesh.creation.icosphere(1)
        c = []
        for t in st.trees:
            if t['kind'] == 'bui':
                continue
            q = trees.SPECIES[t['kind']]
            c.append((ball.vertices * np.array([q['wide'], q['wide'], q['high']]) * 0.92 * t['k'] + t['p'] + (0, 0, q['mid'] * t['k']))[ball.faces])
        s.crowns = None
        if c:
            s.crowns = rts.EmbreeScene()
            TriangleMesh(s.crowns, np.concatenate(c).astype(np.float32))

    def open(s, p, d, reach=300.0):
        """1 where the way is free, about a third where only leaves are in it."""
        p, d = np.asarray(p, np.float32), np.asarray(d, np.float32)
        far = np.full(len(p), reach, np.float32)
        free = (s.scene.run(p, d, dists=far) < 0).astype(np.float32)
        if s.crowns is not None:
            free *= np.where(s.crowns.run(p, d, dists=far) >= 0, 0.34, 1.0)
        return free

    def light(s, p, n, sun, rng, sky=24, rays=6):
        """(sunlight, skylight) reaching points p with the open side n, 0..1."""
        m = len(p)
        a = np.zeros(m)
        for _ in range(rays):
            a += s.open(p, unit(np.asarray(sun) + rng.normal(0, 0.03, (m, 3))))
        b = np.zeros(m)
        for _ in range(sky):
            d = rng.normal(0, 1, (m, 3))
            d = unit(unit(d) + n * 1.001)
            b += s.open(p, d, 60)
        return a / rays, b / sky


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


def walls(st, rays, atlas_rgb, mark_rgb, w, h=64, high=32.0):
    """What a driver would see reflected: both sides of the street, w columns along the road, h rows up to `high` metres.
    Returns linear colour and cover; left side in the lower half."""
    r, L = st.r, st.plan['light']
    small = cv2.resize(atlas_rgb, None, fx=0.125, fy=0.125, interpolation=cv2.INTER_AREA)
    msmall = cv2.resize(mark_rgb, None, fx=0.125, fy=0.125, interpolation=cv2.INTER_AREA) if mark_rgb is not None else None
    out = np.zeros((2, h, w, 4), np.float32)
    q = (np.arange(w) + 0.5) / w * r.L
    t = r.dir(q)
    c = r.at(q, 0.0)
    amb, sun = np.array(L['sky']), np.array(L['sunCol'])
    night = st.plan.get('night')
    for i, side in enumerate((-1, 1)):
        d = np.c_[side * t[:, 1], -side * t[:, 0], np.zeros(w)].astype(np.float32)
        facing = np.clip(-(d @ np.array(L['sun'])), 0, 1)
        for j in range(h):
            z = (j + 0.5) / h * high
            o = (c + [0, 0, z]).astype(np.float32)
            hit = rays.scene.run(o, d, output=1)
            ok = hit['primID'] >= 0
            ok &= hit['tfar'] < 70
            pid = np.maximum(hit['primID'], 0)
            uv = rays.uv[pid]
            b = np.c_[1 - hit['u'] - hit['v'], hit['u'], hit['v']][..., None]
            u = (uv * b).sum(1)
            col = np.zeros((w, 3), np.float32)
            for k, tex in ((0, small), (1, msmall)):
                if tex is None:
                    continue
                m = ok & (rays.kind[pid] == k)
                x = np.clip((u[m, 0] * tex.shape[1]).astype(int), 0, tex.shape[1] - 1)
                y = np.clip(((1 - u[m, 1]) * tex.shape[0]).astype(int), 0, tex.shape[0] - 1)
                g = tex[y, x]
                col[m] = g[:, :3] * ((1 + 4 * g[:, 3:]) if night else (amb * 0.75 + sun * (facing[m] * 0.55)[:, None]))
            m = ok & (rays.kind[pid] >= 2)
            col[m] = 0.35 * (amb + sun * 0.3)
            m = ok & (rays.kind[pid] == 4)
            col[m] = np.array([0.11, 0.14, 0.05]) * (amb * 0.75 + sun * 0.45)
            a = ok.astype(np.float32)
            if rays.crowns is not None:
                e = rays.crowns.run(o, d, dists=np.full(w, 60, np.float32)) >= 0
                leaf = np.array(rgb(st.plan['leaf'][0][0] if st.plan.get('leaf') else 0x3c5a24)) / 255
                g = (leaf ** 2.2) * (amb * 0.8 + sun * 0.35)
                keep = st.rng.random(w) < 0.72
                col[e & keep], a[e & keep] = g, 1
            out[i, j] = np.c_[col, a]
    out = np.concatenate([out[0], out[1]])
    return out


def encode(c, top):
    return np.round(np.sqrt(np.clip(c / top, 0, 1)) * 255).astype(np.uint8)


def save(im, path, q=82, aq=85):
    Image.fromarray(im).save(path, quality=q, alpha_quality=aq, method=6, exact=True)
    return path.stat().st_size


def linear(srgb8):
    v = srgb8.astype(np.float32) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def r3(v):
    return [round(float(q), 3) for q in v]


def photographed(fs, name, size, ppm, night, samples):
    """atlas.bake, remembered between runs: moving things about needs no new pictures."""
    code = b''.join((HERE / f).read_bytes() for f in ('atlas.py', 'signs.py'))
    key = hashlib.md5(pickle.dumps([(f.w, f.h, f.night, f.q, f.low, f.boards) for f in fs]) + code + repr((size, round(ppm, 4), night, samples)).encode()).hexdigest()
    path = CACHE / f'{name}-{key[:12]}.npy'
    place, used = atlas.layout(fs, size, ppm)
    lows = [relief.low(f, place[i], size, ppm) for i, f in enumerate(fs)]
    if path.exists():
        return np.load(path), lows, used
    picture = atlas.bake(fs, name, size, ppm, night, samples)
    CACHE.mkdir(parents=True, exist_ok=True)
    np.save(path, picture)
    return picture, lows, used


def heaven(plan):
    return sky.image(dict(sun=plan['light']['sun'], **plan['dome']))


def fitting(fs, size, ppm):
    """The most pixels a metre at which these fronts fit into one picture."""
    while True:
        try:
            atlas.layout(fs, size, ppm)
            return ppm
        except ValueError:
            ppm *= 0.97


def build(name, quick=False):
    t0 = time.time()
    say = lambda *a: print(f'[{name} {time.time() - t0:5.0f}s]', *a, flush=True)
    road = Road({t['id']: t for t in json.loads(TRACKS.read_text())}[name])
    plan = PLANS[name]
    night = bool(plan.get('night'))
    lay = Light(road.L)
    st = Street(road, plan, 100 + list(PLANS).index(name))
    faces = plan.get('faces', [plans.tower]) if plan.get('towers') or plan.get('skyline') or plan.get('giants') else []
    fronts = [f() for f in plan['fronts']] + [plans.side()] + [f() for f in faces]
    ns = len(plan['fronts'])
    wires = st.fill([(f.w, f.h, 12.0) for f in fronts[:ns]])
    used = {p['kind'] for p in st.props}
    st.kit = {k: props.mesh(thing(k, st), 32) for k in used}
    for f in st.free:
        if f['name'] not in st.kit:
            m = props.mesh(thing(f['name'], st), 32, 4.0, -1.0)
            st.kit[f['name']] = {**m, 'v': m['v'] * LARGER.get(f['name'], 1.0)}
    say(len(st.fronts), 'houses', len(st.lanes), 'side streets', len(st.trees), 'trees', len(st.props), 'props', len(st.cards), 'cards', len(st.towers), 'towers')

    size, ppm = 2048, fitting(fronts, 2048, 40.0)
    im, lows, _ = photographed(fronts, name, size, ppm, night, 8 if quick else 14)
    flank, high = lows[ns], lows[ns + 1:]
    say(f'{len(fronts)} fronts at {ppm:.0f} px/m')

    # Flanks and roofs borrow from the picture of a bare wall.
    base = flank['uv'][flank['kind'] == 0]
    lo, hi = base.min(0), base.max(0)
    span = np.array([flank['w'], flank['h']])

    def side_uv(m):
        u = m['uv'].copy()
        k = m['kind'] == 1
        u[k] = lo + (hi - lo) * np.clip(np.abs(u[k]) % np.array([span[0], 1e9]) / span, 0.01, 0.99)
        k = m['kind'] == 2
        u[k] = lo + (hi - lo) * (0.1 + 0.25 * u[k])
        return u

    # A landmark may stand there more than once, but one picture of it will do.
    mark_im, once = None, {}
    if st.marks:
        fs = {m['name']: m['front'] for m in st.marks}
        p2 = fitting([*fs.values()], 2048, 30.0)
        mark_im, taken, used_px = photographed([*fs.values()], name + '-marks', 2048, p2, night, 8 if quick else 14)
        once = dict(zip(fs, taken))
        say(f'{len(fs)} landmarks at {p2:.0f} px/m')
    mark_lows = [once[m['name']] for m in st.marks]

    px = bake_ground(st, lay, lows, im, mark_lows, mark_im, side_uv, 4 if quick else 16 if night else 12)
    say('ground lit')
    rays = Rays(st, lows, side_uv, mark_lows)
    rng = np.random.default_rng(1)
    sun = plan['light']['sun']

    # Light on the houses: 3 x 4 points on each front.
    gx, gz = np.meshgrid([0.08, 0.5, 0.92], [0.06, 0.35, 0.68, 0.97])
    P, N = [], []
    for f in st.fronts:
        m = lows[f['i']]
        q = np.c_[gx.ravel() * m['w'], np.full(12, 1.6 + m['front']), gz.ravel() * m['h']]
        P.append(spin(q, f['a']) + f['p']); N.append(np.tile(spin(np.array([[0, 1.0, 0]]), f['a']), (12, 1)))
    a, b = rays.light(np.concatenate(P), np.concatenate(N), sun, rng)
    front_light = np.c_[a, b]
    # Trees and furniture: one value each.
    T = np.array([t['p'] + (0, 0, trees.SPECIES[t['kind']]['mid'] * t['k'] * 1.35 + 0.5) for t in st.trees])
    if st.hills and len(T):      # on a slope they stand sunk into the ground, their light comes from above it
        T[:, 2] = np.maximum(T[:, 2], [st.land(p) + 1.6 for p in T])
    crowns, rays.crowns = rays.crowns, None
    ta, tb = rays.light(T, np.tile([0, 0, 1.0], (len(T), 1)), sun, rng) if len(T) else (np.zeros(0), np.zeros(0))
    rays.crowns = crowns
    Q = np.array([p.get('lit', p['p'] + (0, 0, 0.9)) for p in st.props] + [c['p'] + (0, 0, 1.1) for c in st.cards])
    pa, pb = rays.light(Q, np.tile([0, 0, 1.0], (len(Q), 1)), sun, rng)
    say('rays done')

    STREETS.mkdir(parents=True, exist_ok=True)
    top = float(np.percentile(px, 99.7) * 1.15)
    sizes_kb = {}
    sizes_kb['light'] = save(encode(px, top), STREETS / f'{name}.light.webp', 84)
    sizes_kb['fronts'] = save(im, STREETS / f'{name}.fronts.webp', 80, 70)
    if mark_im is not None:
        h = int(np.ceil(used_px / 256) * 256)
        for m in once.values():
            m['uv'][:, 1] = 1 - (1 - m['uv'][:, 1]) * 2048 / h
        sizes_kb['marks'] = save(mark_im[:h], STREETS / f'{name}.marks.webp', 82, 70)
    dome = heaven(plan)
    # What tall things far away fade into: the sky some way above the houses.
    rows = dome.shape[0]
    above = dome[int(rows * (1 - 0.40)):int(rows * (1 - 0.27))].mean((0, 1))
    sizes_kb['sky'] = save(encode(dome, 2.5), STREETS / f'{name}.sky.webp', 80)
    wl = walls(st, rays, np.dstack([linear(im[..., :3]), im[..., 3] / 255.0]).astype(np.float32),
               None if mark_im is None else np.dstack([linear(mark_im[..., :3]), mark_im[..., 3] / 255.0]).astype(np.float32), 2 * lay.wide if road.L > 3000 else lay.wide)
    sizes_kb['walls'] = save(np.dstack([encode(wl[::-1, :, :3], 2.5), np.round(wl[::-1, :, 3] * 255).astype(np.uint8)]), STREETS / f'{name}.walls.webp', 78, 60)

    meshes = {}
    for i, m in enumerate(lows[:ns]):
        meshes[f'front{i}'] = dict(v=to_game(m['v']), f=m['f'], n=to_game(m['n']), uv=side_uv(m))
    for i, m in enumerate(mark_lows):
        q = st.marks[i]
        meshes[f'mark{i}'] = dict(v=to_game(spin(m['v'] * q['k'], q['a']) + q['p']), f=m['f'], n=to_game(spin(m['n'], q['a'])), uv=np.clip(m['uv'], 0, 1))
    # In a fixed order, so that the same street makes the same file.
    for f in sorted({f['name'] for f in st.free}):
        meshes[f'prop:{f}'] = prop_mesh(st.kit[f])
    # What stands beside this road only, and from afar with fewer corners.
    for k in sorted(used - set(props.KIT)):
        meshes[f'prop:{k}'] = prop_mesh(st.kit[k])
        if k.startswith('plate '):
            meshes[f'far:{k}'] = prop_mesh(props.mesh(roadside.nameplate(''), 32))
        elif not k.startswith('gate ') and len(st.kit[k]['f']) > 500:
            meshes[f'far:{k}'] = prop_mesh(props.mesh(coarse(thing(k, st), len(st.kit[k]['f']) // 5), 32))
    meshes |= bundled(wires)
    if st.hills:
        meshes |= {k: {**m, 'v': to_game(m['v']), 'n': to_game(m['n'])} for k, m in st.hills.meshes(lambda p, n: rays.light(p, n, sun, rng, 28, 6)).items()}
    tv, tf, tu, tn, tt, b0 = [], [], [], [], [], 0
    for t in st.towers:
        face = high[t['look']]
        hb = face['uv'][face['kind'] == 0]
        h0, h1 = hb.min(0), hb.max(0)
        v, f, uv, n = tower_box(t)
        tv.append(v); tf.append(np.r_[f[:, :3], f[:, [0, 2, 3]]] + b0); tu.append(h0 + (h1 - h0) * np.clip(uv, 0.02, 0.98)); tn.append(n)
        tt.append(np.tile(np.clip(np.array(t['tint']) * 170, 0, 255), (len(v), 1))); b0 += len(v)
    if tv:
        meshes['towers'] = dict(v=to_game(np.concatenate(tv)), f=np.concatenate(tf), n=to_game(np.concatenate(tn)), uv=np.concatenate(tu), data=np.round(np.concatenate(tt)))

    def place(p):
        g = to_game(np.asarray(p)[None])[0]
        return [round(float(q), 2) for q in g]
    kinds = sorted(used)
    sides = {k: [[round(a / road.L, 5), round(b / road.L, 5), kind] for a, b, kind in st.sides[i]] for k, i in (('left', -1), ('right', 1))}
    behind = {k: {q: st.kinds[k][q] for q in ('land', 'slope', 'wet', 'shore', 'tone', 'verge')} for k in sorted({'houses', *(q[2] for v in sides.values() for q in v)})}
    wet = any(k['wet'] for k in behind.values())
    more = {}
    if st.hills:
        # Water: (where, side, metres from the pavement to its middle, along, across, how much higher than the road there, colour[, degrees]).
        more['hills'] = dict(rock=st.hills.rock)
        more['pools'] = []
        for a, side, d, long, wide, up, tone, *turned in plan.get('pools', []):
            q = st.place(a)
            t = road.dir(q)
            p = road.at(q, side * (road.width(q) + st.pave + d), up)
            more['pools'].append([*place(p), round(float(np.arctan2(-t[0], t[1]) + np.radians(turned[0] if turned else 0)), 3), long, wide, tone])
        more['pools'] += [[*place(np.array(c)), round(a, 3), round(long, 1), wide, tone] for c, a, long, wide, tone in st.hills.ribbons()]
    data = pack(
        meshes, tables=dict(frontLight=np.round(front_light * 255).ravel(), treeLight=np.round(np.c_[ta, tb] * 255).ravel(), propLight=np.round(np.c_[pa, pb] * 255).ravel()),
        id=name, night=night, rows=lay.rows, reach=lay.reach, margin=MARGIN, lightTop=round(top, 3), pave=st.pave, wallHigh=32.0,
        light={**plan['light'], 'sun': r3(to_game(np.array([sun]))[0]), 'sunCol': r3(plan['light']['sunCol']), 'sky': r3(plan['light']['sky']), 'high': r3(above)}, tint=plan['tint'], litter=bool(plan.get('litter')), bank='bank' in plan['dome'] or 'ranges' in plan['dome'],
        paving=plan['paving'], sides=sides, behind=behind, room=[[int(q) for q in a] for a in st.room], lanes=[[a, round(b, 2), round(c, 2)] for a, b, c in st.lanes],
        water=plan.get('water', 'strips') if wet else None, kinds=kinds, species=sorted({t['kind'] for t in st.trees}),
        # Turning by `a` about our z is turning by -a ... about three's y; the sign is settled in to_game's mirror.
        fronts=[[f['i'], *place(f['p']), round(f['a'], 4), *[int(q * 200) for q in f['tint']], round(f['s'], 1)] for f in st.fronts],
        trees=[[t['kind'], t['v'], *place(t['p']), round(t['a'], 2), round(t['k'], 2), t['tint'] or 0, round(t['s'], 1), t.get('far', 0)] for t in st.trees],
        props=[[kinds.index(p['kind']), *place(p['p']), round(p['a'], 3), round(p['k'], 2), p['tint'], round(p['s'], 1), round(p.get('rise', 0), 3)] for p in st.props],
        cards=[[c['who'], *place(c['p']), round(c['a'], 3), round(c['size'], 2), round(c['s'], 1), *([round(float(c['up']), 2)] if st.hills and abs(c.get('up', 0)) > 0.02 else [])] for c in st.cards],
        free=[[f['name'], *place(f['p']), round(f['a'], 3), round(f['s'], 1)] for f in st.free], marks=[round(m['s'], 1) for m in st.marks], **more,
    )
    (STREETS / f'{name}.bin').write_bytes(data)
    sizes_kb['bin'] = len(data)
    say({k: f'{v / 1024:.0f}' for k, v in sizes_kb.items()}, f'= {sum(sizes_kb.values()) / 1e6:.2f} MB')


def prop_mesh(m):
    c = m['colour']
    return dict(v=to_game(m['v']), f=m['f'], n=to_game(m['n']), data=np.c_[c, np.round(m['ao'] * 255)])


def wood_mesh(w):
    low_ = np.clip(w['v'][:, 2] / 0.8, 0, 1) * 0.45 + 0.55
    return dict(v=to_game(w['v']), f=w['f'], n=to_game(w['n']), data=np.c_[np.round(w['colour']), np.zeros(len(w['v'])), np.round(low_ * 235)])


def build_kit():
    """Furniture and trees that every street shares."""
    meshes = {}
    for k, f in props.KIT.items():
        meshes[f'prop:{k}'] = prop_mesh(props.mesh(f(), 64, 2.5, 0.0 if k != 'lantern' else None))
        if k in props.FAR:
            meshes[f'far:{k}'] = prop_mesh(props.mesh(coarse(f(), props.FAR[k]), 64, 2.5))
    for k in trees.SPECIES:
        for v in range(2):
            for near in (True, False):
                t = trees.grow(k, 10 + v, near)
                tag = f'{k}{v}.{"near" if near else "far"}'
                m = t['leaves']
                uv = np.c_[m['uv'][:, 0] * 0.5, cutouts.onto(m['uv'][:, 1])]
                meshes[f'leaf:{tag}'] = dict(v=to_game(m['v']), f=m['f'], n=to_game(m['n']), uv=uv, data=np.round(m['shade'] * 255)[:, None])
                if 'wood' in t:
                    meshes[f'wood:{tag}'] = wood_mesh(t['wood'])
    d = pack(meshes, marks=roadmarks.table(), crowd=crowd.table(), strips=cutouts.table())
    STREETS.mkdir(parents=True, exist_ok=True)
    (STREETS / 'kit.bin').write_bytes(d)
    print('kit', len(d) // 1024, 'KB')


if __name__ == '__main__':
    if sys.argv[1] == 'kit':
        build_kit()
    elif 'sky' in sys.argv:
        save(encode(heaven(PLANS[sys.argv[1]]), 2.5), STREETS / f'{sys.argv[1]}.sky.webp', 80)
    else:
        build(sys.argv[1], 'quick' in sys.argv)
