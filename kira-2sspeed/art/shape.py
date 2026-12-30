"""Small modelling kit. A shape is a function f(x, y, z) that is negative inside; `solid` turns it into triangles with
exact normals, `cut` splits triangles along any other function. Metres; x right, y forward, z up."""
import ctypes as C
import numpy as np
from meshoptimizer._loader import lib
from scipy.interpolate import CubicSpline, PchipInterpolator
from skimage.measure import marching_cubes


# 1 for the model next to the camera; below 0.5 small parts are left out and the rest gets coarser.
DETAIL = 1.0


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def curve(*pts):
    """Smooth function through (t, value) points, flat outside."""
    t, v = np.array(sorted(pts), float).T
    p = PchipInterpolator(t, v)
    return lambda q: p(np.clip(q, t[0], t[-1])).astype(np.float32)


def loop(pts, n=360, sharp=()):
    """Closed smooth outline through points; indexes in `sharp` stay corners."""
    pts = np.array(pts, float)
    m = len(pts)
    if not sharp:
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.r_[pts, pts[:1]], axis=0), axis=1))]
        c = CubicSpline(s, np.r_[pts, pts[:1]], bc_type='periodic')
        return c(np.linspace(0, s[-1], n, endpoint=False))
    sharp = sorted(sharp)
    out = []
    for a, b in zip(sharp, sharp[1:] + [sharp[0] + m]):
        seg = pts[[i % m for i in range(a, b + 1)]]
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(seg, axis=0), axis=1))]
        k = max(2, int(n * (b - a) / m))
        c = CubicSpline(s, seg, bc_type='natural') if len(seg) > 2 else (lambda q, s=s, seg=seg: seg[0] + (seg[1] - seg[0]) * (q / s[1])[:, None])
        out.append(c(np.linspace(0, s[-1], k, endpoint=False)))
    return np.concatenate(out)


class Flat:
    """Signed distance to a closed outline in a plane, tabulated and read back smoothly."""

    def __init__(self, outline, step=0.006, pad=0.12):
        o = np.asarray(outline, float)
        self.lo, self.step = o.min(0) - pad, step
        size = np.ceil((o.max(0) + pad - self.lo) / step).astype(int) + 1
        u, v = [self.lo[i] + step * np.arange(size[i]) for i in (0, 1)]
        U, V = np.meshgrid(u, v, indexing='ij')
        d2, odd = np.full(U.shape, 1e9), np.zeros(U.shape, bool)
        for a, b in zip(o, np.roll(o, -1, 0)):
            e = b - a
            t = np.clip(((U - a[0]) * e[0] + (V - a[1]) * e[1]) / max(1e-12, e @ e), 0, 1)
            d2 = np.minimum(d2, (U - a[0] - t * e[0]) ** 2 + (V - a[1] - t * e[1]) ** 2)
            if a[1] != b[1]:
                odd ^= ((a[1] > V) != (b[1] > V)) & (U < (b[0] - a[0]) * (V - a[1]) / (b[1] - a[1]) + a[0])
        self.d = (np.sqrt(d2) * np.where(odd, -1, 1)).astype(np.float32)

    def __call__(self, u, v):
        n = self.d.shape
        a = np.clip((u - self.lo[0]) / self.step, 0, n[0] - 1.001)
        b = np.clip((v - self.lo[1]) / self.step, 0, n[1] - 1.001)
        i, j = a.astype(np.int32), b.astype(np.int32)
        a, b = a - i, b - j
        d = self.d
        inside = (d[i, j] * (1 - a) + d[i + 1, j] * a) * (1 - b) + (d[i, j + 1] * (1 - a) + d[i + 1, j + 1] * a) * b
        # Beyond the table: at least as far as the table's edge.
        ou = np.maximum(np.maximum(self.lo[0] - u, u - self.lo[0] - self.step * (n[0] - 1)), 0)
        ov = np.maximum(np.maximum(self.lo[1] - v, v - self.lo[1] - self.step * (n[1] - 1)), 0)
        return inside + ou + ov


def ridge(q, w):
    """A fold: 1 on the line q = 0, falling off over w, with a rounded crest."""
    return np.maximum(0, 1 - np.sqrt(q * q + 1.6e-5) / w) ** 1.3


def box(x, y, z, c, h, r=0.0):
    q = [np.abs(p - a) - b + r for p, a, b in zip((x, y, z), c, h)]
    out = np.sqrt(sum(np.maximum(k, 0) ** 2 for k in q))
    return out + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r


def blob(x, y, z, c, r):
    """Ellipsoid, distance-like near the surface."""
    q = [(p - a) / b for p, a, b in zip((x, y, z), c, r)]
    k = np.sqrt(sum(p * p for p in q)) + 1e-9
    g = np.sqrt(sum((p / b) ** 2 for p, b in zip(q, r))) + 1e-9
    return (k - 1) * k / g


def rod(x, y, z, a, b, ra, rb=None):
    a, b = np.array(a, float), np.array(b, float)
    rb = ra if rb is None else rb
    e = b - a
    t = np.clip(((x - a[0]) * e[0] + (y - a[1]) * e[1] + (z - a[2]) * e[2]) / (e @ e), 0, 1)
    return np.sqrt((x - a[0] - t * e[0]) ** 2 + (y - a[1] - t * e[1]) ** 2 + (z - a[2] - t * e[2]) ** 2) - (ra + (rb - ra) * t)


class Piece:
    """Triangles of one material that move together."""

    def __init__(self, v, f, n=None, mat='black', part=0, shape=None):
        self.v, self.f = np.asarray(v, float).reshape(-1, 3), np.asarray(f, np.int64).reshape(-1, 3)
        self.mat, self.part, self.shape = mat, part, shape
        self.n = smooth(self) if n is None else np.asarray(n, float)

    def copy(self, **k):
        p = Piece(self.v.copy(), self.f.copy(), self.n.copy(), self.mat, self.part, self.shape)
        p.__dict__.update(k)
        return p

    def moved(self, R=np.eye(3), t=(0, 0, 0)):
        R = np.asarray(R, float)
        f = self.f[:, ::-1] if np.linalg.det(R) < 0 else self.f
        return Piece(self.v @ R.T + np.asarray(t, float), f, self.n @ np.linalg.inv(R), self.mat, self.part).unit()

    def unit(self):
        self.n /= np.linalg.norm(self.n, axis=1, keepdims=True) + 1e-12
        return self

    def mirrored(self):
        return self.moved(np.diag([-1.0, 1, 1]))


def smooth(p, angle=None):
    """Area-weighted normals."""
    a, b, c = (p.v[p.f[:, i]] for i in range(3))
    fn = np.cross(b - a, c - a)
    n = np.zeros_like(p.v)
    for i in range(3):
        np.add.at(n, p.f[:, i], fn)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)


def crisp(p, angle=35):
    """Splits vertices where faces meet at more than `angle` degrees."""
    a, b, c = (p.v[p.f[:, i]] for i in range(3))
    fn = np.cross(b - a, c - a)
    area = np.linalg.norm(fn, axis=1)
    keep = area > 1e-12
    f, fn, area = p.f[keep], fn[keep], area[keep]
    u = fn / area[:, None]
    # Merge equal positions so that shading is smooth across them where it should be.
    _, first = np.unique(np.round(p.v, 5), axis=0, return_inverse=True)
    corner = first.reshape(-1)[f]
    order = np.argsort(corner, axis=None)
    groups = np.split(order, np.flatnonzero(np.diff(corner.reshape(-1)[order])) + 1)
    nf = np.zeros((len(f), 3, 3))
    lim = np.cos(np.radians(angle))
    for g in groups:
        tri = g // 3
        w = (u[tri] @ u[tri].T > lim).astype(float)
        nf[tri, g % 3] = w @ fn[tri]
    nf /= np.linalg.norm(nf, axis=2, keepdims=True) + 1e-12
    v = p.v[f].reshape(-1, 3)
    key = np.c_[np.round(v, 5), np.round(nf.reshape(-1, 3), 2)]
    _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return Piece(v[idx], inv.reshape(-1, 3), nf.reshape(-1, 3)[idx], p.mat, p.part)


def grad(f, v, h=0.0006):
    v = np.asarray(v, np.float64)
    g = np.empty_like(v)
    for i in range(3):
        d = np.zeros(3)
        d[i] = h
        g[:, i] = f(*(v + d).T) - f(*(v - d).T)
    return g / (2 * h)


_simplify = lib.meshopt_simplifyWithAttributes
_simplify.argtypes = [C.c_void_p, C.c_void_p, C.c_size_t, C.c_void_p, C.c_size_t, C.c_size_t, C.c_void_p, C.c_size_t, C.c_void_p, C.c_size_t,
                      C.c_void_p, C.c_size_t, C.c_float, C.c_uint, C.c_void_p]
_simplify.restype = C.c_size_t


def simplify(v, t, n, want, weight=0.03):
    """Down to about `want` triangles, keeping shape and shading."""
    n = np.ascontiguousarray(n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12), np.float32)
    v32, t32, w = np.ascontiguousarray(v, np.float32), np.ascontiguousarray(t, np.uint32), np.full(3, weight, np.float32)
    out = np.empty(t32.size, np.uint32)
    k = _simplify(out.ctypes.data, t32.ctypes.data, t32.size, v32.ctypes.data, len(v32), 12, n.ctypes.data, 12, w.ctypes.data, 3, None, int(want) * 3, 1.0, 0, None)
    used, inv = np.unique(out[:k], return_inverse=True)
    return v[used], inv.reshape(-1, 3)


_sloppy = lib.meshopt_simplifySloppy
_sloppy.argtypes = [C.c_void_p, C.c_void_p, C.c_size_t, C.c_void_p, C.c_size_t, C.c_size_t, C.c_size_t, C.c_float, C.c_void_p]
_sloppy.restype = C.c_size_t


def coarse(pieces, want, weld=0.003):
    """Whole model down to about `want` triangles, one mesh per material and part; for things only seen from afar."""
    groups = {}
    for p in tidy(pieces):
        groups.setdefault((p.mat, p.part), []).append(p)
    size = {k: sum(np.linalg.norm(np.cross(p.v[p.f[:, 1]] - p.v[p.f[:, 0]], p.v[p.f[:, 2]] - p.v[p.f[:, 0]]), axis=1).sum() for p in ps) for k, ps in groups.items()}
    total = sum(np.sqrt(a) for a in size.values())
    out = []
    for k, ps in groups.items():
        v, f, n, *_ = merge(ps)
        _, first, inv = np.unique(np.round(v / weld), axis=0, return_index=True, return_inverse=True)
        v, n, f = v[first], n[first], inv.reshape(-1)[f]
        f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
        share = max(12, want * np.sqrt(size[k]) / total)
        if len(f) > share:
            a, b = simplify(v, f, n, share, 0.004)
            if len(b) > share * 1.4:
                v32, t32, r = np.ascontiguousarray(v, np.float32), np.ascontiguousarray(f, np.uint32), np.empty(f.size, np.uint32)
                m = _sloppy(r.ctypes.data, t32.ctypes.data, t32.size, v32.ctypes.data, len(v32), 12, int(share) * 3, 1.0, None)
                used, inv = np.unique(r[:m], return_inverse=True)
                a, b = v[used], inv.reshape(-1, 3)
            v, f = a, b
        if len(f):
            out.append(crisp(Piece(v, f, None, k[0], k[1]), 50))
    return out


def solid(f, lo, hi, step, mat='black', part=0, tris=None, mirror=False):
    """`mirror`: f is symmetric in x; only x >= 0 is computed. `tris` is the size after simplification."""
    lo, hi = np.array(lo, float), np.array(hi, float)
    if mirror:
        lo[0] = -max(0.03, 6 * step)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    ax = [lo[i] + step * np.arange(n[i]) for i in range(3)]
    vol = np.empty(n, np.float32)
    slab = max(1, int(1.5e6 // (n[0] * n[2])))
    for j in range(0, n[1], slab):
        X, Y, Z = np.meshgrid(ax[0], ax[1][j:j + slab], ax[2], indexing='ij')
        vol[:, j:j + slab] = f(X.astype(np.float32), Y.astype(np.float32), Z.astype(np.float32))
    if not (vol.min() < 0 < vol.max()):
        raise ValueError(f'empty shape {mat}: {vol.min():.3f}..{vol.max():.3f}')
    v, t, _, _ = marching_cubes(vol, 0.0, gradient_direction='ascent')
    v = v * step + lo
    g = grad(f, v)
    q = t[:: max(1, len(t) // 2000)]
    if (np.cross(v[q[:, 1]] - v[q[:, 0]], v[q[:, 2]] - v[q[:, 0]]) * g[q[:, 0]]).sum() < 0:
        t = t[:, ::-1]
    d = f(*v.T)
    v = v - g * (np.clip(d, -step, step) / np.maximum(0.2, (g * g).sum(1)))[:, None]
    if tris:
        want = tris * (0.62 if mirror else 1) * DETAIL ** (1.0 if tris > 500 else 1.3)
        if len(t) > want:
            v, t = simplify(v, t, g, want)
            g = grad(f, v)
            v = v - g * (np.clip(f(*v.T), -step, step) / np.maximum(0.2, (g * g).sum(1)))[:, None]
    if mirror:
        # The half is cut on the middle plane last, so both halves share exactly the same edge.
        near = np.abs(v[:, 0]) < step * 0.8
        v[near, 0] = 0
        g = grad(f, v[near])
        g[:, 0] = 0
        v[near] -= g * (np.clip(f(*v[near].T), -step, step) / np.maximum(0.2, (g * g).sum(1)))[:, None]
        t = t[(np.abs(v[t][:, :, 0]).max(1) > 1e-9)]
        v, t = clip(v, t, -v[:, 0], None)
        v[np.abs(v[:, 0]) < 1e-7, 0] = 0
    p = Piece(v, t, grad(f, v), mat, part, f).unit()
    if mirror:
        p.n[p.v[:, 0] == 0, 0] = 0
        p.unit()
        q = p.mirrored()
        p = Piece(np.r_[p.v, q.v], np.r_[p.f, q.f + len(p.v)], np.r_[p.n, q.n], mat, part, f)
    return p


def clip(v, t, g, where):
    """Keeps g < 0. `where(a, b)` finds the crossing on the segments a-b; None means linear."""
    inside = g < 0
    k = inside[t].sum(1)
    out = [t[k == 3]]
    extra, made, base = [], {}, len(v)

    pairs = []
    for n_in in (1, 2):
        for tri in t[k == n_in]:
            s = inside[tri]
            r = int(np.argmax(s if n_in == 1 else ~s))
            pairs.append((n_in, tri[r], tri[(r + 1) % 3], tri[(r + 2) % 3]))
    edges = []
    for n_in, a, b, c in pairs:
        for q in (b, c):
            e = (min(a, q), max(a, q))
            if e not in made:
                made[e] = base + len(edges)
                edges.append(e)
    if edges:
        e = np.array(edges)
        A, B, ga, gb = v[e[:, 0]], v[e[:, 1]], g[e[:, 0]], g[e[:, 1]]
        s = ga / (ga - gb)
        if where is not None:
            lo, hi = np.zeros(len(e)), np.ones(len(e))
            for _ in range(14):
                s = (lo + hi) / 2
                same = (where(*(A + (B - A) * s[:, None]).T) < 0) == (ga < 0)
                lo, hi = np.where(same, s, lo), np.where(same, hi, s)
        extra = A + (B - A) * s[:, None]
    new = []
    for n_in, a, b, c in pairs:
        ab, ac = made[(min(a, b), max(a, b))], made[(min(a, c), max(a, c))]
        new += [(a, ab, ac)] if n_in == 1 else [(ab, b, c), (ab, c, ac)]
    t = np.concatenate([out[0], np.array(new, np.int64).reshape(-1, 3)])
    v = np.r_[v, extra] if len(extra) else v
    used, inv = np.unique(t, return_inverse=True)
    return v[used], inv.reshape(-1, 3)


def cut(p, g, mat_in=None, part_in=None):
    """Splits a piece along g = 0. Returns (inside, outside); inside gets the new material."""
    res = []
    for sign, mat, part in ((1, mat_in or p.mat, p.part if part_in is None else part_in), (-1, p.mat, p.part)):
        fn = (lambda x, y, z, s=sign: s * g(x, y, z))
        v, t = clip(p.v, p.f, fn(*p.v.T), fn)
        n = grad(p.shape, v) if p.shape and len(v) else None
        res.append(Piece(v, t, n, mat, part, p.shape).unit() if len(t) else None)
    return res


def refine(p, g, size, near):
    """Halves edges longer than `size` where |g| < near, without cracks; new points land on the shape."""
    v, t = p.v, p.f
    for _ in range(6):
        e = np.sort(np.r_[t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]], axis=1)
        e, inv = np.unique(e, axis=0, return_inverse=True)
        a, b = v[e[:, 0]], v[e[:, 1]]
        m = (a + b) / 2
        far = np.minimum(np.minimum(np.abs(g(*a.T)), np.abs(g(*b.T))), np.abs(g(*m.T)))
        split = (np.linalg.norm(a - b, axis=1) > size) & (far < np.maximum(near, np.linalg.norm(a - b, axis=1) * 0.5))
        if not split.any():
            break
        if p.shape:
            d = grad(p.shape, m)
            m = m - d * (np.clip(p.shape(*m.T), -0.01, 0.01) / np.maximum(0.2, (d * d).sum(1)))[:, None]
        idx = np.full(len(e), -1)
        idx[split] = len(v) + np.arange(split.sum())
        v = np.r_[v, m[split]]
        q = idx[inv.reshape(-1)].reshape(3, -1).T        # midpoints of ab, bc, ca
        k = (q >= 0).sum(1)
        new = [t[k == 0]]
        for i in range(3):
            A, B, C = t[:, i], t[:, (i + 1) % 3], t[:, (i + 2) % 3]
            ab, bc, ca = q[:, i], q[:, (i + 1) % 3], q[:, (i + 2) % 3]
            s = (k == 1) & (ab >= 0)
            new += [np.c_[A, ab, C][s], np.c_[ab, B, C][s]]
            s = (k == 2) & (ca < 0)
            new += [np.c_[ab, B, bc][s], np.c_[A, ab, bc][s], np.c_[A, bc, C][s]]
        s = k == 3
        A, B, C, ab, bc, ca = *t[s].T, *q[s].T
        new += [np.c_[A, ab, ca], np.c_[ab, B, bc], np.c_[ca, bc, C], np.c_[ab, bc, ca]]
        t = np.concatenate(new)
    return Piece(v, t, grad(p.shape, v) if p.shape else None, p.mat, p.part, p.shape).unit()


def paint(pieces, mat_from, g, mat_to, fine=0.0):
    """Gives everything of `mat_from` inside g the material `mat_to`. `fine`: edge length to refine to first, for thin lines."""
    out = []
    if fine:
        if DETAIL < 0.5:
            fine *= 3
        pieces = [refine(p, g, fine, fine) if p is not None and p.mat == mat_from else p for p in pieces]
    for p in pieces:
        if p is None:
            continue
        if p.mat != mat_from:
            out.append(p)
            continue
        out += [q for q in cut(p, g, mat_to) if q is not None]
    return out


# --- plain geometry

def tube(path, r, mat='black', part=0, sides=8, closed=False, cap=True):
    path = np.asarray(path, float)
    if DETAIL < 0.5:
        if np.max(r) < 0.0085:
            return None
        sides = max(4, sides // 2)
        path = path[np.unique(np.linspace(0, len(path) - (0 if closed else 1), max(3 if closed else 2, len(path) // 3)).astype(int) % len(path))]
        r = np.max(r)
    n = len(path)
    r = np.broadcast_to(np.asarray(r, float), n)
    tan = np.gradient(path, axis=0) if not closed else (np.roll(path, -1, 0) - np.roll(path, 1, 0))
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    up = np.array([0, 0, 1.0]) if abs(tan[0][2]) < 0.9 else np.array([1.0, 0, 0])
    rings, normals = [], []
    side = np.cross(tan[0], up)
    for i in range(n):
        side = side - tan[i] * (side @ tan[i])
        side /= np.linalg.norm(side)
        b = np.cross(side, tan[i])
        a = np.arange(sides) * 2 * np.pi / sides
        d = np.cos(a)[:, None] * side + np.sin(a)[:, None] * b
        rings.append(path[i] + d * r[i])
        normals.append(d)
    v, nn = np.concatenate(rings), np.concatenate(normals)
    f = []
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for k in range(sides):
            a, b, c, d = i * sides + k, i * sides + (k + 1) % sides, j * sides + (k + 1) % sides, j * sides + k
            f += [(a, c, b), (a, d, c)]
    if cap and not closed:
        for i, s in ((0, 1), (n - 1, -1)):
            base = len(v)
            v = np.r_[v, rings[i]]
            nn = np.r_[nn, np.repeat(-s * tan[i][None], sides, 0)]
            f += [(base, base + k, base + k + 1)[::s] for k in range(1, sides - 1)]
    return Piece(v, f, nn, mat, part)


def bend(*pts, n=16):
    """Smooth path through points."""
    p = np.array(pts, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    return CubicSpline(s, p)(np.linspace(0, s[-1], n)) if len(p) > 2 else p[0] + (p[1] - p[0]) * np.linspace(0, 1, 2)[:, None]


def lathe(profile, mat='black', part=0, sides=36, axis='x', center=(0, 0, 0), angle=30):
    """Spins (offset along the axis, radius) points. Hard edges where the profile turns by more than `angle`."""
    pr = np.asarray(profile, float)
    if DETAIL < 0.5:
        sides = max(8, int(sides * 0.4))
    a = np.arange(sides) * 2 * np.pi / sides
    v = np.concatenate([np.c_[np.full(sides, o), r * np.sin(a), r * np.cos(a)] for o, r in pr])
    f = []
    for i in range(len(pr) - 1):
        for k in range(sides):
            p, q, r, s = i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k
            f += [(p, r, q), (p, s, r)]
    p = Piece(v, f, None, mat, part)
    M = {'x': np.eye(3), 'y': np.array([[0, -1, 0], [1, 0, 0], [0, 0, 1.0]]), 'z': np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0.0]])}[axis]
    return crisp(p, angle).moved(M, center)


def slab(outline, x0, x1, mat='black', part=0, bevel=0.0):
    """A plate: outline in (y, z), from x0 to x1, optionally with bevelled rims."""
    o = np.asarray(outline, float)
    if ((np.roll(o, -1, 0)[:, 0] - o[:, 0]) * (np.roll(o, -1, 0)[:, 1] + o[:, 1])).sum() > 0:
        o = o[::-1]
    n = len(o)
    c = o.mean(0)
    rings = [(x0, o)]
    if bevel:
        d = o - c
        shrink = c + d * (1 - bevel / np.linalg.norm(d, axis=1, keepdims=True))
        rings = [(x0 + bevel, o), (x0, shrink)][::-1] + [(x1 - bevel, o), (x1, shrink)]
    else:
        rings = [(x0, o), (x1, o)]
    v = np.concatenate([np.c_[np.full(n, x), q] for x, q in rings])
    f = []
    for i in range(len(rings) - 1):
        for k in range(n):
            a, b, cc, d = i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k
            f += [(a, b, cc), (a, cc, d)]
    import mapbox_earcut as ec
    tri = ec.triangulate_float64(rings[0][1], np.array([n], np.uint32)).reshape(-1, 3)
    last = (len(rings) - 1) * n
    a, b = o[tri[:, 1]] - o[tri[:, 0]], o[tri[:, 2]] - o[tri[:, 0]]
    area = a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]
    tri = np.where((area > 0)[:, None], tri, tri[:, ::-1])
    f = np.r_[np.array(f), tri[:, ::-1], tri + last]
    if x1 < x0:
        f = f[:, ::-1]
    return crisp(Piece(v, f, None, mat, part), 30)


def tidy(pieces):
    return [p for p in pieces if p is not None and len(p.f)]


def board(w, h, t, mat, part=0):
    """A thin upright plate, 2w x 2h, facing both ways along y."""
    p = slab([(-w, -h), (w, -h), (w, h), (-w, h)], -t, t, mat, part)
    return p.moved(np.array([[0, 1, 0], [1, 0, 0], [0, 0, 1.0]]))


def merge(pieces):
    """One vertex array per attribute; materials and parts become numbers later."""
    v, n, f, mat, part, base = [], [], [], [], [], 0
    for p in pieces:
        v.append(p.v); n.append(p.n); f.append(p.f + base)
        mat += list(p.mat) if isinstance(p.mat, (list, tuple, np.ndarray)) else [p.mat] * len(p.v); part += [p.part] * len(p.v)
        base += len(p.v)
    return np.concatenate(v), np.concatenate(f), np.concatenate(n), np.array(mat), np.array(part, np.uint8)


def occlusion(v, n, f, rays=96, reach=0.7, ground=0.0, seed=1):
    """How much of the sky each vertex sees, 0..1."""
    from embreex import rtcore_scene as rts
    from embreex.mesh_construction import TriangleMesh
    scene = rts.EmbreeScene()
    tri = v[f].astype(np.float32)
    if ground is not None:
        g = 40.0
        tri = np.r_[tri, np.array([[[-g, -g, ground], [g, -g, ground], [g, g, ground]], [[-g, -g, ground], [g, g, ground], [-g, g, ground]]], np.float32)]
    TriangleMesh(scene, tri)
    rng = np.random.default_rng(seed)
    t = np.where(np.abs(n[:, :1]) < 0.9, [[1.0, 0, 0]], [[0, 1.0, 0]])
    a = np.cross(n, t)
    a /= np.linalg.norm(a, axis=1, keepdims=True) + 1e-9
    b = np.cross(n, a)
    hit = np.zeros(len(v))
    for i in range(rays):
        u, w = (i + rng.random(len(v))) / rays, rng.random(len(v)) * 2 * np.pi
        r = np.sqrt(u)
        d = a * (r * np.cos(w))[:, None] + b * (r * np.sin(w))[:, None] + n * np.sqrt(1 - u)[:, None]
        q = scene.run((v + n * 0.002).astype(np.float32), d.astype(np.float32), dists=np.full(len(v), reach, np.float32))
        hit += q >= 0
    return 1 - hit / rays


def sheet(grid, thick, mat='black', part=0):
    """A bent plate from a grid of points (rows x columns x 3); `thick` goes to the back."""
    g = np.asarray(grid, float)
    if DETAIL < 0.5:
        g = g[np.unique(np.linspace(0, len(g) - 1, max(3, len(g) // 3)).astype(int))][:, np.unique(np.linspace(0, g.shape[1] - 1, max(3, g.shape[1] // 2)).astype(int))]
    a, b = np.gradient(g, axis=0), np.gradient(g, axis=1)
    n = np.cross(a, b)
    n /= np.linalg.norm(n, axis=2, keepdims=True) + 1e-12
    r, c = g.shape[:2]
    i, j = np.meshgrid(np.arange(r - 1), np.arange(c - 1), indexing='ij')
    k = (i * c + j).ravel()
    f = np.r_[np.c_[k, k + c, k + c + 1], np.c_[k, k + c + 1, k + 1]]
    v, back = g.reshape(-1, 3), (g - n * thick).reshape(-1, 3)
    n = n.reshape(-1, 3)
    m = r * c
    rim = np.r_[np.arange(c), np.arange(1, r) * c + c - 1, (r - 1) * c + np.arange(c - 2, -1, -1), np.arange(r - 2, 0, -1) * c]
    q = np.roll(rim, -1)
    e = np.r_[np.c_[rim, q, q + m], np.c_[rim, q + m, rim + m]] + 2 * m
    out = v - back
    side = np.cross(v[q] - v[rim], out[rim])
    rn = np.zeros((2 * m, 3))
    rn[rim] = rn[rim + m] = side / (np.linalg.norm(side, axis=1, keepdims=True) + 1e-12)
    p = Piece(np.r_[v, back, v, back], np.r_[f, f[:, ::-1] + m, e[:, ::-1]], np.r_[n, -n, -rn], mat, part)
    used, inv = np.unique(p.f, return_inverse=True)
    p.v, p.n, p.f = p.v[used], p.n[used], inv.reshape(-1, 3)
    # The rim's winding follows its normals.
    a, b, c_ = (p.v[p.f[:, i]] for i in range(3))
    bad = (np.cross(b - a, c_ - a) * p.n[p.f].sum(1)).sum(1) < 0
    p.f[bad] = p.f[bad][:, ::-1]
    return p


def count(pieces):
    t = {}
    for p in pieces:
        t[p.mat, p.part] = t.get((p.mat, p.part), 0) + len(p.f)
    return sum(t.values()), sorted(((v, *k) for k, v in t.items()), reverse=True)


def seam(shape, pts, r=0.0017, side=1, n=40, mat='inside', part=0, reach=0.4, smooth_path=True):
    """A panel gap: follows (y, z) points on the side of a shape, sunk half way in."""
    if DETAIL < 0.5:
        return None
    path = bend(*[(0, *p) for p in pts], n=n) if smooth_path and len(pts) > 2 else np.concatenate([np.linspace((0, *a), (0, *b), max(2, n // (len(pts) - 1))) for a, b in zip(pts, pts[1:])])
    out = []
    for _, y, z in path:
        q = np.linspace(reach, 0, 160)
        v = shape(q, np.full(160, y), np.full(160, z)) < 0
        if not v.any():
            continue
        i = int(np.argmax(v))
        a, b = q[i], q[max(0, i - 1)]
        for _ in range(16):
            m = (a + b) / 2
            if shape(np.array([m]), np.array([y]), np.array([z]))[0] < 0: a = m
            else: b = m
        out.append((side * a, y, z))
    return tube(np.array(out), r, mat, part, 5) if len(out) > 1 else None
