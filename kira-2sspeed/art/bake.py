"""Takes a picture of a detailed surface for a light one: colour, folds (a tangent space normal map) and how open each spot is to light."""
import cv2
import numpy as np
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh
from scipy.signal import fftconvolve
from scipy.spatial import cKDTree

from people import unit


class Surface:
    """In full detail. `data` per corner is handed to `paint(data) -> (colour 0..1, height in metres or None)`; a fourth column of
    the colour goes into the picture's alpha, which is 1 without it."""

    def __init__(s, name, v, f, data, paint, n=None):
        from shape import Piece
        s.name, s.v, s.f, s.data, s.paint = name, v, f, data, paint
        s.n = Piece(v, f).n if n is None else n
        s.scene = rtcs.EmbreeScene()
        TriangleMesh(s.scene, v[f].astype(np.float32))

    def near(s, p, n, reach):
        """The spot straight above or below p that is nearest and faces the same way as n, up to `reach` metres away: its triangle
        (-1: none), the shares of its corners, and how far it is. Other layers of cloth on the way are looked through."""
        m = len(p)
        best, tri, share = np.full(m, np.inf), np.full(m, -1), np.zeros((m, 3))
        at = np.full(m, -reach)                                      # how far along -n the ray has come
        on = np.arange(m)
        for _ in range(6):
            if not len(on):
                break
            h = s.scene.run((p[on] - n[on] * at[on, None]).astype(np.float32), -n[on].astype(np.float32), dists=np.full(len(on), 2 * reach, np.float32), output=True)
            t = at[on] + h['tfar']
            ok = (h['primID'] >= 0) & (t <= reach)
            on, t, k, u, v = on[ok], t[ok], h['primID'][ok], h['u'][ok], h['v'][ok]
            w = np.c_[1 - u - v, u, v]
            facing = ((s.n[s.f[k]] * w[..., None]).sum(1) * n[on]).sum(1)
            better = (facing > 0.25) & (np.abs(t) < best[on])
            i = on[better]
            best[i], tri[i], share[i] = np.abs(t[better]), k[better], w[better]
            at[on] = t + 0.0002
            on = on[t < best[on]]
        return tri, share, best


def together(surfaces):
    """Several surfaces as one: rays that only ask whether something is in the way need not ask each of them."""
    at = np.cumsum([0] + [len(s.v) for s in surfaces])
    return Surface('all', np.concatenate([s.v for s in surfaces]), np.concatenate([s.f + k for s, k in zip(surfaces, at)]), None, None, np.concatenate([s.n for s in surfaces]))


class Light:
    """A light model of one or more surfaces. uv in pixels of the picture; `like`: the piece whose place in the picture it shares."""

    def __init__(s, name, v, f, kind, of=(), reach=0.010, uv=None, n=None, like=None, mat='jacket', part=5):
        s.name, s.v, s.f, s.kind, s.of, s.reach, s.uv, s.n, s.like, s.mat, s.part = name, v, f, kind, of, reach, uv, n, like, mat, part


def area(q, t):
    """Twice the size of each triangle, in a plane or in space."""
    q = np.c_[q, np.zeros((len(q), 3 - q.shape[1]))]
    return np.linalg.norm(np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]]), axis=1)


def charts(v, f, n):
    """Cuts a surface open and lays it flat in metres. Returns which corner each new one was, new triangles, uv, and the chart of each corner."""
    import xatlas
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    a = xatlas.Atlas()
    a.add_mesh(v.astype(np.float32), f.astype(np.uint32), n.astype(np.float32))
    o = xatlas.ChartOptions()
    o.normal_deviation_weight, o.roundness_weight, o.straightness_weight, o.normal_seam_weight, o.max_cost, o.max_iterations = 0.8, 0.02, 3.0, 0.0, 6.0, 4
    a.generate(o, xatlas.PackOptions())
    keep, g, uv = a[0]
    keep, g, uv = keep.astype(int), g.astype(int), uv.astype(float) * (a.width, a.height)
    flat, real = area(uv, g), area(v[keep], g)
    lost = np.flatnonzero(flat < real * np.median(flat / np.maximum(real, 1e-12)) * 0.02)
    if len(lost):
        # Slivers that it left without a place: each is laid down by itself.
        p = v[keep[g[lost]]]
        e = unit(p[:, 1] - p[:, 0])
        across = unit(np.cross(np.cross(e, p[:, 2] - p[:, 0]) + 1e-12, e))
        q = p - p[:, :1]
        laid = np.stack([(q * e[:, None]).sum(-1), (q * across[:, None]).sum(-1)], -1).reshape(-1, 2)
        keep = np.r_[keep, keep[g[lost].ravel()]]
        g[lost] = len(uv) + np.arange(len(lost) * 3).reshape(-1, 3)
        uv = np.r_[uv, laid]
    _, part = connected_components(coo_matrix((np.ones(len(g) * 2), (g[:, [0, 1]].ravel(), g[:, [1, 2]].ravel())), (len(keep), len(keep))), False)
    of = part[g[:, 0]]
    scale = np.sqrt(np.bincount(of, area(v[keep], g)) / np.maximum(np.bincount(of, area(uv, g)), 1e-12))
    return keep, g, uv * scale[part][:, None], part


def unroll(v, f, n):
    """Like `charts`, for a tube that stands upright: one piece, cut open at the back."""
    p = v[:, :2] - (v[:, :2].max(0) + v[:, :2].min(0)) / 2
    a = np.arctan2(p[:, 0], p[:, 1])
    # Triangles that reach over the cut keep to one side of it, with corners of their own.
    over = np.ptp(a[f], axis=1) > np.pi
    key, g = np.unique(f + len(v) * (over[:, None] & (a[f] < 0)), return_inverse=True)
    keep = key % len(v)
    turn = a[keep] + 2 * np.pi * (key >= len(v))
    return keep, g.reshape(-1, 3), np.c_[turn * np.linalg.norm(p, axis=1).mean(), v[keep, 2]], np.zeros(len(keep), int)


def place(flats, free, cell=4):
    """Finds room for charts in the free cells of the picture, as large as they fit. flats: (uv in metres, triangles, weight) each.
    Returns uv in pixels."""
    def attempt(scale, final=False):
        taken = ~free
        out = [None] * len(flats)
        for i in np.argsort([-np.ptp(u, axis=0).max() * w for u, _, w in flats]):
            u, t, w = flats[i]
            best = None
            for turn in (0, 1):
                q = (u if not turn else np.c_[-u[:, 1], u[:, 0]]) * scale * w / cell
                q = q - q.min(0) + 1.5
                size = np.ceil(q.max(0) + 1.5).astype(int)
                if size[0] >= free.shape[1] or size[1] >= free.shape[0]:
                    continue
                m = np.zeros((size[1], size[0]), np.uint8)
                cv2.fillPoly(m, list(np.round(q[t] * 16).astype(np.int32)), 1, cv2.LINE_8, 4)
                m = cv2.dilate(m, np.ones((3, 3), np.uint8))
                room = fftconvolve(taken.astype(np.float32), m[::-1, ::-1].astype(np.float32), 'valid') < 0.5
                spots = np.argwhere(room)
                if len(spots):
                    y, x = spots[np.argmin((spots[:, 0] + size[1]) * 4 + spots[:, 1])]
                    if best is None or y + size[1] < best[0]:
                        best = (y + size[1], x, y, m, q)
            if best is None:
                return None
            _, x, y, m, q = best
            taken[y:y + m.shape[0], x:x + m.shape[1]] |= m > 0
            out[i] = (q + (x, y)) * cell
        return out
    lo, hi, found = 50.0, 2000.0, None
    for _ in range(9):
        mid = (lo * hi) ** 0.5
        got = attempt(mid)
        lo, hi, found = (mid, hi, got) if got else (lo, mid, found)
    return found, lo


def cover(uv, f, size):
    """Pixels under the triangles (and a hair beyond): which one, and the shares of its corners."""
    tri, share = np.full((size, size), -1, np.int32), np.zeros((size, size, 3), np.float32)
    best = np.full((size, size), -1e9, np.float32)
    for k, (a, b, c) in enumerate(uv[f]):
        lo, hi = np.floor(np.minimum(np.minimum(a, b), c) - 1.0).astype(int), np.ceil(np.maximum(np.maximum(a, b), c) + 1.0).astype(int)
        lo, hi = np.maximum(lo, 0), np.minimum(hi, size)
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9 or (hi <= lo).any():
            continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
        w1 = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / det
        w2 = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / det
        w = np.stack([1 - w1 - w2, w1, w2], -1)
        # In pixels: how far inside the nearest edge.
        deep = (w * abs(det) / np.array([np.hypot(*(c - b)), np.hypot(*(a - c)), np.hypot(*(b - a))])).min(-1)
        box = np.s_[lo[1]:hi[1], lo[0]:hi[0]]
        m = (deep > -1.0) & (deep > best[box])
        best[box][m], tri[box][m] = deep[m], k
        w = np.clip(w, 0, None)
        share[box][m] = (w / w.sum(-1, keepdims=True))[m]
    return tri, share


def frames(L):
    """Per triangle: where u and v grow on it, as the shader works it out, for a given normal: the two edge vectors and uv steps."""
    p, u = L.v[L.f], L.uv[L.f]
    return p[:, 1] - p[:, 0], p[:, 2] - p[:, 0], u[:, 1] - u[:, 0], u[:, 2] - u[:, 0]


def spread(img, known, times=12):
    """Lets the edges of what is known run out into the rest, so that small versions of the picture stay clean."""
    img, known = img.copy(), known.copy()
    k = np.ones((3, 3), np.float32)
    for _ in range(times):
        w = cv2.filter2D(known.astype(np.float32), -1, k)
        s = cv2.filter2D(img * known[..., None], -1, k)
        s = s.reshape(img.shape)
        new = ~known & (w > 0)
        img[new] = s[new] / w[new][:, None]
        known |= new
    return img


def openness(p, n, things, rays, seed):
    """Share of the sky over p, facing n, that nothing hides; `thin` of a thing: how much light it lets through."""
    t1 = unit(np.cross(n, np.where(np.abs(n[:, :1]) < 0.7, (1.0, 0, 0), (0, 1.0, 0))))
    t2 = np.cross(n, t1)
    r = np.random.default_rng(seed)
    light = np.zeros(len(p), np.float32)
    i = np.arange(rays) + 0.5
    for a, g in zip(np.sqrt(i / rays), i * np.pi * (3 - 5 ** 0.5)):
        turn = g + r.random(len(p)) * 2 * np.pi
        d = t1 * (a * np.cos(turn))[:, None] + t2 * (a * np.sin(turn))[:, None] + n * np.sqrt(max(0, 1 - a * a))
        free = np.ones(len(p), np.float32)
        for s in things:
            h = s.scene.run((p + n * 0.0012).astype(np.float32), d.astype(np.float32), dists=np.full(len(p), 0.6, np.float32), query='OCCLUDED')
            free = np.where(h == 0, free * getattr(s, 'thin', 0.0), free)
        light += free
    return light / rays


def picture(lights, surfaces, others=(), size=1024, rays=72, seed=4):
    """Returns colour (sRGB and alpha, 0..1), normal map (x, y; -1..1), openness (0..1) and which pixels are used."""
    by = {s.name: s for s in surfaces}
    big = size * 2
    col = np.tile(np.float32((0.5, 0.5, 0.5, 1)), (big, big, 1))
    nor = np.zeros((big, big, 2), np.float32)
    know = np.zeros((big, big), bool)
    spot, way = np.zeros((big, big, 3), np.float32), np.zeros((big, big, 3), np.float32)
    outer, face = np.zeros((big, big, 3), np.float32), np.zeros((big, big, 3), np.float32)
    for L in lights:
        if L.like or not L.of:
            continue
        tri, share = cover(L.uv * 2, L.f, big)
        ys, xs = np.nonzero(tri >= 0)
        k, w = tri[ys, xs], share[ys, xs][..., None]
        P, N = (L.v[L.f[k]] * w).sum(1), unit((L.n[L.f[k]] * w).sum(1))
        best = np.full(len(k), np.inf)
        c, n, high = np.tile(np.float32((0.5, 0.5, 0.5, 1)), (len(k), 1)), N.copy(), np.zeros(len(k), np.float32)
        at = P.copy()
        for name in L.of:
            s = by[name]
            t, b, far = s.near(P, N, L.reach)
            miss = t < 0
            if miss.any() and len(L.of) == 1:
                # Beyond its edge: the nearest corner will do, if it faces this way.
                d, i = cKDTree(s.v).query(P[miss], k=12)
                i = np.take_along_axis(i, np.argmin(d + 0.03 * ((s.n[i] * N[miss, None]).sum(-1) < 0.25), 1)[:, None], 1)[:, 0]
                first = np.zeros(len(s.v), int)
                first[s.f.ravel()] = np.repeat(np.arange(len(s.f)), 3)
                t[miss], far[miss] = first[i], L.reach
                b[miss] = (s.f[first[i]] == i[:, None]).astype(float)
            m = (t >= 0) & (far < best)
            if not m.any():
                continue
            best[m] = far[m]
            corner, b = s.f[t[m]], b[m][..., None]
            colour, height = s.paint((s.data[corner] * b).sum(1))
            c[m] = np.c_[colour, np.ones((len(colour), 4 - colour.shape[1]))]
            n[m], at[m] = unit((s.n[corner] * b).sum(1)), (s.v[corner] * b).sum(1)
            high[m] = 0 if height is None else height
        # Into the frame of the light surface.
        e1, e2, d1, d2 = (q[k] for q in frames(L))
        a1, a2 = np.cross(e2, N), np.cross(N, e1)
        T, B = a1 * d1[:, :1] + a2 * d2[:, :1], a1 * d1[:, 1:] + a2 * d2[:, 1:]
        most = np.maximum(np.sqrt(np.maximum((T * T).sum(1), (B * B).sum(1)))[:, None], 1e-12)
        T, B = T / most, B / most
        q = np.linalg.solve(np.stack([T, B, N], -1) + np.eye(3) * 1e-9, n[..., None])[..., 0]
        q[:, 2] = np.maximum(q[:, 2], 0.25)
        q = unit(q)
        img = np.zeros((big, big), np.float32)
        img[ys, xs] = high
        if high.any():
            # Small relief: slope of the height along u and v, in metres per metre.
            step = np.sqrt(np.linalg.norm(np.cross(e1, e2), axis=1) / np.maximum(np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]), 1e-9)) / 2
            known = tri >= 0
            img = spread(img[..., None], known, 2)[..., 0]
            gx, gy = (np.gradient(img, axis=i)[ys, xs] / step for i in (1, 0))
            q = unit(q - np.c_[gx, gy, 0 * gx] * q[:, 2:])
        col[ys, xs], nor[ys, xs], know[ys, xs] = c, q[:, :2], True
        spot[ys, xs], way[ys, xs] = at, n
        outer[ys, xs], face[ys, xs] = P, N
    # How open: rays over the half sphere, at the picture's own size. Where the light surface lies in the open although the detail below
    # it is hidden in a crease, the light surface counts, because it is what will be seen.
    use = know[::2, ::2] | know[1::2, ::2] | know[::2, 1::2] | know[1::2, 1::2]
    pick = lambda a: np.where(know[::2, ::2, None], a[::2, ::2], np.where(know[1::2, 1::2, None], a[1::2, 1::2], np.where(know[1::2, ::2, None], a[1::2, ::2], a[::2, 1::2])))
    ys, xs = np.nonzero(use)
    at = [pick(q)[ys, xs].astype(float) for q in (spot, way, outer, face)]
    v, f = np.concatenate([L.v for L in lights if L.of]), []
    for L in lights:
        if L.of:
            f.append(L.f + sum(len(q.v) for q in lights[:lights.index(L)] if q.of))
    hull = Surface('light', v, np.concatenate(f), v, None)
    thin, solid = [s for s in others if hasattr(s, 'thin')], [s for s in others if not hasattr(s, 'thin')]
    light = np.maximum(openness(at[0], unit(at[1]), [together([*surfaces, *solid]), *thin], rays, seed), 0.85 * openness(at[2] + unit(at[3]) * 0.001, unit(at[3]), [hull, *thin], rays // 2, seed))
    ao = np.zeros((size, size), np.float32)
    ao[ys, xs] = light
    ao = spread(ao[..., None], use)[..., 0]
    ao = np.where(use, cv2.bilateralFilter(ao, 5, 0.15, 1.5), ao)
    col, nor = spread(col, know, 24), spread(nor, know, 24)
    small = lambda a: cv2.resize(a, (size, size), interpolation=cv2.INTER_AREA)
    # What a crease hides now comes to light when they move: dim then, not black.
    return small(col), small(nor), 0.2 + 0.8 * np.clip(ao, 0, 1), use
