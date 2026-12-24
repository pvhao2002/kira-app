"""Hair as strips of strands that follow the way it is combed over the skull, and the picture of strands on them."""
import cv2
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree

from face import smoothstep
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
            t = np.linspace(0.07 * r.random(), 1 - short * r.random() * (0.45 + 0.55 * abs(u)), 40)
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


def ribbon(paths, ups, wide, strip, tips=0.45, seed=1):
    """Flat strips. Returns positions, normals, uv, depth (0 at the root, 1 at the tip) and triangles."""
    m, n = paths.shape[:2]
    r = np.random.default_rng(seed)
    t = np.linspace(0, 1, n)
    along = unit(np.gradient(paths, axis=1))
    side = unit(np.cross(along, ups))
    out = np.cross(side, along)
    w = np.broadcast_to(np.asarray(wide, float), m)[:, None] * np.interp(t, [0, 0.12, 0.6, 1], [0.75, 1, 1, tips])[None]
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

def grown(q, ear):
    """How far inside the hairline a spot of the head is, in millimetres (negative: bare skin). ear: its back, its front, its top."""
    x, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]
    back, front, top = ear
    # From the nape around the ear, down in front of it and up to the temple.
    line = np.array([(-300, -78), (back - 40, -76), (back - 14, -62), (back - 2, -30), (back + 2, top - 8), (back + 9, top + 5), (front - 2, top + 6), (front + 1, top - 2),
                     (front + 2.5, top - 24), (front + 14, top - 22), (front + 20, top + 14), (front + 27, top + 32), (front + 36, top + 46), (front + 52, top + 55)], float)
    side = z - np.interp(y, line[:, 0], line[:, 1])
    fore = z - (74 - 0.0072 * x ** 2)
    return np.where(y > front + 36, fore, np.minimum(side, np.where(y > front + 22, fore + 12, 1e3)))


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
    def __init__(s, skull, eyes, ear, seed=7):
        s.skull, s.eyes, s.r, s.parts = skull, np.asarray(eyes, float), np.random.default_rng(seed), []
        q = (skull.v - s.eyes) * 1000
        t = skull.v[grown(q, ear) > 2]
        # More places to root in than the mesh has corners.
        s.scalp = np.concatenate([t] + [skull.on(t + s.r.normal(0, 0.004, t.shape), np.zeros(len(t)))[0] for _ in range(3)])

    def mm(s, *p):
        return np.array(p, float) / 1000 + s.eyes

    def local(s, p):
        return (p - s.eyes) * 1000

    def lay(s, roots, source, length, lift, wide, strip, tips=0.45, end=None, wave=None, at=None, **k):
        """One layer, in millimetres. end: the height it is cut at, whatever length that takes; wave: how wide its waves swing and how
        long they are once it hangs, and how far strips spread there; at: where along it a waving strip has corners."""
        go = lambda long: comb(s.skull, roots, s.mm(*source), long, np.asarray(lift) / 1000, **k)
        long = np.broadcast_to(np.asarray(length) / 1000, len(roots))
        if end is not None:
            long = np.maximum(long + go(long)[0][:, -1, 2] - s.eyes[2] - np.asarray(end) / 1000, 0.08)
        path, up = go(long)
        if wave:
            # Neighbours swing together, the two sides of the head against each other; wider towards the tips.
            swing, period, loose = wave
            down = np.clip(s.eyes[2] - 0.030 - path[..., 2], 0, None)
            turn = 2 * np.pi * down / (period / 1000) + s.r.normal(0, 0.22, len(path))[:, None] + 3.0 * np.abs(path[:, -1:, 1] - s.eyes[1]) / 0.1
            free = smoothstep(0.0, 0.18, down)
            # Down the middle of the back the two sides meet and may not part.
            free = free * smoothstep(-0.010, 0.050, np.abs(path[:, -1:, 0] - s.eyes[0]))
            flat = unit(up * (1, 1, 0))
            side = np.cross(flat, (0, 0, 1.0)) * np.where(path[:, -1:, :1] < s.eyes[0], -1, 1)
            aside, out = s.r.normal(0, loose / 1000, (len(path), 1)), np.abs(s.r.normal(0, loose / 1000, (len(path), 1))) * 0.6
            path = path + side * (free * (swing / 1000 * np.sin(turn) + aside))[..., None] + flat * (free * (swing / 1000 * 0.55 * (1 + np.cos(turn)) + out))[..., None]
            # Shaded across its own direction, or strips that hang side by side would mirror different things.
            along = unit(np.gradient(path, axis=1))
            up = unit(up - along * (up * along).sum(-1, keepdims=True))
            at = np.array(at) * (path.shape[1] - 1)
            k = np.minimum(at.astype(int), path.shape[1] - 2)
            path, up = (q[:, k] + (q[:, k + 1] - q[:, k]) * (at - k)[:, None] for q in (path, up))
        s.parts.append(ribbon(path, up, np.asarray(wide) / 1000, strip, tips, int(s.r.integers(1 << 30))))
        return path

    def locks(s, inner, outer, n, lift, wide, strip, tips=0.45, loose=2.0):
        """Locks that hang between two lines, each a list of points in millimetres, at least `lift` above the skin."""
        a, b = (CubicSpline(np.linspace(0, 1, len(q)), np.array(q, float)) for q in (inner, outer))
        t = np.array([0, 0.05, 0.11, 0.18, 0.26, 0.35, 0.45, 0.56, 0.67, 0.78, 0.89, 1])
        share = ((np.arange(n) + s.r.uniform(0.1, 0.9, n)) / n)[:, None, None]
        path = a(t) * (1 - share) + b(t) * share + s.r.normal(0, loose, (n, 1, 3)) * (t[:, None] + 0.15)
        p = path.reshape(-1, 3) / 1000 + s.eyes
        q, o = s.skull.on(p, np.zeros(len(p)))
        above = ((p - q) * o).sum(1)
        lift = np.tile(0.001 + lift / 1000 * smoothstep(0, 0.22, t), n)
        p = p + o * (np.clip(lift - above, 0, 0.03) * (np.linalg.norm(p - q, axis=1) < 0.05))[:, None]
        p = p.reshape(path.shape)
        for _ in range(2):
            p[:, 1:-1] = (p[:, :-2] + 2 * p[:, 1:-1] + p[:, 2:]) / 4
        p = p.reshape(-1, 3)
        # They face away from the middle of the head.
        out = unit(unit(p - s.skull.mid - (0, 0, 0.02)) + 0.6 * o)
        s.parts.append(ribbon(p.reshape(path.shape), out.reshape(path.shape), np.asarray(wide) / 1000, strip, tips, int(s.r.integers(1 << 30))))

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


def long_cut(skull, eyes, ear):
    """Down over the chest in wide waves, parted on one side and swept over to the other, with a fringe like a curtain."""
    s = Style(skull, eyes, ear)
    r = s.r
    part = np.array([(24, 58, 50), (24, 0, 84), (20, -40, 106), (12, -70, 114), (0, -108, 112)], float)
    q = s.local(s.scalp)
    d = far(q, part)
    deep = dict(tips=0.6, curl=0.10, fall=eyes[2] - 0.012, n=24, face=s.eyes, wave=(27, 150, 9), at=(0, 0.05, 0.13, 0.24, 0.38, 0.52, 0.62, 0.72, 0.82, 0.91, 1))
    # What is seen has more corners where it bends: over the skull and in the waves.
    fine = {**deep, 'at': (0, 0.04, 0.09, 0.15, 0.22, 0.30, 0.40, 0.50, 0.57, 0.64, 0.705, 0.77, 0.83, 0.89, 0.945, 1)}
    # Longest behind, a little shorter beside the face.
    end = lambda p, loose: np.interp(s.local(p)[:, 1], [-90, -40], [-345, -318]) + r.uniform(-loose, loose, len(p))
    # Below, for fullness. No ends show where the hair fans out behind the parting.
    clear = (q[:, 1] > -55) | (q[:, 2] < 86)
    for lo, hi, n, lift, long, wide in ((78, 135, 15, (1, 7, 9), 340, 41), (40, 78, 18, (1, 11, 13), 400, 39), (12, 44, 16, (1, 16, 17), 440, 37)):
        p = pick(s.scalp[(d > lo) & (d < hi) & clear], n, r)
        s.lay(p, part, long, lift, wide * r.uniform(0.85, 1.15, n), 0, end=end(p, 16), **deep)
    # Down the middle of the back, where the two halves would leave a gap.
    p = pick(s.scalp[(np.abs(q[:, 0]) < 34) & (q[:, 1] < -100) & (q[:, 2] > 10) & clear], 7, r)
    s.lay(p, [(0, -50, 125), (0, -52, 125)], 380, (1, 14, 14), 34, 0, end=end(p, 16), **deep)
    # What covers it all, side by side from the parting and around its end.
    t = np.linspace(0.235, 0.97, 11)                # from the hairline on
    line = np.stack([np.interp(t, (0, 0.36, 0.64, 0.82, 1), part[:, k]) for k in range(3)], 1)
    turn = np.radians(np.linspace(-82, 82, 11))
    p = np.concatenate([line + (-7, 0, 0), line + (7, 0, 0), part[-1] + 8 * np.c_[np.sin(turn), -np.cos(turn), 0 * turn]])
    p = skull.on(p / 1000 + s.eyes, np.zeros(len(p)))[0]
    s.lay(p, part, 440, (2, 21, 22), 40 * r.uniform(0.9, 1.1, len(p)), 0, end=end(p, 16), **fine)
    # Loose strands.
    p = pick(s.scalp[(d > 2) & (d < 12)], 10, r)
    s.lay(p, part, 420, (2, 24, 27), 22, np.where(r.random(10) < 0.5, 2, 3), end=end(p, 34) + 18, **{**fine, 'tips': 0.45, 'curl': 0.2})
    # The fringe: from the parting to both sides, past the corner of the eye, to the cheek and the jaw.
    for inner, outer in ((((22, -8, 76), (2, 13, 70), (-22, 20, 54), (-43, 13, 33), (-56, 4, 8), (-61, 1, -22), (-60, -1, -54), (-57, -4, -84), (-65, -11, -110)),
                          ((18, -40, 106), (-8, -12, 100), (-36, -6, 80), (-58, -14, 52), (-71, -18, 20), (-79, -20, -15), (-79, -20, -56), (-75, -20, -98), (-83, -26, -134))),
                         (((26, -8, 76), (38, 9, 66), (50, 6, 42), (58, 2, 14), (61, 1, -16), (60, -1, -46), (57, -4, -76), (65, -11, -104)),
                          ((24, -38, 104), (46, -14, 84), (62, -16, 54), (73, -18, 20), (79, -20, -15), (79, -20, -56), (75, -20, -98), (83, -26, -134)))):
        for n, wide, kinds, lift, loose in ((7, 21, (0, 1), 9, 1.5), (5, 15, (1, 2), 13, 3.0), (2, 11, (3,), 16, 4.0)):
            s.locks(inner, outer, n, lift, wide * r.uniform(0.85, 1.15, n), r.choice(kinds, n), 0.5, loose)
    return s.mesh()


def short_cut(skull, eyes, ear):
    """Short at the sides, where the scalp is only painted, longer on top, combed forward and to one side."""
    s = Style(skull, eyes, ear, 11)
    r = s.r
    q = s.local(s.scalp)
    top = [(6, -40, 118), (4, -70, 120), (0, -110, 112)]
    d = far(q, np.array(top, float))
    for lo, hi, n, lift, long, wide, kinds in ((66, 104, 56, (1, 4, 3), 32, 15, (0, 1, 2)), (44, 74, 56, (3, 10, 8), 46, 16, (0, 1, 2)), (50, 84, 32, (4, 12, 11), 46, 13, (2, 3))):
        p = pick(s.scalp[(d > lo) & (d < hi) & (q[:, 2] < 88) & (q[:, 1] > ear[0] - 12)], n, r)
        s.lay(p, top, long * r.uniform(0.75, 1.2, n), lift, wide, r.choice(kinds, n), tips=0.7, n=4, sweep=(0, -0.5, 0))
    m = (q[:, 2] > 72) & (d < 72)
    crown = [(-26, -122, 104), (-25, -120, 104)]
    for n, lift, long, wide, kinds in ((46, (0, 10, 10), 70, 22, (0,)), (50, (0, 16, 15), 86, 17, (0, 1)), (46, (0, 21, 20), 93, 15, (1, 2)), (30, (0, 24, 26), 99, 14, (2, 3))):
        p = pick(s.scalp[m], n, r)
        # Close to the skin where it parts at the crown, and behind it.
        high = np.clip(np.linalg.norm(s.local(p) - crown[0], axis=1) / 56, 0.26, 1) * np.interp(s.local(p)[:, 1], [-128, -96], [0.5, 1])
        s.lay(p, crown, long * r.uniform(0.72, 1.15, n), lift, wide * r.uniform(0.8, 1.2, n), r.choice(kinds, n), n=6, sweep=(0.9 + r.uniform(-0.4, 0.4), 0.4, 0), tips=0.65, high=high)
    return s.mesh()
