"""What stands along the pass of Prenn and where it comes out in Đà Lạt: two waterfalls, the coaster in the wood, the cable car, villas, signs. Metres; +y looks at
the road. Lengths and places come from open map data, the looks from how the places are generally known; simplified."""
import numpy as np

import facades as F
from facades import mix
from roadside import CONCRETE, GLASS, bar, letters, plate, rod_, up
from shape import Piece, crisp, slab, tube

ROCKS, FOAM, WOOD, GREEN = (0x3f3a32, 0x4a453a, 0x36322b, 0x55503f, 0x434a2c), (0xe6eef0, 0xc6d7dd, 0xadc3cc, 0xd8e4e8), 0x6b4a32, 0x1c5b3a


def sheet_(x, z, y, cols, seed, fall=False, top=None):
    """A rough upright face: columns x, rows z, y(x, z) how far it stands out. Each strip or stone has one of the colours.
    `top`: share of the height that is there, by x."""
    rng = np.random.default_rng(seed)
    X, Z = np.meshgrid(x, z, indexing='ij')
    v = np.dstack([X, y(X, Z), Z if top is None else np.where(Z > 0, Z * top(X), Z)]).reshape(-1, 3)
    n, m = len(x), len(z)
    i, j = (k.ravel() for k in np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij'))
    a, b, c, d = i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1
    f = np.concatenate([np.c_[a, c, b], np.c_[a, d, c]])
    g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    f = np.where((g[:, 1] < 0)[:, None], f[:, ::-1], f)
    pick = rng.integers(0, len(cols), n) if fall else None
    k = np.r_[i, i]
    face = pick[k] if fall else rng.integers(0, len(cols), len(f))
    return [crisp(Piece(v, f[face == q], None, col), 50 if fall else 24) for q, col in enumerate(cols) if (face == q).any()]


def waterfall(wide, high, arms, seed, steps=0):
    """A wall of rock that opens towards the road, water over its middle, foam below."""
    rng = np.random.default_rng(seed)
    w = wide / 2
    bay = lambda x: 0.030 * np.clip(np.abs(x) - w * 0.7, 0, None) ** 1.5 * arms
    ledge = (lambda z: steps * np.floor(np.clip(1 - z / high, 0, 0.999) * 3)) if steps else (lambda z: 0 * z)
    x = np.linspace(-w - 18, w + 18, int(wide * 1.6) + 40)
    zs = np.r_[np.linspace(-3, high + 0.4, 13), high + 1.8]
    # Columns of basalt, broken off at different heights.
    column = np.repeat(rng.normal(0, 0.55, (len(x) // 3 + 1, len(zs))), 3, 0)[:len(x)] + rng.normal(0, 0.16, (len(x), len(zs)))
    ends = lambda X: 1 - 0.62 * np.clip((np.abs(X) - w) / 18, 0, 1) ** 1.3 + 0.05 * np.sin(X * 1.7 + seed)
    out = sheet_(x, zs, lambda X, Z: bay(X) + ledge(Z) + column - 1.2 * np.clip(Z - high, 0, 2) - 0.10 * Z, ROCKS, seed, top=ends)
    x = np.linspace(-w, w, int(wide * 2.6))
    n = 14
    wave = rng.normal(0, 0.16, (len(x), 1)) + rng.normal(0, 0.05, (len(x), n))
    out += sheet_(x, np.linspace(-0.5, high + 0.35, n), lambda X, Z: bay(X) + ledge(Z) + 1.35 + 0.9 * (1 - (np.clip(Z, 0, high) / high) ** 2) ** 0.5 + wave - 0.10 * Z, FOAM, seed + 1, True)
    for _ in range(int(wide * 1.3)):      # foam, and rocks in it
        c, r = np.array([rng.uniform(-w, w), rng.uniform(2.4, 6.0), 0.0]), rng.uniform(0.5, 1.3)
        out.append(up([(-0.4, r), (0.22 * r, r * 0.82), (0.42 * r, r * 0.4), (0.48 * r, 0.02)], FOAM[int(rng.integers(4))], c, 7))
    for _ in range(9):
        c, r = np.array([rng.uniform(-w - 6, w + 6), rng.uniform(4, 11), -0.3]), rng.uniform(0.6, 1.7)
        out.append(up([(-0.5, r), (0.5 * r, r * 0.9), (0.95 * r, r * 0.45), (1.0 * r, 0.02)], ROCKS[int(rng.integers(4))], c, 6, 20))
    return out


def thac_prenn():
    return waterfall(24.0, 11.0, 1.0, 811)


def thac_datanla():
    return waterfall(13.0, 21.0, 0.9, 812, 2.2)


def roofed(x0, x1, y0, y1, z, h, col, over=0.6, wall=None):
    """A gable roof whose ridge runs along x, and its two gables."""
    m, a, b = (y0 + y1) / 2, y0 - over, y1 + over
    out = [slab([(a, z - 0.1), (m, z + h), (m, z + h + 0.18), (a - 0.05, z + 0.1)], x0 - over, x1 + over, col), slab([(b, z - 0.1), (b + 0.05, z + 0.1), (m, z + h + 0.18), (m, z + h)], x0 - over, x1 + over, col)]
    return out + ([slab([(y0, z), (y1, z), (m, z + h)], x0, x1, wall)] if wall is not None else [])


def cong(words, small, w=16.0, tone=WOOD):
    """A gate of dark timber with two little roofs, as in front of every waterfall here."""
    out = []
    for s in (1, -1):
        x = s * w / 2
        out += [bar(x - 0.9, x + 0.9, -0.9, 0.9, 0, 1.2, 0x8b8272, 0.05), bar(x - 0.45, x + 0.45, -0.45, 0.45, 1.2, 5.6, tone, 0.03)] + roofed(x - 1.4, x + 1.4, -1.2, 1.2, 5.6, 1.2, 0x7c3a28, 0.4, tone)
    out += [bar(-w / 2, w / 2, -0.28, 0.28, 4.3, 4.6, tone), bar(-w / 2 + 0.6, w / 2 - 0.6, -0.16, 0.16, 4.6, 6.4, 0xe9dcb8)] + roofed(-w / 2 + 1.4, w / 2 - 1.4, -0.9, 0.9, 6.4, 1.1, 0x7c3a28, 0.5, tone)
    out += letters(words, 0.86, 0x8c2418, (0, 0.18, 5.62), width=w * 0.80) + letters(small, 0.34, GREEN, (0, 0.18, 4.88), width=w * 0.6)
    return out + [bar(-w / 2 - 6, -w / 2 - 2.2, -1.6, 1.6, 0, 2.6, 0xe6dcc4), bar(-w / 2 - 5.4, -w / 2 - 2.8, 1.6, 1.64, 1.0, 2.1, GLASS)] + roofed(-w / 2 - 6, -w / 2 - 2.2, -1.6, 1.6, 2.6, 1.2, 0x7c3a28, 0.5, 0xe6dcc4)


def mang_truot(seed=3, long=74.0):
    """The coaster of Datanla: a rail on posts that winds between the pines, sledges on it."""
    t = np.linspace(-0.5, 0.5, 60)
    path = np.c_[t * long, 3.4 * np.sin(t * 9.0) + 2.0 * np.sin(t * 21), 2.6 + 1.1 * np.sin(t * 7 + 1) - 3.2 * t]
    d = np.gradient(path, axis=0)
    side = np.c_[-d[:, 1], d[:, 0], 0 * d[:, 0]] / np.hypot(d[:, 0], d[:, 1])[:, None]
    out = [tube(path + side * k * 0.24, 0.05, 0xb9c0c3, 0, 5) for k in (1, -1)] + [tube(path - (0, 0, 0.22), 0.06, 0x9aa2a6, 0, 5)]
    out += [rod_(path[i] - (0, 0, 9.0), path[i] - (0, 0, 0.2), 0.07, 0x8c9498, 5) for i in range(1, 60, 4)]
    for i, col in ((12, 0xd8332a), (27, 0xf0b81c), (44, 0x2f6fc0)):
        c, a = path[i], np.arctan2(d[i, 1], d[i, 0])
        R = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1.0]])
        out += [p.moved(R, c) for p in [bar(-0.75, 0.75, -0.36, 0.36, 0.05, 0.30, col, 0.06), bar(-0.72, -0.60, -0.30, 0.30, 0.3, 0.85, col, 0.03), bar(-0.45, -0.1, -0.20, 0.20, 0.3, 0.86, 0x31405c, 0.05), up([(0.86, 0.10), (1.0, 0.13), (1.14, 0.06)], 0xd9ab84, (-0.28, 0, 0), 7)]]
    return out


def cabin(c, col):
    """A gondola under its cable at c."""
    x, y, z = c
    return [rod_((x, y, z), (x, y, z - 2.0), 0.05, 0x6d767a, 5), up([(-4.2, 0.6), (-4.1, 0.95), (-3.1, 1.08), (-2.2, 0.9), (-2.0, 0.4)], col, c, 8), up([(-3.35, 1.10), (-2.55, 1.04)], 0x22343d, c, 8)]


def cap_treo(long=300.0, high=26.0):
    """The cable car over the valley: two pylons, cables, gondolas. It runs along x."""
    sag = lambda x: high - 5.0 * np.sin(np.pi * np.clip((x + long / 6) / (long / 3), 0, 1)) * (np.abs(x) < long / 6) - 0.10 * np.clip(np.abs(x) - long / 6, 0, None)
    x = np.linspace(-long / 2, long / 2, 49)
    out = [tube(np.c_[x, np.full(49, y), sag(x)], 0.05, 0x3a4044, 0, 4) for y in (2.4, -2.4)]
    for s in (1, -1):
        c = s * long / 6
        out += [slab([(-1.0, -26), (1.0, -26), (0.45, high + 0.4), (-0.45, high + 0.4)], c - 0.5, c + 0.5, 0xc9cfd1), bar(c - 0.35, c + 0.35, -3.0, 3.0, high + 0.2, high + 0.8, 0x2f6b46)]
    return out + [q for i, a in enumerate(np.linspace(-long / 2 + 20, long / 2 - 20, 9)) for q in cabin((a, 2.4 if i % 2 else -2.4, float(sag(np.array(a)))), (0xd8332a, 0xe9b820, 0x2f7a4a, 0x2c62b0)[i % 4])]


def ga_cap_treo():
    """The station at the top: a long roof on timber columns, a name on its face."""
    out = [bar(-17, 17, -9, 8, 0, 0.9, 0xb7ac96, 0.05), bar(-16, 16, -8, 6, 0.9, 5.0, 0xe9dfc8), bar(-14.5, 14.5, 6, 6.05, 1.5, 4.2, GLASS)]
    out += [bar(x - 0.16, x + 0.16, 5.9, 6.2, 0.9, 5.0, WOOD) for x in np.linspace(-15, 15, 11)] + roofed(-16, 16, -8, 7.4, 5.0, 4.8, 0x8c3a26, 1.2, 0xe9dfc8)
    out += [bar(-8, 8, 7.8, 8.1, 5.2, 7.4, 0xf4f1e6, 0.03)] + letters('CÁP TREO ĐÀ LẠT', 1.05, 0xb0281e, (0, 8.12, 6.55), width=14.5) + letters('ĐỒI ROBIN - THIỀN VIỆN TRÚC LÂM', 0.42, GREEN, (0, 8.12, 5.66), width=13)
    return out + [bar(x - 0.2, x + 0.2, 7.6, 8.0, 0.0, 5.2, WOOD) for x in (-15, -8, 8, 15)]


def biet_thu(seed):
    """A French villa on its hillside: stone below, two floors, a steep roof, a chimney."""
    rng = np.random.default_rng(seed)
    wall, roof = (0xf0e2bd, 0xe9d2a4, 0xf3efe4, 0xdcb48c)[seed % 4], (0x8c3e2a, 0x7a3626, 0x5c4a44)[seed % 3]
    w, d = rng.uniform(6.0, 8.0), rng.uniform(4.6, 5.6)
    out = [bar(-w - 0.2, w + 0.2, -d - 0.2, d + 0.2, -5.0, 1.0, 0x8d8371, 0.04), bar(-w, w, -d, d, 1.0, 6.6, wall)] + roofed(-w, w, -d, d, 6.6, 4.4, roof, 0.8, wall)
    x = rng.uniform(-w + 3, w - 3)      # a gable of its own towards the road
    out += [bar(x - 2.4, x + 2.4, d, d + 1.8, 1.0, 6.4, wall)]
    turned = np.array([[0, -1.0, 0], [1.0, 0, 0], [0, 0, 1.0]])
    out += [p.moved(turned, (x, 0, 0)) for p in roofed(0, d + 1.8, -2.4, 2.4, 6.4, 3.4, roof, 0.55, wall)]
    for z in (2.0, 4.7):
        for q in np.linspace(-w + 1.3, w - 1.3, 5):
            y = d + (1.8 if abs(q - x) < 2.6 else 0)
            if abs(abs(q - x) - 2.4) < 0.7:
                continue
            out += [bar(q - 0.5, q + 0.5, y, y + 0.05, z, z + 1.4, 0x2a3a42), bar(q - 0.62, q + 0.62, y, y + 0.03, z - 0.12, z + 1.52, 0xf4f1e8)] + [bar(q + s * 0.62 - (0.42 if s < 0 else 0), q + s * 0.62 + (0.42 if s > 0 else 0), y, y + 0.07, z - 0.05, z + 1.45, 0x3f6b58) for s in (1, -1)]
        out += [bar(s * w - 0.03, s * w + 0.03, q - 0.5, q + 0.5, z, z + 1.4, 0x2a3a42) for s in (1, -1) for q in (-2.2, 2.2)]
    return out + [bar(-w * 0.55 - 0.5, -w * 0.55 + 0.5, -0.5, 0.5, 8.0, 12.2, 0x9a6a50), bar(-w * 0.55 - 0.6, -w * 0.55 + 0.6, -0.6, 0.6, 12.2, 12.4, 0xd9d2c4)]


def chao_mung():
    """What greets those who come up: big letters on a wall of flowers."""
    out = [bar(-11, 11, -0.6, 0.6, 0, 1.3, 0x9a8f7c, 0.05), bar(-11.4, 11.4, -0.9, 1.3, 0, 0.45, 0x7d7364)]
    out += [p.moved(t=(0, y, 0)) for y in (0.0, 0.10, 0.2, 0.3) for p in letters('ĐÀ LẠT', 3.2, 0xc4281e if y == 0.3 else 0x8c1c16, (0, 0, 3.2), width=17)]
    out += letters('THÀNH PHỐ NGÀN HOA', 0.62, 0xfdf6e0, (0, 0.62, 0.82), width=16)
    rng = np.random.default_rng(5)
    return out + [up([(0.4, r), (0.4 + r * 0.7, r * 0.75), (0.4 + r, 0.02)], col, (x, rng.uniform(0.9, 1.2), 0), 6) for x in np.arange(-11, 11.1, 0.55) for r, col in ((rng.uniform(0.22, 0.36), (0xe05a8a, 0xf0b81c, 0xffffff, 0x8a4ab8, 0xe23a2a)[int(rng.integers(5))]),)]


def bien(text, w=3.4, h=1.5, ground=0x1d4f9c, high=2.2):
    """A road sign on two posts."""
    return [up([(0, 0.05), (high + h, 0.045)], 0x9aa2a6, (s * w * 0.32, -0.08, 0), 6) for s in (1, -1)] + plate(text, w, h, (0, 0, high + h / 2), ground)


def cot_km(top, below, tone=0xc4281e):
    """A kilometre stone: white, with a round coloured head."""
    a = np.linspace(0, np.pi, 11)
    head = [(0.30 * np.cos(t), 0.62 + 0.30 * np.sin(t)) for t in a]
    from roadside import slab_y
    return [bar(-0.30, 0.30, -0.14, 0.14, 0, 0.62, 0xf1efe8), slab_y(head, -0.14, 0.14, tone)] + letters(top, 0.15, 0xffffff, (0, 0.146, 0.76), width=0.5) + letters(below, 0.17, 0x17181a, (0, 0.146, 0.36), width=0.5)


def nha_vuon(w, seed):
    """A house of the town of flowers behind its garden wall: a steep tiled gable, shutters, pots."""
    s = F.Front(w, seed)
    s.dirt = 0.5
    r = s.r
    wall, tile, wood = s.pick(0xf2e6c6, 0xf5f0e4, 0xe8c9a0, 0xe6dcd2, 0xcfd8c8), s.pick(0x9a4430, 0x7c3a2c, 0x6a5148), s.pick(0x4a6e58, 0x6b4a32, 0x8c3a2a, 0x3f5f7a)
    y, h = -2.2, 6.4
    s.box(0, w, -0.2, 0, 0, 0.95, 'plaster', 0x9a917f, low=True)
    for q in np.arange(0.1, w, 0.16):
        s.bar((q, -0.1, 0.95), (q, -0.1, 1.6), 0.012, 'metal2', 0xf0f0ea)
    s.plants(0.2, w - 0.2, -0.6, 0.6, int(w * 3), 0.9)
    hs = [(w * k - 0.6, w * k + 0.6, z, z + 1.5) for z in (1.0, 4.1) for k in (0.24, 0.76)] + [(w * 0.5 - 0.55, w * 0.5 + 0.55, 0.2, 2.5)]
    s.wall(0.2, w - 0.2, 0, h, y, hs, 'plaster', wall)
    for a, c, d, e in hs[:4]:
        s.reveal(a, c, d, e, y, 0.14, 'plaster', 0xf4f1e8)
        s.pane(a, c, d, e, y - 0.13)
        for x0, x1 in ((a - 0.5, a), (c, c + 0.5)):
            s.louvre(x0, x1, d, e, y + 0.01, wood)
    a, c, d, e = hs[4]
    s.box(a, c, y - 0.1, y, d, e, 'paint', wood)
    top = h + w * 0.42
    n = 26
    for i in range(n):      # the gable, narrower row by row
        z0, z1 = h + (top - h) * i / n, h + (top - h) * (i + 1) / n
        k = (w / 2 - 0.2) * (1 - (i + 0.5) / n)
        s.quad((w / 2 - k, y, z0), (w / 2 + k, y, z0), (w / 2 + k, y, z1), (w / 2 - k, y, z1), 'plaster', wall)
    for sgn in (1, -1):
        for i in range(n):
            u0, u1 = i / n, (i + 1) / n
            p = lambda u, o: (w / 2 + sgn * (w / 2 + 0.25) * (1 - u), y + o, h - 0.25 + (top + 0.3 - h) * u)
            s.quad(p(u0, 0.55), p(u1, 0.55), p(u1, -0.1), p(u0, -0.1), 'tile', mix(tile, 0x33241e, r.uniform(0, 0.5)))
            s.quad(p(u0, 0.56), p(u1, 0.56), tuple(np.array(p(u1, 0.56)) + (0, 0, 0.24)), tuple(np.array(p(u0, 0.56)) + (0, 0, 0.24)), 'paint', mix(tile, 0, 0.25))
    s.box(w / 2 - 0.5, w / 2 + 0.5, y, y + 0.05, h + 0.5, h + 1.7, 'paint', wood)
    s.low.append(('villa', w, y, h, top))
    s.h = top + 0.3
    return s
