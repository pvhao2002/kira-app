"""Street furniture and free-standing landmarks: plain coloured meshes with baked occlusion. A material is a colour here;
colours from TINT are replaced by the instance's own, GLOW ones shine at night."""
import shape
from facades import mix
from roadside import FAR_ROADSIDE, ROADSIDE
from shape import *

TINT, GLOW = -1, 1 << 24
IRON, STEEL, STONE, WOOD, TILE = 0x2d3336, 0x9aa1a5, 0xb9b2a4, 0x6b4a30, 0x8a4a34


def piece_box(x0, x1, y0, y1, z0, z1, mat, bevel=0.0):
    return slab([(y0, z0), (y1, z0), (y1, z1), (y0, z1)], x0, x1, mat, 0, bevel)


def post(x, y, z0, z1, r0, r1, mat, sides=8):
    return lathe([(z0, r0), (z1, r1)], mat, 0, sides, 'z', (x, y, 0))


def turned(profile, mat, at=(0, 0, 0), sides=14, angle=35):
    """Spins (height, radius) points around an upright axis."""
    return lathe(profile, mat, 0, sides, 'z', at, angle)


def lamp_modern():
    return [turned([(0, 0.16), (0.5, 0.15), (0.55, 0.10), (8.3, 0.055)], 0x5a6266), tube(bend((0, 0, 8.2), (0, 0.5, 8.75), (0, 1.9, 8.95), n=9), [0.05] * 9, 0x5a6266, 0, 6),
            piece_box(-0.14, 0.14, 1.75, 2.55, 8.88, 8.98, 0x4a5054), piece_box(-0.11, 0.11, 1.85, 2.45, 8.855, 8.88, GLOW | 0xffe6bf)]


def lamp_classic():
    out = [turned([(0, 0.20), (0.35, 0.20), (0.45, 0.12), (0.9, 0.09), (1.0, 0.12), (1.1, 0.07), (3.4, 0.05), (3.5, 0.09), (3.6, 0.05), (4.1, 0.045)], IRON, sides=10)]
    out.append(turned([(4.1, 0.05), (4.18, 0.12), (4.32, 0.17), (4.48, 0.17), (4.62, 0.11), (4.68, 0.02)], GLOW | 0xfff0d0, sides=10))
    for s in (1, -1):
        out.append(tube(bend((0, 0, 3.45), (0.30 * s, 0, 3.35), (0.48 * s, 0, 3.62), n=7), 0.024, IRON, 0, 5))
        out.append(turned([(3.62, 0.04), (3.70, 0.11), (3.82, 0.15), (3.96, 0.15), (4.08, 0.10), (4.13, 0.02)], GLOW | 0xfff0d0, (0.48 * s, 0, 0), 10))
    return out


def barrier():
    """Concrete kerb wall of a street circuit, 2 m, painted in the instance's colour every other metre."""
    o = [(-0.30, 0), (0.30, 0), (0.30, 0.08), (0.15, 0.30), (0.10, 0.82), (-0.10, 0.82), (-0.15, 0.30), (-0.30, 0.08)]
    return [slab(o, 0.0, 1.0, TINT), slab(o, 1.0, 1.99, 0xe9e8e4)]


def fence():
    """Crowd barrier; it goes into the cut-out picture, not into the kit."""
    # The rails are thicker than real ones: seen from afar they must not fade before the bars do.
    out = [tube(np.array([(0.05, 0, 0.12), (0.05, 0, 1.06), (2.15, 0, 1.06), (2.15, 0, 0.12)]), 0.036, STEEL, 0, 6), tube(np.array([(0.05, 0, 0.24), (2.15, 0, 0.24)]), 0.032, STEEL, 0, 5)]
    out += [tube(np.array([(x, 0, 0.24), (x, 0, 1.06)]), 0.011, STEEL, 0, 4) for x in np.linspace(0.2, 2.0, 10)]
    out += [tube(np.array([(x, -0.28, 0.02), (x, 0, 0.14), (x, 0.28, 0.02)]), 0.018, STEEL, 0, 5) for x in (0.35, 1.85)]
    return out


def parked(name='sen', detail=0.2, want=850):
    """One of the game's scooters, thinned out."""
    import scooters
    from palette import PALETTE
    old, shape.DETAIL = shape.DETAIL, detail
    ps = tidy(getattr(scooters, name)())
    shape.DETAIL = old
    t = np.radians(9)
    R = np.array([[np.cos(t), 0, -np.sin(t)], [0, 1, 0], [np.sin(t), 0, np.cos(t)]])
    keep = coarse([p for p in ps if p.mat not in ('head', 'amber', 'zip') and len(p.f) > 6], want)
    return [p.moved(R).copy(mat=TINT if p.mat == 'paint' else PALETTE[p.mat][0], part=0) for p in keep]


def bench():
    out = [piece_box(-0.9, 0.9, -0.20 + 0.13 * i, -0.10 + 0.13 * i, 0.42, 0.46, WOOD) for i in range(4)]
    return out + [piece_box(-0.72, -0.62, -0.2, 0.3, 0, 0.42, STONE), piece_box(0.62, 0.72, -0.2, 0.3, 0, 0.42, STONE)]


def planter():
    return [piece_box(-0.75, 0.75, -0.38, 0.38, 0, 0.55, 0xc9c3b5, 0.03), piece_box(-0.66, 0.66, -0.30, 0.30, 0.50, 0.57, 0x4a3a2a)]


def bin_():
    return [turned([(0, 0.20), (0.75, 0.24), (0.78, 0.26), (0.92, 0.20), (0.96, 0.02)], 0x2f7a4a, sides=10)]


def cabinet():
    return [piece_box(-0.45, 0.45, -0.22, 0.22, 0.1, 1.35, 0x8fa39a, 0.02), piece_box(-0.5, 0.5, -0.27, 0.27, 0, 0.1, STONE), piece_box(-0.02, 0.02, 0.22, 0.228, 0.15, 1.3, 0x3a4240)]


def pole():
    """Electricity pole with crossbars, a transformer and loops of spare cable."""
    out = [turned([(0, 0.17), (9.0, 0.10)], 0xa7a49b, sides=8)]
    for z, w in ((8.6, 1.0), (7.9, 0.85), (6.3, 0.6)):
        out.append(piece_box(-w, w, -0.05, 0.05, z, z + 0.09, 0x6d7274))
        out += [turned([(z + 0.09, 0.035), (z + 0.20, 0.05), (z + 0.26, 0.02)], 0x8a5a44, (x, 0, 0), 6) for x in (-w + 0.1, 0.25, w - 0.1)]
    out.append(turned([(6.75, 0.02), (6.78, 0.27), (7.55, 0.27), (7.60, 0.02)], 0x7d8a8c, (0.42, 0, 0), 10))
    out.append(piece_box(-0.32, 0.02, -0.38, -0.10, 4.6, 5.3, 0xb6bbb8))
    for k in range(4):
        a = np.linspace(0, 2 * np.pi, 15)[:-1]
        out.append(tube(np.c_[0.30 * np.cos(a) + 0.02 * k, np.full(14, 0.16 + 0.035 * k), 5.9 + 0.36 * np.sin(a) - 0.03 * k], 0.020, 0x17181a, 0, 4, True))
    return out


def stools():
    """Low plastic table with four stools and glasses."""
    out = [piece_box(-0.30, 0.30, -0.22, 0.22, 0.42, 0.46, TINT), *[piece_box(x - 0.02, x + 0.02, y - 0.02, y + 0.02, 0, 0.42, TINT) for x in (-0.26, 0.26) for y in (-0.18, 0.18)]]
    for x, y in ((-0.55, 0.05), (0.55, -0.05), (0.05, 0.48), (-0.05, -0.48)):
        out += [piece_box(x - 0.14, x + 0.14, y - 0.14, y + 0.14, 0.25, 0.28, TINT), piece_box(x - 0.12, x + 0.12, y - 0.12, y + 0.12, 0, 0.25, TINT)]
    return out + [turned([(0.46, 0.03), (0.58, 0.036), (0.58, 0.0)], c, (x, y, 0), 7) for x, y, c in ((-0.15, 0.05, 0xc98a3a), (0.12, -0.08, 0x5a2f1a), (0.05, 0.10, 0xe9e4d0))]


def umbrella():
    a = np.linspace(0, 2 * np.pi, 9)
    out = [post(0, 0, 0, 2.45, 0.022, 0.022, STEEL, 6), turned([(0, 0.26), (0.10, 0.24), (0.12, 0.02)], 0x6d6a64, sides=8)]
    for i in range(8):
        g = np.array([[(0, 0, 2.55)] * 2, [(1.3 * np.cos(q), 1.3 * np.sin(q), 2.10) for q in (a[i], a[i + 1])]])
        out.append(sheet(g[:, ::-1] if i >= 0 else g, 0.01, TINT if i % 2 else 0xf0ebe0))
    return out


def cart():
    """Street food cart: glass box, tin roof, two bicycle wheels."""
    out = [piece_box(-0.75, 0.75, -0.35, 0.35, 0.42, 0.95, 0xc3c9ca, 0.02), piece_box(-0.70, 0.70, -0.30, 0.30, 0.95, 1.42, 0x9fb4b6), piece_box(-0.85, 0.85, -0.45, 0.45, 1.95, 2.02, TINT),
           piece_box(-0.80, 0.80, 0.352, 0.36, 0.50, 0.88, 0xd23a24)]
    out += [post(x, y, 0.95, 1.95, 0.018, 0.018, STEEL, 5) for x in (-0.72, 0.72) for y in (-0.32, 0.32)]
    out += [lathe([(-0.02, 0.24), (-0.02, 0.30), (0.02, 0.30), (0.02, 0.24)], 0x1c1d1f, 0, 14, 'x', (x, -0.05, 0.30)) for x in (-0.80, 0.80)]
    out += [turned([(0.95 + 0.0, 0.10), (1.10, 0.12), (1.12, 0.0)], c, (x, 0.1, 0.02), 8) for x, c in ((-0.45, 0xd9a040), (-0.1, 0xb5442c), (0.25, 0xe6dcc0), (0.55, 0x5f8a3a))]
    return out


def gantry(w):
    """Start arch across a road w metres wide."""
    h, x = 6.2, w / 2 + 0.55
    out = [piece_box(s * x - 0.35, s * x + 0.35, -0.35, 0.35, 0, h, 0x0b4ea2, 0.03) for s in (1, -1)]
    out += [piece_box(-x - 0.35, x + 0.35, -0.30, 0.30, h - 1.6, h, 0x0b4ea2, 0.02), piece_box(-x - 0.35, x + 0.35, -0.32, 0.32, h - 1.72, h - 1.60, 0xf6f8fa), piece_box(-x - 0.35, x + 0.35, -0.32, 0.32, h, h + 0.12, 0xf6f8fa)]
    for i in range(int(2 * x / 0.5)):      # chequers along the lower edge
        for j in range(2):
            if (i + j) % 2 == 0:
                a = -x + 0.5 * i
                out += [piece_box(a, a + 0.5, s * 0.325 - 0.004, s * 0.325 + 0.004, h - 1.72 - 0.3 * (j + 1), h - 1.72 - 0.3 * j, 0x15181c) for s in (1, -1)]
            else:
                a = -x + 0.5 * i
                out += [piece_box(a, a + 0.5, s * 0.325 - 0.004, s * 0.325 + 0.004, h - 1.72 - 0.3 * (j + 1), h - 1.72 - 0.3 * j, 0xf4f4f0) for s in (1, -1)]
    return out


def balustrade():
    """Lakeside stone railing, 2.4 m."""
    out = [piece_box(0, 2.4, -0.13, 0.13, 0.80, 0.94, STONE, 0.01), piece_box(0, 2.4, -0.13, 0.13, 0, 0.14, STONE), piece_box(-0.16, 0.16, -0.17, 0.17, 0, 1.12, STONE, 0.02)]
    return out + [turned([(0.14, 0.05), (0.30, 0.085), (0.50, 0.045), (0.72, 0.035), (0.80, 0.06)], STONE, (x, 0, 0), 7) for x in np.linspace(0.34, 2.12, 7)]


def swan():
    body = solid(lambda x, y, z: smin(smin(blob(x, y, z, (0, 0, 0.45), (0.85, 1.5, 0.55)), rod(x, y, z, (0, 1.25, 0.6), (0, 1.55, 1.7), 0.17, 0.11), 0.25), blob(x, y, z, (0, 1.72, 1.82), (0.13, 0.24, 0.13)), 0.10),
                 (-1.1, -1.8, -0.2), (1.1, 2.2, 2.1), 0.06, 0xf2f1ec, 0, 700)
    return [body, piece_box(-0.03, 0.03, 1.92, 2.12, 1.74, 1.82, 0xe08a1e), piece_box(-0.55, 0.55, -0.9, 0.7, 1.75, 1.82, TINT), *[post(x, y, 0.8, 1.75, 0.025, 0.025, STEEL, 5) for x in (-0.5, 0.5) for y in (-0.8, 0.6)]]


def river_bus():
    out = [slab([(-11, 0.3), (-10, -0.4), (9, -0.4), (12.5, 1.6), (-11, 1.3)], -2.3, 2.3, 0xf3f4f2, 0, 0.25), piece_box(-2.0, 2.0, -9.5, 7.5, 1.3, 3.3, 0xf3f4f2, 0.05), piece_box(-2.02, 2.02, -9.2, 7.2, 1.85, 2.9, 0x26343c),
           piece_box(-2.2, 2.2, -9.8, 7.9, 3.3, 3.45, 0xf0b51e), piece_box(-2.32, 2.32, -10.5, 9.5, 0.75, 1.0, 0xf0b51e)]
    return out


def sampan():
    return [slab([(-3.6, 0.55), (-2.8, 0.0), (2.8, 0.0), (3.8, 0.75), (2.6, 0.45), (-2.6, 0.40)], -0.6, 0.6, 0x5a4030, 0, 0.15), lathe([(-1.2, 0.72), (1.2, 0.72)], 0x9a8560, 0, 14, 'y', (0, -0.3, 0.45))]


# --- landmarks that stand free

def turtle_tower():
    """Tháp Rùa on its islet: three shrinking storeys of pointed openings under a curved roof."""
    W, D = 0xa9a08a, 0x3a342c
    out = [solid(lambda x, y, z: blob(x, y, z, (0, 0, -0.5), (11, 9, 1.35)) + 0.12 * np.sin(x * 1.3) * np.sin(y * 1.1), (-12, -10, -1), (12, 10, 1.2), 0.45, 0x5f7a3a, 0, 500)]
    z = 0.7
    for w, d, h, n, m in ((6.3, 4.5, 3.4, 3, 2), (5.0, 3.4, 2.5, 3, 2), (3.4, 2.3, 2.0, 1, 1)):
        out += [piece_box(-w / 2 - 0.35, w / 2 + 0.35, -d / 2 - 0.35, d / 2 + 0.35, z, z + 0.35, mix(W, 0, 0.15)), piece_box(-w / 2, w / 2, -d / 2, d / 2, z + 0.35, z + h, W, 0.03)]
        for i in range(n):
            x = (i - (n - 1) / 2) * w / n
            o = [(x - w / n * 0.30, z + 0.4), (x + w / n * 0.30, z + 0.4), (x + w / n * 0.30, z + h * 0.60), (x, z + h * 0.88), (x - w / n * 0.30, z + h * 0.60)]
            for s in (1, -1):
                p = slab(o, -0.03, 0.03, D)
                out.append(p.moved(np.array([[0, 1, 0], [1, 0, 0], [0, 0, 1.0]]), (0, s * d / 2, 0)))
        for i in range(m):
            y = (i - (m - 1) / 2) * d / m
            o = [(y - d / m * 0.28, z + 0.4), (y + d / m * 0.28, z + 0.4), (y + d / m * 0.28, z + h * 0.60), (y, z + h * 0.88), (y - d / m * 0.28, z + h * 0.60)]
            out += [slab(o, s * w / 2 - 0.03, s * w / 2 + 0.03, D) for s in (1, -1)]
        z += h
    out.append(piece_box(-1.95, 1.95, -1.4, 1.4, z, z + 0.25, mix(W, 0, 0.2)))
    g = []
    for t in np.linspace(0, 1, 6):
        r = 1 - t
        k = z + 0.25 + 1.25 * t ** 0.75
        g.append([(x * (2.1 * r + 0.25), y * (1.5 * r + 0.10), k + (0.30 * r ** 3 if abs(x) + abs(y) == 2 else 0)) for x, y in ((-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1))])
    out.append(sheet(np.array(g), 0.10, 0x6d6456))
    out.append(turned([(z + 1.4, 0.25), (z + 1.9, 0.12), (z + 2.5, 0.02)], mix(W, 0, 0.1), sides=8))
    # A few bushes on the islet.
    out += [solid(lambda x, y, z_, c=c: blob(x, y, z_, c, (1.1, 1.0, 0.8)) + 0.10 * np.sin(x * 7) * np.sin(y * 6) * np.sin(z_ * 8), np.array(c) - 1.5, np.array(c) + 1.5, 0.22, 0x46602c, 0, 160) for c in ((-7.0, 1.5, 0.9), (6.6, -2.5, 0.9), (5.5, 4.0, 0.8))]
    return out


def the_huc():
    """Cầu Thê Húc: the red bridge arching to the temple gate, 45 m along y."""
    R = 0xb8261c
    L, z = 45.0, lambda y: 1.3 + 2.0 * np.sin(np.pi * y / 45.0)
    ys = np.linspace(0, L, 16)
    out = [sheet(np.array([[(x, y, z(y)) for x in (-1.3, 1.3)] for y in ys])[:, ::-1], 0.22, 0xc8402c)]
    for s in (1, -1):
        out += [tube(np.array([(s * 1.25, y, z(y) + h) for y in ys]), 0.055, R, 0, 5) for h in (1.0, 0.55)]
        out += [piece_box(s * 1.25 - 0.06, s * 1.25 + 0.06, y - 0.06, y + 0.06, z(y), z(y) + 1.15, R) for y in np.linspace(0.3, L - 0.3, 22)]
        out += [piece_box(s * 1.05 - 0.13, s * 1.05 + 0.13, y - 0.13, y + 0.13, -1.0, z(y) - 0.1, R) for y in np.linspace(3, L - 3, 9)]
    # Gate house at the far end.
    out += [piece_box(-3.2, 3.2, L + 0.5, L + 5.5, 0.4, 1.4, STONE), piece_box(-2.6, 2.6, L + 1.0, L + 5.0, 1.4, 4.2, 0xd9c48a), piece_box(-0.9, 0.9, L + 0.96, L + 1.02, 1.4, 3.6, 0x3a241a)]
    out += roof(-3.6, 3.6, L - 0.2, L + 6.2, 4.1, 1.8, TILE) + roof(-2.2, 2.2, L + 1.4, L + 4.6, 5.9, 1.3, TILE)
    return out


def roof(x0, x1, y0, y1, z, h, col, lift=0.45):
    """Hipped tile roof with upturned corners."""
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    hx, hy = (x1 - x0) / 2, (y1 - y0) / 2
    g = []
    for t in np.linspace(0, 1, 6):
        k = 1 - t
        r = []
        for a, b in ((-1, -1), (-0.5, -1), (0, -1), (0.5, -1), (1, -1), (1, 0), (1, 1), (0.5, 1), (0, 1), (-0.5, 1), (-1, 1), (-1, 0), (-1, -1)):
            corner = max(0.0, abs(a) + abs(b) - 1)
            r.append((cx + a * (hx * k + hx * 0.55 * t), cy + b * hy * k, z + h * t ** 1.35 + lift * corner * k ** 4))
        g.append(r)
    return [sheet(np.array(g), 0.12, col), piece_box(cx - hx * 0.58, cx + hx * 0.58, cy - 0.12, cy + 0.12, z + h - 0.08, z + h + 0.18, mix(col, 0xd8d0c0, 0.4))]


def shrine(x, y, w, d, h):
    """A temple hall on a stone base: ochre walls, doors of dark wood behind a row of pillars on both long sides, a round window in either end."""
    WALL, WOOD, LEAF, DARK = 0xd9b86a, 0x5a2a1a, 0x7d3a22, 0x2c1710
    x0, x1, z = x - w + 0.7, x + w - 0.7, 1.2
    out = [piece_box(x - w, x + w, y - d / 2 - 1.0, y + d / 2 + 1.0, 0.6, z, STONE), piece_box(x0, x1, y - d / 2, y + d / 2, z, z + h, WALL),
           piece_box(x0 - 0.03, x1 + 0.03, y - d / 2 - 0.03, y + d / 2 + 0.03, z, z + 0.42, mix(WALL, 0x6b5a34, 0.55))]
    at = np.linspace(x0 + 0.12, x1 - 0.12, 6)
    round_ = [(np.cos(a), np.sin(a)) for a in np.arange(12) * np.pi / 6]
    for s in (-1, 1):
        front = y + s * d / 2
        out += [post(q, front + s * 0.62, z, z + h, 0.15, 0.13, WOOD, 6) for q in at]
        out.append(piece_box(x0, x1, *sorted((front + s * 0.52, front + s * 0.72)), z + h - 0.42, z + h - 0.14, WOOD))
        for a, b in zip(at, at[1:]):
            for grow, deep, low, high, tone in ((0.26, 0.05, 0.0, 0.82, WOOD), (0.36, 0.08, 0.06, 0.78, LEAF), (0.46, 0.10, 0.46, 0.72, DARK)):
                out.append(piece_box(a + grow, b - grow, *sorted((front, front + s * deep)), z + h * low, z + h * high, tone))
        end = x1 if s > 0 else x0
        for r, deep, tone in ((0.62, 0.05, LEAF), (0.46, 0.08, DARK)):
            out.append(slab([(y + r * a, z + h * 0.60 + r * b) for a, b in round_], *sorted((end, end + s * deep)), tone))
    return out + roof(x - w - 0.6, x + w + 0.6, y - d / 2 - 1.3, y + d / 2 + 1.3, z + h - 0.1, 2.5, TILE, 0.7)


def tran_quoc():
    """Chùa Trấn Quốc: eleven-storey red stupa between smaller ones, temple roofs beside it."""
    R, W = 0xb5553a, 0xe9dcc2
    out = [solid(lambda x, y, z: smax(blob(x, y, z, (0, 0, -1.0), (24, 17, 2.4)), z - 0.9, 0.1), (-25, -18, -1.2), (25, 18, 1.2), 0.9, 0x6f8248, 0, 400)]
    def stupa(x, y, r, n, h):
        z, res = 0.8, [turned([(0.8, r * 1.35), (1.3, r * 1.35), (1.35, r * 1.15), (1.9, r * 1.15)], W, (x, y, 0), 6, 20)]
        z = 1.9
        for i in range(n):
            q = r * (1 - 0.62 * i / n)
            k = h / n
            res.append(turned([(z, q), (z + k * 0.72, q), (z + k * 0.76, q * 1.22), (z + k * 0.86, q * 1.24), (z + k, q * 0.97)], R, (x, y, 0), 6, 20))
            for a in np.arange(6) * np.pi / 3 + np.pi / 6 + np.pi / 2:
                if n > 6:
                    c = np.array([x + np.cos(a) * q * 0.875, y + np.sin(a) * q * 0.875])
                    res.append(turned([(z + 0.10 * k, q * 0.17), (z + 0.5 * k, q * 0.17), (z + 0.62 * k, 0.01)], 0xf3efe4, (*c, 0), 5))
            z += k
        res.append(turned([(z, r * 0.35), (z + 0.5, r * 0.40), (z + 0.9, r * 0.18), (z + 1.5, r * 0.10), (z + 2.0, 0.01)], mix(R, W, 0.3), (x, y, 0), 8))
        return res
    out += stupa(0, 0, 2.6, 11, 12.6) + stupa(-6.5, 3.5, 1.3, 4, 4.2) + stupa(-5.5, -4.5, 1.2, 4, 3.8) + stupa(-9.8, -0.5, 1.1, 3, 3.2) + stupa(5.6, 5.0, 1.2, 4, 3.9)
    for x, y, w, d, h in ((12.5, -1.0, 6.5, 5.0, 3.2), (12.5, 7.5, 5.5, 4.0, 2.8), (14.0, -8.8, 5.0, 3.6, 2.8)):
        out += shrine(x, y, w, d, h)
    return out


def water_tower():
    """Bốt Hàng Đậu (1894): a round tower of grey stone, three bands of arched windows, a cone for a roof."""
    S, D = 0x9d9280, 0x2c2822
    out = [turned([(0, 9.8), (1.2, 9.8), (1.2, 9.5), (6.6, 9.5), (6.6, 9.75), (7.1, 9.75), (7.1, 9.5), (12.0, 9.5), (12.0, 9.75), (12.5, 9.75), (12.5, 9.5), (17.4, 9.5), (17.4, 9.95), (18.2, 9.95), (18.2, 0.5)], S, sides=48, angle=25),
           turned([(18.0, 10.2), (18.4, 10.2), (21.8, 1.6), (22.0, 1.6), (22.0, 1.4), (23.4, 1.4), (24.4, 0.05)], 0x5f6668, sides=48, angle=25)]
    for z0, h in ((1.8, 3.4), (7.9, 2.9), (13.2, 2.8)):
        for a in np.arange(18) * 2 * np.pi / 18:
            k = np.linspace(0, np.pi, 9)
            o = [(-0.62, z0), (0.62, z0)] + [(0.62 * np.cos(q), z0 + h - 0.62 + 0.62 * np.sin(q)) for q in k]
            p = slab(o, -0.02, 0.05, D)
            c, s = np.cos(a), np.sin(a)
            M = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])
            out.append(p.moved(M, (9.5 * c, 9.5 * s, 0)))
            f = tube(np.array([(0.06, 0.74 * np.cos(q), z0 + h - 0.62 + 0.74 * np.sin(q)) for q in k]), 0.13, mix(S, 0xffffff, 0.25), 0, 4)
            out.append(f.moved(M, (9.5 * c, 9.5 * s, 0)))
    return out


def pylon():
    """Tower of the river bridge: two slim legs that meet high above the road."""
    C = 0xe6e8e8
    out = []
    for s in (1, -1):
        out.append(tube(np.array([(s * 15.5, 0, -10), (s * 14.0, 0, 8), (s * 7.0, 0, 34), (s * 2.0, 0, 52)]), [1.5, 1.35, 1.1, 0.9], C, 0, 8))
    out += [tube(np.array([(0, 0, 49), (0, 0, 66)]), [1.7, 0.9], C, 0, 8), piece_box(-13.6, 13.6, -0.8, 0.8, 6.4, 7.8, C, 0.1)]
    return out


def but_tower():
    """Tháp Bút: a square stone pillar carrying a writing brush."""
    S = 0x9a917e
    out = [solid(lambda x, y, z: blob(x, y, z, (0, 0, 0), (3.4, 3.0, 2.2)) + 0.15 * np.sin(x * 2.3 + y) * np.sin(y * 2.1), (-4, -4, 0), (4, 4, 3), 0.3, 0x7d7666, 0, 260)]
    z = 2.0
    for w in (1.55, 1.35, 1.15, 0.98, 0.84):
        out += [piece_box(-w / 2, w / 2, -w / 2, w / 2, z, z + 1.15, S, 0.02), piece_box(-w / 2 - 0.12, w / 2 + 0.12, -w / 2 - 0.12, w / 2 + 0.12, z + 1.15, z + 1.32, S)]
        z += 1.32
    return out + [turned([(z, 0.30), (z + 0.4, 0.36), (z + 1.3, 0.12), (z + 1.7, 0.01)], mix(S, 0xffffff, 0.15), sides=8)]


def lantern():
    return [turned([(0, 0.05), (0.05, 0.13), (0.14, 0.20), (0.25, 0.225), (0.36, 0.20), (0.45, 0.13), (0.50, 0.05)], TINT, (0, 0, -0.5), 9, 60), turned([(-0.16, 0.03), (0.0, 0.03)], 0xe2b23a, (0, 0, -0.5), 5)]


KIT = {f.__name__: f for f in (lamp_modern, lamp_classic, barrier, bench, planter, cabinet, pole, stools, umbrella, cart, balustrade, swan, river_bus, sampan, lantern)}
KIT['bin'] = bin_
for q in ('sen', 'loc', 'ha_long'):
    KIT[f'parked_{q}'] = lambda q=q: parked(q)
KIT |= ROADSIDE


# How many triangles are left of the intricate ones a little further away.
FAR = {'parked_sen': 150, 'parked_loc': 150, 'parked_ha_long': 150, 'lamp_classic': 130, 'lamp_modern': 40, 'balustrade': 90, 'cart': 110, 'pole': 110, 'stools': 70, 'lantern': 36, 'umbrella': 50, **FAR_ROADSIDE}


def mesh(pieces, rays=48, reach=2.5, ground=0.0):
    """dict(v, f, n, colour (r, g, b, flag), ao). flag: 255 tint, 128 glow, 0 plain."""
    pieces = tidy(pieces)
    v, f, n, mat, _ = merge(pieces)
    mat = mat.astype(np.int64)
    c = np.where(mat == TINT, 0xffffff, mat & 0xffffff)
    flag = np.where(mat == TINT, 255, np.where((mat != TINT) & (mat & GLOW > 0), 128, 0))
    return dict(v=v, f=f, n=n, colour=np.c_[(c >> 16) & 255, (c >> 8) & 255, c & 255, flag].astype(np.uint8), ao=openness(v, n, f, rays, reach, ground))


# Spots on a triangle, as shares of its corners: the corners, close to them, on the way to the middle, half way along the edges.
SPOTS = np.array([s for a, b in ((1.0, 0.0), (0.90, 0.05), (0.60, 0.20), (0.10, 0.45)) for s in ((a, b, b), (b, a, b), (b, b, a))])


def openness(v, n, f, rays, reach, ground):
    """How much of the sky the faces around each corner see, 0..1. Things are put together from solids that stick in each other: the corner of a
    plate is often inside the post beside it, where it is dark, and would darken the whole plate. So all of a face is looked at, and spots
    nobody can see do not count."""
    e = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    area = np.linalg.norm(e, axis=1) / 2
    q, m = np.einsum('sk,fkc->fsc', SPOTS, v[f]).reshape(-1, 3), np.einsum('sk,fkc->fsc', SPOTS, n[f]).reshape(-1, 3)
    m /= np.linalg.norm(m, axis=1, keepdims=True) + 1e-12
    # The faces refer to the points at the front, those of the thing itself.
    seen = occlusion(np.r_[v, q], np.r_[n, m], f, rays, reach, ground)[len(v):].reshape(len(f), -1)
    weight = np.where(seen > 0.03, 1.0, 1e-6)[:, :, None] * SPOTS[None] ** 2 * (area[:, None, None] + 1e-9)
    total, light = np.zeros(len(v)), np.zeros(len(v))
    for k in range(3):
        np.add.at(total, f[:, k], weight[:, :, k].sum(1))
        np.add.at(light, f[:, k], (weight[:, :, k] * seen).sum(1))
    return light / np.maximum(total, 1e-20)
