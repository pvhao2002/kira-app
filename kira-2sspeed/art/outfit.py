"""Clothes at full detail: cut out of a smooth layer around the body, then left to fall in Blender's cloth simulation.
Every corner keeps `r`, where it lies on the pattern (its place in the rest pose), for seams, pockets and buttons."""
import numpy as np
from scipy.spatial import cKDTree

from face import finer, smoothstep
from people import skin, tris, unit
from shape import Piece


def rings(q):
    """Loops of corners along the open edges of a quad mesh."""
    e = np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)])
    key = np.sort(e, axis=1) @ (q.max() + 1, 1)
    _, first, count = np.unique(key, return_index=True, return_counts=True)
    after = {int(a): int(b) for a, b in e[first[count == 1]]}
    out = []
    while after:
        a, _ = next(iter(after.items()))
        loop = []
        while a in after:
            loop.append(a)
            a = after.pop(a)
        out.append(np.array(loop))
    return out


def largest(q, n, share=0.05):
    """Without the crumbs a cut leaves behind."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    a, b = q[:, [0, 1, 2]].ravel(), q[:, [1, 2, 3]].ravel()
    _, part = connected_components(coo_matrix((np.ones(len(a)), (a, b)), (n, n)), False)
    size = np.bincount(part[q[:, 0]])
    return q[size[part[q[:, 0]]] > share * len(q)]


def even(v, q, share, times):
    """Laplacian smoothing, as much as `share` says per corner; open edges only slide along themselves."""
    e = np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)])
    e = np.r_[e, e[:, ::-1]]
    rim = np.zeros(len(v), bool)
    edge = np.concatenate([np.zeros((0, 2), int)] + [np.c_[r, np.roll(r, -1)] for r in rings(q)])
    rim[edge] = True
    e = np.r_[e[~rim[e[:, 0]]], edge, edge[:, ::-1]]
    count = np.maximum(np.bincount(e[:, 0], minlength=len(v)), 1)[:, None]
    for _ in range(times):
        s = np.zeros_like(v)
        np.add.at(s, e[:, 0], v[e[:, 1]])
        v = v + (s / count - v) * share[:, None] * 0.5
    return v


class Cloth:
    """A quad mesh with pattern coordinates."""

    def __init__(s, v, q, r, name):
        s.v, s.q, s.r, s.name = v, q, r, name

    def piece(s, mat):
        return Piece(s.v, tris(s.q), None, mat, 5)


def layer(h, M, steps=2):
    """The smooth layer around the body, refined: its place in the rest pose and in pose M, normals of both, and quads."""
    used, inv = np.unique(h.groups['helper-tights'], return_inverse=True)
    q, d = finer(inv.reshape(-1, 4), np.c_[h.v[used], h.w[used]], steps)
    r, w = d[:, :3], d[:, 3:]
    w = np.clip(w, 0, None)
    w /= w.sum(1, keepdims=True)
    p = np.einsum('vb,bij,vj->vi', w, M, np.c_[r, np.ones(len(r))])[:, :3]
    n = Piece(p, tris(q)).n
    if (n * (p - p.mean(0))).sum() < 0:
        q, n = q[:, ::-1], -n
    return r, p, n, q


def fall(v, q, body, pin, frames=40, grow=0.0, stiff=2.0, mass=0.3, tight=20.0, gap=0.003, quality=6, spring=0.9, vary=None):
    """Lets a garment settle around the body. pin: 0 to 1 per corner, how much it is held where it is."""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, frames

    def mesh(name, v, f):
        me = bpy.data.meshes.new(name)
        me.from_pydata(v.tolist(), [], f.tolist())
        me.update()
        o = bpy.data.objects.new(name, me)
        sc.collection.objects.link(o)
        return o
    b = mesh('body', body.v, body.f)
    b.modifiers.new('hit', 'COLLISION')
    b.collision.thickness_outer = 0.002
    b.collision.cloth_friction = 6
    o = mesh('cloth', v, q)
    g = o.vertex_groups.new(name='pin')
    level = np.round(np.clip(pin, 0, 1), 2)
    for k in np.unique(level[level > 0]):
        g.add(np.flatnonzero(level == k).tolist(), float(k), 'REPLACE')
    c = o.modifiers.new('cloth', 'CLOTH')
    s = c.settings
    s.quality, s.mass, s.air_damping = quality, mass, 2.0
    s.tension_stiffness = s.compression_stiffness = tight
    s.shear_stiffness, s.bending_stiffness = tight * 0.4, stiff
    s.tension_damping = s.compression_damping = s.shear_damping = 8
    s.bending_damping = 0.6
    s.vertex_group_mass, s.pin_stiffness = 'pin', spring
    if vary is not None:
        # More cloth than room in places: that is where it creases.
        u = o.vertex_groups.new(name='grow')
        lv = np.round(np.clip(vary, 0, 1), 2)
        for k in np.unique(lv[lv > 0]):
            u.add(np.flatnonzero(lv == k).tolist(), float(k), 'REPLACE')
        s.vertex_group_shrink, s.shrink_min, s.shrink_max = 'grow', 0.0, -grow
    else:
        s.shrink_min = -grow
    c.collision_settings.collision_quality = 3
    c.collision_settings.distance_min = gap
    c.collision_settings.use_self_collision = False
    c.point_cache.frame_start, c.point_cache.frame_end = 1, frames
    for k in range(1, frames + 1):
        sc.frame_set(k)
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    out = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', out)
    return out.reshape(-1, 3)


class Body:
    """Measures of a Human on which the patterns are laid out."""

    def __init__(s, h, M, male):
        s.h, s.M, s.male = h, M, male
        s.waist = h.head('spine05')[2] + 0.055
        s.neck = h.head('neck01')[2] + 0.030
        s.shoulder = np.abs(h.head('upperarm01.L')[0])
        s.arm = h.head('upperarm01.R')
        s.elbow = h.head('lowerarm01.R')
        s.wrist = h.head('wrist.R')
        s.knee = h.head('lowerleg01.R')[2]
        s.ankle = h.head('foot.R')[2]
        s.crotch = h.v[np.unique(h.groups['helper-tights'])]
        s.r, s.p, s.n, s.q = layer(h, M)
        quads = h.groups['body']
        used, inv = np.unique(quads, return_inverse=True)
        s.mid = float(np.median(h.v[np.unique(h.groups['helper-tights'])][:, 1]))
        # Clothes leave the details of a chest to themselves.
        p, r = skin(h, M, used), h.v[used]
        for side in (-1, 1):
            i = np.flatnonzero((np.abs(r[:, 0] * side - 0.085) < 0.045) & (np.abs(r[:, 2] - s.neck + 0.23) < 0.06))
            tip = r[i[np.argmax(r[i, 1])]]
            p = even(p, inv.reshape(-1, 4), smoothstep(0.042, 0.022, np.linalg.norm(r - tip, axis=1)), 60)
        s.bare = Piece(p, tris(inv.reshape(-1, 4)))
        s.tree = cKDTree(p)

    def sleeve(s, r):
        """How far down the arm a spot is: 0 at the shoulder joint, 1 at the wrist; negative on the trunk."""
        q = np.abs(r[:, 0:1]) * (1, 0, 0) + r * (0, 1, 1)
        a, b = s.arm, s.wrist
        t = (q - a) @ (b - a) / ((b - a) @ (b - a))
        side = np.linalg.norm(q - a - np.clip(t, 0, 1)[:, None] * (b - a), axis=1)
        return np.where((side < 0.115) & (np.abs(r[:, 0]) > s.shoulder * 0.80), t, np.minimum(t, -0.01))

    def cut(s, inside, name, room):
        """The part of the layer where inside(r) is positive, with clean edges, `room` metres off the body."""
        f = inside(s.r)
        q = largest(s.q[(f[s.q] > 0).any(1)], len(f))
        r, p, n = s.r.copy(), s.p.copy(), s.n.copy()
        # Corners outside slide along an edge of their square to where the line crosses it.
        best = np.full(len(f), np.inf)
        for i, j in ((0, 1), (1, 2), (2, 3), (3, 0), (1, 0), (2, 1), (3, 2), (0, 3), (0, 2), (2, 0), (1, 3), (3, 1)):
            a, b = q[:, i], q[:, j]
            m = (f[a] <= 0) & (f[b] > 0)
            a, b = a[m], b[m]
            t = f[b] / (f[b] - f[a]) + (0.0 if abs(i - j) in (1, 3) else 10.0)
            order = np.argsort(-t)
            a, b, t = a[order], b[order], t[order]
            better = t < best[a]
            a, b, t = a[better], b[better], t[better]
            best[a] = t
            k = (t % 10)[:, None]
            for new, old in ((r, s.r), (p, s.p), (n, s.n)):
                new[a] = old[b] + (old[a] - old[b]) * k
        used, inv = np.unique(q, return_inverse=True)
        r, n = r[used], unit(n[used])
        return Cloth(p[used] + n * np.reshape(room(r), (-1, 1)), inv.reshape(-1, 4), r, name)


    def off(s, v):
        """How far spots are off the skin (negative: inside the body), and which way is out."""
        d, i = s.tree.query(v, k=6)
        w = 1 / (d + 0.004) ** 2
        w /= w.sum(1, keepdims=True)
        n = unit((s.bare.n[i] * w[..., None]).sum(1))
        return ((v - (s.bare.v[i] * w[..., None]).sum(1)) * n).sum(1), n

    def clear(s, v, gap=0.003):
        """Moves cloth out of the body, where a fold went into it."""
        for _ in range(2):
            deep, n = s.off(v)
            v = v + n * np.clip(gap - deep, 0, 0.05)[:, None]
        return v

    def span(s, v, share, room, hang):
        """Moves corners of the trunk out to where cloth lies that spans the hollows of the body, `room` metres off, and that further
        down comes in by no more than `hang` metres per metre."""
        from scipy.spatial import ConvexHull
        trunk = s.p[~is_arm(s, s.r)]
        out = v.copy()
        i = np.flatnonzero(share > 0)
        level = np.arange(v[i, 2].min() - 0.02, v[i, 2].max() + 0.04, 0.01)
        a = np.linspace(-np.pi, np.pi, 145)
        rows = [trunk[np.abs(trunk[:, 2] - z) < 0.012][:, :2] for z in level]
        c = np.mean([(q.max(0) + q.min(0)) / 2 for q in rows], 0)
        far = []
        for q in rows:
            e = ConvexHull(q).equations
            d = np.c_[np.sin(a), np.cos(a)] @ e[:, :2].T
            far.append(np.where(d > 1e-6, -(e[:, :2] @ c + e[:, 2]) / np.maximum(d, 1e-6), np.inf).min(1))
        for j in range(len(far) - 2, -1, -1):
            far[j] = np.maximum(far[j], far[j + 1] - hang * 0.01)
        far = np.array(far)
        k = np.clip((v[i, 2] - level[0]) / 0.01, 0, len(level) - 1.001)
        lo = k.astype(int)
        w = (k - lo)[:, None]
        d = v[i, :2] - c
        g = (np.arctan2(d[:, 0], d[:, 1]) + np.pi) / (a[1] - a[0])
        j = np.clip(g.astype(int), 0, len(a) - 2)
        u = g - j
        at = lambda row: far[row, j] * (1 - u) + far[row, j + 1] * u
        reach = at(lo) * (1 - w[:, 0]) + at(lo + 1) * w[:, 0] + np.broadcast_to(room, len(v))[i]
        out[i, :2] += (c + unit(d) * reach[:, None] - v[i, :2]) * share[i, None]
        return out


def is_arm(b, r):
    """True on arms, also where the hips are as far out as they are."""
    z = np.clip(b.arm[2] - 0.12 - r[:, 2], 0, None)
    return np.abs(r[:, 0]) > (0.19 if b.male else 0.165) + 0.4 * z


def opening(b, z):
    """How far from the middle the front edges of the jacket are at this height."""
    return (0.026 if b.male else 0.030) + (0.034 if b.male else 0.024) * np.clip((b.neck - z) / 0.45, 0, 1)


def jacket(b, under):
    """A bomber, open at the front, with room; the ribs at neck, wrists and hem are knitted on in `ribs`."""
    male = b.male
    hem = b.waist - (0.105 if male else 0.050)

    def inside(r):
        x, y, z = np.abs(r[:, 0]), r[:, 1], r[:, 2]
        front = np.where(y > b.mid, x - opening(b, z), 1.0)
        trunk = np.minimum(np.minimum(z - hem, b.neck - 0.016 - z), front)
        return np.where(is_arm(b, r), (0.935 - b.sleeve(r)) * 0.45, trunk)
    c = b.cut(inside, 'jacket', lambda r: (0.020 if male else 0.016) - 0.006 * smoothstep(b.neck - 0.13, b.neck - 0.03, r[:, 2]) - 0.007 * smoothstep(-0.05, 0.4, b.sleeve(r)))
    r = c.r
    t = b.sleeve(r)
    trunk = ~is_arm(b, r) & (t < 0)
    high, low = (b.waist + 0.16, b.waist + 0.05) if male else (b.neck - 0.13, b.neck - 0.21)
    # Over the belt it needs more room.
    c.v = b.span(c.v, trunk * smoothstep(high, low, r[:, 2]), 0.020 if male else 0.011 + 0.009 * smoothstep(b.waist + 0.06, b.waist + 0.01, r[:, 2]), 0.25 if male else 0.10)
    pin = smoothstep(b.neck - 0.085, b.neck - 0.045, r[:, 2]) * trunk + 0.45 * smoothstep(0.885, 0.93, t) + 0.5 * smoothstep(hem + 0.05, hem + 0.01, r[:, 2]) * trunk
    grow = np.where(t > 0, 0.45 + (0.55 if male else 0.10) * smoothstep(0.3, 0.55, t), 0.08)
    c.v = fall(c.v, c.q, under, pin, frames=44, grow=0.11, vary=grow, stiff=3.0, tight=24, gap=0.004, quality=8)
    c.v = even(c.v, c.q, np.ones(len(r)), 2)
    # An elbow makes one soft fold, not a crumple that would unfold when the arm moves.
    c.v = even(c.v, c.q, np.exp(-((t - 0.53) / 0.10) ** 2), 30)
    if not male:
        c.v = even(c.v, c.q, np.exp(-((r[:, 2] - b.neck + 0.23) / 0.07) ** 2) * (trunk & (r[:, 1] > b.mid)), 14)
    return c


def band(path, down, out, high, thick, lean=0.0, closed=True, rows=5):
    """A knitted band along a path: `high` metres in the direction `down`, `thick`, drawn in by `lean` at its end.
    Returns corners, quads and, for the pattern, how far along and across each corner lies."""
    n = len(path)
    t = np.linspace(0, 1, rows)
    face = [(q, thick * (0.35 + 0.65 * np.sin(np.pi * min(1, 0.15 + q * 0.85)) ** 0.5)) for q in t] + [(1.0, 0.0)] + [(q, -0.001) for q in (0.55, 0.0)]
    g = np.stack([path + down * (high * q) - out * (lean * q ** 1.5) + out * h for q, h in face], 1)
    m = len(face)
    i, k = np.meshgrid(np.arange(n if closed else n - 1), np.arange(m - 1), indexing='ij')
    at = lambda i, k: (i % n) * m + k
    q = np.stack([at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)], -1).reshape(-1, 4)
    along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    r = np.stack([np.broadcast_to(along[:, None], (n, m)), np.broadcast_to([q for q, _ in face], (n, m)), np.zeros((n, m))], -1).reshape(-1, 3)
    return g.reshape(-1, 3), q, r


def resample(p, n, closed):
    """n points spread evenly along a polyline, its small wiggles taken out."""
    if closed:
        p = np.r_[p, p[:1]]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    t = np.linspace(0, s[-1], n, endpoint=not closed)
    p = np.stack([np.interp(t, s, p[:, k]) for k in range(3)], 1)
    for _ in range(3):
        a, b = np.roll(p, 1, 0), np.roll(p, -1, 0)
        if not closed:
            a[0], b[0], a[-1], b[-1] = p[0], p[0], p[-1], p[-1]
        p = (a + 2 * p + b) / 4
    return p


def outward(q, v):
    """Turns a band's quads so that they face away from its middle."""
    n = Piece(v, tris(q)).n
    return q if (n * (v - v.mean(0))).sum() > 0 else q[:, ::-1]


def ribs(b, c):
    """The knitted ends of a jacket that has fallen: collar, two cuffs, hem. The edge of the jacket goes under them."""
    male = b.male

    def under(edge, middle, axis):
        d, i = cKDTree(edge).query(c.v)
        o = edge - middle
        o = unit(o - axis * (o @ axis)[:, None])
        c.v = c.v - o[i] * (0.004 * smoothstep(0.016, 0.002, d))[:, None]
    out = {}
    spots = [b.M[b.h.names.index(k)] for k in ('neck01', 'neck02')]
    axis = lambda M, p: M[:3, :3] @ p + M[:3, 3]
    neck = axis(spots[0], b.h.head('neck01'))
    up = unit(axis(spots[1], b.h.head('neck03')) - neck)
    top, hem = b.neck - 0.016, c.r[b.sleeve(c.r) < 0][:, 2].min()
    for ring in rings(c.q):
        r, p = c.r[ring], c.v[ring]
        t = b.sleeve(r)
        if (t > 0.8).mean() > 0.8:
            side = 'L' if p[:, 0].mean() < 0 else 'R'
            a, w = (axis(b.M[b.h.names.index(f'{k}.{side}')], b.h.head(f'{k}.{side}')) for k in ('lowerarm01', 'wrist'))
            path = resample(p, 28, True)
            d = unit(w - a)
            under(resample(p, 200, True), a, d)
            o = path - a
            o = unit(o - d * (o @ d)[:, None])
            v, q, k = band(path - d * 0.013, np.tile(d, (len(path), 1)), o, 0.055, 0.0075, 0.012)
            out[f'cuff.{side}'] = Cloth(v, outward(q, v), k, 'rib')
            continue
        # One long ring: neckline, front edge, hem, front edge.
        for name, on in (('collar', np.abs(r[:, 2] - top) < 0.0025), ('hem', np.abs(r[:, 2] - hem) < 0.0025)):
            k = np.flatnonzero(on)
            start = np.flatnonzero(on & ~np.roll(on, 1))
            # The longest run of corners on that line.
            runs = [(int(np.argmax(~np.roll(on, -a))) or len(on), a) for a in start]
            m, a = max(runs)
            path = resample(np.roll(p, -a, 0)[:m], 44 if name == 'hem' else 34, False)
            fine = resample(np.roll(p, -a, 0)[:m], 600, False)
            under(fine, neck if name == 'collar' else fine.mean(0), up if name == 'collar' else np.array((0, 0, 1.0)))
            if name == 'collar':
                o = path - neck
                o = unit(o - up * (o @ up)[:, None])
                v, q, k = band(path - up * 0.004, np.tile(unit(up + (0, 0.10, 0)), (len(path), 1)), o, 0.036 if male else 0.032, 0.006, 0.006, False)
            else:
                mid = path.mean(0)
                o = unit((path - mid) * (1, 1, 0))
                v, q, k = band(path + (0, 0, 0.012), np.tile((0, 0, -1.0), (len(path), 1)), o, 0.056 if male else 0.050, 0.0065, 0.012, False)
            out[name] = Cloth(v, outward(q, v), k, 'rib')
    return out


def belt(b, t):
    """A belt over the waistband, and its buckle."""
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh
    f = tris(t.q)
    scene = rtcs.EmbreeScene()
    TriangleMesh(scene, t.v[f].astype(np.float32))
    # Along the upper edge of the trousers, wherever that has settled.
    n = 56
    edge = max(rings(t.q), key=lambda k: t.r[k, 2].mean())
    mid = t.v[edge].mean(0)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    d = np.c_[np.sin(a), np.cos(a), 0 * a]
    way = np.arctan2(*(t.v[edge] - mid)[:, :2].T)
    k = np.argsort(way)
    top = np.interp(a, way[k], t.v[edge][k, 2], period=2 * np.pi)
    for _ in range(6):
        top = (np.roll(top, 1) + 2 * top + np.roll(top, -1)) / 4
    reach = np.zeros(n)
    for dz in (0.002, -0.014, -0.030):
        start = np.c_[mid[:2] + d[:, :2] * 0.5, top + dz]
        hit = scene.run(start.astype(np.float32), (-d).astype(np.float32), output=True)
        reach = np.maximum(reach, np.where(hit['primID'] >= 0, 0.5 - hit['tfar'], 0))
    path = np.c_[mid[:2] + d[:, :2] * (reach + 0.0025)[:, None], top + 0.005]
    for _ in range(4):
        path = (np.roll(path, 1, 0) + 2 * path + np.roll(path, -1, 0)) / 4
    v, q, r = band(path, np.tile((0, 0, -1.0), (n, 1)), d, 0.036, 0.0035)
    front = path[0] + (0, 0.0045, -0.018)
    from trimesh.creation import box
    bar = lambda w, h: box(extents=(w, 0.004, h))
    ring = [Piece(bar(w, h).vertices + front + (x, 0, z), bar(w, h).faces, None, 'alloy', 5) for w, h, x, z in ((0.046, 0.005, 0, 0.019), (0.046, 0.005, 0, -0.019), (0.005, 0.042, -0.021, 0), (0.005, 0.042, 0.021, 0), (0.026, 0.0035, 0.008, 0))]
    return Cloth(v, outward(q, v), r, 'belt'), ring


def shirt(b):
    """The top under the jacket."""
    def inside(r):
        x, y, z = np.abs(r[:, 0]), r[:, 1], r[:, 2]
        top = b.neck - (0.022 if b.male else 0.034) - 0.030 * np.clip((y - b.mid) / 0.06, 0, 1) * np.clip(1 - x / 0.09, 0, 1)
        return np.where(is_arm(b, r), (0.30 - b.sleeve(r)) * 0.45, np.minimum(z - b.waist + 0.024, top - z))
    c = b.cut(inside, 'shirt', lambda r: np.full(len(r), 0.007 if b.male else 0.004))
    z = c.r[:, 2]
    pin = smoothstep(b.neck - 0.10, b.neck - 0.05, z) + 0.9 * smoothstep(b.waist + 0.012, b.waist - 0.012, z)
    c.v = fall(c.v, c.q, b.bare, np.clip(pin, 0, 1), frames=22, grow=0.03, stiff=1.5, tight=18)
    c.v = even(c.v, c.q, np.exp(-((z - b.neck + 0.23) / 0.06) ** 2) * (c.r[:, 1] > b.mid), 10)
    return c


def trousers(b):
    def inside(r):
        z = r[:, 2]
        return np.where(is_arm(b, r), -0.01, np.minimum(b.waist - 0.002 - z, z - b.ankle - 0.004))

    def room(r):
        down = np.clip((b.waist - 0.17 - r[:, 2]) / (b.waist - 0.17 - b.ankle), 0, 1)
        return 0.004 + (0.013 if b.male else 0.017) * smoothstep(0.0, 0.5, down) + 0.004 * smoothstep(0.6, 1, down)
    c = b.cut(inside, 'trousers', room)
    z = c.r[:, 2]
    pin = smoothstep(b.waist - 0.07, b.waist - 0.03, z) + 0.25 * smoothstep(b.ankle + 0.03, b.ankle + 0.012, z)
    grow = 0.35 + 0.65 * smoothstep(b.knee - 0.05, b.ankle + 0.05, z) + 0.3 * np.exp(-((z - b.knee) / 0.07) ** 2)
    c.v = fall(c.v, c.q, b.bare, np.clip(pin, 0, 1), frames=40, grow=0.085, vary=np.clip(grow, 0, 1), stiff=2.5, tight=26, mass=0.35)
    c.v = even(c.v, c.q, 0.4 + 0.6 * np.exp(-((z - b.knee) / 0.05) ** 2), 4)
    return c


def dress(b):
    """Everything, from the skin outwards. The jacket falls over what is worn below it."""
    s, t = shirt(b), trousers(b)
    under = [b.bare.copy()] + [Piece(q.v + q.n * 0.002, q.f, None, 'x') for q in (s.piece('x'), t.piece('x'))]
    n = np.cumsum([0] + [len(q.v) for q in under])
    all_ = Piece(np.concatenate([q.v for q in under]), np.concatenate([q.f + k for q, k in zip(under, n)]))
    return dict(shirt=s, trousers=t, jacket=jacket(b, all_))


class Ring:
    """A belt seen from above: how far out and how high it is in every direction."""

    def __init__(s, v):
        s.mid = v[:, :2].mean(0)
        a, far = s.polar(v)
        s.way = np.linspace(-np.pi, np.pi, 73)
        near = np.abs((a[None] - s.way[:, None] + np.pi) % (2 * np.pi) - np.pi) < 0.07
        s.far, s.top = np.array([far[k].max() for k in near]), np.array([v[k, 2].max() for k in near])

    def polar(s, v):
        q = v[:, :2] - s.mid
        return np.arctan2(q[:, 0], q[:, 1]), np.linalg.norm(q, axis=1)

    def above(s, v):
        """How far each spot is above the upper edge."""
        return v[:, 2] - np.interp(s.polar(v)[0], s.way, s.top)

    def tuck(s, v):
        """Draws in what would hang over the belt, so that it ends behind it; further up and down it is free again."""
        a, far = s.polar(v)
        up = s.above(v)
        most = np.interp(a, s.way, s.far) - 0.0055 + 1.2 * np.clip(np.maximum(up - 0.003, -up - 0.024), 0, None)
        out = v.copy()
        out[:, :2] = s.mid + (v[:, :2] - s.mid) * np.minimum(1, most / np.maximum(far, 1e-6))[:, None]
        return out


def trim(b, c):
    """What is added to the clothes of `dress` once they have fallen: name -> Cloth, and pieces of metal."""
    strap, buckle = belt(b, c['trousers'])
    for k in ('shirt', 'trousers'):
        c[k].v = Ring(strap.v).tuck(c[k].v)
    return dict(ribs(b, c['jacket']), belt=strap), buckle
