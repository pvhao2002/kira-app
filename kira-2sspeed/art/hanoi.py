"""What stands along Trần Duy Hưng and round Hồ Tây: simplified by hand from map data and general knowledge. Places have their names, companies none."""
import numpy as np

import landmarks
from landmarks import Big
from places import curtain, hall, shrunk, steps
from roadside import CONCRETE, GLOW, bar, rod_, slab_y, up
from shape import Piece, lathe, slab, tube
from facades import mix


# --- fronts: photographed, put up at their true size
def hoi_nghi():
    """The national convention centre: 130 m of glass under a roof that comes in like waves, each higher than the last."""
    s = Big(130, 271)
    s.dirt = 0.08
    s.block(0, 130, 0, 3.6, 2.0, 0xcfcabd)
    steps(s, 40, 90, 2.0, 6, 0.2, 0.5, 0xc4beb0)
    wave = lambda x: 15.0 + 8.0 * (x / 130) + 2.6 * np.sin(x / 130 * 5 * 2 * np.pi + 0.6)
    n = 104
    for i in range(n):
        a, b = 130 * i / n, 130 * (i + 1) / n
        lo = min(wave(a), wave(b))
        s.quad((a, 0, 3.6), (b, 0, 3.6), (b, 0, wave(b) - 1.0), (a, 0, wave(a) - 1.0), 'glass', mix(0x2f6078, 0x1d3f54, s.r.random() * 0.8))
        s.quad((a, 7.0, wave(a) - 0.75), (b, 7.0, wave(b) - 0.75), (b, 7.0, wave(b) + 0.35), (a, 7.0, wave(a) + 0.35), 'metal2', 0xf4f5f3)
        s.quad((a, 0, wave(a) - 0.9), (b, 0, wave(b) - 0.9), (b, 7.0, wave(b) - 0.75), (a, 7.0, wave(a) - 0.75), 'metal2', 0xc3c9ca)
        if i % 4 == 0:
            s.box(a - 0.07, a + 0.07, 0, 0.22, 3.6, wave(a) - 0.9, 'metal', 0xdfe4e6)
            s.low.append((a, 130 * (i + 4) / n, -3, 7.0, lo - 0.9, lo + 0.3))
    for z in np.arange(6.4, 22, 2.8):
        x = [q for q in np.linspace(0, 130, 131) if wave(q) - 1.2 > z]
        s.box(min(x), max(x), 0, 0.14, z - 0.05, z + 0.05, 'metal', 0xdfe4e6) if len(x) > 120 else None
    for q in np.arange(6.5, 130, 13.0):      # white masts lean forward and carry the edge
        s.bar((q, 2.4, 3.6), (q + 1.6, 6.6, wave(q + 1.6) - 0.8), 0.26, 'metal', 0xf1f3f2)
    s.box(0, 130, 1.9, 2.2, 3.6, 4.6, 'plaster', 0xe9e5da, low=True)
    s.text(48, 82, 7.4, 9.8, 0.35, 'HỘI NGHỊ QUỐC GIA', 0x2b5468, 0xf6f2e4, 'sans')
    s.h = 26.4
    return shrunk(s, 2.6)


def phu_tay_ho():
    """The gate of the temple at the tip of the peninsula: three arches under curved roofs, a wall to either side."""
    s = Big(30, 272)
    W, T, R, G = 0xe6c477, 0xf3e3b6, 0x8d3b26, 0xb98a35
    s.dirt = 0.8
    for x0, x1 in ((0, 8.2), (21.8, 30)):
        s.block(x0, x1, 0, 2.9, -0.4, W)
        for a in np.arange(x0 + 0.5, x1 - 1.2, 1.55):
            s.box(a, a + 1.15, -0.4, -0.32, 0.9, 2.2, 'plaster', 0xb0402c)
        s.roof(x0, x1, 2.9, 3.5, 0.1, -0.7, R)
    for m, w, h in ((10.4, 4.4, 5.0), (19.6, 4.4, 5.0), (15.0, 5.4, 6.4)):
        s.block(m - w / 2, m + w / 2, 0, h, 0, W, 'plaster', -3)
        s.arch(m, w * 0.46, 0, h * 0.66, 0, T, 'plaster', 0x2a2018, ring=0.28)
        for x in (m - w / 2 + 0.28, m + w / 2 - 0.28):
            s.box(x - 0.28, x + 0.28, 0, 0.22, 0, h, 'plaster', T)
            s.box(x - 0.16, x + 0.16, 0.22, 0.26, 1.0, h - 0.9, 'plaster', 0xa8321f)
        s.roof(m - w / 2 - 0.9, m + w / 2 + 0.9, h, h + 1.5, 1.0, -2.6, R, 0.5)
        for e in (-1, 1):      # the corners turn up
            x = m + e * (w / 2 + 0.7)
            s.quad((x - 0.35, 0.95, h + 0.05), (x + 0.35, 0.95, h + 0.05), (x + 0.35 + e * 0.35, 0.95, h + 0.85), (x + e * 0.35, 0.95, h + 0.55), 'tile', mix(R, 0, 0.15))
        if m == 15.0:
            s.block(m - 1.9, m + 1.9, h + 1.5, h + 3.3, -0.5, W, 'plaster', -2.5)
            s.roof(m - 2.8, m + 2.8, h + 3.3, h + 4.6, 0.3, -2.6, R, 0.5)
            s.box(m - 1.3, m + 1.3, -2.4, -2.1, h + 4.5, h + 4.75, 'plaster', G)
            s.text(m - 1.65, m + 1.65, h + 1.75, h + 3.0, -0.42, 'PHỦ TÂY HỒ', 0x7a1a14, 0xffdf8a, 'serif')
    s.h = 11.2
    return s


def cho_hoa():
    """The flower market of Quảng An: an open hall, buckets full of roses, lilies and sunflowers in rows."""
    s = Big(40, 273)
    r = s.r
    s.dirt = 0.5
    s.block(0, 40, 4.6, 6.4, -3.0, 0xc9ccc6, 'metal2', -9)
    s.quad((0, -8.9, 0), (40, -8.9, 0), (40, -8.9, 4.6), (0, -8.9, 4.6), 'glass', 0x2a2620)
    s.quad((0, -8.9, 0.02), (40, -8.9, 0.02), (40, 0.5, 0.02), (0, 0.5, 0.02), 'plaster', 0x6f6a62)
    s.roof(-0.0, 40, 4.5, 6.9, 0.9, -5.5, 0x9c4a34)
    for x in np.arange(0.3, 40, 4.4):
        s.box(x - 0.14, x + 0.14, -0.2, 0.1, 0, 4.6, 'metal', 0x5c6468)
    for y, z in ((0.1, 0.0), (-0.9, 0.45), (-1.9, 0.9)):
        s.box(0.3, 39.7, y - 0.75, y + 0.1, 0, z, 'paint', 0x6b4e34) if z else None
        for x in np.arange(0.7, 39.6, 0.62):
            c = s.pick(0xd8232f, 0xf2b8c8, 0xf4c92e, 0xffffff, 0xe85d8a, 0xe8762a, 0x9a4fc0)
            s.box(x - 0.17, x + 0.17, y - 0.35, y, z, z + 0.32, 'paint', s.pick(0x20304a, 0x2c6b4a, 0x8a8f90))
            for _ in range(9):
                a, b = x + r.uniform(-0.27, 0.27), z + r.uniform(0.50, 0.98)
                s.box(a - 0.055, a + 0.055, y - 0.05, y + 0.02, b - 0.055, b + 0.055, 'cloth', mix(c, 0xffffff, r.uniform(0, 0.25)))
            s.box(x - 0.24, x + 0.24, y - 0.12, y - 0.06, z + 0.30, z + 0.72, 'leaf', 0x3f6a30)
    s.board(9.5, 30.5, 4.75, 6.05, 0.95, ('CHỢ HOA QUẢNG AN', 'Mở cả đêm', 0x1c6b3c, 0xfff2b8, 0xffffff, 'sans'), 0.12)
    s.h = 6.9
    return s


# --- meshes. They look along +y; what crosses the road runs along x
def pier(x, z, y=(0,), wide=2.0, cap=0.0):
    """Round pillars under a deck at height z, a beam across them."""
    out = [up([(-0.5, 0.95), (z - 1.5, 0.95)], CONCRETE, (x, q, 0), 12) for q in y]
    return out + [bar(x - wide / 2, x + wide / 2, min(y) - cap, max(y) + cap, z - 1.6, z, CONCRETE, 0.06)]


def vanh_dai(shift=18.0, long=105.0):
    """The third ring road on its pillars, 26 m wide, over both sides of the avenue. `shift`: from the middle of this side to the middle of the avenue, to the left."""
    z, c = 10.4, -shift
    deck = [(-13, z + 1.5), (-13, z + 0.9), (-6.5, z), (6.5, z), (13, z + 0.9), (13, z + 1.5)]
    out = [slab(deck, c - long, c + long, 0xb4b0a6), bar(c - long, c + long, -12.6, 12.6, z + 1.5, z + 1.56, 0x4c4f51)]
    for y in (-12.85, 12.85, -0.25, 0.25):
        out.append(bar(c - long, c + long, y - 0.15, y + 0.15, z + 1.4, z + 2.45, 0xcfcbc1))
    for x in (-88.0, -60.0, -33.5, 0.0, 33.5, 60.0, 88.0):
        out += [up([(-0.5, 1.15), (z - 2.4, 1.15), (z - 1.4, 1.6)], CONCRETE, (c + x, y, 0), 14) for y in (-4.2, 4.2)] + [slab([(-9.0, z), (-9.0, z - 0.7), (-5.0, z - 1.7), (5.0, z - 1.7), (9.0, z - 0.7), (9.0, z)], c + x - 1.2, c + x + 1.2, CONCRETE)]
    for x in np.arange(-long + 12, long, 32):
        out += [up([(z + 1.5, 0.11), (z + 10.5, 0.06)], 0x8f989c, (c + x, 0, 0), 6)] + [rod_((c + x, 0, z + 10.4), (c + x, k * 2.6, z + 10.9), 0.05, 0x8f989c, 4) for k in (1, -1)]
        out += [bar(c + x - 0.16, c + x + 0.16, k * 2.6 - 0.4, k * 2.6 + 0.4, z + 10.82, z + 10.94, 0xe8ecec) for k in (1, -1)]
    return out


def cau_vuot(shift=18.0, long=78.0):
    """A flyover for the crossing street, 11 m wide, that comes down on either side of the avenue."""
    c = -shift
    z = lambda x: 7.0 * np.clip((long + 14 - abs(x)) / 34, 0, 1)
    xs = np.array([-long - 14, -long, -66, -58, -44, -22, 0, 22, 44, 58, 66, long, long + 14.0])
    strip = lambda y0, y1, a, b, m: slab_y(np.array([(c + x, z(x) + a) for x in xs] + [(c + x, z(x) + b) for x in xs[::-1]]), y0, y1, m)
    out = [strip(-5.5, 5.5, -1.1, 0.0, 0x9fb0b4), strip(-5.0, 5.0, 0.0, 0.06, 0x4b4e50)] + [strip(k * 5.35 - 0.12, k * 5.35 + 0.12, -0.4, 0.95, 0xd9dcd8) for k in (1, -1)]
    for x in (-56.0, -33.0, 0.0, 33.0, 56.0):
        out += pier(c + x, z(x) - 1.0, (-2.2, 2.2), 1.7, 1.6)
    return out


def dao_hoa():
    """The island in a turning circle: rings of flowers and clipped hedges round a lotus of steel."""
    ring = lambda r0, r1, h, m: lathe([(-0.2, r1), (h, r1), (h + 0.04, (r0 + r1) / 2), (h, r0), (-0.2, r0)], m, 0, 26, 'z', (0, 0, 0), 50)
    out = [ring(10.4, 11.6, 0.55, 0x4f7434), ring(8.6, 10.2, 0.34, 0xd2402e), ring(7.0, 8.4, 0.40, 0xf0bf38), ring(5.6, 6.8, 0.60, 0x45692f), ring(3.4, 5.4, 0.36, 0xd987a8)]
    out.append(up([(-0.2, 2.9), (0.8, 2.9), (0.8, 2.5), (1.1, 2.4), (1.1, 0.0)], 0xb9b2a2, sides=20))
    for i in range(10):      # petals, two rings
        a = 2 * np.pi * i / 10
        d, h, lean = (np.cos(a), np.sin(a)), (5.6 if i % 2 else 7.4), (2.5 if i % 2 else 1.25)
        p = np.array([(d[0] * (0.4 + lean * t ** 1.5), d[1] * (0.4 + lean * t ** 1.5), 1.1 + h * t) for t in np.linspace(0, 1, 7)])
        out.append(tube(p, [0.12, 0.42, 0.62, 0.66, 0.52, 0.28, 0.03], 0xdfe3e4 if i % 2 else 0xf0c9d4, 0, 6))
    return out


def vong_quay():
    """The big wheel at Nhật Chiêu, 56 m high: two rims, thirty cabins in all colours, legs like a tent. Its lamps are on."""
    R, z = 25.0, 30.5
    W = 0xe9edef
    a = np.linspace(0, 2 * np.pi, 49)
    out = []
    for y in (-1.5, 1.5):
        for r, t in ((R, 0.17), (R - 2.6, 0.12)):
            out.append(tube(np.c_[r * np.cos(a), np.full(49, y), z + r * np.sin(a)], t, W, 0, 4))
        out += [rod_((0, y * 1.1, z), (R * np.cos(q), y, z + R * np.sin(q)), 0.055, 0xc9d2d6, 3) for q in a[:-1:2]]
    cols = (0xd8322a, 0xf0b52c, 0x2f8f57, 0x2c6fc0, 0xe06a28, 0x8a4fb0)
    for i in range(48):
        q = a[i]
        x, h = np.cos(q), np.sin(q)
        out.append(rod_((R * x, -1.5, z + R * h), (R * x, 1.5, z + R * h), 0.06, W, 3))
        out.append(bar(R * x - 0.16, R * x + 0.16, 1.60, 1.75, z + R * h - 0.16, z + R * h + 0.16, GLOW | (0xffe9b0, 0xff9a7a, 0x9fe8ff)[i % 3]))
    for i in range(30):
        q = 2 * np.pi * i / 30
        x, h = (R + 0.2) * np.cos(q), z + (R + 0.2) * np.sin(q)
        out += [bar(x - 0.95, x + 0.95, -0.9, 0.9, h - 2.5, h - 1.5, cols[i % 6], 0.12), bar(x - 0.85, x + 0.85, -0.8, 0.8, h - 1.5, h - 0.7, 0x33434c), bar(x - 1.0, x + 1.0, -0.95, 0.95, h - 0.7, h - 0.5, 0xf1f3f2)]
        out.append(rod_((x, 0, h - 0.5), (x, 0, h), 0.05, W, 3))
    for y in (-1, 1):
        out += [tube(np.array([(k * 13.5, y * 7.5, -0.5), (0, y * 2.1, z)]), [0.55, 0.40], W, 0, 8) for k in (-1, 1)]
        out.append(rod_((-6.4, y * 4.7, z * 0.52), (6.4, y * 4.7, z * 0.52), 0.18, W, 6))
    out += [lathe([(-2.6, 0.0), (-2.6, 1.3), (2.6, 1.3), (2.6, 0.0)], 0xd8322a, 0, 14, 'y', (0, 0, z)), bar(-9, 9, -6, 6, -0.4, 1.0, 0xb9b2a2, 0.05), bar(-4, 4, 6.0, 9.0, 0, 3.4, 0xf0d9a0, 0.05), bar(-4.4, 4.4, 5.6, 9.6, 3.4, 3.7, 0xc0402c)]
    return out


def nha_noi():
    """A pavilion of a hotel that stands in the lake: three floors under steep dark roofs, a footbridge to the shore (towards +y)."""
    W, R, D = 0xe9dcc0, 0x7a4632, 0x2b3238
    out = [bar(-13, 13, -11, 11, 0.6, 1.1, 0xb8aa90, 0.04)]
    out += [up([(-2.0, 0.3), (0.7, 0.3)], 0x8b8272, (x, y, 0), 7) for x in (-11, -4, 4, 11) for y in (-9, 0, 9)]
    for f in range(3):
        z, k = 1.1 + 3.4 * f, 1 - 0.04 * f
        x, y = 11.4 * k, 9.4 * k
        out += [bar(-x, x, -y, y, z, z + 0.5, W, 0.03), bar(-x + 0.8, x - 0.8, -y + 0.8, y - 0.8, z + 0.5, z + 3.0, D), bar(-x, x, -y, y, z + 2.9, z + 3.4, W, 0.03)]
        out += [bar(q - 0.2, q + 0.2, s * y - 0.2, s * y + 0.2, z, z + 3.4, W) for q in np.linspace(-x + 0.3, x - 0.3, 7) for s in (1, -1)]
        out += [bar(s * x - 0.2, s * x + 0.2, q - 0.2, q + 0.2, z, z + 3.4, W) for q in np.linspace(-y + 0.3, y - 0.3, 5) for s in (1, -1)]
        out += [bar(-x + 1.0 + 3.1 * i, -x + 3.4 + 3.1 * i, s * (y - 0.79) - 0.03, s * (y - 0.79) + 0.03, z + 0.7, z + 2.6, GLOW | 0xf6c98a) for i in range(7) for s in (1, -1) if (i * 5 + f * 3) % 4 == 0]
    z = 11.3
    for x, y, h in ((13.2, 11.2, 3.0), (8.2, 6.6, 3.4)):      # two hipped roofs, one on the other
        v = 0.55
        for (ax, ay), (bx, by) in (((-x, -y), (x, -y)), ((x, -y), (x, y)), ((x, y), (-x, y)), ((-x, y), (-x, -y))):
            out.append(slab_between((ax, ay, z), (bx, by, z), (bx * v, by * v, z + h), (ax * v, ay * v, z + h), R))
        z += h - 0.2
    out.append(bar(-4.6, 4.6, -3.7, 3.7, z - 0.1, z + 0.25, mix(R, 0, 0.2)))
    out += [bar(-1.1, 1.1, 11, 46, 0.7, 1.0, 0x9a8a70)] + [rod_((s * 1.1, y, 1.0), (s * 1.1, y, 2.0), 0.05, W, 4) for s in (1, -1) for y in np.arange(12, 46, 2.8)] + [rod_((s * 1.1, 11, 2.0), (s * 1.1, 46, 2.0), 0.05, W, 4) for s in (1, -1)]
    return out + [up([(-2.0, 0.2), (0.7, 0.2)], 0x8b8272, (0, y, 0), 6) for y in np.arange(16, 46, 7)]


def slab_between(a, b, c, d, mat, thick=0.25):
    """A plate with four corners, seen from both sides."""
    p = np.array([a, b, c, d], float)
    n = np.cross(p[1] - p[0], p[3] - p[0])
    n /= np.linalg.norm(n)
    v = np.concatenate([p + n * thick / 2, p - n * thick / 2])
    f = [(0, 1, 2, 3), (7, 6, 5, 4), (4, 5, 1, 0), (5, 6, 2, 1), (6, 7, 3, 2), (7, 4, 0, 3)]
    return Piece(v, [t for a, b, c, d in f for t in ((a, b, c), (a, c, d))], None, mat, 0)


def nhat_tan(k=0.5):
    """Cầu Nhật Tân on the horizon: five pylons for the five gates of the old town, each with ropes of its own colour. At half its size."""
    span, high = 300 * k, 109 * k
    deck = lambda x: 18 * k
    out = [bar(-3.1 * span, 3.1 * span, -16 * k, 16 * k, 18 * k, 21 * k, 0xc9ccca)]
    for i, tone in enumerate((0x2f6fb8, 0x2b2f36, 0xf0bf2c, 0xf2f4f3, 0xc92f28)):
        x = (i - 2) * span
        for s in (1, -1):
            out.append(tube(np.array([(x, s * 7 * k, -4), (x, s * 19 * k, 18 * k), (x, s * 2.6 * k, 78 * k), (x, s * 1.6 * k, high)]), [3.4 * k, 3.2 * k, 2.4 * k, 1.6 * k], 0xe6e6e0, 0, 6))
            for e in (1, -1):
                out += [rod_((x, s * 1.8 * k, (106 - 3.4 * j) * k), (x + e * (140 - 13.5 * j) * k, s * 15 * k, 21 * k), 0.17, tone, 3) for j in range(9)]
        out.append(bar(x - 1.6 * k, x + 1.6 * k, -17 * k, 17 * k, 15 * k, 18 * k, 0xd9d9d2))
    out += [bar(x - 1.4, x + 1.4, -5, 5, -4, 18 * k, 0xbdbab0) for x in (-3.0 * span, 3.0 * span)]
    return out


def sen(seed=5):
    """A patch of lotus: round leaves on stalks, flowers, some still closed."""
    rng = np.random.default_rng(seed)
    out = []
    for i in range(46):
        x, y = rng.uniform(-4.5, 4.5), rng.uniform(-3.2, 3.2)
        r, z = rng.uniform(0.32, 0.62), rng.uniform(0.05, 0.85)
        out.append(lathe([(0.02, 0.0), (0.10, r)], (0x5f8f4a, 0x4a7a3c, 0x7ba35a)[i % 3], 0, 7, 'z', (x, y, z), 60))
        out.append(lathe([(0.075, r), (-0.01, 0.0)], 0x3c6432, 0, 7, 'z', (x, y, z), 60))
    for i in range(13):
        x, y, z = rng.uniform(-4.3, 4.3), rng.uniform(-3, 3), rng.uniform(0.9, 1.35)
        out.append(tube(np.array([(x, y, 0), (x, y, z)]), 0.025, 0x4a7a3c, 0, 3))
        out.append(lathe([(0, 0.05), (0.10, 0.20), (0.22, 0.17), (0.34, 0.03)] if i % 3 else [(0, 0.04), (0.12, 0.10), (0.32, 0.0)], (0xe884a8, 0xf3b3c8)[i % 2], 0, 6, 'z', (x, y, z), 50))
    return out


landmarks.ALL.update({f.__name__: f for f in (hoi_nghi, phu_tay_ho, cho_hoa)})
