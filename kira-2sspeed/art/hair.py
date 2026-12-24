"""Hair as strips of strands that follow the way it is combed over the skull, and the picture of strands on them."""
import cv2
import numpy as np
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
    front = np.where(p[:, 1] > skull.mid[1] + 0.004, 1.0, -1.0)
    for k in range(1, n):
        t = k / (n - 1)
        off = np.interp(t, [0, 0.45, 1], lift) * high
        w = away(p) + np.asarray(sweep, float) * 0.05
        w = unit(w - out * (w * out).sum(1, keepdims=True) + 1e-9)
        d = unit(d + w * 0.8)
        q, o = skull.on(p + d * ds[:, None], off)
        if fall is not None:
            free |= (p[:, 2] < fall) | (o[:, 2] < -0.12)
            g = unit(d * (1, 1, 1) + (0, 0, -0.75))
            h = p + g * ds[:, None]
            h[:, :2] += unit(out * (1, 1, 0))[:, :2] * (curl * (t - 0.5) * ds)[:, None]
            if face is not None:
                # Beside the face, not over it.
                e = h - face
                edge = np.interp(-e[:, 2], [-0.03, 0.03, 0.10, 0.16, 0.24], [0.060, 0.066, 0.058, 0.066, 0.070]) * smoothstep(-0.075, -0.045, e[:, 1])
                way = np.sign(roots[:, 0] - face[0])
                h[:, 0] = np.where(np.abs(e[:, 0]) < edge, face[0] + way * edge, h[:, 0])
            h = skull.clear(h, 0.009 + off * 0.6, front)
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

    def lay(s, roots, source, length, lift, wide, strip, tips=0.45, end=None, **k):
        """One layer, in millimetres. end: the height it is cut at, whatever length that takes."""
        go = lambda long: comb(s.skull, roots, s.mm(*source), long, np.asarray(lift) / 1000, **k)
        long = np.broadcast_to(np.asarray(length) / 1000, len(roots))
        if end is not None:
            long = np.maximum(long + go(long)[0][:, -1, 2] - s.eyes[2] - np.asarray(end) / 1000, 0.08)
        path, up = go(long)
        s.parts.append(ribbon(path, up, np.asarray(wide) / 1000, strip, tips, int(s.r.integers(1 << 30))))
        return path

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
    """Past the shoulders, parted a little off the middle, with a light fringe."""
    s = Style(skull, eyes, ear)
    r = s.r
    part = [(-13, 60, 40), (-12, 0, 80), (-11, -40, 105), (-9, -70, 114), (-6, -108, 112)]
    q = s.local(s.scalp)
    d = far(q, np.array(part, float))
    deep = dict(fall=eyes[2] - 0.012, n=10, face=s.eyes)
    # Nearly one length; shorter beside the face.
    end = lambda p, loose: np.interp(s.local(p)[:, 1], [-90, -40], [-262, -232]) + r.uniform(-loose, loose, len(p))
    for lo, hi, n, lift, long, wide, kind in ((78, 125, 30, (1, 7, 7), 270, 32, 0), (44, 76, 34, (2, 12, 11), 330, 30, 0), (4, 38, 40, (2, 16, 14), 375, 28, 0), (6, 60, 26, (2, 19, 18), 375, 22, 1)):
        p = pick(s.scalp[(d > lo) & (d < hi)], n, r)
        s.lay(p, part, long, lift, wide * r.uniform(0.85, 1.15, n), kind, tips=0.8, end=end(p, 9), curl=0.10, **deep)
    # Down the middle of the back, where the two halves would leave a gap.
    p = pick(s.scalp[(np.abs(q[:, 0]) < 34) & (q[:, 1] < -100) & (q[:, 2] > 10)], 12, r)
    s.lay(p, [(0, -50, 125), (0, -52, 125)], 300, (1, 13, 12), 30, 0, tips=0.8, end=end(p, 9), curl=0.10, **deep)
    p = pick(s.scalp[(d > 12) & (d < 90)], 16, r)
    s.lay(p, part, 360, (3, 22, 22), 22, np.where(r.random(16) < 0.5, 2, 3), end=end(p, 26) + 14, curl=0.2, **deep)
    # The fringe, thin enough to see the brows through it.
    for n, wide, kinds, long, lift in ((9, 17, (1, 2), 76, (1, 12, 8)), (20, 14, (2,), 88, (2, 13, 9)), (14, 14, (3,), 92, (2, 15, 11))):
        p = pick(s.scalp[(np.abs(q[:, 0]) < 35) & (q[:, 1] > -42) & (q[:, 2] > 80)], n, r)
        x = s.local(p)[:, 0]
        s.lay(p, [(0, -62, 116), (0, -60, 116)], long + 0.012 * x ** 2 + r.uniform(-5, 5, n), lift, wide, r.choice(kinds, n), tips=0.75, n=7)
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
