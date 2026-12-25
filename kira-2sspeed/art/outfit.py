"""Clothes at full detail: cut out of a smooth layer around the body, then left to fall in Blender's cloth simulation.
Every corner keeps `r`, where it lies on the pattern (its place in the rest pose), for seams, pockets and buttons."""
import numpy as np
from scipy.spatial import cKDTree

from face import finer, smoothstep
from people import put, skin, tris, unit
from shape import Piece, curve, smax, smin, solid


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

    def __init__(s, h, M, male, steps=2):
        s.h, s.M, s.male = h, M, male
        s.waist = h.head('spine05')[2] + 0.055
        s.neck = h.head('neck01')[2] + 0.030
        s.shoulder = np.abs(h.head('upperarm01.L')[0])
        s.arm = h.head('upperarm01.R')
        s.elbow = h.head('lowerarm01.R')
        s.wrist = h.head('wrist.R')
        s.knee = h.head('lowerleg01.R')[2]
        s.ankle = h.head('foot.R')[2]
        # Where arms begin; the upper edge of the belt; how far down the arm sleeves go (his are rolled up, hers end in the gloves); the
        # upper edge of the boots and the lower one of the trousers: his are tucked in, hers fall over the boots.
        s.side = 0.19 if male else s.shoulder + 0.017
        s.belt = s.waist + (0.014 if male else 0.034)
        s.roll, s.boot, s.hem = (0.42, s.ankle + 0.185, s.ankle + 0.155) if male else (0.955, s.ankle + 0.105, s.ankle + 0.070)
        s.r, s.p, s.n, s.q = layer(h, M, steps)
        # The trunk is only moved, not turned.
        s.moved = put(M[h.names.index('spine03')], np.zeros(3))
        # Where the legs part.
        s.fork = s.r[(np.abs(s.r[:, 0]) < 0.006) & (s.r[:, 2] < s.waist)][:, 2].min()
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
        s.bare_r = r
        s.tree = cKDTree(p)

    def sleeve(s, r):
        """How far down the arm a spot is: 0 at the shoulder joint, about 0.5 at the elbow, 1 at the wrist; negative on the trunk."""
        q = np.abs(r[:, 0:1]) * (1, 0, 0) + r * (0, 1, 1)
        far, along, done = np.full(len(q), np.inf), np.zeros(len(q)), 0.0
        long = [np.linalg.norm(s.elbow - s.arm), np.linalg.norm(s.wrist - s.elbow)]
        for a, b, l, lo, hi in ((s.arm, s.elbow, long[0], -9, 1), (s.elbow, s.wrist, long[1], 0, 9)):
            t = np.clip((q - a) @ (b - a) / l ** 2, lo, hi)
            d = np.linalg.norm(q - a - np.clip(t, 0, 1)[:, None] * (b - a), axis=1)
            along, far = np.where(d < far, done + t * l, along), np.minimum(far, d)
            done += l
        t = along / sum(long)
        return np.where((far < 0.105) & (np.abs(r[:, 0]) > s.shoulder * 0.80), t, np.minimum(t, -0.01))

    def leg(s, r):
        """Which way a spot lies round its leg: 0 to the front, pi / 2 outwards."""
        foot, knee, hip = (s.h.head(f'{k}.R') for k in ('foot', 'lowerleg01', 'upperleg01'))
        x, y = (np.interp(r[:, 2], [foot[2], knee[2], hip[2]], [foot[k], knee[k], hip[k]]) for k in (0, 1))
        return np.arctan2(np.abs(r[:, 0]) - x, r[:, 1] - y)

    def cut(s, inside, name, room, fine=False):
        """The part of the layer where inside(r) is positive, with clean edges, `room` metres off the body. fine: with four times the corners."""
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
        r, p, n, q = r[used], p[used], n[used], inv.reshape(-1, 4)
        if fine:
            q, d = finer(q, np.c_[r, p, n], 1)
            r, p, n = d[:, :3], d[:, 3:6], d[:, 6:]
        return Cloth(p + unit(n) * np.reshape(room(r), (-1, 1)), q, r, name)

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
    return np.abs(r[:, 0]) > b.side + 0.4 * z


def on_arm(b, r):
    """True on sleeves, from the shoulder joint on."""
    return is_arm(b, r) | (b.sleeve(r) > 0)


def opening(b, z):
    """How far from the middle the front edges of the top are at this height: a V under the collar, his narrow, hers down to where the
    zip has been pulled."""
    low, high, wide = (0.105, 0.080, 0.030) if b.male else (0.170, 0.145, 0.046)
    return wide * np.clip((z - b.neck + low) / high, 0, 1) ** 0.8


def pad(r, x, z, wide, high, power=4):
    """How far inside a rounded rectangle on the pattern a spot is, in metres. x, z: from its middle."""
    q = (np.abs(x / wide) ** power + np.abs(z / high) ** power) ** (1 / power)
    return (1 - q) * min(wide, high)


def round_edge(d, wide=0.012):
    """0 at the edge of something padded, 1 a little inside, like the quarter of a circle between."""
    k = np.clip(d / wide, 0, 1)
    return np.sqrt(np.clip(1 - (1 - k) ** 2, 0, 1))


# --- what falls: the top and the trousers -------------------------------------------------------------------------------------

def top(b, under):
    """His shirt, sleeves rolled above the elbow, or the upper half of her racing suit, sleeves down to the gloves. Both end under the belt.
    The collar and the rolls are made in `ends`."""
    male = b.male

    def inside(r):
        x, y, z = np.abs(r[:, 0]), r[:, 1], r[:, 2]
        front = np.where((y > b.mid) & (opening(b, z) > 0), x - opening(b, z), 1.0)
        return np.where(is_arm(b, r), (b.roll - b.sleeve(r)) * 0.45, np.minimum(np.minimum(z - b.belt + 0.034, b.neck - 0.016 - z), front))
    c = b.cut(inside, 'jacket', lambda r: (0.013 if male else 0.006) + (0.004 if male else -0.001) * smoothstep(0.0, 0.25, b.sleeve(r)) - 0.004 * smoothstep(b.roll - 0.07, b.roll, b.sleeve(r)))
    r, t = c.r, b.sleeve(c.r)
    trunk = ~is_arm(b, r) & (t < 0)
    low = r[:, 2] - b.belt
    if not male:
        # It spans the chest like cloth, not like skin.
        c.v = b.span(c.v, 0.9 * trunk * smoothstep(b.neck - 0.10, b.neck - 0.16, r[:, 2]), 0.007, 0.62)
    pin = smoothstep(b.neck - 0.075, b.neck - 0.040, r[:, 2]) * trunk + smoothstep(b.roll - 0.07, b.roll - 0.03, t) + smoothstep(0.020, 0.000, low) * trunk
    grow = np.where(t > 0, 0.90, np.where(low < 0.16, 0.85, 0.35))
    if not male:
        # Hers is cut to the body, creases at the elbow and above the belt; the open zip keeps its edges where they are.
        edge = trunk * (r[:, 1] > b.mid) * (r[:, 2] > b.neck - 0.20) * smoothstep(0.034, 0.012, np.abs(r[:, 0]) - opening(b, r[:, 2]))
        pin = pin + 0.25 * trunk * smoothstep(0.17, 0.10, low) + 0.7 * edge
        grow = np.where(t > 0, 0.30 + 0.60 * np.exp(-((t - 0.50) / 0.13) ** 2) + 0.35 * np.exp(-((t - 0.88) / 0.07) ** 2), np.where(low < 0.14, 0.75, 0.15))
    c.v = fall(c.v, c.q, under, np.clip(pin, 0, 1), frames=34, grow=0.085 if male else 0.060, vary=np.clip(grow, 0, 1), stiff=1.6 if male else 1.2, tight=22, gap=0.003)
    return Cloth(even(c.v, c.q, np.full(len(r), 0.7), 3), c.q, r, 'jacket')


# What is on his trousers.
POCKET = 0.158, 0.078, 0.062                       # cargo pockets: how far below the fork their middle is, half as high, half as wide
STRAPS = 0.080, 0.232                              # straps round the thigh, below the fork


def pocket(b, r):
    """How far inside a cargo pocket a spot is, and its place on it. They sit on the outer sides of the thighs."""
    x, z = (b.leg(r) - np.pi / 2 - 0.10) * 0.088, r[:, 2] - b.fork + POCKET[0]
    return np.where(is_arm(b, r), -1.0, pad(r, x, z, POCKET[2], POCKET[1], 8)), x, z


def strap_at(b, r):
    """Distance from the nearest strap round the thigh."""
    z = r[:, 2] + 0.10 * np.clip(np.sin(b.leg(r)), -1, 1) * 0.25
    return np.where(is_arm(b, r), 1.0, np.min([np.abs(z - b.fork + s) for s in STRAPS], 0))


def knee_pad(b, r):
    """How far inside the pad over the knee a spot is, and its place on it."""
    x, z = b.leg(r) * 0.064, r[:, 2] - b.knee - 0.004
    return pad(r, x, z, 0.062, 0.090, 5), x, z


def trousers(b):
    """His: cargo trousers, tucked into the boots and full above them; straps round the thighs hold them close.
    Hers: the lower half of the suit, close to the leg, creased at the knee and above the boots."""
    male = b.male

    def inside(r):
        return np.where(is_arm(b, r), -0.01, np.minimum(b.belt - 0.002 - r[:, 2], r[:, 2] - b.hem))

    def room(r):
        z = r[:, 2]
        down = np.clip((b.waist - 0.15 - z) / (b.waist - 0.15 - b.boot), 0, 1)
        full = 0.004 + (0.012 if male else 0.005) * smoothstep(0.0, 0.4, down)
        if not male:
            return full + 0.007 * smoothstep(b.boot + 0.045, b.boot, z)
        return full + 0.010 * np.exp(-((z - b.boot - 0.045) / 0.035) ** 2) - 0.6 * full * smoothstep(b.boot + 0.012, b.boot - 0.010, z)
    c = b.cut(inside, 'trousers', room)
    z = c.r[:, 2]
    low = b.boot if male else b.hem + 0.015
    pin = smoothstep(b.belt - 0.060, b.belt - 0.025, z) + 0.8 * smoothstep(low + 0.010, low - 0.010, z)
    grow = 0.45 + 0.55 * np.exp(-((z - b.boot - 0.06) / 0.06) ** 2) + 0.4 * np.exp(-((z - b.knee) / 0.09) ** 2)
    c.v = fall(c.v, c.q, b.bare, np.clip(pin, 0, 1), frames=34, grow=0.085 if male else 0.055, vary=np.clip(grow, 0, 1), stiff=2.2, tight=26, mass=0.35)
    c.v = even(c.v, c.q, np.full(len(z), 0.6), 3)
    if not male:
        return c
    # Under straps and pads it lies close.
    close = np.maximum(smoothstep(0.034, 0.015, strap_at(b, c.r)), smoothstep(-0.010, 0.006, knee_pad(b, c.r)[0]))
    deep, n = b.off(c.v)
    c.v = c.v - n * (np.clip(deep - 0.0065, 0, 0.05) * close)[:, None]
    c.v = even(c.v, c.q, np.full(len(z), 0.5), 2)
    d = pocket(b, c.r)[0]
    n = Piece(c.v, tris(c.q)).n
    c.v = c.v + n * (0.013 * round_edge(d, 0.016))[:, None]
    return c


# --- what is stiff: vest, pads, boots ---------------------------------------------------------------------------------------------

def vest_at(b, r):
    """How far inside his vest a spot of the trunk is, in metres."""
    x, y, z = np.abs(r[:, 0]), r[:, 1], r[:, 2] - b.neck
    arm = np.interp(z, [-0.30, -0.262, -0.228, -0.15, -0.07, 0.0], [0.34, 0.212, 0.172, 0.150, 0.138, 0.132]) - x
    deep = np.where(y > b.mid, 0.118, 0.062)
    hole = ((x / 0.068) ** 4 + (np.minimum(z - 0.02, 0) / deep) ** 4) ** 0.25 - 1
    return np.where(is_arm(b, r) & (z > -0.262), -0.02, np.minimum(np.minimum(arm, hole * 0.066), z + 0.498))


PLATE = -0.262, 0.128, 0.128                       # the stiff middle of the vest: its height below the neck, half as wide, half as high


def vest(b):
    """A carrier for plates: a stiff middle in front and behind, straps over the shoulders, sides that go round."""
    c = b.cut(lambda r: vest_at(b, r), 'vest', lambda r: np.full(len(r), 0.015), True)
    r = c.r
    z = r[:, 2] - b.neck
    c.v = b.span(c.v, 0.95 * smoothstep(-0.05, -0.14, z), 0.018, 0.40)
    c.v = even(c.v, c.q, np.full(len(r), 0.8), 14)
    n = Piece(c.v, tris(c.q)).n
    plate = round_edge(pad(r, r[:, 0], z - PLATE[0] + 0.01 * (r[:, 1] < b.mid), PLATE[1], PLATE[2], 7), 0.014)
    side = smoothstep(0.02, -0.02, np.abs(r[:, 1] - b.mid) - 0.055)
    c.v = c.v + n * (round_edge(vest_at(b, r), 0.013) * (0.012 - 0.004 * side) + 0.014 * plate)[:, None]
    return c


def pads(b):
    """Over his right knee: padding with a hard cap on it."""
    c = b.cut(lambda r: np.where(is_arm(b, r) | (r[:, 0] < 0) | (np.abs(b.leg(r)) > 1.5), -0.01, knee_pad(b, r)[0]), 'pad', lambda r: np.full(len(r), 0.0095), True)
    c.v = even(c.v, c.q, np.ones(len(c.v)), 12)
    d, x, z = knee_pad(b, c.r)
    n = Piece(c.v, tris(c.q)).n
    cap = pad(c.r, x, z + 0.004, 0.044, 0.060, 3)
    c.v = c.v + n * (0.013 * round_edge(d, 0.011) + 0.007 * round_edge(cap, 0.010))[:, None]
    return c


def foot(b, sole):
    """What of the right boot is around the foot, where the foot rests: a last as wide and as long as the foot, up into the shaft, on a
    sole that is `sole` metres thicker than that of a trainer."""
    from scipy.ndimage import gaussian_filter1d
    from scipy.spatial import ConvexHull
    h, z0 = b.h, b.h.floor
    v = h.v[np.unique(h.groups['body'])]
    v = v[(v[:, 0] > 0) & (v[:, 2] < b.ankle + 0.05)]
    ground = v[v[:, 2] < z0 + 0.045][:, :2]
    heel, long = v[:, 1].min(), np.ptp(v[:, 1])
    # The print of the foot without its corners.
    line = resample(np.pad(ground[ConvexHull(ground).vertices], ((0, 0), (0, 1))), 96, True)[:, :2]
    line = gaussian_filter1d(line, 5, axis=0, mode='wrap')
    out = unit(np.roll(line, -1, 0) - np.roll(line, 1, 0))[:, ::-1] * (1, -1)
    # The leg where it comes down into the foot, as an oval.
    leg = v[np.abs(v[:, 2] - b.ankle - 0.022) < 0.012][:, :2]
    mid, half = (leg.max(0) + leg.min(0)) / 2, (leg.max(0) - leg.min(0)) / 2 + 0.004
    high = (0.050, 0.058, 0.080, 0.069, 0.056, 0.051, 0.040) if b.male else (0.044, 0.050, 0.064, 0.054, 0.043, 0.038, 0.030)
    top = curve(*zip((0, 0.30, 0.48, 0.60, 0.76, 0.90, 1.04), high))

    def f(x, y, z):
        s, low = (y - heel) / long, z - z0
        room = (0.0095 if b.male else 0.0065) - 0.05 * np.clip(low - 0.012, 0, 0.1) + 0.006 * smoothstep(0.70, 1.0, s) + 0.0030 * smoothstep(0.006, 0.001, low)
        flat = np.max([(x - px) * nx + (y - py) * ny for (px, py), (nx, ny) in zip(line, out)], 0)
        last = smax(flat - room, low - top(s), 0.026)
        shin = (np.sqrt(((x - mid[0]) / half[0]) ** 2 + ((y - mid[1]) / half[1]) ** 2) - 1) * half.min()
        # The sole rises a little at the tip.
        under = -0.012 - sole + 0.012 * smoothstep(0.74, 1.06, s) ** 2 - low
        return smax(smax(smin(last, shin, 0.045), z - b.ankle - 0.024, 0.004), under, 0.007)
    lo, hi = v.min(0) - 0.030, v.max(0) + 0.035
    return solid(f, (lo[0], lo[1], z0 - sole - 0.025), (hi[0], hi[1], b.ankle + 0.040), 0.005, 'boot', 5)


def boots(b):
    """The shaft of the right boot: his with a padded edge and soft creases over the ankle, hers slim, it ends under the suit."""
    c = b.cut(lambda r: np.where(is_arm(b, r) | (r[:, 0] < 0), -0.01, np.minimum(b.boot - r[:, 2], r[:, 2] - b.ankle - 0.008)), 'boots',
              lambda r: 0.0050 + 0.0035 * smoothstep(b.ankle + 0.008, b.ankle + 0.040, r[:, 2]) + (0.0035 * smoothstep(b.boot - 0.06, b.boot, r[:, 2]) if b.male else 0.0), True)
    z = c.r[:, 2]
    c.v = even(c.v, c.q, np.ones(len(z)), 6)
    if not b.male:
        return c
    bow = z + 0.010 * np.sin(b.leg(c.r) + 0.8)
    crease = np.exp(-((z - b.ankle - 0.055) / 0.030) ** 2) * np.sin(bow * 2 * np.pi / 0.026)
    c.v = c.v + Piece(c.v, tris(c.q)).n * (0.0014 * crease + 0.0040 * np.exp(-((z - b.boot + 0.012) / 0.010) ** 2) - 0.006 * smoothstep(0.006, 0.0, b.boot - z))[:, None]
    return c


def undershirt(b):
    """What shows in the open collar: a round neck, hers just below the collarbones."""
    high, low = (-0.020, 0.135) if b.male else (-0.050, 0.200)

    def inside(r):
        x, z = np.abs(r[:, 0]), r[:, 2] - b.neck
        neck = high - 0.022 * np.clip(1 - (x / 0.055) ** 2, 0, 1) - z
        return np.where(r[:, 1] > b.mid, np.minimum(np.minimum(opening(b, r[:, 2]) + 0.024 - x, z + low), neck), -0.01)
    c = b.cut(inside, 'shirt', lambda r: 0 * r[:, 0])
    deep, n = b.off(c.v)
    c.v = c.v + n * (0.002 - deep)[:, None]
    return c


def band(path, down, out, high, thick, lean=0.0, closed=True, rows=5):
    """A knitted band along a path: `high` metres in the direction `down`, `thick`, drawn in by `lean` at its end.
    Returns corners, quads and, for the pattern, how far along and across each corner lies."""
    n = len(path)
    t = np.linspace(0, 1, rows)
    face = [(q, thick * (0.35 + 0.65 * np.sin(np.pi * min(1, 0.15 + q * 0.85)) ** 0.5)) for q in t] + [(1.0, 0.0)] + [(q, -0.001) for q in (0.55, 0.0)]
    high = np.reshape(high, (-1, 1)) if np.ndim(high) else high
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


def ends(b, c):
    """The collar and, on him, the right sleeve's roll of a top that has fallen. The edges of the top go under them."""
    male = b.male

    def under(edge, middle, axis):
        d, i = cKDTree(edge).query(c.v)
        o = edge - middle
        o = unit(o - axis * (o @ axis)[:, None])
        c.v = c.v - o[i] * (0.004 * smoothstep(0.016, 0.002, d))[:, None]
    out = {}
    at = lambda bone, k: put(b.M[b.h.names.index(bone)], b.h.head(k))
    neck = at('neck01', 'neck01')
    up = unit(at('neck02', 'neck03') - neck)
    for ring in rings(c.q):
        r, p = c.r[ring], c.v[ring]
        if (b.sleeve(r) > b.roll - 0.1).mean() > 0.8:
            if p[:, 0].mean() < 0 or not male:
                continue
            a, w = at('upperarm01.R', 'upperarm01.R'), at('lowerarm01.R', 'lowerarm01.R')
            d = unit(w - a)
            path = resample(p, 30, True)
            under(resample(p, 200, True), a, d)
            o = path - a
            o = unit(o - d * (o @ d)[:, None])
            v, q, k = band(path - d * 0.036, np.tile(d, (len(path), 1)), o, 0.050, 0.0085, 0.001)
            out['cuff.R'] = Cloth(v, outward(q, v), k, 'cuff')
            continue
        on = np.abs(r[:, 2] - b.neck + 0.016) < 0.0025
        if on.sum() < 20:
            continue
        # The longest run of corners on that line.
        start = np.flatnonzero(on & ~np.roll(on, 1))
        m, a = max((int(np.argmax(~np.roll(on, -a))) or len(on), a) for a in start)
        path = resample(np.roll(p, -a, 0)[:m], 38, False)
        under(resample(np.roll(p, -a, 0)[:m], 600, False), neck, up)
        o = path - neck
        o = unit(o - up * (o @ up)[:, None])
        # It stands, open in front, and leans away from the neck.
        t = np.abs(np.linspace(-1, 1, len(path)))
        # Its lower edge is out of sight under the top.
        v, q, k = band(path - up * 0.010 - o * 0.0050, np.tile(unit(up + (0, 0.06, 0)), (len(path), 1)), o, (0.050 if male else 0.044) * np.interp(t, [0, 0.8, 1], [1, 1, 0.80]), 0.0045, -0.010, False)
        out['collar'] = Cloth(v, outward(q, v), k, 'collar')
    return out


def girth(v, f, mid, ways, up, heights):
    """How far out a surface is in every one of `ways` from `mid`, at every one of `heights` (one number or one per way) along `up`."""
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh
    scene = rtcs.EmbreeScene()
    TriangleMesh(scene, v[f].astype(np.float32))
    out = []
    for h in heights:
        start = mid + ways * 0.5 + up * np.reshape(h, (-1, 1))
        hit = scene.run(start.astype(np.float32), (-ways).astype(np.float32), output=True)
        out.append(np.where(hit['primID'] >= 0, 0.5 - hit['tfar'], 0))
    return np.array(out, float)


def onto(on, start, way):
    """Where rays first meet a surface (or start plus half a metre), and the way out of it there."""
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh
    scene = rtcs.EmbreeScene()
    TriangleMesh(scene, on.v[on.f].astype(np.float32))
    way = np.broadcast_to(unit(np.asarray(way, float)), start.shape)
    h = scene.run(start.astype(np.float32), way.astype(np.float32), output=True)
    ok = h['primID'] >= 0
    w = np.c_[1 - h['u'] - h['v'], h['u'], h['v']]
    n = np.where(ok[:, None], (on.n[on.f[h['primID']]] * w[..., None]).sum(1), -way)
    return start + way * np.where(ok, h['tfar'], 0.5)[:, None], unit(n), ok


def belt(b, t):
    """A wide belt over the waistband, as slanted as the hips under it."""
    n = 60
    edge = max(rings(t.q), key=lambda k: t.r[k, 2].mean())
    mid = t.v[edge].mean(0)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    d = np.c_[np.sin(a), np.cos(a), 0 * a]
    way = np.arctan2(*(t.v[edge] - mid)[:, :2].T)
    k = np.argsort(way)
    top = np.interp(a, way[k], t.v[edge][k, 2], period=2 * np.pi)
    for _ in range(6):
        top = (np.roll(top, 1) + 2 * top + np.roll(top, -1)) / 4
    down = np.array((0.002, -0.004, -0.014, -0.022, -0.030, -0.040))
    reach = girth(t.v, tris(t.q), mid * (1, 1, 0), d, np.array((0, 0, 1.0)), [top + dz for dz in down])
    lean = np.clip((reach[-1] - reach[1]) / (down[1] - down[-1]), 0, 0.45)
    path = np.c_[(reach + np.outer(down - 0.006, lean)).max(0) + 0.0035, top + 0.006, lean]
    for _ in range(4):
        path = (np.roll(path, 1, 0) + 2 * path + np.roll(path, -1, 0)) / 4
    way = d * path[:, 2:] - (0, 0, 1.0)
    v, q, r = band(np.c_[mid[:2] + d[:, :2] * path[:, :1], path[:, 1]], unit(way), unit(d + (0, 0, 1.0) * path[:, 2:]), 0.044, 0.0045)
    return Cloth(v, outward(q, v), r, 'belt')


def box(size, middle, out, up, name='gear', edge=0.005, n=9):
    """A box with round edges: size across, upwards and outwards; middle: of its back. Returns corners, triangles and each corner's place on it."""
    a = np.linspace(-1, 1, n)
    u, v = (q.ravel() for q in np.meshgrid(a, a, indexing='ij'))
    i, j = (q.ravel() for q in np.meshgrid(np.arange(n - 1), np.arange(n - 1), indexing='ij'))
    k = i * n + j
    quad = np.stack([k, k + n, k + n + 1, k + 1], 1)
    # Five sides: what lies against the body is left open.
    P, F = [], []
    for ax, sign in ((2, 1), (0, 1), (0, -1), (1, 1), (1, -1)):
        p = np.zeros((n * n, 3))
        p[:, ax], p[:, (ax + 1) % 3], p[:, (ax + 2) % 3] = sign, u, v
        F.append((quad if sign > 0 else quad[:, ::-1]) + n * n * len(P))
        P.append(p)
    p, f = np.concatenate(P), np.concatenate(F)
    half = np.array(size, float) / 2
    q = p * half
    inner = np.clip(q, -half + edge, half - edge)
    q = inner + unit(q - inner + 1e-12) * edge * (np.abs(q - inner).max(1) > 1e-9)[:, None]
    q[:, 2] += half[2]
    _, first, same = np.unique(np.round(q / 1e-6), axis=0, return_index=True, return_inverse=True)
    q, f = q[first], same.ravel()[tris(f)]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    out = unit(np.asarray(out, float))
    up = unit(np.asarray(up, float) - out * (np.asarray(up, float) @ out))
    w = np.asarray(middle, float) + q @ np.stack([np.cross(up, out), up, out])
    g = np.cross(w[f[:, 1]] - w[f[:, 0]], w[f[:, 2]] - w[f[:, 0]])
    if (g * (w[f].mean(1) - (np.asarray(middle) + out * half[2]))).sum() < 0:
        f = f[:, ::-1]
    return Solid(w, f, q, name, np.array(size, float))


class Solid:
    """Triangles with a place of their own on the pattern."""

    def __init__(s, v, f, r, name, size=None):
        s.v, s.f, s.r, s.name, s.size = v, f, r, name, size


def lean_on(on, start, way, wide, high):
    """Where something flat, so wide and high, comes to rest on a surface: its middle and the way out."""
    way = unit(np.asarray(way, float))
    side = unit(np.cross((0, 0, 1.0), way))
    x, z = (q.ravel() for q in np.meshgrid(np.linspace(-0.5, 0.5, 7), np.linspace(-0.5, 0.5, 7)))
    p, n, ok = onto(on, np.asarray(start, float) + np.outer(x * wide, side) + np.outer(z * high, (0, 0, 1.0)), way)
    p, n = p[ok], unit(n[ok].mean(0))
    # A plane through the middle that nothing sticks out of by much.
    m = p.mean(0)
    return m + n * np.percentile((p - m) @ n, 70), n


# --- all of it ------------------------------------------------------------------------------------------------------------------------

def under(b, t):
    """What the top falls on: the body with the trousers on."""
    f = tris(t.q)
    return Piece(np.concatenate([b.bare.v, t.v + Piece(t.v, f).n * 0.001]), np.concatenate([b.bare.f, f + len(b.bare.v)]))


def dress(b):
    """What takes long: the clothes that fall."""
    t = trousers(b)
    return dict(trousers=t, jacket=top(b, under(b, t)))


def gear(b, c):
    """What is put on over the clothes of `dress`: name -> Cloth or Solid. `.R` in a name: the same on the other side."""
    out = {'belt': belt(b, c['trousers']), 'boot.R': boots(b), 'shirt': undershirt(b), **ends(b, c['jacket'])}
    ring, moved, n = Ring(out['belt'].v), b.moved, b.neck
    for k in ('jacket', 'trousers'):
        # A sleeve may hang beside the belt.
        c[k].v = np.where(on_arm(b, c[k].r)[:, None], c[k].v, ring.tuck(c[k].v))
    # The glove's cuff goes over the seam between hand and arm, on her over the end of the sleeve.
    at = lambda k: put(b.M[b.h.names.index(k)], b.h.head(k))
    a, w = at('lowerarm01.R'), at('wrist.R')
    d = unit(w - a)
    e1 = unit(np.cross(d, (0, 1.0, 0)))
    k = np.linspace(0, 2 * np.pi, 18, endpoint=False)
    o = np.outer(np.cos(k), e1) + np.outer(np.sin(k), np.cross(d, e1))
    on, long, high = b.bare, np.linalg.norm(w - a), 0.034 if b.male else 0.044
    arm = on.f[(b.sleeve(b.bare_r)[on.f] > 0.6).all(1)]
    if not b.male:
        # It has to clear both sleeves: they did not fall alike.
        f, n0, n1 = tris(c['jacket'].q), len(on.v), len(c['jacket'].v)
        far = f[(b.sleeve(c['jacket'].r)[f] > 0.6).all(1)]
        on, arm = Piece(np.concatenate([on.v, c['jacket'].v, c['jacket'].v * (-1, 1, 1)]), np.concatenate([on.f, f + n0, f + n0 + n1])), np.concatenate([arm, far + n0, far + n0 + n1])
    far = girth(on.v, arm, a, o, d, [long * q for q in np.linspace(0.972 - high / long / 2, 0.985, 4)])
    path = a + d * (long * 0.972 - high / 2) + o * (far.max(0) + 0.002)[:, None]
    v, q, r = band(path, np.tile(d, (len(k), 1)), o, high, 0.0035, rows=3)
    out['wrist.R'] = Cloth(v, outward(q, v), r, 'wrist')
    solids = {}

    def put_on(name, on, start, way, size, edge=0.006, sink=0.002):
        p, o = lean_on(on, start, way, size[0] * 0.9, size[1] * 0.9)
        solids[name] = box(size, p - o * sink, o, (0, 0, 1.0), name, edge)
    front, back = (0, -1.0, 0), (0, 1.0, 0)
    spot = lambda x, z, y=0.6: np.array((x, y, n + z)) + moved
    belt_ = Piece(out['belt'].v, tris(out['belt'].q))
    round_ = lambda deg: (lambda s, c_: ((ring.mid[0] + s * 0.6, ring.mid[1] + c_ * 0.6, out['belt'].v[:, 2].mean() - 0.012), (-s, -c_, 0)))(np.sin(np.radians(deg)), np.cos(np.radians(deg)))
    if b.male:
        out['pad.R'], out['vest'] = pads(b), vest(b)
        on = Piece(out['vest'].v, tris(out['vest'].q))
        put_on('pouch', on, spot(0, -0.345), front, (0.076, 0.128, 0.032))
        put_on('pouch.R', on, spot(0.084, -0.345), front, (0.076, 0.128, 0.032))
        put_on('radio', on, spot(0.082, -0.190), front, (0.046, 0.098, 0.028))
        put_on('pack', on, spot(0, -0.285, -0.6), back, (0.200, 0.230, 0.034), 0.012)
        put_on('bag.R', belt_, *round_(122), (0.092, 0.120, 0.040), 0.008)
    put_on('buckle', belt_, *round_(0), (0.062, 0.046, 0.011) if b.male else (0.078, 0.040, 0.009), 0.003, 0.001)
    return {**out, **solids}


class Ring:
    """A belt seen from above: how far out and how high it is in every direction."""

    def __init__(s, v):
        s.mid = v[:, :2].mean(0)
        a, far = s.polar(v)
        s.way = np.linspace(-np.pi, np.pi, 73)
        near = np.abs((a[None] - s.way[:, None] + np.pi) % (2 * np.pi) - np.pi) < 0.07
        s.top = np.array([v[k, 2].max() for k in near])
        high = s.above(v)
        # How far out it is at its upper edge, and how much further at the lower one.
        s.far = np.array([far[k & (high > -0.006)].max() for k in near])
        s.wider = np.array([far[k].max() for k in near]) - s.far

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
        most = np.interp(a, s.way, s.far) + np.interp(a, s.way, s.wider) * np.clip(-up / 0.040, 0, 1) - 0.0065 + 1.2 * np.clip(np.maximum(up - 0.003, -up - 0.036), 0, None)
        out = v.copy()
        out[:, :2] = s.mid + (v[:, :2] - s.mid) * np.minimum(1, most / np.maximum(far, 1e-6))[:, None]
        return out
