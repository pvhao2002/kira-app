"""Hair as strips of strands that follow the way it is combed over the skull, and the picture of strands on them."""
import cv2
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree

from face import bearing, smoothstep
from people import tris, unit
from shape import Piece

# The picture holds four strips side by side, from thick to a few single hairs. Roots at the top.
STRIPS = 4


def strands(size=512, seed=3):
    """Red: how light each hair is. Green: how thick it lies. Blue: where along the strip the shine sits. Alpha: hair or not."""
    r = np.random.default_rng(seed)
    big = size * 4
    wide = big // STRIPS
    shade, cover, shift = (np.zeros((big, big), np.float32) for _ in range(3))
    for k, (n, thick, spread, short) in enumerate(((330, 7, 0.40, 0.34), (210, 6, 0.43, 0.46), (95, 5, 0.44, 0.55), (26, 4, 0.40, 0.65))):
        x0 = wide * (k + 0.5)
        for _ in range(n):
            u = np.clip(r.normal(0, 0.55), -1, 1) if k < 2 else r.uniform(-1, 1)
            # They neither begin nor end on one line; the outer ones end first.
            t = np.linspace(0.15 * r.random() ** 0.8, 1 - short * r.random() * (0.45 + 0.55 * abs(u)), 40)
            close = 1 - (0.10 + 0.25 * r.random()) * t ** 2                            # tips come together
            x = x0 + wide * spread * u * close + wide * 0.035 * np.sin(t * r.uniform(2, 7) + r.uniform(0, 6)) * t
            y = t * (big - 1)
            tone, sh = float(np.clip(r.normal(0.62, 0.17), 0.18, 1)), float(r.random())
            pts = np.round(np.c_[x, y] * 16).astype(np.int32)
            for a in range(0, 39, 3):
                w = max(1, int(round(thick * (1 - 0.75 * (t[a] / t[-1]) ** 3))))
                seg = [pts[a:a + 4]]
                cv2.polylines(shade, seg, False, tone, w, cv2.LINE_AA, 4)
                cv2.polylines(shift, seg, False, sh, w, cv2.LINE_AA, 4)
                cv2.polylines(cover, seg, False, 1.0, w, cv2.LINE_AA, 4)
    small = lambda a: cv2.resize(a, (size, size), interpolation=cv2.INTER_AREA)
    a = small(cover)
    body = small(cv2.GaussianBlur(cover, (0, 0), big / 90))
    # Colours reach under the gaps, so that small versions of the picture have no pale edges.
    fill = lambda q: cv2.GaussianBlur(q, (0, 0), 6) / np.maximum(cv2.GaussianBlur(a, (0, 0), 6), 1e-3)
    out = [np.where(a > 0.02, small(q) / np.maximum(a, 1e-3), np.clip(fill(small(q)), 0, 1)) for q in (shade, shift)]
    return np.dstack([out[0], body, out[1], a]).clip(0, 1)


class Skull:
    """The head without its ears, to comb over; and what is worn on the shoulders, to rest on."""

    def __init__(s, v, quads, ear, body):
        from people import take
        c = ear[quads].max(1) < 0.08
        pv, pf, _ = take(v, tris(quads[c]))
        p = Piece(pv, pf)
        s.v, s.n, s.tree = p.v, p.n, cKDTree(p.v)
        s.bv, s.bn, s.btree = body.v, body.n, cKDTree(body.v)
        s.mid = (p.v.max(0) + p.v.min(0)) / 2

    def on(s, p, off):
        """The spot `off` above the skin nearest to p, and which way is out."""
        for _ in range(2):
            d, i = s.tree.query(p, k=10)
            w = 1 / (d + 0.004) ** 2
            w /= w.sum(1, keepdims=True)
            q, n = (s.v[i] * w[..., None]).sum(1), unit((s.n[i] * w[..., None]).sum(1))
            p = p - n * ((p - q) * n).sum(1, keepdims=True)
        return p + n * np.reshape(off, (-1, 1)), n

    def clear(s, p, off, way):
        """Moves points out of the shoulders, to the front or to the back (way: 1 or -1)."""
        for _ in range(3):
            d, i = s.btree.query(p, k=6)
            w = 1 / (d + 0.004) ** 2
            w /= w.sum(1, keepdims=True)
            q, n = (s.bv[i] * w[..., None]).sum(1), unit((s.bn[i] * w[..., None]).sum(1))
            deep = off - ((p - q) * n).sum(1)
            to = unit(n * (0.5, 1, 0.1) + np.c_[0 * way, way, 0 * way] * 0.8)
            p = p + to * (np.clip(deep, 0, 0.05) / np.clip((to * n).sum(1), 0.35, 1) * (d[:, 0] < 0.09))[:, None]
        return p


def comb(skull, roots, source, length, lift, n=11, fall=None, sweep=(0, 0, 0), curl=0.0, face=None, high=1.0):
    """Paths of strips that start at `roots` and run over the skull away from the parting `source` (a polyline), then hang.
    lift: how far above the skin they lie, at the root, the middle and the end, times `high`; fall: height below which hair lets go of the head;
    face: the point between the eyes, when the face is to stay free."""
    m = len(roots)
    length = np.broadcast_to(np.asarray(length, float), m)
    ds = length / (n - 1)
    high = np.broadcast_to(np.asarray(high, float), m)
    p, out = skull.on(roots, high * lift[0])
    a, b = source[:-1], source[1:]

    def away(p):
        best, foot = np.full(m, np.inf), np.zeros((m, 3))
        for i in range(len(a)):
            e = b[i] - a[i]
            t = np.clip((p - a[i]) @ e / (e @ e), 0, 1)
            q = a[i] + t[:, None] * e
            d = np.linalg.norm(p - q, axis=1)
            k = d < best
            best[k], foot[k] = d[k], q[k]
        return p - foot
    d = away(p)
    d = unit(d - out * (d * out).sum(1, keepdims=True) + 1e-6)
    path, up = [p], [out]
    free = np.zeros(m, bool)
    front, aside = np.where(p[:, 1] > skull.mid[1] + 0.004, 1.0, -1.0), np.sign(away(p)[:, 0])

    def beside(p):
        # Beside the face, not over it: from the hairline down it opens like a curtain.
        if face is not None:
            e = p - face
            edge = np.interp(-e[:, 2], [-0.066, -0.03, 0.03, 0.10, 0.16, 0.24], [0, 0.050, 0.066, 0.058, 0.066, 0.070]) * smoothstep(-0.075, -0.045, e[:, 1])
            p[:, 0] = np.where(np.abs(e[:, 0]) < edge, face[0] + aside * edge, p[:, 0])
        return p
    for k in range(1, n):
        t = k / (n - 1)
        off = np.interp(t, [0, 0.45, 1], lift) * high
        w = away(p) + np.asarray(sweep, float) * 0.05
        w = unit(w - out * (w * out).sum(1, keepdims=True) + 1e-9)
        d = unit(d + w * 0.8)
        q, o = skull.on(beside(p + d * ds[:, None]), off)
        if fall is not None:
            free |= (p[:, 2] < fall) | (o[:, 2] < -0.12)
            g = unit(d * (1, 1, 1) + (0, 0, -0.75))
            h = p + g * ds[:, None]
            h[:, :2] += unit(out * (1, 1, 0))[:, :2] * (curl * (t - 0.5) * ds)[:, None]
            h = skull.clear(beside(h), 0.009 + off * 0.6, front)
            keep, keep_n = skull.on(h, np.zeros(m))
            inside = ((h - keep) * keep_n).sum(1)
            h += keep_n * np.clip(off - inside, 0, None)[:, None] * (np.linalg.norm(h - keep, axis=1) < 0.05)[:, None]
            q = np.where(free[:, None], h, q)
            flat = unit((q - skull.mid) * (1, 1, 0))
            o = np.where(free[:, None], unit(out + flat * 0.6), o)
        d = unit(q - p)
        p, out = q, o
        path.append(p)
        up.append(out)
    return settle(skull, np.stack(path, 1), np.stack(up, 1), np.outer(high, np.interp(np.linspace(0, 1, n), [0, 0.45, 1], lift)).ravel(), front if fall is not None else None)


def settle(skull, path, up, off, front):
    """Takes the kinks out of paths, and keeps them out of the head and the shoulders."""
    m, n = path.shape[:2]
    for turn in range(7 if front is not None else 2):
        path[:, 1:-1] = (path[:, :-2] + 2 * path[:, 1:-1] + path[:, 2:]) / 4
        up[:, 1:-1] = unit(up[:, :-2] + 2 * up[:, 1:-1] + up[:, 2:])
        if front is None or turn % 3 == 2 or turn == 6:
            p = path.reshape(-1, 3)
            q, o = skull.on(p, np.zeros(len(p)))
            deep = off * 0.8 - ((p - q) * o).sum(1)
            p = p + o * (np.clip(deep, 0, 0.02) * (np.linalg.norm(p - q, axis=1) < 0.06))[:, None]
            if front is not None:
                p = skull.clear(p, 0.005 + off * 0.4, np.repeat(front, n))
            path = p.reshape(m, n, 3)
    return path, up


def ribbon(paths, ups, wide, strip, tips=0.45, seed=1, shape=None):
    """Flat strips. Returns positions, normals, uv, depth (0 at the root, 1 at the tip) and triangles."""
    m, n = paths.shape[:2]
    r = np.random.default_rng(seed)
    t = np.linspace(0, 1, n)
    along = unit(np.gradient(paths, axis=1))
    side = unit(np.cross(along, ups))
    out = np.cross(side, along)
    w = np.broadcast_to(np.asarray(wide, float), m)[:, None] * np.interp(t, *(shape or ([0, 0.12, 0.6, 1], [0.75, 1, 1, tips])))[None]
    strip = np.broadcast_to(strip, m)
    flip = np.where(r.random(m) < 0.5, -1, 1)[:, None]
    # A little turn about its own line, so that not all of them lie like shingles.
    turn = r.uniform(-0.35, 0.35, m)[:, None, None] * t[None, :, None]
    side, out = unit(side + out * turn), unit(out - side * turn)
    P, N, U = [], [], []
    for x in (-1, 1):
        P.append(paths + side * (w * x / 2)[..., None])
        # Mostly shaded as the whole head of hair, only a little as single strips, or they would look like scales.
        N.append(unit(ups * 0.75 + (out + side * x * 0.6) * 0.35))
        u = (strip[:, None] + 0.5 + flip * x * 0.47) / STRIPS
        U.append(np.stack([np.broadcast_to(u, (m, n)), np.broadcast_to(1 - t, (m, n))], -1))
    stack = lambda q: np.stack(q, 2).reshape(m * n * 2, -1)
    i, k = (q.ravel() for q in np.meshgrid(np.arange(m), np.arange(n - 1), indexing='ij'))
    a = (i * n + k) * 2
    f = np.r_[np.c_[a, a + 1, a + 3], np.c_[a, a + 3, a + 2]]
    return stack(P), stack(N), stack(U), np.repeat(np.tile(t, m), 2), f


# --- two haircuts ---------------------------------------------------------------------------------------------------------
# Millimetres from the point between the eyes: x to the right, y forwards, z up.

# Height of the hairline by the direction seen from the middle of the head, in degrees from the front. The ears stand between 80 and 112.
LINE = {
    'nam': [(0, 63), (12, 64), (24, 65), (36, 62), (46, 52), (55, 36), (63, 16), (69, -6), (74, -20), (80, -20), (84, 2), (92, 12), (104, 10), (111, -8), (118, -34), (128, -52), (146, -62), (180, -66)],
    'nu': [(0, 61), (8, 65), (20, 65), (33, 58), (44, 44), (54, 28), (63, 14), (70, 4), (76, -5), (80, -2), (85, 8), (94, 11), (104, 8), (112, -10), (120, -34), (130, -50), (148, -58), (180, -58)],
}


def grown(q, who):
    """How far inside the hairline a spot of the head is, in millimetres of a head of ordinary size (negative: bare skin)."""
    a, z = bearing(q), q[:, 2]
    k = np.linspace(0, 180, 91)
    line = np.interp(k, *np.array(LINE[who], float).T)
    line[1:-1] = (line[:-2] + 2 * line[1:-1] + line[2:]) / 4
    # A degree is about 1.4 mm on the skin.
    d = cKDTree(np.c_[k * 1.4, line]).query(np.c_[a * 1.4, z])[0]
    return np.where(z > np.interp(a, k, line), d, -d)


def pick(points, n, r):
    """n of the points, spread out evenly."""
    p = points[r.permutation(len(points))[:4000]]
    out = [0]
    d = np.linalg.norm(p - p[0], axis=1)
    for _ in range(n - 1):
        k = int(np.argmax(d))
        out.append(k)
        d = np.minimum(d, np.linalg.norm(p - p[k], axis=1))
    return p[out]


class Style:
    """Strips for one head. Lengths and places in millimetres of a head of ordinary size; `size`: how much larger this one is."""

    def __init__(s, skull, eyes, who, size, seed=7):
        s.skull, s.eyes, s.size, s.r, s.parts = skull, np.asarray(eyes, float), size, np.random.default_rng(seed), []
        t = skull.v[grown(s.local(skull.v), who) > 2]
        # More places to root in than the mesh has corners.
        s.scalp = np.concatenate([t] + [skull.on(t + s.r.normal(0, 0.004, t.shape), np.zeros(len(t)))[0] for _ in range(3)])
        s.inside = grown(s.local(s.scalp), who)

    def mm(s, *p):
        return np.array(p, float) * s.size / 1000 + s.eyes

    def local(s, p):
        return (p - s.eyes) * 1000 / s.size

    def add(s, path, up, wide, strip, tips=0.45, shape=None):
        """Strips along paths given in metres; shape: how wide they are along the way, instead of the usual."""
        s.parts.append(ribbon(path, up, np.asarray(wide) * s.size / 1000, strip, tips, int(s.r.integers(1 << 30)), shape))

    def lay(s, roots, source, length, lift, wide, strip, tips=0.45, **k):
        """One layer combed over the skull."""
        path, up = comb(s.skull, roots, s.mm(*source), np.broadcast_to(np.asarray(length) * s.size / 1000, len(roots)), np.asarray(lift) * s.size / 1000, **k)
        s.add(path, up, wide, strip, tips)
        return path

    def throw(s, roots, way, length, rise, wide, strip, tips=0.45, n=7, low=2.0, high=30.0, fall=0.35):
        """Hair that stands up from its roots before it falls over: rise 0 lies down at once, 1 leaves the skin at a right angle.
        way: where each strip goes in the end; low, high: how near the scalp it may come and how far from it get, in millimetres."""
        m, k = len(roots), s.size / 1000
        way, rise = np.broadcast_to(np.asarray(way, float), (m, 3)), np.broadcast_to(np.asarray(rise, float), m)[:, None]
        step = (np.broadcast_to(np.asarray(length, float), m) * k / (n - 1))[:, None]
        p, o = s.skull.on(roots, np.full(m, 0.0010))
        flat = lambda d, o: unit(d - o * (d * o).sum(1, keepdims=True))
        up = unit(o * rise + flat(way, o) * (1.02 - rise))
        path, out = [p], [o]
        for i in range(1, n):
            t = i / (n - 1)
            g = smoothstep(0.0, 0.8, t)
            d = unit(up * (1 - g) + unit(flat(way, o) - o * fall * t) * g)
            p = p + d * step
            q, o = s.skull.on(p, np.zeros(m))
            h = ((p - q) * o).sum(1, keepdims=True)
            p = p + o * (np.clip(h, low * k * min(1, 3 * t), np.reshape(high, (-1, 1)) * k) - h)
            path.append(p)
            out.append(o)
        path, out = np.stack(path, 1), np.stack(out, 1)
        path[:, 1:-1] = (path[:, :-2] + 2 * path[:, 1:-1] + path[:, 2:]) / 4
        along = unit(np.gradient(path, axis=1))
        s.add(path, unit(out - along * (out * along).sum(-1, keepdims=True)), wide, strip, tips)

    def locks(s, inner, outer, n, lift, wide, strip, tips=0.45, loose=2.0, to=(), at=(0, 0.06, 0.14, 0.24, 0.36, 0.50, 0.66, 0.83, 1), wave=0.0):
        """Locks that hang between two lines, each a list of points in millimetres, at least `lift` above the skin.
        to: shares of the way between the lines where their tips gather; wave: how far they swing to either side on their way down."""
        a, b = (CubicSpline(np.linspace(0, 1, len(q)), np.array(q, float)) for q in (inner, outer))
        t = np.array(at)
        share = ((np.arange(n) + s.r.uniform(0.1, 0.9, n)) / n)[:, None]
        if len(to):
            to = np.asarray(to)[np.argmin(np.abs(share - np.asarray(to)), 1)][:, None] + s.r.normal(0, 0.03, (n, 1))
            share = share + (to - share) * 0.85 * smoothstep(0.30, 0.9, t)
        share = share.reshape(n, -1, 1)
        t = t[None] * s.r.uniform(0.80, 1.04, (n, 1))
        path = a(t) * (1 - share) + b(t) * share + s.r.normal(0, loose, (n, 1, 3)) * (t[..., None] + 0.15)
        path[..., 0] += wave * np.sin(8.5 * t + s.r.normal(0, 0.5, (n, 1))) * smoothstep(0.25, 0.8, t)
        p = path.reshape(-1, 3) * s.size / 1000 + s.eyes
        q, o = s.skull.on(p, np.zeros(len(p)))
        above = ((p - q) * o).sum(1)
        lift = (0.001 + lift / 1000 * smoothstep(0, 0.22, t)).ravel()
        p = p + o * (np.clip(lift - above, 0, 0.03) * (np.linalg.norm(p - q, axis=1) < 0.05))[:, None]
        p = p.reshape(path.shape)
        for _ in range(2):
            p[:, 1:-1] = (p[:, :-2] + 2 * p[:, 1:-1] + p[:, 2:]) / 4
        p = p.reshape(-1, 3)
        # They face away from the middle of the head.
        out = unit(unit(p - s.skull.mid - (0, 0, 0.02)) + 0.6 * o)
        s.add(p.reshape(path.shape), out.reshape(path.shape), wide, strip, tips)

    def mesh(s):
        n, out = 0, [[], [], [], [], []]
        for p in s.parts:
            for o, q in zip(out, (*p[:4], p[4] + n)):
                o.append(q)
            n += len(p[0])
        v, nn, uv, deep, f = (np.concatenate(o) for o in out)
        return dict(v=v, n=nn, uv=uv, deep=deep, f=f)


def far(p, line):
    """Distance to a polyline."""
    best = np.full(len(p), np.inf)
    for a, b in zip(line[:-1], line[1:]):
        t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
        best = np.minimum(best, np.linalg.norm(p - a - t[:, None] * (b - a), axis=1))
    return best


def swept(skull, eyes, size):
    """His: cropped at the sides, full on top, thrown up from the forehead and over to one side."""
    s = Style(skull, eyes, 'nam', size, 11)
    r, q = s.r, s.local(s.scalp)
    a = bearing(q) * np.where(q[:, 0] < 0, -1, 1)
    # Where the top begins: a parting on one side, the temple on the other.
    top = q[:, 2] > np.interp(q[:, 0], [-60, -40, 40, 60], [96, 50, 50, 74])
    turned = lambda way, n, by: np.stack([(lambda c, s_: np.array((way[0] * c - way[1] * s_, way[0] * s_ + way[1] * c, way[2])))(np.cos(g), np.sin(g)) for g in r.normal(0, by, n)])
    # The sides, short and close; further down only the scalp is painted.
    for n, long, wide, rise in ((40, 24, 15, 0.20), (32, 28, 12, 0.35)):
        p = pick(s.scalp[~top & (q[:, 2] > 44) & (s.inside > 6)], n, r)
        s.throw(p, turned((0, -0.75, -0.65), n, 0.3), long * r.uniform(0.8, 1.2, n), rise, wide, r.choice((0, 1), n), 0.6, n=3, low=1.2, high=5)
    # The top, layer on layer, higher towards the forehead.
    part = np.array([(-46, 24, 62), (-48, -20, 86), (-42, -70, 98), (-28, -112, 90)], float)
    for n, lift, long, wide, kinds, loose in ((40, (1, 9, 6), 66, 25, (0,), 0.12), (44, (2, 15, 11), 78, 21, (0, 1), 0.22), (44, (3, 21, 17), 86, 16, (0, 1, 1), 0.32), (22, (3, 25, 23), 88, 12, (2, 3), 0.5)):
        p = pick(s.scalp[top & (s.inside > 4)], n, r)
        u = s.local(p)
        high = np.interp(u[:, 1], [-150, -100, -30, 20], [0.25, 0.5, 0.9, 1.1]) * np.interp(far(u, part), [0, 26], [0.5, 1])
        s.lay(p, part, long * r.uniform(0.85, 1.15, n) * np.interp(u[:, 1], [-130, -100, 0], [0.35, 0.65, 1]), lift, wide * r.uniform(0.85, 1.15, n), r.choice(kinds, n), 0.5, n=6, sweep=(0.35 + r.uniform(-loose, loose), -0.95, 0), high=high)
    # Along the forehead, side by side, thrown up before they fall over; the last ones apart from each other.
    rim = np.flatnonzero((s.inside > 1.5) & (s.inside < 6) & (np.abs(a) < 62))
    for n, long, wide, kinds, rise, loose in ((15, 92, 23, (0,), 0.60, 0.08), (15, 98, 18, (0, 1), 0.72, 0.16), (13, 100, 14, (1, 2), 0.80, 0.26), (8, 100, 10, (3,), 0.84, 0.30)):
        turn = np.linspace(-46, 50, n) + r.uniform(-3, 3, n)
        p = s.scalp[[rim[np.argmin(np.abs(a[rim] - k))] for k in turn]]
        # Flat beside the parting, or one would look through under it.
        much = np.interp(turn, [-46, -32, -8, 25, 50], [0.15, 0.40, 1, 1, 0.45])
        s.throw(p, turned((0.62, -0.75, 0), n, loose), long * r.uniform(0.88, 1.08, n) * np.interp(turn, [-46, -20, 30, 50], [0.8, 1, 0.9, 0.6]), rise * much, wide * r.uniform(0.85, 1.15, n), r.choice(kinds, n), 0.4, n=8, low=7, high=8 + 22 * much, fall=0.5)
    return s.mesh()


def ponytail(skull, eyes, size):
    """Hers: combed up loosely and tied high, a big wavy tail, long locks that have come loose on both sides of the face."""
    s = Style(skull, eyes, 'nu', size, 5)
    r = s.r
    knot = skull.on(s.mm((0, -134, 92)), [0.010])[0][0]
    # From the hairline to the knot: the way over the skull, full over the forehead and at the crown, close at the neck.
    a = bearing(s.local(s.scalp))
    rim = np.flatnonzero((s.inside > 1) & (s.inside < 7))
    side = np.where(s.local(s.scalp)[:, 0] < 0, -1, 1)

    def back(n, lift, wide, kinds, shift, loose=0.12):
        turn = (np.arange(n) + 0.5 + shift) / n * 360 - 180
        i = [rim[np.argmin(np.abs(a[rim] * side[rim] - k))] for k in turn]
        p, t = s.scalp[i], np.linspace(0, 1, 8)
        path = p[:, None] * (1 - t[:, None]) + knot * t[:, None]
        # Beside the ear and behind it they go up first.
        path[..., 2] += (0.030 * np.sin(np.pi * t) * smoothstep(60, 110, np.abs(turn))[:, None]) * s.size
        full = np.interp(np.abs(turn), [0, 55, 100, 180], [1.0, 0.85, 0.50, 0.45])
        over = np.interp(t, [0, 0.12, 0.5, 0.88, 1], [0.5, *lift, 4]) * s.size / 1000
        v, o = skull.on(path.reshape(-1, 3), np.tile(over, n) * np.repeat(full * (1 + r.uniform(-loose, loose, n)), 8))
        v, o = v.reshape(path.shape), o.reshape(path.shape)
        for _ in range(2):
            v[:, 1:-1] = (v[:, :-2] + 2 * v[:, 1:-1] + v[:, 2:]) / 4
        s.add(v, o, wide * r.uniform(0.9, 1.1, n), r.choice(kinds, n), shape=([0, 0.1, 0.45, 1], [0.8, 1, 0.85, 0.30]))
    back(34, (4, 12, 8), 35, (0,), 0)
    back(34, (6, 16, 11), 26, (0, 1), 0.5)
    back(24, (7, 19, 13), 14, (1, 2), 0.25, 0.25)
    back(16, (8, 23, 16), 9, (3,), 0.6, 0.35)
    # The tail: up from the knot, over, and down the back in a long bow, fullest in its middle. Its strips run in waves, those next to each
    # other in nearly the same.
    line = CubicSpline([0, 0.07, 0.17, 0.31, 0.48, 0.65, 0.82, 1], np.array([(0, 8, -12), (0, -16, 14), (0, -50, 22), (4, -86, -14), (9, -96, -80), (4, -90, -152), (-7, -78, -224), (-14, -70, -296)], float))
    full = lambda t: np.interp(t, [0, 0.07, 0.20, 0.42, 0.66, 0.86, 1], [12, 16, 37, 45, 40, 28, 12])
    for n, out, wide, kinds, end in ((13, 0.42, 40, (0,), 0.92), (19, 0.78, 32, (0, 1), 0.98), (18, 1.0, 23, (0, 1, 1, 2), 1.02), (10, 1.07, 13, (2, 3), 1.06)):
        turn = (np.arange(n) + r.uniform(-0.3, 0.3, n)) / n * 2 * np.pi
        last = end * r.uniform(0.80, 1.02, n)
        t = np.array([0, 0.04, 0.10, 0.18, 0.27, 0.38, 0.50, 0.62, 0.75, 0.88, 1])[None] * last[:, None]
        c, way = line(t), unit(line(t, 1))
        e1 = np.broadcast_to(np.array((1.0, 0, 0)), way.shape)
        e2 = unit(np.cross(way, e1))
        swing = 0.40 * np.sin(6.5 * t + 1.0) * t
        o = unit(e1 * np.cos(turn[:, None] + swing)[..., None] + e2 * np.sin(turn[:, None] + swing)[..., None])
        phase = (0.8 * np.sin(2 * turn + 0.6) + r.normal(0, 0.22, n))[:, None]
        swell, turned = smoothstep(0.10, 0.45, t), 14.0 * t + phase
        p = c + o * (full(t) * out * (1 + 0.22 * swell * np.sin(turned)))[..., None] + e1 * (14.0 * swell * np.sin(turned + 0.9))[..., None] + e2 * (6.0 * swell * np.cos(turned))[..., None]
        p = p * s.size / 1000 + knot
        p = skull.clear(p.reshape(-1, 3), 0.006, -np.ones(p.shape[0] * p.shape[1])).reshape(p.shape)
        s.add(p, o, wide * r.uniform(0.85, 1.15, n), r.choice(kinds, n), shape=([0, 0.10, 0.3, 0.7, 1], [0.35, 0.6, 1, 0.95, 0.40]))
    # Wound round the knot.
    k = np.linspace(0, 2 * np.pi, 9)
    way = unit(line(0.05, 1))
    e2 = np.cross(way, (1.0, 0, 0))
    o = np.outer(np.cos(k), (1.0, 0, 0)) + np.outer(np.sin(k), e2)
    s.add((knot + way * 0.004 * s.size + o * 0.0175 * s.size)[None], o[None], [18], [0], shape=([0, 1], [1, 1]))
    # What has come loose: from a parting over the forehead to both sides, beside the eyes, down to the jaw. Strips thin out towards their
    # ends, so these lines go on further than what one sees of them.
    for inner, outer, to, many, wave in ((((5, 0, 84), (-14, 33, 82), (-37, 37, 64), (-55, 25, 34), (-66, 13, -4), (-68, 6, -46), (-62, 8, -90), (-56, 12, -132)),
                                          ((2, -34, 103), (-22, -2, 102), (-50, 8, 82), (-69, -1, 46), (-77, -10, 4), (-79, -14, -40), (-74, -12, -84), (-66, -8, -126)), (0.12, 0.50, 0.88), (8, 8, 7), 6.0),
                                         (((9, 0, 84), (28, 31, 81), (48, 32, 61), (61, 20, 30), (69, 10, -6), (70, 4, -44), (66, 4, -82)),
                                          ((14, -34, 103), (42, -4, 97), (62, -4, 72), (73, -12, 36), (79, -18, 0), (81, -22, -36), (79, -22, -72)), (0.16, 0.62, 0.90), (7, 7, 6), 5.0)):
        for n, wide, kinds, lift, loose in zip(many, (14, 9, 6), ((0, 1), (1, 2), (3,)), (6, 11, 15), (1.5, 3.0, 5.5)):
            s.locks(inner, outer, n, lift, wide * r.uniform(0.8, 1.2, n), r.choice(kinds, n), 0.18, loose, to, wave=wave)
    # A few over the forehead.
    s.locks(((3, 4, 86), (-4, 38, 78), (-15, 45, 52), (-26, 41, 24), (-33, 36, 2)), ((8, 2, 86), (16, 38, 79), (24, 44, 54), (33, 38, 28), (39, 32, 8)), 6, 12, 7 * r.uniform(0.7, 1.2, 6), r.choice((2, 3, 3), 6), 0.30, 3.0, (0.05, 0.95), wave=2.0,
            at=(0, 0.12, 0.28, 0.46, 0.64, 0.82, 1))
    # Thin ones in front of the ears and at the neck.
    for x in (-1, 1):
        s.locks(((60 * x, -64, 46), (68 * x, -47, 16), (72 * x, -42, -10), (73 * x, -44, -34), (70 * x, -42, -60), (65 * x, -38, -84)), ((63 * x, -80, 44), (71 * x, -63, 14), (75 * x, -60, -12), (76 * x, -60, -34), (73 * x, -56, -56), (68 * x, -50, -76)),
                6, 3, 7 * r.uniform(0.8, 1.2, 6), r.choice((1, 2, 3), 6), 0.25, 1.5, wave=4.0, at=(0, 0.12, 0.28, 0.46, 0.64, 0.82, 1))
        s.locks(((30 * x, -146, -46), (32 * x, -150, -68), (30 * x, -146, -94)), ((52 * x, -128, -38), (54 * x, -132, -58), (50 * x, -130, -82)), 3, 3, 7 * r.uniform(0.8, 1.2, 3), r.choice((2, 3), 3), 0.35, 2.0, at=(0, 0.25, 0.5, 0.75, 1))
    return s.mesh()
