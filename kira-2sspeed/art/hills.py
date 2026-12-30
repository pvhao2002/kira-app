"""Land that goes up and down beside a road: cut slopes, drops, valleys, ridges, terraces. A plan asks for it with `hills`, and every kind of roadside says
with `rise` how the land goes on behind the pavement. Two meshes come out: strips along the road, and a net of triangles for the rest, which dives under the strips.
Metres; positions are Blender's, z up."""
import numpy as np
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import Delaunay

from facades import rgb
from sky import fbm, noise

EVERY = 8.0                                              # metres between two places at which the road shapes the land
LONG = 4.0                                               # metres between two rows of the strips
OUT = np.array([-0.2, 1.2, 3.0, 6.0, 10.0, 16.0, 24.0, 34.0])      # their corners, metres behind the pavement
UNDER = 3.4                                              # how far the net dives under the strips
NET = ((46, 9.0), (110, 15.0), (260, 28.0), (520, 54.0), (1e9, 105.0))      # so close to the road, so many metres between its corners
FAST = 28                                                # corners of a rise, evenly spaced in the root of the distance: 28² = 784 metres
STEPS = 85
# How the land looks: two colours that mix, from which slope on (metres a metre) rock comes through, how much of it is laid in terraces or grown over by a wood.
SKIN = dict(ground=(0x5f7a34, 0x7a8a40), rock=(0.62, 1.05), terrace=0.0, wood=0.0)

smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))


def along(a, long, every, open_):
    """Evens out columns of `a` along the road, over about so many metres."""
    k = int(np.ceil(2.5 * long / every))
    w = np.exp(-0.5 * (np.arange(-k, k + 1) * every / long) ** 2)
    w /= w.sum()
    b = np.concatenate([np.repeat(a[:1], k, 0), a, np.repeat(a[-1:], k, 0)]) if open_ else np.concatenate([a[-k:], a, a[:k]])
    return sum(w[i] * b[i:i + len(a)] for i in range(2 * k + 1))


class Hills:
    def __init__(s, st, plan, seed):
        """`st`: the Street, for its road, its kinds and its places."""
        r = s.r = st.r
        s.pave, s.seed, s.open = st.pave, seed, r.open
        s.high, s.scale, s.rough = plan.get('high', 60.0), plan.get('scale', 340.0), plan.get('rough', 2.2)
        s.sharp, s.from_, s.far = plan.get('sharp', 1.4), plan.get('from', (70, 380)), plan.get('far', 900.0)
        s.rock = plan.get('rock', 0x8b8375)
        s.skins = {None: {**SKIN, **plan.get('skin', {})}}
        n = int(round(r.L / EVERY))
        q = s.q = np.arange(n + 1 if s.open else n) * (r.L / n)
        s.c, s.t, s.end = r.at(q, 0.0), r.dir(q), r.width(q) + s.pave + 0.5
        # Where there is a bridge, the land goes on far below.
        s.deep = np.zeros(len(q))
        s.bridges = [(st.place(a), st.place(b), d) for a, b, d in plan.get('bridges', [])]
        s.deep = s.below(q)
        s.y = s.c[:, 2] - s.deep
        u = np.linspace(0, FAST, STEPS) ** 2
        rng = np.random.default_rng(seed)
        s.rise, s.kinds = {}, {}
        for side in (-1, 1):
            names = [st.kind(side, x) for x in q]
            for k in {*names}:
                s.skins[k] = {**s.skins[None], **st.kinds[k].get('skin', {})}
            table = np.array([np.interp(u, *zip(*(st.kinds[k].get('rise') or [(0, 0)]))) for k in names])
            # No two slopes are alike.
            wave = fbm(q / 70 + 9.1 * (side + 2), 0 * q + 3.7, seed + side, 3)
            table *= np.where([st.kinds[k].get('even') for k in names], 1, 0.72 + 0.50 * wave / 0.875)[:, None]
            s.rise[side], s.kinds[side] = along(table, 11.0, EVERY, s.open), np.array(names)
        s.peaks = [s.peak(st, *p) for p in plan.get('peaks', [])]
        # What stands on level ground is not to be hidden by one of the many.
        clear = [r.at(st.place(a), side * (r.width(st.place(a)) + s.pave + d))[:2] for a, side, d, *_ in plan.get('flats', [])]
        for a, b, side, many, (h0, h1), (d0, d1), *shape in plan.get('cones', []):
            a, b = st.place(a), st.place(b)
            for i in range(many):
                x, d = a + (b - a) * (i + rng.random()) / many, rng.uniform(d0, d1)
                h, c = rng.uniform(h0, h1), r.at(x, side * d)[:2]
                wide = h * rng.uniform(0.55, 0.85)
                # No part of the road runs through a mountain.
                fits = min(1, (np.hypot(r.p[:, 0] - c[0], r.p[:, 1] - c[1]).min() - 22) / (0.95 * wide))
                if fits > 0.35 and all(np.hypot(*(c - k)) > 0.95 * wide * fits + 70 for k in clear):
                    s.peaks.append((c, h * fits, wide * fits, *(shape or ['cone'])))
        # Rivers beside the road: (from, to, side, metres from the pavement to the middle, wide, height of the water, colour). A valley leads down to each.
        s.rivers = []
        for a, b, side, d, wide, y, tone in plan.get('rivers', []):
            x = np.arange(st.place(a), st.place(b), 6.0)
            p = r.at(x, side * d)[:, :2]
            for _ in range(60):
                p[1:-1] = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4
            s.rivers.append((p, wide, y, tone))
        # Level ground for what needs it: (place, side, metres from the pavement, radius, how much higher than the road there[, metres along, if it is longer than wide]).
        s.flats = []
        for a, side, d, rad, up, *long in plan.get('flats', []):
            q = st.place(a)
            s.flats.append((r.at(q, side * (r.width(q) + s.pave + d)), r.dir(q), rad, long[0] / 2 if long else rad, up))
        s.strips()
        s.net(rng)

    def peak(s, st, where, side, d, high, wide, shape='dome', turn=0.0, long=1.0):
        """A mountain of its own, d metres beside a place of the road; `long` times as long as wide, turned by so many degrees from the road."""
        x = st.place(where)
        t = s.r.dir(x)
        a = np.arctan2(t[1], t[0]) + np.radians(turn)
        return (s.r.at(x, side * d)[:2], high, wide, shape, a, long)

    def below(s, q):
        """How far below the road the land lies: under bridges."""
        d = np.zeros_like(np.asarray(q, float))
        for a, b, deep in s.bridges:
            d = np.maximum(d, deep * smooth(a - 1, a + 7, q) * smooth(b + 1, b - 7, q))
        return d

    def height(s, p, whole=False):
        """Height of the land at points p (x, y); with `whole` also the metres behind the pavement and which piece of road is next to them."""
        p = np.atleast_2d(p)[:, :2]
        z, off, near, side = (np.empty(len(p)) for _ in range(4))
        for i in range(0, len(p), 3000):
            v = p[i:i + 3000, None] - s.c[None, :, :2]
            d = np.sqrt((v ** 2).sum(-1)) + 1e-6
            lat = v[..., 0] * s.t[None, :, 1] - v[..., 1] * s.t[None, :, 0]      # metres to the right
            x = d - s.end[None]
            u = np.sqrt(np.clip(x, 0, (FAST - 0.01) ** 2)) * (STEPS - 1) / FAST
            k = u.astype(int)
            f, j = u - k, np.arange(len(s.q))[None]
            t = 0.5 + 0.5 * np.clip(lat / (0.35 * d), -1, 1)
            rise = 0
            for sd, share in ((-1, 1 - t), (1, t)):
                a = s.rise[sd]
                rise = rise + share * (a[j, k] * (1 - f) + a[j, k + 1] * f)
            w = 1 / (d ** 2 + 3) ** 2.2
            z[i:i + 3000] = (w * (s.y[None] + rise)).sum(1) / w.sum(1)
            m = d.argmin(1)
            row = np.arange(len(m))
            near[i:i + 3000], off[i:i + 3000], side[i:i + 3000] = m, x[row, m], np.where(lat[row, m] > 0, 1, -1)
        X, Y = p[:, 0], p[:, 1]
        z += s.rough * smooth(3, 45, off) * (fbm(X / 42 + 50, Y / 42 + 80, s.seed, 3) - 0.44) * 2
        if s.high:
            n = fbm(X / s.scale + 31, Y / s.scale + 17, s.seed + 5, 5) / 0.97
            z += s.high * smooth(*s.from_, off) * np.clip(1.25 - 2.6 * np.abs(n - 0.5), 0, 1.25) ** s.sharp * (0.45 + 1.1 * noise(X / 900 + 3, Y / 900 + 8, s.seed + 11))
        for c, high, wide, shape, *more in s.peaks:
            a, long = more or (0.0, 1.0)
            dx, dy = X - c[0], Y - c[1]
            e = np.hypot((dx * np.cos(a) + dy * np.sin(a)) / long, -dx * np.sin(a) + dy * np.cos(a)) / wide
            lump = 1 + 0.30 * (fbm(X / (wide * 0.5) + 7, Y / (wide * 0.5) + 5, s.seed + 21, 4) - 0.47)
            if shape == 'mountain':
                e = np.sqrt(e ** 2 + 0.010) - 0.05      # no needle at the top
            if shape == 'cone':      # karst: steep, with a blunt top
                b = np.clip(1.12 - (e * lump) ** 1.7, 0, 1) ** 1.15
            elif shape == 'mountain':      # ribs and gullies that run down from the ridge
                ribs = np.abs(noise(np.arctan2(dy, dx) * 5.2 + 40, e * 1.4 + 9, s.seed + 31) - 0.5) * 2
                b = np.clip(1 - e * (0.86 + 0.34 * ribs) * lump, 0, 1) ** 1.35
            else:
                b = np.exp(-(e * lump) ** 2 * 1.6)
            z += high * b * (smooth(2, 26, off) if shape == 'cone' else smooth(18, 18 + (0.5 if shape == 'mountain' else 0.9) * wide, off))      # a mountain leaves the road alone
        z = s.levelled(p, z)
        return (z, off, near.astype(int), side) if whole else z

    def levelled(s, p, z):
        for path, wide, y, _ in s.rivers:
            d = np.concatenate([np.hypot(p[i:i + 4000, 0, None] - path[:, 0], p[i:i + 4000, 1, None] - path[:, 1]).min(1) for i in range(0, len(p), 4000)]) - wide / 2
            z = np.minimum(z, y + np.where(d < 0, np.maximum(d * 0.5, -3), 0.5 + 0.35 * d + 0.030 * np.clip(d, 0, None) ** 2))
        for c, t, rad, long, up in s.flats:
            v = p[:, :2] - c[:2]
            a, b = np.abs(v @ t), np.abs(v[:, 0] * t[1] - v[:, 1] * t[0])
            out = np.hypot(np.clip(a - long, 0, None), np.clip(b - rad, 0, None)) if long != rad else np.clip(np.hypot(a, b) - rad, 0, None)
            f = smooth(max(9.0, 0.55 * rad), 0, out)
            z = z * (1 - f) + (c[2] + up) * f
        return z

    def ribbons(s):
        """Water of the rivers as level sheets: middle, turn, metres along and across, colour."""
        out = []
        for path, wide, y, tone in s.rivers:
            for a, b in zip(path[:-4:4], path[4::4]):
                v = b - a
                out.append(((*((a + b) / 2), y), float(np.arctan2(-v[0], v[1])), float(np.hypot(*v)) + wide * 0.35, wide + 3, tone))
        return out

    # --- beside the road
    def strips(s):
        r = s.r
        n = s.rows = int(round(r.L / LONG))
        q = s.at = np.arange(n + 1) * (r.L / n)
        c, t, hw = r.at(q, 0.0), r.dir(q), r.width(q)
        s.edge = hw + s.pave + 0.5
        base = c[:, 2] - s.below(q)
        s.x, s.z, s.p = {}, {}, {}
        road = r.p[::2, :2]
        for side in (-1, 1):
            m = side * np.c_[t[:, 1], -t[:, 0]]
            # As far as no other part of the road is nearer.
            free, still = s.edge.copy(), np.ones(n + 1, bool)
            for o in np.arange(0.5, OUT[-1] + 1, 1.0):
                p = c[:, :2] + m * (s.edge + o)[:, None]
                close = np.concatenate([np.hypot(p[i:i + 200, 0, None] - road[:, 0], p[i:i + 200, 1, None] - road[:, 1]).min(1) for i in range(0, n + 1, 200)])
                still &= close > s.edge + o - 0.35
                free[still] = (s.edge + o)[still]
            lim = np.minimum(free + 0.8, np.where(r.bend(q) * side > 0, 1e9, 1e9))
            inside = -r.bend(q) * side > 1e-4      # k is positive to the left
            lim[inside] = np.minimum(lim[inside], np.maximum(s.edge[inside], 0.99 / np.abs(r.bend(q)[inside])))
            x = np.minimum(OUT[None], (lim - s.edge)[:, None])
            p = c[:, None, :2] + m[:, None] * (s.edge[:, None] + x)[..., None]
            z = s.height(p.reshape(-1, 2)).reshape(x.shape)
            # Beside the pavement the road says how high it is, not its neighbours.
            own = np.array([np.interp(np.clip(x[i], 0, None), np.linspace(0, FAST, STEPS) ** 2, a) for i, a in enumerate(s.table(side, q))]) + base[:, None]
            f = smooth(0, 11, x)
            z = s.levelled(p.reshape(-1, 2), (own * (1 - f) + z * f).ravel()).reshape(x.shape)
            z[:, 0] = base + 0.10
            z[:, 1:] += 0.10 * np.exp(-np.clip(x[:, 1:], 0, None) / 4)
            s.x[side], s.z[side], s.p[side] = x, z, np.dstack([p, z])

    def table(s, side, q):
        """How the land rises at places between the ones kept."""
        a, u = s.rise[side], np.asarray(q) / s.q[1]
        i = np.floor(u).astype(int)
        f = (u - i)[:, None]
        n = len(s.q)
        i, j = (np.minimum(i, n - 1), np.minimum(i + 1, n - 1)) if s.open else (i % n, (i + 1) % n)
        return a[i] * (1 - f) + a[j] * f

    # --- the rest
    def net(s, rng):
        lo, hi = s.r.p[:, :2].min(0) - s.far, s.r.p[:, :2].max(0) + s.far
        pts, last = [], -1e9
        road = s.r.p[::3, :2]
        for reach, step in NET:
            x, y = np.meshgrid(np.arange(lo[0], hi[0], step), np.arange(lo[1], hi[1], step))
            p = np.c_[x.ravel() + np.where(np.arange(y.size) // x.shape[1] % 2, step / 2, 0), y.ravel()]
            p += rng.uniform(-0.26, 0.26, p.shape) * step
            d = np.concatenate([np.hypot(p[i:i + 2000, 0, None] - road[:, 0], p[i:i + 2000, 1, None] - road[:, 1]).min(1) for i in range(0, len(p), 2000)])
            pts.append(p[(d >= last) & (d < min(reach, s.far))])
            last = reach
        p = np.concatenate(pts)
        for c, _, wide, shape, *more in s.peaks:      # a summit gets corners of its own, or it would look like a pyramid
            if shape != 'mountain' and wide > 160:
                continue
            rings = ((0.10, 7), (0.21, 13), (0.33, 19), (0.46, 26), (0.60, 33), (0.76, 40), (0.92, 46)) if shape == 'mountain' else ((0.30, 6), (0.62, 10), (0.95, 13))
            gap = 0.12 if shape == 'mountain' else 0.45
            ring = np.concatenate([[c]] + [c + wide * k * np.c_[np.cos(a), np.sin(a)] for k, m in rings for a in [np.arange(m) * 2 * np.pi / m + rng.uniform(0, 1)]])
            ring += rng.normal(0, 0.12 * gap * wide, ring.shape)
            ring = ring[np.concatenate([np.hypot(ring[i:i + 50, 0, None] - road[:, 0], ring[i:i + 50, 1, None] - road[:, 1]).min(1) for i in range(0, len(ring), 50)]) > 46]
            if len(ring):
                p = np.concatenate([p[(np.hypot(*(p - c).T) > wide * 1.12) | (np.hypot(p[:, 0, None] - ring[:, 0], p[:, 1, None] - ring[:, 1]).min(1) > gap * wide)], ring])
        for path, wide, *_ in s.rivers:      # and so do the banks of a river
            far_ = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]
            at = np.arange(0, far_[-1], 13.0)
            c = np.c_[np.interp(at, far_, path[:, 0]), np.interp(at, far_, path[:, 1])]
            t = np.gradient(c, axis=0)
            t = np.c_[t[:, 1], -t[:, 0]] / np.linalg.norm(t, axis=1, keepdims=True)
            bank = np.concatenate([c + t * k for k in (-wide / 2 - 9, -wide / 2, 0, wide / 2, wide / 2 + 9)])
            bank = bank[np.concatenate([np.hypot(bank[i:i + 200, 0, None] - road[:, 0], bank[i:i + 200, 1, None] - road[:, 1]).min(1) for i in range(0, len(bank), 200)]) > 46]
            keep = np.concatenate([np.hypot(p[i:i + 2000, 0, None] - c[:, 0], p[i:i + 2000, 1, None] - c[:, 1]).min(1) for i in range(0, len(p), 2000)]) > wide / 2 + 14
            p = np.concatenate([p[keep], bank])
        z, s.off, s.near, s.side = s.height(p, True)
        s.tri = Delaunay(p)
        s.true = np.c_[p, z]
        # Under the strips it dives, or it would show through where the ground is hollow.
        s.netz = z - UNDER * smooth(OUT[-1] - 3, OUT[-1] - 14, s.off)
        s.on_net = LinearNDInterpolator(s.tri, s.netz)
        f = s.tri.simplices
        a, b, c = (s.true[f[:, i]] for i in range(3))
        f = np.where((np.cross(b - a, c - a)[:, 2] < 0)[:, None], f[:, ::-1], f)
        # What hides under the strips and the road for good is left out.
        s.f = f[(s.off[f] > OUT[-1] - 16).any(1) | (s.deepness(f))]

    def deepness(s, f):
        """Whether a triangle lies under a bridge, where one sees it."""
        return (s.deep[s.near[f]] > 0.5).any(1)

    def level(s, side, q, d):
        """Height of the land d metres from the middle of the road."""
        q = float(s.r.wrap(q))
        u = min(q / (s.r.L / s.rows), s.rows - 1e-6)
        i = int(u)
        f = u - i
        x = d - (s.edge[i] * (1 - f) + s.edge[i + 1] * f)
        if x > min(s.x[side][i, -1], s.x[side][i + 1, -1]):
            p = s.r.at(q, side * d)
            z = float(s.on_net(p[0], p[1]))
            if not np.isnan(z):
                return z
        a, b = (np.interp(x, s.x[side][k], s.z[side][k]) for k in (i, i + 1))
        return float(a * (1 - f) + b * f)

    def steep(s, side, q, d):
        """Metres the land rises on one metre away from the road."""
        return (s.level(side, q, d + 1.2) - s.level(side, q, d - 1.2)) / 2.4

    # --- what is drawn
    def look(s, p, n, off, near, side):
        """Colours, rock, terraces, wood: eight columns with the light at the end."""
        X, Y = p[:, 0], p[:, 1]
        a, b = fbm(X / 26 + 5, Y / 26 + 9, s.seed + 41, 4) / 0.94, fbm(X / 90 + 15, Y / 90 + 2, s.seed + 42, 3) / 0.875
        out = np.zeros((len(p), 8))
        names = np.where(side > 0, s.kinds[1][near], s.kinds[-1][near])
        names = np.where(off > 130 + 60 * b, None, names)
        slope = np.sqrt(np.clip(1 - n[:, 2] ** 2, 0, 1)) / np.maximum(n[:, 2], 0.05)
        for k in {*names.tolist()}:
            m, skin = names == k, s.skins[k]
            c0, c1 = (np.array(rgb(c), float) for c in skin['ground'])
            t = smooth(0.30, 0.70, 0.55 * a[m] + 0.45 * b[m])[:, None]
            out[m, :3] = c0 * (1 - t) + c1 * t
            lo, hi = skin['rock']
            out[m, 3] = 255 * smooth(lo, hi, slope[m] * (0.72 + 0.56 * a[m]))
            out[m, 4] = 255 * skin['terrace'] * smooth(6, 14, off[m]) * smooth(0.10, 0.18, slope[m])
            out[m, 5] = 255 * skin['wood'] * smooth(16, 34, off[m]) * smooth(0.18, 0.34, b[m] + 0.1)
        return out

    def meshes(s, light):
        """{name: mesh}: strips in pieces of road, the net in squares. `light(points, normals)` gives sunlight and skylight there, 0..1."""
        jobs = []
        for side in (-1, 1):
            n, m = s.p[side].shape[:2]
            i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij')
            k = (i * m + j).ravel()
            f = np.concatenate([np.c_[k, k + 1, k + m], np.c_[k + 1, k + m + 1, k + m]])
            v = s.p[side].reshape(-1, 3)
            a, b, c = (v[f[:, x]] for x in range(3))
            g = np.cross(b - a, c - a)
            f = np.where((g[:, 2] < 0)[:, None], f[:, ::-1], f)
            f, row = f[np.linalg.norm(g, axis=1) > 1e-3], np.r_[i.ravel(), i.ravel()][np.linalg.norm(g, axis=1) > 1e-3]
            q = np.repeat(s.at, m)
            d = side * (s.edge[:, None] + s.x[side]).ravel()
            near = np.minimum(np.round(q / s.q[1]).astype(int), len(s.q) - 1)
            jobs.append((v, f, row // int(round(s.rows / max(1, round(s.r.L / 540)))), np.c_[q, d], np.clip(s.x[side].ravel(), 0, None), near, np.full(len(v), side), v))
        mid = s.true[s.f].mean(1)
        cell = np.floor((mid[:, :2] - s.r.p[:, :2].min(0)) / 900).astype(int)
        far = np.unique(cell, axis=0, return_inverse=True)[1].ravel()
        v = np.c_[s.true[:, :2], s.netz]
        jobs.append((v, s.f, far, np.c_[np.zeros(len(v)), np.full(len(v), 900.0)], s.off, s.near, s.side, s.true))
        out = {}
        for i, (v, f, part, uv, off, near, side, real) in enumerate(jobs):
            a, b, c = (real[f[:, x]] for x in range(3))
            g = np.cross(b - a, c - a)
            n = np.zeros_like(v)
            for x in range(3):
                np.add.at(n, f[:, x], g)
            n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
            n[np.abs(n).sum(1) < 0.1] = (0, 0, 1)
            data = s.look(real, n, off, near, side)
            sun, sky = light(real + n * 0.5 + (0, 0, 0.3), n)
            data[:, 6], data[:, 7] = 255 * sun, 255 * sky
            for k in np.unique(part):
                m = f[part == k]
                used, back = np.unique(m, return_inverse=True)
                out.setdefault(f'hill:{"far" if i == 2 else "near"} {k}', []).append((v[used], back.reshape(m.shape), n[used], uv[used], np.round(data[used])))
        joined = {}
        for name, parts in out.items():
            base = np.cumsum([0] + [len(p[0]) for p in parts[:-1]])
            joined[name] = dict(v=np.concatenate([p[0] for p in parts]), f=np.concatenate([p[1] + b for p, b in zip(parts, base)]),
                                **{k: np.concatenate([p[x] for p in parts]) for k, x in (('n', 2), ('uv', 3), ('data', 4))})
        return joined

    def solid(s):
        """All of it as one mesh, for light and shade: corners and triangles."""
        V, F, base = [], [], 0
        for side in (-1, 1):
            n, m = s.p[side].shape[:2]
            i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij')
            k = (i * m + j).ravel()
            f = np.concatenate([np.c_[k, k + 1, k + m], np.c_[k + 1, k + m + 1, k + m]])
            V.append(s.p[side].reshape(-1, 3)); F.append((f[:, ::-1] if side > 0 else f) + base)
            base += n * m
        V.append(np.c_[s.true[:, :2], s.netz]); F.append(s.f + base)
        return np.concatenate(V), np.concatenate(F)


if __name__ == '__main__':
    # Looks at itself: no land on the road or the pavement, and `level` is what is drawn.
    from types import SimpleNamespace as Some
    from layout import Road
    n = 700
    s = np.arange(n) * 2.0
    x, z = np.cumsum(np.sin(0.9 * np.sin(s / 45))) * 2, np.cumsum(np.cos(0.9 * np.sin(s / 45))) * 2
    r = Road(dict(id='thu', length=(n - 1) * 2.0, pads=[], open=True, start=45.0, span=1000.0, crossings=[], legs=[0], x=-x, y=s * 0.07, z=z, hw=np.full(n, 8.0), k=0.9 * np.cos(s / 45) / 45))
    kinds = {'up': dict(rise=[(0, 0), (4, 5), (40, 40), (200, 90)]), 'down': dict(rise=[(0, 0), (3, -1), (40, -30), (160, -70)])}
    st = Some(r=r, pave=3.0, kinds=kinds, kind=lambda side, q: 'up' if side < 0 else 'down', place=lambda a: a * r.L)
    h = Hills(st, dict(bridges=[(0.5, 0.56, 9.0)]), 3)
    v, f = h.solid()
    import trimesh
    m = trimesh.Trimesh(v, f, process=False)
    rng = np.random.default_rng(1)
    q, d = rng.uniform(10, r.L - 10, 3000), rng.uniform(-1, 1, 3000)
    p = np.array([r.at(a, b * (r.width(a) + 3.2)) for a, b in zip(q, d)])
    hit = m.ray.intersects_location(p + (0, 0, 200), np.tile([0, 0, -1.0], (len(p), 1)), multiple_hits=False)
    above = hit[0][:, 2] - p[hit[1], 2]
    assert above.max() < 0.13, f'land {above.max():.2f} m over the pavement'
    off = np.array([(a, sd, r.width(a) + 3.5 + o) for a, sd, o in zip(q, np.sign(d), rng.uniform(0.3, 30, 3000))])
    p = np.array([r.at(a, sd * o) for a, sd, o in off])
    hit = m.ray.intersects_location(np.c_[p[:, :2], np.full(len(p), 900.0)], np.tile([0, 0, -1.0], (len(p), 1)), multiple_hits=False)
    err = np.array([h.level(*[(sd, a, o) for a, sd, o in [off[i]]][0]) for i in hit[1]]) - hit[0][:, 2]
    print('land and level differ by', np.round(np.percentile(np.abs(err), [50, 95, 99, 100]), 2), 'm;', len(f), 'triangles')
    assert np.percentile(np.abs(err), 95) < 0.35
