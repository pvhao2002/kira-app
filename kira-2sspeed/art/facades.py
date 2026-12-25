"""House fronts. Each is built twice from one description: in full detail for a picture taken straight from the street
(Cycles, soft light), and as a few boxes that carry that picture in the game."""
import numpy as np

from signs import BARS, SHOPS, rgb


def lin(c):
    v = np.array(rgb(c)) / 255
    return tuple(np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4))


def mix(a, b, t):
    p, q = np.array(rgb(a)), np.array(rgb(b))
    r = np.clip(p + (q - p) * t, 0, 255).astype(int)
    return int(r[0]) << 16 | int(r[1]) << 8 | int(r[2])


class Front:
    """x along the street, y towards it, z up; the wall stands at y = 0."""

    def __init__(s, w, seed, night=False):
        s.w, s.r, s.night, s.h = w, np.random.default_rng(seed), night, 0.0
        s.q = {}            # material -> list of (4 corners, colour, dirt, uv)
        s.low = []          # boxes and quads of the game mesh
        s.boards = []       # (x0, z0, x1, z1, y, shop) painted signs
        s.dirt = s.r.uniform(0.25, 0.9)
        s.skyline = False   # towers and gables stand out against the sky
        s.k = 1.0           # metres of street per metre of picture: what is very long is drawn small

    def pick(s, *a):
        return a[s.r.integers(len(a))]

    def quad(s, a, b, c, d, mat, col, uv=None):
        s.q.setdefault(mat, []).append(((a, b, c, d), col, s.dirt, uv))

    def box(s, x0, x1, y0, y1, z0, z1, mat, col, low=False, back=False):
        a, b, c, d = (x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)
        e, f, g, h = (x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)
        for k in ((a, b, c, d), (b, f, g, c), (e, a, d, h), (d, c, g, h), (e, f, b, a)) + (((f, e, h, g),) if back else ()):
            s.quad(*k, mat, col)
        if low:
            s.low.append((x0, x1, y0, y1, z0, z1))

    def bar(s, p, q, r, mat, col):
        """Thin square rod."""
        p, q = np.array(p, float), np.array(q, float)
        d = q - p
        u = np.cross(d, (0, 1, 0)) if abs(d[1]) < np.linalg.norm(d) * 0.9 else np.array([1.0, 0, 0])
        u = u / np.linalg.norm(u) * r
        v = np.cross(d / np.linalg.norm(d), u)
        c = [u + v, v - u, -u - v, u - v]
        for i in range(4):
            a, b = c[i], c[(i + 1) % 4]
            s.quad(tuple(p + a), tuple(p + b), tuple(q + b), tuple(q + a), mat, col)

    def wall(s, x0, x1, z0, z1, y, holes, mat, col):
        xs = sorted({x0, x1, *[min(max(h[i], x0), x1) for h in holes for i in (0, 1)]})
        zs = sorted({z0, z1, *[min(max(h[i], z0), z1) for h in holes for i in (2, 3)]})
        for a, b in zip(xs, xs[1:]):
            for c, d in zip(zs, zs[1:]):
                m, n = (a + b) / 2, (c + d) / 2
                if b - a > 1e-6 and d - c > 1e-6 and not any(h[0] < m < h[1] and h[2] < n < h[3] for h in holes):
                    s.quad((a, y, c), (b, y, c), (b, y, d), (a, y, d), mat, col)

    def reveal(s, x0, x1, z0, z1, y, deep, mat, col):
        b = y - deep
        s.quad((x0, b, z0), (x0, y, z0), (x0, y, z1), (x0, b, z1), mat, col)
        s.quad((x1, y, z0), (x1, b, z0), (x1, b, z1), (x1, y, z1), mat, col)
        s.quad((x0, b, z1), (x0, y, z1), (x1, y, z1), (x1, b, z1), mat, col)
        s.quad((x0, y, z0), (x0, b, z0), (x1, b, z0), (x1, y, z0), mat, col)

    # --- parts

    def pane(s, x0, x1, z0, z1, y):
        lit = s.night and s.r.random() < 0.55
        g = s.pick(0x1f2a30, 0x273339, 0x182126, 0x2d3a3d)
        s.quad((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), 'lamp' if lit else 'glass', s.pick(0xffd9a0, 0xffc678, 0xfff0d2, 0xcfe4ff) if lit else g)
        if s.r.random() < 0.45:      # a curtain
            c, k = s.pick(0xd8cdb8, 0xb9c4c0, 0xc79a86, 0x8fa1a8, 0xe8e2d6), s.r.uniform(0.25, 0.6)
            a, b = (x0, x0 + (x1 - x0) * k) if s.r.random() < 0.5 else (x1 - (x1 - x0) * k, x1)
            n = max(3, int((b - a) / 0.07))
            for i in range(n):
                q = a + (b - a) * i / n
                e = a + (b - a) * (i + 1) / n
                s.quad((q, y + 0.012, z0), (e, y + 0.030, z0), (e, y + 0.030, z1), (q, y + 0.012, z1), 'lamp' if lit else 'cloth', mix(c, 0xffd9a0, 0.5) if lit else c)

    def window(s, x0, x1, z0, z1, frame=0xe8e6e0, cols=2, rows=2, deep=0.14, y=0.0, wall=0xd9cfae, bars=False, t=0.045):
        """Glazing in a hole that the wall has already left open."""
        s.reveal(x0, x1, z0, z1, y, deep, 'plaster', wall)
        b = y - deep
        s.pane(x0, x1, z0, z1, b)
        for i in range(cols + 1):
            q = x0 + (x1 - x0 - t) * i / cols
            s.box(q, q + t, b, b + 0.05, z0, z1, 'paint', frame)
        for i in range(rows + 1):
            q = z0 + (z1 - z0 - t) * i / rows
            s.box(x0, x1, b, b + 0.04, q, q + t, 'paint', frame)
        if bars:
            for q in np.arange(x0 + 0.06, x1, 0.115):
                s.bar((q, y - 0.03, z0), (q, y - 0.03, z1), 0.007, 'metal', 0x3a3d40)
            for q in (z0 + (z1 - z0) * 0.33, z0 + (z1 - z0) * 0.67):
                s.bar((x0, y - 0.03, q), (x1, y - 0.03, q), 0.009, 'metal', 0x3a3d40)

    def louvre(s, x0, x1, z0, z1, y, col, open_=True):
        s.box(x0, x1, y, y + 0.035, z0, z1, 'paint', mix(col, 0, 0.35))
        t = 0.055
        for a, b, c, d in ((x0, x0 + t, z0, z1), (x1 - t, x1, z0, z1), (x0, x1, z0, z0 + t), (x0, x1, z1 - t, z1), (x0, x1, (z0 + z1) / 2 - t / 2, (z0 + z1) / 2 + t / 2)):
            s.box(a, b, y, y + 0.055, c, d, 'paint', col)
        for q in np.arange(z0 + t + 0.02, z1 - t, 0.062):
            s.quad((x0 + t, y + 0.050, q), (x1 - t, y + 0.050, q), (x1 - t, y + 0.036, q + 0.050), (x0 + t, y + 0.036, q + 0.050), 'paint', col)

    def shutters(s, x0, x1, z0, z1, wall, col=0x2c5a48, state='open'):
        """French window: louvred leaves folded back on the wall, or closed."""
        if state == 'closed':
            s.reveal(x0, x1, z0, z1, 0, 0.10, 'plaster', wall)
            m = (x0 + x1) / 2
            s.louvre(x0, m, z0, z1, -0.08, col)
            s.louvre(m, x1, z0, z1, -0.08, col)
            return
        s.window(x0, x1, z0, z1, mix(col, 0xffffff, 0.75), 2, 3, 0.16, 0, wall)
        p = (x1 - x0) / 2
        s.louvre(x0 - p, x0, z0, z1, 0.01, col)
        s.louvre(x1, x1 + p, z0, z1, 0.01, col)

    def rail(s, x0, x1, y, z, kind, col, h=0.95):
        """Balcony front at depth y with its slab under z."""
        s.box(x0, x1, 0, y, z - 0.13, z, 'plaster', mix(col, 0xffffff, 0.2))
        s.low.append((x0, x1, 0, y, z - 0.13, z + h))
        iron = 0x26292c if kind != 'white' else 0xe9e9e4
        if kind == 'wall':
            s.box(x0, x1, y - 0.10, y, z, z + h * 0.92, 'plaster', col)
            s.box(x0 - 0.03, x1 + 0.03, y - 0.13, y + 0.03, z + h * 0.92, z + h, 'plaster', mix(col, 0xffffff, 0.35))
        elif kind == 'glass':
            s.quad((x0, y - 0.03, z), (x1, y - 0.03, z), (x1, y - 0.03, z + h), (x0, y - 0.03, z + h), 'veil', 0x9fb8bd)
            s.box(x0, x1, y - 0.05, y, z + h, z + h + 0.05, 'metal', 0xb9bdc0)
            for q in np.linspace(x0, x1, max(2, int((x1 - x0) / 1.2) + 1)):
                s.box(q - 0.02, q + 0.02, y - 0.05, y, z, z + h, 'metal', 0xb9bdc0)
        elif kind == 'vase':
            for q in np.arange(x0 + 0.10, x1 - 0.05, 0.19):
                for a, b, r in ((0, 0.10, 0.055), (0.10, 0.30, 0.075), (0.30, 0.55, 0.045), (0.55, 0.72, 0.030), (0.72, 0.80, 0.052)):
                    s.box(q - r, q + r, y - 0.05 - r, y - 0.05 + r, z + a * h, z + b * h, 'plaster', mix(col, 0xffffff, 0.4))
            s.box(x0 - 0.03, x1 + 0.03, y - 0.15, y + 0.03, z + h * 0.80, z + h, 'plaster', mix(col, 0xffffff, 0.4))
        else:
            for q in np.arange(x0 + 0.04, x1, 0.105):
                s.bar((q, y - 0.03, z), (q, y - 0.03, z + h), 0.0085, 'metal', iron)
            if kind == 'scroll':
                for q in np.arange(x0 + 0.25, x1 - 0.2, 0.42):
                    a = np.linspace(0, 2 * np.pi, 13)
                    ring = [(q + 0.13 * np.cos(k), y - 0.02, z + h * 0.52 + 0.16 * np.sin(k)) for k in a]
                    for p0, p1 in zip(ring, ring[1:]):
                        s.bar(p0, p1, 0.010, 'metal', iron)
            for q in (z + 0.06, z + h * 0.16, z + h):
                s.box(x0, x1, y - 0.05, y - 0.01, q, q + 0.035, 'metal', iron)

    def ac(s, x, y, z):
        c = s.pick(0xdfe0dc, 0xcfd1cc, 0xe8e8e4)
        s.box(x, x + 0.78, y, y + 0.30, z, z + 0.54, 'paint', c)
        a = np.linspace(0, 2 * np.pi, 21)
        for r in (0.05, 0.10, 0.15, 0.20):
            p = [(x + 0.29 + r * np.cos(k), y + 0.305, z + 0.27 + r * np.sin(k)) for k in a]
            for u, v in zip(p, p[1:]):
                s.bar(u, v, 0.006, 'metal', 0x55595c)
        for k in range(6):
            s.quad((x + 0.09, y + 0.302, z + 0.10 + 0.0 * k), (x + 0.49, y + 0.302, z + 0.10), (x + 0.49, y + 0.302, z + 0.44), (x + 0.09, y + 0.302, z + 0.44), 'paint', 0x3b3f42) if k == 0 else None
        for k in np.arange(z + 0.08, z + 0.48, 0.05):
            s.box(x + 0.56, x + 0.74, y + 0.30, y + 0.308, k, k + 0.018, 'paint', 0x9a9d9a)
        s.box(x + 0.05, x + 0.73, y - 0.3, y + 0.3, z - 0.04, z, 'metal', 0x4a4d50)

    def plants(s, x0, x1, y, z, n=None, tall=0.45):
        for _ in range(n or max(2, int((x1 - x0) * 3))):
            x, g = s.r.uniform(x0, x1), s.pick(0x3f6b2a, 0x587f33, 0x2f5526, 0x6f8f3a, 0x46763a)
            r = s.r.uniform(0.10, 0.20)
            s.box(x - 0.09, x + 0.09, y - 0.09, y + 0.09, z, z + 0.17, 'plaster', s.pick(0x9a5a3a, 0xb8b2a4, 0x5a5550))
            hh = tall * s.r.uniform(0.5, 1.3)
            for _ in range(46):
                c = np.array([x, y, z + 0.17 + hh / 2]) + s.r.normal(0, 1, 3) * (r, r, hh * 0.38)
                u, v = s.r.normal(0, 1, 3), s.r.normal(0, 1, 3)
                u, v = u / np.linalg.norm(u) * 0.075, v / np.linalg.norm(v) * 0.040
                s.quad(tuple(c - u), tuple(c + v), tuple(c + u), tuple(c - v), 'leaf', mix(g, 0xb6c45a, s.r.uniform(0, 0.35)))
            if s.r.random() < 0.3:
                f = s.pick(0xd0326a, 0xe8542e, 0xf2c12e, 0xe9e2ea)
                for _ in range(14):
                    c = np.array([x, y + 0.05, z + 0.2 + hh * 0.7]) + s.r.normal(0, 1, 3) * (r, r * 0.6, hh * 0.3)
                    s.box(c[0] - 0.02, c[0] + 0.02, c[1] - 0.02, c[1] + 0.02, c[2] - 0.02, c[2] + 0.02, 'leaf', f)

    def board(s, x0, x1, z0, z1, y, shop, deep=0.16):
        s.box(x0, x1, y, y + deep, z0, z1, 'paint', mix(shop[2], 0, 0.3), low=True)
        s.boards.append((x0, z0, x1, z1, y + deep + 0.004, shop))

    def awning(s, x0, x1, z, out, col, col2=None, drop=0.45):
        n = max(4, int((x1 - x0) / 0.28))
        for i in range(n):
            a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
            c = col if i % 2 == 0 or col2 is None else col2
            s.quad((a, out, z - drop), (b, out, z - drop), (b, 0, z), (a, 0, z), 'cloth', c)
            s.quad((a, out, z - drop - 0.18), (b, out, z - drop - 0.18), (b, out, z - drop), (a, out, z - drop), 'cloth', mix(c, 0, 0.12))
        s.low.append(('awning', x0, x1, out, z, drop))

    # --- ground floors

    def goods(s, x0, x1, z0, z1, y):
        """Shelves full of boxes in a lit room behind the front."""
        w = s.pick(0xe9e4d8, 0xd9e2e4, 0xefe0c4, 0xc9d6c8)
        d = 2.6
        s.quad((x0, y - d, z0), (x1, y - d, z0), (x1, y - d, z1), (x0, y - d, z1), 'plaster', w)
        s.quad((x0, y - d, z0), (x0, y, z0), (x0, y, z1), (x0, y - d, z1), 'plaster', w)
        s.quad((x1, y, z0), (x1, y - d, z0), (x1, y - d, z1), (x1, y, z1), 'plaster', w)
        s.quad((x0, y - d, z1), (x0, y, z1), (x1, y, z1), (x1, y - d, z1), 'plaster', 0xf2f0ea)
        s.quad((x0, y, z0), (x0, y - d, z0), (x1, y - d, z0), (x1, y, z0), 'plaster', 0xa9a294)
        for k in np.linspace(x0 + 0.5, x1 - 0.5, max(2, int((x1 - x0) / 1.4))):
            s.box(k - 0.3, k + 0.3, y - 1.6, y - 1.45, z1 - 0.06, z1 - 0.03, 'tube', 0xfff4de, back=True)
        # One trade, one range of colours.
        range_ = s.pick((0xe8e0cf, 0xcbb894, 0x8a6a4a, 0xf4f1ea), (0xd8dfe2, 0x9fb2ba, 0xf2f4f4, 0x5b7480), (0xe6d5c6, 0xc98d78, 0x8c4a3c, 0xf0e8dc),
                        (0xdce3d0, 0x93a878, 0x5d7350, 0xefece0), (0xf2f0ea, 0xd9b04a, 0xb0392c, 0x36506b), (0x3a3230, 0x6d5a4a, 0xb89a72, 0xd9cbb2))
        style = s.pick('shelves', 'shelves', 'racks', 'counter')
        if style != 'counter':
            for z in np.arange(z0 + (0.55 if style == 'shelves' else 1.15), z1 - 0.6, 0.62 if style == 'shelves' else 1.05):
                s.box(x0, x1, y - d, y - d + 0.35, z - 0.04, z, 'paint', mix(w, 0x6b5a48, 0.45))
                x = x0 + 0.05
                while x < x1 - 0.15:
                    b = s.r.uniform(0.10, 0.34) if style == 'shelves' else s.r.uniform(0.05, 0.10)
                    h = s.r.uniform(0.16, 0.44) if style == 'shelves' else -s.r.uniform(0.55, 0.85)
                    c = mix(range_[s.r.integers(4)], range_[s.r.integers(4)], s.r.uniform(0, 0.6))
                    s.box(x, min(x + b, x1), y - d + 0.05, y - d + 0.30, z + min(0, h), z + max(0, h), 'cloth' if h < 0 else 'paint', c)
                    x += b + s.r.uniform(0.0, 0.14 if style == 'shelves' else 0.03)
        else:
            s.box(x0 + 0.2, x1 - 0.2, y - d, y - d + 0.04, z0 + 1.5, z1 - 0.4, 'paint', range_[1])
            for k in range(4):
                a = x0 + 0.3 + (x1 - x0 - 0.8) * k / 4
                s.box(a, a + (x1 - x0 - 0.8) / 4 - 0.1, y - d + 0.04, y - d + 0.06, z0 + 1.65, z1 - 0.6, 'paint', range_[k % 4])
        for _ in range(int(s.r.integers(1, 4))):
            x, k = s.r.uniform(x0 + 0.2, x1 - 0.9), s.r.uniform(0.75, 1.1)
            s.box(x, x + s.r.uniform(0.5, 0.9), y - 1.3, y - s.r.uniform(0.5, 0.8), z0, z0 + k, 'paint', s.pick(0x8a5a34, 0xd8d4ca, 0x9fb1b8, range_[2]))
        if s.r.random() < 0.4:      # someone inside
            x = s.r.uniform(x0 + 0.3, x1 - 0.3)
            s.box(x - 0.20, x + 0.20, y - 1.5, y - 1.3, z0 + 0.8, z0 + 1.42, 'cloth', s.pick(0x34495e, 0xb03a3a, 0xe8e4da, 0x4f6b4a))
            s.box(x - 0.09, x + 0.09, y - 1.5, y - 1.32, z0 + 1.46, z0 + 1.70, 'paint', 0xb98a68)
            s.box(x - 0.10, x + 0.10, y - 1.52, y - 1.34, z0 + 1.62, z0 + 1.76, 'paint', 0x1b1614)

    def shopfront(s, kind, h, wall, shop):
        w, r = s.w, s.r
        p = 0.24 if w < 7 else 0.35
        stone = s.pick(0x6b655c, 0x8f8a80, 0x3d3f42, 0xb0a48e, 0x7c4a34)
        for a, b in ((0, p), (w - p, w)):
            s.box(a, b, -0.4, 0.0, 0, h, 'plaster', stone if r.random() < 0.6 else wall)
        x0, x1, top = p, w - p, h - 1.08
        s.quad((0, 0, h - 1.12), (w, 0, h - 1.12), (w, 0, h), (0, 0, h), 'plaster', wall)
        if kind == 'roll':
            c = s.pick(0x7d8e94, 0x6f8f86, 0xc9c5b6, 0x9aa7b4, 0x8a9a6e)
            for z in np.arange(0.05, top + 0.05, 0.095):
                s.quad((x0, -0.22, z), (x1, -0.22, z), (x1, -0.185, z + 0.05), (x0, -0.185, z + 0.05), 'metal2', c)
                s.quad((x0, -0.185, z + 0.05), (x1, -0.185, z + 0.05), (x1, -0.22, z + 0.095), (x0, -0.22, z + 0.095), 'metal2', c)
            s.box(x0, x1, -0.24, -0.16, 0, 0.09, 'metal', 0x4c5052)
            if r.random() < 0.7:      # phone numbers of drilling firms get painted over sooner or later
                for _ in range(3):
                    x, z = r.uniform(x0 + 0.1, x1 - 0.7), r.uniform(0.5, 1.9)
                    s.quad((x, -0.180, z), (x + r.uniform(0.3, 0.6), -0.180, z), (x + 0.5, -0.180, z + 0.14), (x, -0.180, z + 0.12), 'plaster', mix(c, 0xffffff, 0.35))
        elif kind == 'gate':
            c = s.pick(0x2f5f7a, 0x3a6b4c, 0x7b2f26, 0x3b3f44)
            s.quad((x0, -0.30, 0), (x1, -0.30, 0), (x1, -0.30, top), (x0, -0.30, top), 'glass', 0x1a1e20)
            for q in np.arange(x0, x1, 0.135):
                s.box(q, q + 0.030, -0.25, -0.20, 0.03, top, 'metal2', c)
            for z in np.arange(0.2, top - 0.1, 0.30):
                for q in np.arange(x0, x1 - 0.13, 0.135):
                    s.bar((q + 0.015, -0.225, z), (q + 0.150, -0.225, z + 0.16), 0.006, 'metal2', mix(c, 0, 0.2))
                    s.bar((q + 0.015, -0.225, z + 0.16), (q + 0.150, -0.225, z), 0.006, 'metal2', mix(c, 0, 0.2))
        else:
            s.goods(x0, x1, 0.12, top, -0.25)
            if kind == 'glass':
                n = max(2, int((x1 - x0) / 1.15))
                f = s.pick(0x2b2d30, 0xc9ccce, 0x6d4a2e)
                for i in range(n + 1):
                    q = x0 + (x1 - x0 - 0.05) * i / n
                    s.box(q, q + 0.05, -0.24, -0.17, 0, top, 'metal', f)
                for q in (0.06, 2.25, top - 0.06):
                    s.box(x0, x1, -0.24, -0.17, q, q + 0.06, 'metal', f)
                s.quad((x0, -0.2, 0), (x1, -0.2, 0), (x1, -0.2, top), (x0, -0.2, top), 'veil', 0x7f979c)
            else:      # open eatery: cabinet, stools
                x = x0 + 0.2
                s.box(x, x + 1.2, -0.15, 0.35, 0, 0.85, 'metal', 0xc3c8ca)
                s.box(x, x + 1.2, -0.10, 0.30, 0.85, 1.45, 'veil', 0xa9c0c4)
                for k in range(5):
                    s.box(x + 0.08 + 0.22 * k, x + 0.24 + 0.22 * k, 0.0, 0.2, 0.90, 1.05 + 0.05 * (k % 3), 'paint', s.pick(0xb5402a, 0xd9a441, 0xe9e2cf, 0x6b8f3a))
                for k in range(4):
                    q = r.uniform(x0 + 1.4, x1 - 0.3) if x1 - x0 > 2 else r.uniform(x0, x1 - 0.3)
                    s.box(q, q + 0.26, 0.15 + 0.12 * (k % 2), 0.41 + 0.12 * (k % 2), 0, 0.28, 'paint', s.pick(0xc62a20, 0x1f5fb0, 0xd8421e))
        s.board(0.04, w - 0.04, h - 1.12, h - 0.15, 0.02, shop, r.uniform(0.10, 0.22))
        if r.random() < 0.55:
            c = s.pick(0x9c2a20, 0x1f5d3a, 0x2a4f8a, 0xc98a1e, 0x7a7f80)
            s.awning(0.05, w - 0.05, h - 1.16, r.uniform(0.9, 1.35), c, s.pick(None, 0xf0ebe0))


# --- styles

WALLS = [0xe7dcc0, 0xe3c987, 0xcfd9cf, 0xbcd0d6, 0xe9e6de, 0xdcb9a0, 0xd9d2c4, 0xb9c4a6, 0xe8d3a8, 0xc9b8a0]


def tube(w, n, seed, shop, night=False, old=0.5):
    """Narrow shop-house, one room wide."""
    s = Front(w, seed, night)
    r = s.r
    wall = s.pick(*WALLS)
    trim = mix(wall, 0xffffff, 0.5)
    s.dirt = r.uniform(0.3, 1.0) * old + r.uniform(0, 0.3)
    h0 = r.uniform(3.8, 4.3)
    s.shopfront(s.pick('glass', 'glass', 'open', 'roll', 'gate') if not night else s.pick('glass', 'open'), h0, wall, shop)
    kind = s.pick('balcony', 'balcony', 'flat', 'glass', 'cage')
    rail = s.pick('iron', 'iron', 'scroll', 'wall', 'glass', 'vase', 'white')
    z = h0
    for i in range(1, n):
        h = r.uniform(3.15, 3.5)
        f = s.pick(0xe9e7e2, 0x2f3336, 0x5a3b25, 0x8a9296) if i == 1 else f
        if kind == 'glass':
            a, b, c, d = 0.28, w - 0.28, z + 0.75, z + h - 0.30
            s.wall(0, w, z, z + h, 0, [(a, b, c, d)], 'plaster', wall)
            s.window(a, b, c, d, f, max(3, int(w)), 2, 0.12, 0, wall)
            s.box(0, w, 0, 0.10, z - 0.06, z + 0.14, 'plaster', trim)
        elif kind == 'balcony':
            m = w * r.uniform(0.42, 0.58)
            holes = [(0.35, m - 0.15, z + 0.02, z + 2.35), (m + 0.15, w - 0.35, z + 0.85, z + 2.35)] if w > 3.6 else [(0.5, w - 0.5, z + 0.02, z + 2.4)]
            s.wall(0, w, z, z + h, 0, holes, 'plaster', wall)
            for q, (a, b, c, d) in enumerate(holes):
                s.window(a, b, c, d, f, 2 if b - a < 1.5 else 4, 3 if q == 0 else 2, 0.12, 0, wall, bars=q == 1 and r.random() < 0.5)
            s.rail(0.06, w - 0.06, r.uniform(0.75, 1.05), z, rail, wall)
            if r.random() < 0.7:
                s.plants(0.25, w - 0.25, 0.62, z, tall=r.uniform(0.3, 0.7))
        elif kind == 'cage':
            holes = [(0.45, w / 2 - 0.12, z + 0.8, z + 2.3), (w / 2 + 0.12, w - 0.45, z + 0.8, z + 2.3)]
            s.wall(0, w, z, z + h, 0, holes, 'plaster', wall)
            for a, b, c, d in holes:
                s.window(a, b, c, d, f, 2, 2, 0.12, 0, wall)
            y, a, b, c, d = 0.62, 0.25, w - 0.25, z + 0.55, z + 2.55
            for q in np.arange(a, b + 0.01, 0.13):
                s.bar((q, y, c), (q, y, d), 0.008, 'metal2', 0x6d7476)
            for q in np.arange(c, d + 0.01, 0.40):
                s.bar((a, y, q), (b, y, q), 0.010, 'metal2', 0x6d7476)
                s.bar((a, 0, q), (a, y, q), 0.010, 'metal2', 0x6d7476)
                s.bar((b, 0, q), (b, y, q), 0.010, 'metal2', 0x6d7476)
            s.box(a, b, 0, y + 0.06, d, d + 0.03, 'metal2', 0x8f979a)
            s.low.append((a, b, 0, y, c, d + 0.03))
            s.plants(a + 0.1, b - 0.1, 0.40, c, tall=0.4)
            for _ in range(int(r.integers(0, 6))):      # washing
                q = r.uniform(a + 0.1, b - 0.5)
                s.quad((q, 0.5, d - 0.95), (q + 0.4, 0.5, d - 0.95), (q + 0.42, 0.5, d - 0.15), (q - 0.02, 0.5, d - 0.15), 'cloth', int(r.integers(0, 0xffffff)) | 0x404040)
        else:
            k = 1 if w < 3.8 else 2
            holes = [(w * (i2 + 0.5) / k - 0.62, w * (i2 + 0.5) / k + 0.62, z + 0.85, z + 2.45) for i2 in range(k)]
            s.wall(0, w, z, z + h, 0, holes, 'plaster', wall)
            for a, b, c, d in holes:
                if old > 0.6:
                    s.shutters(a + 0.25, b - 0.25, c, d, wall, s.pick(0x2c5a48, 0x4a6f5c, 0x6b4a2e), s.pick('open', 'closed'))
                else:
                    s.window(a, b, c, d, f, 2, 2, 0.12, 0, wall, bars=r.random() < 0.6)
                s.box(a - 0.12, b + 0.12, 0, 0.50, d + 0.06, d + 0.14, 'plaster', trim, low=True)
                s.box(a - 0.06, b + 0.06, 0, 0.10, c - 0.09, c, 'plaster', trim)
        if kind in ('flat', 'balcony', 'cage') and r.random() < 0.65:
            s.ac(r.uniform(0.1, w - 0.95), 0.02 if kind != 'balcony' else 0.05, z + 2.55)
        z += h
        s.box(0, w, 0, 0.07, z - 0.10, z + 0.02, 'plaster', trim)
    # Parapet, sometimes a tin roof over the terrace.
    p = r.uniform(0.8, 1.1)
    s.wall(0, w, z, z + p, 0, [], 'plaster', wall)
    s.box(-0.0, w, 0, 0.16, z + p, z + p + 0.14, 'plaster', trim, low=True)
    if old > 0.4 and r.random() < 0.5:
        s.box(w * 0.3, w * 0.7, 0, 0.05, z + p * 0.25, z + p * 0.8, 'plaster', trim)
    s.h = z + p + 0.14
    s.pipe(r.uniform(0.08, 0.2) if r.random() < 0.5 else w - r.uniform(0.08, 0.2), h0 + 0.3, s.h - 0.3)
    if r.random() < 0.6:
        s.cable(h0 + r.uniform(0.2, 0.5))
    return s


def pipe(s, x, z0, z1):
    s.box(x - 0.05, x + 0.05, 0, 0.10, z0, z1, 'paint', s.pick(0x9ea5a6, 0xd8d6cf, 0x8c7f6c))


def cable(s, z):
    for k in range(int(s.r.integers(3, 8))):
        a = z + s.r.uniform(-0.12, 0.12)
        sag = s.r.uniform(0.03, 0.16)
        p = [(s.w * t, 0.08 + 0.02 * k, a - sag * 4 * t * (1 - t)) for t in np.linspace(0, 1, 9)]
        for u, v in zip(p, p[1:]):
            s.bar(u, v, s.r.uniform(0.006, 0.014), 'rubber', 0x17181a)
    x = s.r.uniform(0.3, s.w - 0.5)
    s.box(x, x + 0.35, 0, 0.18, z - 0.55, z - 0.05, 'paint', 0xb9bcb8)


Front.pipe, Front.cable = pipe, cable


def old_house(w, seed, shop, floors=2, night=False):
    """Two storeys under a tiled roof, wooden shutters, moss and soot."""
    s = Front(w, seed, night)
    r = s.r
    wall = s.pick(0xd8c08a, 0xcdbf9f, 0xb9b39c, 0xd9b56a, 0xc7c2ae)
    trim = mix(wall, 0xffffff, 0.35)
    s.dirt = r.uniform(0.7, 1.25)
    h0 = r.uniform(3.4, 3.8)
    s.shopfront(s.pick('open', 'glass', 'gate') if not night else 'open', h0, wall, shop)
    z = h0
    for i in range(1, floors):
        h = r.uniform(2.9, 3.2)
        wood = s.pick(0x5a3b22, 0x2f5546, 0x4a5a3c, 0x6d4a2c)
        a, b = w / 2 - min(1.35, w * 0.32), w / 2 + min(1.35, w * 0.32)
        s.wall(0, w, z, z + h, 0, [(a, b, z + 0.05, z + 2.3)], 'plaster', wall)
        s.reveal(a, b, z + 0.05, z + 2.3, 0, 0.12, 'plaster', wall)
        k = 4
        op = int(r.integers(0, 3))
        for q in range(k):
            u, v = a + (b - a) * q / k, a + (b - a) * (q + 1) / k
            if op and q in (1, 2):
                s.pane(u, v, z + 0.05, z + 2.3, -0.4)
            else:
                s.louvre(u, v, z + 0.05, z + 2.3, -0.09, wood)
        s.rail(0.05, w - 0.05, r.uniform(0.55, 0.85), z, s.pick('vase', 'wall', 'iron', 'scroll'), wall, 0.85)
        s.plants(0.2, w - 0.2, 0.45, z, tall=0.45)
        s.box(a - 0.15, b + 0.15, 0, 0.10, z + 2.38, z + 2.52, 'plaster', trim)
        if r.random() < 0.5:
            s.ac(r.uniform(0.05, max(0.06, w - 0.9)), 0.03, z + 2.45)
        z += h
    # Eaves and the slope that the street sees.
    out, rise, deep = 0.55, r.uniform(1.5, 2.1), 3.2
    c = s.pick(0x8c4a30, 0x7a3f2a, 0x94583a, 0x6d4534)
    n = int(w / 0.17)
    for i in range(n):
        a, b = w * i / n, w * (i + 1) / n
        for j in range(16):
            t0, t1 = j / 16, (j + 1) / 16
            y0, y1 = out - (out + deep) * t0, out - (out + deep) * t1
            z0, z1 = z - 0.12 + rise * t0 + 0.03, z - 0.12 + rise * t1
            q = mix(c, 0x3a3a34, r.uniform(0, 0.55))
            m = (a + b) / 2
            s.quad((a, y0, z0), (m, y0, z0 + 0.055), (m, y1, z1 + 0.055), (a, y1, z1), 'tile', q)
            s.quad((m, y0, z0 + 0.055), (b, y0, z0), (b, y1, z1), (m, y1, z1 + 0.055), 'tile', q)
    s.box(0, w, -deep, -deep + 0.25, z + rise - 0.2, z + rise + 0.10, 'plaster', 0x8b857a)
    s.box(0, w, 0, out - 0.05, z - 0.20, z - 0.13, 'paint', 0x4a3524)
    s.low.append(('roof', 0, w, out, -deep, z - 0.12, z - 0.12 + rise))
    s.h = z + rise
    if r.random() < 0.7:
        s.cable(h0 + 0.35)
    return s


def colonial(w, seed, floors=3, shop=None, wall=None, green=0x2f5d4a, arcade=True, night=False, mansard=False):
    """French period street front: arcade or tall shop windows, shuttered bays, string courses, a heavy cornice."""
    s = Front(w, seed, night)
    r = s.r
    wall = wall or s.pick(0xe4bf62, 0xe9cf8c, 0xefe6cf, 0xd9b45c)
    trim = mix(wall, 0xffffff, 0.72)
    s.dirt = r.uniform(0.25, 0.7)
    bays = max(3, int(round(w / 3.4)))
    b = w / bays
    h0 = 4.7
    # Ground floor.
    holes = [(b * i + b * 0.17, b * i + b * 0.83, 0, 3.7) for i in range(bays)]
    s.wall(0, w, 0, h0, 0, [(a, c, d, e - 0.0) for a, c, d, e in holes], 'plaster', wall)
    for i, (a, c, _, top) in enumerate(holes):
        s.reveal(a, c, 0, top, 0, 0.45, 'plaster', trim)
        s.goods(a, c, 0.15, top - 0.1, -0.5)
        f = 0x2c2f32 if r.random() < 0.6 else 0x5a3b25
        for q in np.linspace(a, c - 0.05, 4):
            s.box(q, q + 0.05, -0.50, -0.42, 0, top, 'metal', f)
        s.box(a, c, -0.5, -0.42, 2.5, 2.57, 'metal', f)
        s.quad((a, -0.46, 0), (c, -0.46, 0), (c, -0.46, top), (a, -0.46, top), 'veil', 0x7f979c)
        if arcade:      # round heads: the corners are filled in again
            m, rad = (a + c) / 2, (c - a) / 2
            k = np.linspace(0, np.pi, 17)
            for u, v in zip(k, k[1:]):
                x0, x1 = m + rad * np.cos(u), m + rad * np.cos(v)
                z0, z1 = top - rad + rad * np.sin(u), top - rad + rad * np.sin(v)
                s.quad((x1, 0.002, z1), (x0, 0.002, z0), (x0, 0.002, top + 0.01), (x1, 0.002, top + 0.01), 'plaster', wall)
                s.quad((x0, 0.002, z0), (x1, 0.002, z1), (x1, -0.45, z1), (x0, -0.45, z0), 'plaster', trim)
                p0, p1 = (m + (rad + 0.14) * np.cos(u), 0.05, top - rad + (rad + 0.14) * np.sin(u)), (m + (rad + 0.14) * np.cos(v), 0.05, top - rad + (rad + 0.14) * np.sin(v))
                s.quad((x1, 0.05, z1), (x0, 0.05, z0), p0, p1, 'plaster', trim)
        s.box(a - 0.17, a, 0, 0.10, 0, 0.5, 'plaster', trim)
        s.box(c, c + 0.17, 0, 0.10, 0, 0.5, 'plaster', trim)
    for z in np.arange(0.55, h0 - 0.6, 0.42):      # rusticated joints
        for i in range(bays + 1):
            x = b * i
            s.box(max(0, x - b * 0.13), min(w, x + b * 0.13), 0, 0.035, z, z + 0.36, 'plaster', wall)
    s.box(0, w, 0, 0.28, h0 - 0.30, h0, 'plaster', trim, low=True)
    if shop:
        k = min(w * 0.6, 9)
        s.board(w / 2 - k / 2, w / 2 + k / 2, h0 - 1.0, h0 - 0.36, 0.03, shop, 0.10)
    z = h0
    mid = bays // 2
    for f in range(1, floors):
        h = 4.1 if f == 1 else 3.6
        tall = f == 1
        hs = []
        for i in range(bays):
            m = b * (i + 0.5)
            hs.append((m - b * 0.17, m + b * 0.17, z + (0.05 if tall else 0.75), z + (2.95 if tall else 2.75)))
        s.wall(0, w, z, z + h, 0, hs, 'plaster', wall)
        for i, (a, c, d, e) in enumerate(hs):
            s.shutters(a, c, d, e, wall, green, 'closed' if r.random() < 0.3 else 'open')
            s.box(a - 0.20, c + 0.20, 0, 0.12, e + 0.10, e + 0.22, 'plaster', trim)
            s.box(a - 0.28, c + 0.28, 0, 0.20, e + 0.22, e + 0.34, 'plaster', trim)
            if tall:
                s.rail(a - b * 0.22, c + b * 0.22, 0.55, z, 'scroll', wall)
            else:
                s.box(a - 0.10, c + 0.10, 0, 0.14, d - 0.12, d, 'plaster', trim)
            if tall and abs(i - mid) < 1:
                k = np.linspace(0, np.pi, 11)
                for u, v in zip(k, k[1:]):
                    m, rad = (a + c) / 2, (c - a) / 2 + 0.28
                    s.quad((m, 0.16, e + 0.34), (m + rad * np.cos(u), 0.16, e + 0.34 + 0.42 * np.sin(u)), (m + rad * np.cos(v), 0.16, e + 0.34 + 0.42 * np.sin(v)), (m, 0.16, e + 0.34), 'plaster', trim)
        for i in range(bays + 1):      # pilasters
            x = b * i
            s.box(max(0, x - 0.22), min(w, x + 0.22), 0, 0.09, z, z + h - 0.2, 'plaster', trim)
            s.box(max(0, x - 0.29), min(w, x + 0.29), 0, 0.14, z + h - 0.45, z + h - 0.2, 'plaster', trim)
        z += h
        s.box(0, w, 0, 0.22, z - 0.20, z, 'plaster', trim, low=f == floors - 1)
    # Cornice with dentils, then balustrade or a steep slate roof.
    for q in np.arange(0.05, w - 0.05, 0.24):
        s.box(q, q + 0.12, 0.10, 0.42, z, z + 0.16, 'plaster', trim)
    s.box(0, w, 0, 0.60, z + 0.16, z + 0.42, 'plaster', trim, low=True)
    z += 0.42
    if mansard:
        c = 0x4b5057
        for j in range(12):
            z0, z1, y0, y1 = z + 2.6 * j / 12, z + 2.6 * (j + 1) / 12, -0.25 - 0.9 * j / 12, -0.25 - 0.9 * (j + 1) / 12
            n = int(w / 0.3)
            for i in range(n):
                s.quad((w * i / n, y0 + 0.02, z0), (w * (i + 1) / n - 0.012, y0 + 0.02, z0), (w * (i + 1) / n - 0.012, y1, z1), (w * i / n, y1, z1), 'tile', mix(c, 0x2b2e33, r.uniform(0, 0.6)))
        for i in range(1, bays, 2):
            m = b * (i + 0.0)
            s.box(m - 0.75, m + 0.75, -1.2, 0.0, z + 0.2, z + 2.2, 'plaster', trim, low=True)
            s.window(m - 0.45, m + 0.45, z + 0.45, z + 1.9, 0xefece4, 2, 2, -0.02, 0.0, trim)
        s.box(0, w, -1.3, -1.1, z + 2.6, z + 2.8, 'plaster', 0x7a7d80)
        s.low.append(('slope', 0, w, -0.25, -1.15, z, z + 2.6))
        s.h = z + 2.8
    else:
        s.wall(0, w, z, z + 0.25, 0, [], 'plaster', trim)
        for q in np.arange(0.12, w - 0.1, 0.27):
            s.box(q - 0.06, q + 0.06, -0.12, 0.0, z + 0.25, z + 0.75, 'plaster', trim)
        s.box(0, w, -0.18, 0.05, z + 0.75, z + 0.95, 'plaster', trim)
        k = np.linspace(0, np.pi, 15)      # raised centre
        rad = b * 0.75
        for u, v in zip(k, k[1:]):
            s.quad((w / 2 + rad * np.cos(v), 0.03, z + 0.9 + 0.8 * np.sin(v)), (w / 2 + rad * np.cos(u), 0.03, z + 0.9 + 0.8 * np.sin(u)), (w / 2 + rad * np.cos(u), 0.03, z), (w / 2 + rad * np.cos(v), 0.03, z), 'plaster', trim)
        s.low.append(('gable', w / 2 - rad, w / 2 + rad, 0.03, z, z + 1.7))
        s.h = z + 0.95
    return s


def modern(w, seed, floors=5, shop=None, night=False):
    """Mall or office: a tall glazed base under stone and glass bands."""
    s = Front(w, seed, night)
    stone = s.pick(0xcfc9bd, 0x9d9a94, 0xe4e1da, 0x6d6f72, 0xb9a88e)
    s.dirt = 0.1
    h0 = 6.2
    n = max(3, int(w / 5.0))
    b = w / n
    for i in range(n):
        a, c = b * i + 0.35, b * (i + 1) - 0.35
        s.goods(a, c, 0.2, 5.0, -0.35)
        for q in np.linspace(a, c - 0.06, 4):
            s.box(q, q + 0.06, -0.33, -0.24, 0, 5.0, 'metal', 0x2a2c2f)
        s.quad((a, -0.28, 0), (c, -0.28, 0), (c, -0.28, 5.0), (a, -0.28, 5.0), 'veil', 0x6f878c)
        s.reveal(a, c, 0, 5.0, 0, 0.35, 'plaster', stone)
    s.wall(0, w, 0, h0, 0, [(b * i + 0.35, b * (i + 1) - 0.35, 0, 5.0) for i in range(n)], 'plaster', stone)
    s.box(0, w, 0, 0.9, 5.05, 5.25, 'metal', 0x8d9194, low=True)
    if shop:
        s.board(w * 0.25, w * 0.75, 5.32, 6.12, 0.04, shop, 0.12)
    z = h0
    style = s.pick('bands', 'fins', 'grid')
    for f in range(1, floors):
        h = 3.8
        if style == 'bands':
            s.wall(0, w, z, z + 1.1, 0, [], 'plaster', stone)
            s.window(0, w, z + 1.1, z + h, 0x55595d, max(6, int(w / 1.5)), 1, 0.20, 0, stone)
        elif style == 'grid':
            m = max(4, int(w / 2.6))
            hs = [(w * i / m + 0.28, w * (i + 1) / m - 0.28, z + 0.5, z + h - 0.35) for i in range(m)]
            s.wall(0, w, z, z + h, 0, hs, 'plaster', stone)
            for a, c, d, e in hs:
                s.window(a, c, d, e, 0x3a3d40, 2, 1, 0.35, 0, stone)
        else:
            s.window(0, w, z, z + h, 0x46494c, max(6, int(w / 1.4)), 2, 0.05, 0, stone, t=0.06)
            for q in np.arange(0, w, 1.4):
                s.box(q, q + 0.09, 0, 0.35, z, z + h, 'metal', mix(stone, 0xffffff, 0.2))
        z += h
    s.wall(0, w, z, z + 1.0, 0, [], 'plaster', stone)
    s.box(0, w, 0, 0.20, z + 1.0, z + 1.2, 'plaster', mix(stone, 0xffffff, 0.3), low=True)
    s.h = z + 1.2
    return s


def cafes(w, seed, floors=8, night=False):
    """An old apartment block whose every balcony has become a café or a shop."""
    s = Front(w, seed, night)
    r = s.r
    wall = 0xcdbfa0
    s.dirt = 0.8
    n = int(round(w / 3.1))
    b = w / n
    z = 4.4
    for i in range(n):
        s.goods(b * i + 0.2, b * (i + 1) - 0.2, 0.1, 3.4, -0.3)
        s.reveal(b * i + 0.2, b * (i + 1) - 0.2, 0, 3.4, 0, 0.3, 'plaster', wall)
    s.wall(0, w, 0, z, 0, [(b * i + 0.2, b * (i + 1) - 0.2, 0, 3.4) for i in range(n)], 'plaster', wall)
    for i in range(0, n, 2):
        s.board(b * i + 0.1, b * min(n, i + 2) - 0.1, 3.45, 4.3, 0.02, SHOPS[int(r.integers(len(SHOPS)))], 0.12)
    for f in range(1, floors):
        h = 3.1
        for i in range(n):
            a, c = b * i, b * (i + 1)
            tint = s.pick(wall, wall, 0xe9e6de, 0x5b7f86, 0xd99a5a, 0xf0d9c0, 0x39424a)
            s.wall(a, c, z, z + h, -0.9, [(a + 0.3, c - 0.3, z + 0.05, z + 2.4)], 'plaster', tint)
            s.window(a + 0.3, c - 0.3, z + 0.05, z + 2.4, s.pick(0x2b2d30, 0xe9e7e2, 0x6d4a2e), 3, 1, 0.08, -0.9, tint)
            s.box(a, a + 0.12, -0.9, 0, z, z + h, 'plaster', wall)
            s.box(a + 0.12, c, -0.10, 0, z, z + 0.95, 'plaster' if r.random() < 0.6 else 'paint', s.pick(wall, wall, tint, 0xf2efe6, 0x2d5a4a))
            if r.random() < 0.75:
                sh = SHOPS[int(r.integers(len(SHOPS)))]
                k = r.uniform(0.45, 0.8)
                s.boards.append((a + 0.25, z + 0.18, c - 0.15, z + 0.18 + k, 0.03, sh))
                s.box(a + 0.23, c - 0.13, 0, 0.02, z + 0.16, z + 0.20 + k, 'paint', sh[2])
            if r.random() < 0.6:
                s.plants(a + 0.3, c - 0.2, -0.25, z + 0.55, 3, 0.8)
            if r.random() < 0.6:
                for q in np.linspace(a + 0.3, c - 0.2, 7):      # string of bulbs
                    s.box(q - 0.03, q + 0.03, -0.06, 0.0, z + 2.55 - 0.10 * abs(np.sin(q * 3)), z + 2.63 - 0.10 * abs(np.sin(q * 3)), 'tube', 0xffe2a8, back=True)
        s.box(0, w, -0.95, 0.04, z - 0.14, z, 'plaster', mix(wall, 0xffffff, 0.2))
        z += h
    s.wall(0, w, z, z + 1.1, 0, [], 'plaster', wall)
    s.box(0, w, -0.2, 0.1, z + 1.1, z + 1.25, 'plaster', mix(wall, 0xffffff, 0.3), low=True)
    s.h = z + 1.25
    return s


def villa(w, seed, night=False):
    """French villa behind its garden wall."""
    s = Front(w, seed, night)
    r = s.r
    wall = s.pick(0xe2b95a, 0xe8cc85, 0xdcae52)
    trim = mix(wall, 0xffffff, 0.75)
    s.dirt = 0.7
    # Garden wall with a gate in the middle; the house stands four metres behind.
    m, y = w / 2, -4.0
    for a, c in ((0, m - 1.6), (m + 1.6, w)):
        s.box(a, c, -0.25, 0, 0, 1.15, 'plaster', wall)
        s.box(a, c, -0.30, 0.05, 1.15, 1.27, 'plaster', trim)
        for q in np.arange(a + 0.1, c, 0.14):
            s.bar((q, -0.12, 1.27), (q, -0.12, 2.25), 0.011, 'metal', 0x2c3a32)
        s.box(a, c, -0.14, -0.10, 2.05, 2.09, 'metal', 0x2c3a32)
    for q in (m - 1.6, m + 1.25):
        s.box(q, q + 0.35, -0.35, 0.10, 0, 2.6, 'plaster', wall)
        s.box(q - 0.06, q + 0.41, -0.41, 0.16, 2.6, 2.78, 'plaster', trim)
    for q in np.arange(m - 1.22, m + 1.24, 0.13):
        s.bar((q, -0.1, 0.05), (q, -0.1, 2.35), 0.013, 'metal2', 0x2f5a46)
    s.plants(0.3, m - 1.9, -0.9, 0.2, 9, 1.9)
    s.plants(m + 1.9, w - 0.3, -0.9, 0.2, 9, 1.9)
    hs = [(w * k - 0.5, w * k + 0.5, z, z + 2.1) for z in (1.4, 5.1) for k in (0.17, 0.38, 0.62, 0.83)]
    s.wall(0.5, w - 0.5, 0, 8.0, y, hs, 'plaster', wall)
    for a, c, d, e in hs:
        g = 0x2f5d4a
        s.reveal(a, c, d, e, y, 0.15, 'plaster', trim)
        s.pane(a, c, d, e, y - 0.14)
        for x0, x1 in ((a - 0.5, a), (c, c + 0.5)):
            s.louvre(x0, x1, d, e, y + 0.01, g)
        s.box(a - 0.12, c + 0.12, y, y + 0.14, e + 0.05, e + 0.20, 'plaster', trim)
    s.box(0.4, w - 0.4, y, y + 0.25, 4.3, 4.55, 'plaster', trim)
    s.box(0.2, w - 0.2, y, y + 0.7, 7.9, 8.1, 'paint', 0x5a3b25)
    n = int(w / 0.22)
    for i in range(n):
        a, c = 0.2 + (w - 0.4) * i / n, 0.2 + (w - 0.4) * (i + 1) / n
        for j in range(16):
            z0, z1 = 8.1 + 3.2 * j / 16, 8.1 + 3.2 * (j + 1) / 16
            y0, y1 = y + 0.7 - 4.0 * j / 16, y + 0.7 - 4.0 * (j + 1) / 16
            k = 0.158 * w * (j - 1.5) / 16
            if a < 0.2 + k or c > w - 0.2 - k:
                continue
            s.quad((a, y0, z0), (c, y0, z0), (c, y1, z1), (a, y1, z1), 'tile', mix(0x8c4630, 0x4a3a32, r.uniform(0, 0.6)))
    s.low.append(('villa', w, y, 8.1, 11.3))
    s.h = 11.3
    return s


def bar(w, n, seed, night=True):
    """Bùi Viện: open bar below, neon and screens above."""
    s = Front(w, seed, True)
    r = s.r
    wall = s.pick(0x3a3436, 0x4a4038, 0x2c3238, 0x5a4a44, 0x6d625a)
    s.dirt = 0.3
    shop = BARS[int(r.integers(len(BARS)))]
    h0 = 4.2
    s.goods(0.2, w - 0.2, 0.1, 3.2, -0.2)
    s.reveal(0.2, w - 0.2, 0, 3.2, 0, 0.3, 'plaster', wall)
    s.wall(0, w, 0, h0, 0, [(0.2, w - 0.2, 0, 3.2)], 'plaster', wall)
    for x in np.linspace(0.4, w - 0.4, 9):
        s.box(x - 0.04, x + 0.04, 0.05, 0.13, 2.95 - 0.2 * abs(np.sin(x * 2)), 3.05 - 0.2 * abs(np.sin(x * 2)), 'neon', s.pick(0xffc94a, 0xff4fa0, 0x49e0ff, 0x7dff6a), back=True)
    s.board(0.05, w - 0.05, 3.2, 4.6, 0.05, shop, 0.20)
    z = h0 + 0.4
    for f in range(1, n):
        h = 3.3
        c1, c2 = s.pick(0xff2fa0, 0x27d7ff, 0xffb52e, 0x9a4dff, 0x3dff8a), s.pick(0xff2fa0, 0x27d7ff, 0xffb52e, 0x9a4dff)
        k = s.pick('screen', 'bar', 'room', 'board')
        if k == 'screen':
            s.wall(0, w, z, z + h, 0, [], 'plaster', wall)
            nx, nz = 14, 8
            a = r.uniform(0, 6, 4)
            for i in range(nx):
                for j in range(nz):
                    x0, z0 = 0.35 + (w - 0.7) * i / nx, z + 0.4 + (h - 0.8) * j / nz
                    v = 0.5 + 0.5 * np.sin(i * 0.5 + a[0]) * np.sin(j * 0.8 + a[1]) + 0.3 * np.sin(i * 0.9 - j * 0.6 + a[2])
                    s.box(x0, x0 + (w - 0.7) / nx - 0.01, 0, 0.10, z0, z0 + (h - 0.8) / nz - 0.01, 'neon', mix(mix(c1, c2, np.clip(v, 0, 1)), 0x080410, 0.35 * r.random()))
        elif k == 'board':
            s.wall(0, w, z, z + h, 0, [], 'plaster', wall)
            s.board(0.3, w - 0.3, z + 0.5, z + h - 0.4, 0.05, BARS[int(r.integers(len(BARS)))], 0.12)
        else:
            s.wall(0, w, z, z + h, 0, [(0.4, w - 0.4, z + 0.1, z + 2.6)], 'plaster', wall)
            s.window(0.4, w - 0.4, z + 0.1, z + 2.6, 0x1c1d20, 4, 1, 0.12, 0, wall)
            s.rail(0.1, w - 0.1, 0.9, z, s.pick('iron', 'glass'), wall)
            if k == 'bar':
                s.plants(0.3, w - 0.3, 0.6, z, tall=0.5)
        for a, b, c, d in ((0.06, w - 0.06, z + h - 0.10, z + h - 0.05), (0.06, 0.11, z, z + h), (w - 0.11, w - 0.06, z, z + h)):
            if r.random() < 0.7:
                s.box(a, b, 0.0, 0.07, c, d, 'neon', c1)
        z += h
    s.wall(0, w, z, z + 0.9, 0, [], 'plaster', wall)
    s.box(0, w, 0, 0.12, z + 0.9, z + 1.0, 'neon' if r.random() < 0.5 else 'plaster', s.pick(0xff2fa0, 0x27d7ff, 0xffb52e))
    s.h = z + 1.0
    return s


def side(seed, w=8.0, h=12.0):
    """The bare flank of a house, seen over a lower neighbour."""
    s = Front(w, seed)
    s.dirt = 1.2
    c = 0xc6bda8
    s.wall(0, w, 0, h, 0, [], 'plaster', c)
    for z in (3.6, 6.9, 10.2):
        s.box(0, w, 0, 0.02, z, z + 0.25, 'plaster', mix(c, 0x8a8478, 0.35))
    for x, z in ((1.6, 4.9), (5.4, 8.3), (2.2, 8.2)):
        s.window(x, x + 0.8, z, z + 0.9, 0xb8bcb8, 2, 1, 0.1, 0.001, c, bars=True)
    s.h = h
    return s


def tower(seed, night=False):
    """One repeat of a tower's curtain wall, 9 x 10.5 m."""
    s = Front(9.0, seed, night)
    s.dirt = 0.05
    band = s.pick(0xb9bfc2, 0x8c979d, 0xd3d0c8)
    for f in range(3):
        z = 3.5 * f
        s.wall(0, 9, z, z + 0.8, 0, [], 'plaster', band)
        s.window(0, 9, z + 0.8, z + 3.5, 0x7f888d, 6, 1, 0.06, 0, band, t=0.05)
    s.h = 10.5
    return s
