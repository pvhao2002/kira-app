"""Buildings along the three long roads. Lengths, heights and places come from open map data, the looks from how the places are generally
known; simplified, and without any firm's name or logo. Fronts are drawn at their true size and then made small (`shrunk`), because one
picture has to hold them all; single meshes and towers follow at the end."""
import colorsys

import landmarks
from facades import *
from landmarks import Big
from roadside import CONCRETE, GLASS, GLOW, bar, letters, plate, rod_, slab_y, station, train, up
from shape import bend, slab, tube

BLUE, WHITE, CREAM = 0x1d5fa8, 0xeef0ee, 0xefe6cf


def hall(s, x0, x1, z0, z1, y, wide=3.0, share=0.7):
    """What one sees through a dark opening; in the evening, rooms with their lamps on."""
    n = max(1, round((x1 - x0) / wide))
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        lit = s.night and s.r.random() < share
        s.quad((a, y, z0), (b, y, z0), (b, y, z1), (a, y, z1), 'lamp' if lit else 'glass', s.pick(0xffce8a, 0xffdfae, 0xf6e6c4) if lit else mix(0x26343c, 0x141c22, s.r.random()))


def shrunk(f, k):
    """The same front at 1 : k. layout.py puts it up at its true size."""
    u = 1 / k
    f.q = {m: [(tuple(tuple(c * u for c in p) for p in four), col, dirt, uv) for four, col, dirt, uv in qs] for m, qs in f.q.items()}
    small = lambda q: (*q[:1], *(v * u for v in q[1:-2]), *q[-2:]) if q[0] in ('spire', 'dome') else tuple(v if isinstance(v, str) else v * u for v in q)
    f.low = [small(q) for q in f.low]
    f.boards = [(x0 * u, z0 * u, x1 * u, z1 * u, y * u, shop) for x0, z0, x1, z1, y, shop in f.boards]
    f.w, f.h, f.k = f.w * u, f.h * u, k
    return f


# --- walls
def storeys(s, x0, x1, z0, floors, high, y, wall, bay=3.6, sill=1.0, deep=0.3, frame=0xdfe5e8, trim=None, head=0.25):
    """Floors of windows in bays, with a ledge under each row."""
    n = max(1, round((x1 - x0) / bay))
    b = (x1 - x0) / n
    for f in range(floors):
        z = z0 + f * high
        holes = [(x0 + b * i + 0.35, x0 + b * (i + 1) - 0.35, z + sill, z + high - head) for i in range(n)]
        s.wall(x0, x1, z, z + high, y, holes, 'plaster', wall)
        for a, c, d, e in holes:
            s.window(a, c, d, e, frame, 2, 1, deep, y, wall, t=0.08)
        s.box(x0, x1, y, y + 0.30, z + sill - 0.22, z + sill, 'plaster', trim or mix(wall, 0xffffff, 0.35))


def galleries(s, x0, x1, z0, floors, high, y, wall, trim, bay=4.0, deep=2.4, busy=0.3):
    """Open corridors in front of the rooms, as schools here have them."""
    n = max(1, round((x1 - x0) / bay))
    b = (x1 - x0) / n
    for f in range(floors):
        z = z0 + f * high
        holes = []
        for i in range(n):
            a = x0 + b * i
            holes += [(a + 0.35, a + b * 0.60, z + 1.0, z + high - 0.7)] + ([(a + b * 0.70, a + b * 0.93, z + 0.05, z + high - 0.7)] if i % 2 else [])
        s.wall(x0, x1, z, z + high, y - deep, holes, 'plaster', mix(wall, 0xffffff, 0.2))
        for a, c, d, e in holes:
            if d > z + 0.5:
                s.window(a, c, d, e, 0xdfe5e8, 3, 1, 0.12, y - deep, wall, t=0.06)
            else:
                s.quad((a, y - deep - 0.05, d), (c, y - deep - 0.05, d), (c, y - deep - 0.05, e), (a, y - deep - 0.05, e), 'paint', 0x6f8794)
        s.quad((x0, y, z + high - 0.02), (x1, y, z + high - 0.02), (x1, y - deep, z + high - 0.02), (x0, y - deep, z + high - 0.02), 'plaster', 0xdad8d0)
        s.quad((x0, y - deep, z), (x1, y - deep, z), (x1, y, z), (x0, y, z), 'plaster', 0xa8a49a)
        s.box(x0, x1, y - 0.18, y, z, z + 1.05, 'plaster', trim if f else wall)
        s.box(x0, x1, y - 0.24, y + 0.10, z + 1.02, z + 1.14, 'plaster', WHITE)
        s.box(x0, x1, y - deep, y + 0.06, z + high - 0.35, z + high, 'plaster', wall)
        for i in range(n + 1):
            q = min(max(x0 + b * i - 0.2, x0), x1 - 0.4)
            s.box(q, q + 0.4, y - 0.45, y + 0.05, z, z + high, 'plaster', WHITE)
        for i in range(n):
            if s.r.random() < busy:      # somebody leans on the parapet
                q = x0 + b * (i + s.r.uniform(0.2, 0.8))
                c = s.pick(0xf2f4f4, 0x9fc3e0, 0x34405a, 0xc8463a, 0x2f6b58)
                s.box(q - 0.2, q + 0.2, y - 0.55, y - 0.32, z + 0.9, z + 1.55, 'cloth', c)
                s.box(q - 0.1, q + 0.1, y - 0.52, y - 0.33, z + 1.56, z + 1.80, 'cloth', 0x5a4032)


def curtain(s, x0, x1, z0, z1, y, glass=0x2a5876, frame=0xd6dde0, wide=1.8, high=3.6, deep=0.0, lit_=0.5, dim=0.0):
    """A wall of glass in a light grid."""
    b = y - deep
    n, m = max(1, round((x1 - x0) / wide)), max(1, round((z1 - z0) / high))
    for i in range(n):
        for j in range(m):
            a, c = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
            d, e = z0 + (z1 - z0) * j / m, z0 + (z1 - z0) * (j + 1) / m
            lit = s.night and s.r.random() < lit_
            s.quad((a, b, d), (c, b, d), (c, b, e), (a, b, e), 'lamp' if lit else 'glass',
                   mix(s.pick(0xffd9a0, 0xfff0d2, 0xe6efff), 0x141c2a, dim and s.r.uniform(0.6, 1.3) * dim) if lit else mix(glass, 0x101c26, dim or s.r.uniform(0, 0.45)))
    for i in range(n + 1):
        q = x0 + (x1 - x0) * i / n
        s.box(q - 0.05, q + 0.05, b, b + 0.12, z0, z1, 'metal', frame)
    for j in range(m + 1):
        q = z0 + (z1 - z0) * j / m
        s.box(x0, x1, b, b + 0.10, q - 0.06, q + 0.06, 'metal', frame)


def star(s, m, z, r, y, col=0xffd83a):
    p = [(m + r * k * np.sin(a), y, z + r * k * np.cos(a)) for a, k in ((i * np.pi / 5, 1 if i % 2 == 0 else 0.40) for i in range(11))]
    for a, b in zip(p, p[1:]):
        s.quad((m, y, z), a, b, (m, y, z), 'cloth', col)


def stalls(s, x0, x1, high, y):
    """An open stall: the dark behind it, crates of fruit and cloth in front."""
    s.quad((x0, y, 0.1), (x1, y, 0.1), (x1, y, high), (x0, y, high), 'glass', 0x2a2420)
    n = int((x1 - x0) / 0.36)
    for k in range(n):
        for j in range(3):
            if s.r.random() < 0.85:
                q, z = x0 + 0.1 + 0.36 * k, 0.15 + 0.55 * j
                s.box(q, q + 0.30, y, y + 0.9 - 0.25 * j, z, z + s.r.uniform(0.32, 0.5), 'paint', s.pick(0xc8502e, 0xe0b23a, 0x4f8a46, 0xb03a5a, 0xe9e2d0, 0x3f74a0, 0xe07b2c))


def steps(s, x0, x1, y0, n=6, rise=0.16, tread=0.42, col=0xb9b5aa):
    for i in range(n):
        s.box(x0 - (n - i) * 0.25, x1 + (n - i) * 0.25, 0, y0 + (n - i) * tread, rise * i, rise * (i + 1), 'plaster', mix(col, 0xffffff, 0.12 * (i % 2)), low=i == n - 1)


# --- the university on Võ Văn Ngân
def ktx_a():
    """Halls of residence, zone A: five floors, older, cream and green, with open corridors and the washing out."""
    s = Big(54, 216)
    s.dirt = 0.6
    W, T, h = 0xf2e9cb, 0x86a88a, 3.5
    galleries(s, 0, 22, 0.3, 5, h, 0, W, T, busy=0.7)
    galleries(s, 32, 54, 0.3, 5, h, 0, W, T, busy=0.7)
    s.block(22, 32, 0, 5 * h + 3.2, 0.9, T)
    for f in range(4):
        s.window(23.4, 30.6, 5.4 + h * f, 7.4 + h * f, 0xf4f4ee, 4, 2, 0.1, 0.94, T)
    s.box(22, 32, 0.9, 3.6, 4.0, 4.5, 'plaster', W, low=True)
    s.text(22.4, 31.6, 5 * h + 0.9, 5 * h + 2.7, 1.0, 'KTX KHU A', T, 0xffffff, 'sans')
    for x0, x1 in ((0, 22), (32, 54)):
        s.box(x0, x1, -3, 0.35, 5 * h + 0.3, 5 * h + 1.2, 'plaster', W, low=True)
        for f in range(1, 5):
            for q in np.arange(x0 + 1.0, x1 - 1.4, 0.62):
                if s.r.random() < 0.42:
                    s.quad((q, 0.12, 0.3 + h * f + 1.15), (q + 0.42, 0.12, 0.3 + h * f + 1.15), (q + 0.42, 0.12, 0.3 + h * f + 1.95), (q, 0.12, 0.3 + h * f + 1.95), 'cloth', s.pick(0xf2f2ee, 0x3b5f9a, 0xc64a3a, 0xe0b23a, 0x4a4f58, 0x7fae8e, 0xe8a0b4))
    s.h = 5 * h + 3.2
    return shrunk(s, 1.8)


def ute_main():
    """The central building of the University of Technology and Education, 118 m long."""
    s = Big(118, 201)
    s.dirt = 0.15
    for x0, x1 in ((0, 42), (76, 118)):
        s.block(x0, x1, 0, 21.4, 0, WHITE)
        s.quad((x0, 0.02, 0), (x1, 0.02, 0), (x1, 0.02, 4.6), (x0, 0.02, 4.6), 'glass', 0x223440)
        for q in np.arange(x0, x1 + 0.1, 4.2):
            s.box(max(x0, q - 0.4), min(x1, q + 0.4), 0, 1.6, 0, 4.7, 'plaster', WHITE)
        s.box(x0, x1, 0, 1.8, 4.6, 5.2, 'plaster', 0xf7f8f6, low=True)
        storeys(s, x0, x1, 5.2, 4, 3.8, 0.9, WHITE, 4.2, 0.95, trim=BLUE)
        for q in np.arange(x0 + 4.2, x1 - 1, 8.4):      # fins from the first floor to the roof
            s.box(q - 0.28, q + 0.28, 0.9, 1.7, 5.2, 21.2, 'plaster', 0xf7f8f6)
        s.box(x0, x1, -1, 1.5, 20.4, 21.6, 'plaster', 0xf7f8f6, low=True)
    s.block(42, 76, 0, 27.0, 3.0, 0xf4f6f5)
    curtain(s, 45, 73, 5.8, 21.8, 3.05, 0x1f5f8e)
    s.quad((46, 3.04, 1.0), (72, 3.04, 1.0), (72, 3.04, 5.2), (46, 3.04, 5.2), 'glass', 0x1b2a34)
    for q in np.linspace(46, 72, 7):
        s.column(q, 1.0, 5.4, 0.55, 6.4, 0xf4f6f5)
    s.box(43, 75, 3.0, 7.6, 5.3, 6.2, 'plaster', 0xf7f8f6, low=True)
    s.box(42, 45, 3.0, 3.8, 0, 27.0, 'plaster', 0xf7f8f6, low=True)
    s.box(73, 76, 3.0, 3.8, 0, 27.0, 'plaster', 0xf7f8f6, low=True)
    s.box(41.4, 76.6, 2.0, 4.6, 26.4, 27.4, 'plaster', BLUE, low=True)
    s.text(45.2, 72.8, 23.7, 26.3, 3.2, 'TRƯỜNG ĐẠI HỌC SƯ PHẠM KỸ THUẬT', 0xf4f6f5, 0x1a4f9c, 'sans')
    s.text(49, 69, 21.9, 23.6, 3.2, 'THÀNH PHỐ HỒ CHÍ MINH', 0xf4f6f5, 0xc4242b, 'sans')
    steps(s, 46, 72, 7.0)
    for i, q in enumerate(np.linspace(50, 68, 5)):      # flag poles
        s.bar((q, 9.6, 0), (q, 9.6, 11), 0.06, 'metal', 0xd8dcde)
        c = 0xd8201c if i == 2 else 0x2a6cb8
        for j in range(6):
            a, b = q - 0.35 * j, q - 0.35 * (j + 1)
            s.quad((a, 9.6 + 0.12 * np.sin(j), 9.4), (b, 9.6 + 0.12 * np.sin(j + 1), 9.4), (b, 9.6 + 0.12 * np.sin(j + 1), 10.8), (a, 9.6 + 0.12 * np.sin(j), 10.8), 'cloth', c)
    s.h = 27.4
    return shrunk(s, 2.4)


def school(w, floors, seed, wall=0xf0e4c4, trim=0x3a74ac, stair=True):
    """A block of lecture rooms with open corridors; the staircase stands at one end."""
    s = Front(w, seed)
    s.dirt = 0.35
    x0 = 5.0 if stair else 0
    h = 3.7
    galleries(s, x0, w, 0.3, floors, h, 0, wall, trim)
    s.box(0, w, -2.4, 0.15, 0, 0.3, 'plaster', 0xa9a498)
    z = 0.3 + floors * h
    if stair:
        s.wall(0, x0, 0, z + 2.6, 0.6, [(1.2, x0 - 1.2, 1.2 + h * i, h * (i + 1) - 0.4) for i in range(floors)], 'plaster', trim)
        for i in range(floors):
            s.window(1.2, x0 - 1.2, 1.2 + h * i, h * (i + 1) - 0.4, WHITE, 3, 4, 0.2, 0.6, trim)
        s.box(0, x0, -3, 0.3, 0, z + 2.6, 'plaster', trim)
        s.low.append((0, x0, -3, 0.6, 0, z + 2.6))
    s.box(0, w, -3, 0.35, z, z + 0.9, 'plaster', WHITE, low=True)
    s.h = z + (2.6 if stair else 0.9)
    return s


def workshop_block(w, seed):
    """The university's workshops: tall halls with skylights and roller doors."""
    s = Front(w, seed)
    s.dirt = 0.5
    n = max(2, round(w / 7))
    b = w / n
    s.wall(0, w, 0, 7.6, 0, [(b * i + 1.2, b * (i + 1) - 1.2, 0, 4.4) for i in range(n)], 'plaster', 0xe6e2d6)
    for i in range(n):
        a, c = b * i + 1.2, b * (i + 1) - 1.2
        shut = s.r.random() < 0.5
        s.reveal(a, c, 0, 4.4, 0, 0.4, 'plaster', 0xe6e2d6)
        s.quad((a, -0.4, 0), (c, -0.4, 0), (c, -0.4, 4.4), (a, -0.4, 4.4), 'metal2' if shut else 'glass', 0x4f79a4 if shut else 0x20262a)
        if shut:
            for z in np.arange(0.1, 4.4, 0.16):
                s.box(a, c, -0.4, -0.36, z, z + 0.05, 'metal2', 0x6d92b6)
        s.window(b * i + 0.8, b * (i + 1) - 0.8, 5.1, 6.7, 0x9fb0b8, 5, 1, 0.1, 0.13, 0xe6e2d6, t=0.06)
    s.box(0, w, 0, 0.5, 4.5, 4.75, 'plaster', 0x3a74ac, low=True)
    s.box(0, w, -6, 0.4, 7.5, 8.1, 'metal2', 0x3a74ac, low=True)
    s.h = 8.1
    return s


# --- along the highway
def factory(w, seed, floors=2, tone=0x2f6fae, number='A1'):
    """A plant of the high-tech park: white panels, one band of glass, an office at the corner."""
    s = Front(w, seed)
    s.dirt = 0.1
    h = 5.4 * floors
    wall = s.pick(0xe9ecec, 0xdfe3e4, 0xf1f1ec)
    office = w * 0.28
    s.wall(office, w, 0, h, 0, [], 'metal2', wall)
    for q in np.arange(office, w, 1.2):
        s.box(q, q + 0.04, 0, 0.03, 0, h, 'metal2', mix(wall, 0x20262a, 0.25))
    for f in range(floors):
        z = 5.4 * f + 3.2
        s.window(office + 1.5, w - 1.5, z, z + 1.3, 0x8d9aa0, max(4, int((w - office) / 2)), 1, 0.12, 0.17, wall, t=0.07)
    for i in range(int((w - office) / 9)):
        a = office + 3 + 9 * i
        s.box(a, a + 4.2, 0, 0.12, 0, 2.6, 'metal2', 0x9aa4a8)
        for z in np.arange(0.1, 2.6, 0.2):
            s.box(a, a + 4.2, 0.12, 0.15, z, z + 0.06, 'metal2', 0x7d878c)
    curtain(s, 0, office, 0.4, h + 0.6, 0.6, 0x24506e, wide=1.5, high=1.8)
    s.box(0, office, -4, 0.55, 0, h + 0.6, 'plaster', 0x51626c, low=True)
    s.box(office, w, 0, 0.3, h - 1.0, h, 'metal2', tone, low=True)
    s.box(0, office + 0.6, -4, 1.4, h + 0.6, h + 1.3, 'plaster', 0xf4f6f5, low=True)
    s.boards.append((w - 7.5, h - 3.6, w - 2.5, h - 1.4, 0.10, (number, '', wall, tone, wall, 'sans')))
    s.h = h + 1.3
    return s


def garage(w, seed, shop):
    """Tin roof, wide open doors, tyres and tools: what stands along Quốc lộ 1."""
    s = Front(w, seed)
    s.dirt = 0.9
    c = s.pick(0x7f97a3, 0x4f79a4, 0x9b5a44, 0x6d8a72)
    s.goods(0.3, w - 0.3, 0.1, 3.4, -1.6)
    for q in np.arange(0.4, w - 1.0, 1.9):      # towers of tyres
        if s.r.random() < 0.45:
            for j in range(int(s.r.integers(2, 6))):
                s.box(q, q + 0.7, -0.9, -0.1, 0.24 * j, 0.24 * j + 0.2, 'paint', 0x1c1d1f)
    for q in np.linspace(0, w - 0.16, max(2, int(w / 4) + 1)):
        s.box(q, q + 0.16, -0.2, 0, 0, 3.6, 'metal2', 0x55656c)
    for q in np.arange(0, w, 0.3):      # corrugated sheet above
        s.box(q, q + 0.15, -0.05, 0.05, 3.6, 5.4, 'metal2', mix(c, 0xffffff, 0.12))
    s.wall(0, w, 3.6, 5.4, 0, [], 'metal2', c)
    s.board(0.5, w - 0.5, 3.75, 5.0, 0.10, shop, 0.10)
    s.low.append(('awning', 0, w, 1.7, 3.6, 0.5))
    n = int(w / 0.3)
    for i in range(n):
        a, b = w * i / n, w * (i + 1) / n
        s.quad((a, 1.7, 3.1), (b, 1.7, 3.1), (b, 0, 3.6), (a, 0, 3.6), 'metal2', mix(c, 0xffffff if i % 2 else 0x20262a, 0.18))
    s.h = 5.4
    return s


# --- the university town
def college(words, w, floors, seed, wall, tone, k=2.0, wing=0.30):
    """A faculty: a glazed hall with its name, longer wings with sun blades either side."""
    s = Big(w, seed)
    s.dirt = 0.12
    a, b = w * wing, w * (1 - wing)
    h = 3.8
    top = 4.6 + (floors - 1) * h
    for x0, x1 in ((0, a), (b, w)):
        s.block(x0, x1, 0, top, 0, wall)
        s.quad((x0, 0.02, 0.2), (x1, 0.02, 0.2), (x1, 0.02, 4.0), (x0, 0.02, 4.0), 'glass', 0x25363f)
        for q in np.arange(x0 + 0.3, x1, 4.0):
            s.box(q, q + 0.6, 0, 0.8, 0, 4.6, 'plaster', wall)
        storeys(s, x0, x1, 4.6, floors - 1, h, 0.4, wall, 4.0, 0.9, trim=tone)
        for f in range(floors - 1):      # sun blades
            for j in range(3):
                z = 4.6 + f * h + 2.5 + 0.38 * j
                s.box(x0, x1, 0.7, 1.15, z, z + 0.09, 'metal', mix(tone, 0xffffff, 0.55))
        s.box(x0, x1, -1, 0.9, top, top + 0.9, 'plaster', 0xf6f7f5, low=True)
    s.block(a, b, 0, top + 4.6, 2.2, 0xf4f6f5)
    curtain(s, a + 1.2, b - 1.2, 4.9, top + 0.4, 2.25, 0x27607f)
    s.quad((a + 2, 2.24, 0.6), (b - 2, 2.24, 0.6), (b - 2, 2.24, 4.3), (a + 2, 2.24, 4.3), 'glass', 0x1d2a32)
    s.box(a + 0.5, b - 0.5, 2.2, 6.2, 4.3, 4.9, 'plaster', tone, low=True)
    for q in np.linspace(a + 2, b - 2, 5):
        s.bar((q, 5.6, 0.5), (q, 5.6, 4.4), 0.16, 'metal', 0xe4e8ea)
    s.text(a + 1.2, b - 1.2, top + 0.7, top + 3.9, 2.3, words, 0xf4f6f5, tone, 'sans')
    s.box(a - 0.6, b + 0.6, 0, 3.4, top + 4.2, top + 5.0, 'plaster', tone, low=True)
    steps(s, a + 3, b - 3, 5.0, 4)
    s.h = top + 5.0
    return shrunk(s, k)


def uit():
    """The University of Information Technology: the middle building E in white and blue, a dark curtain of glass between two wings."""
    return college('ĐẠI HỌC CÔNG NGHỆ THÔNG TIN', 78, 8, 215, 0xf2f4f5, 0x1a4fa0, 2.1, 0.28)


def quoc_te():
    return college('ĐẠI HỌC QUỐC TẾ', 64, 6, 211, 0xf1f2ee, 0x1c5b9e)


def kinh_te_luat():
    return college('ĐẠI HỌC KINH TẾ – LUẬT', 70, 6, 212, 0xe9eef2, 0x23477e)


def nhan_van():
    return college('KHOA HỌC XÃ HỘI VÀ NHÂN VĂN', 66, 5, 213, 0xf3ead2, 0x9c2f2a)


def dorm():
    """Halls of residence, zone B: twelve floors of balconies with the washing out."""
    s = Big(58, 214)
    s.dirt = 0.4
    W, O = 0xf3efe4, 0xd9803a
    h, n = 3.3, 15
    s.block(0, 58, 0, 12 * h + 4.4, -1.4, W)
    b = 50 / n
    s.quad((0, 0.01, 0.1), (58, 0.01, 0.1), (58, 0.01, 3.9), (0, 0.01, 3.9), 'glass', 0x26343c)
    for q in np.arange(0, 58, 4.0):
        s.box(q, min(58, q + 0.7), 0, 0.9, 0, 4.2, 'plaster', W)
    s.box(0, 58, -1.4, 1.2, 4.0, 4.5, 'plaster', O, low=True)
    for i in range(n):
        x0 = (b * i) if i < 8 else 8 + b * i      # the stairs stand between the eighth and the ninth room
        for f in range(12):
            z = 4.5 + h * f
            s.wall(x0, x0 + b, z, z + h, -1.4, [(x0 + 0.4, x0 + 1.3, z + 0.1, z + 2.4), (x0 + 1.5, x0 + b - 0.3, z + 0.9, z + 2.4)], 'plaster', mix(W, O, 0.12 if i % 2 else 0))
            s.quad((x0 + 0.4, -1.5, z + 0.1), (x0 + 1.3, -1.5, z + 0.1), (x0 + 1.3, -1.5, z + 2.4), (x0 + 0.4, -1.5, z + 2.4), 'paint', 0x7c98a6)
            s.window(x0 + 1.5, x0 + b - 0.3, z + 0.9, z + 2.4, 0xe4e8ea, 2, 1, 0.1, -1.4, W)
            s.box(x0, x0 + b, -1.4, 0, z - 0.12, z, 'plaster', W)
            s.box(x0, x0 + b, -0.12, 0, z, z + 0.95, 'plaster', O if (i + f) % 5 == 0 else W)
            s.box(x0 - 0.1, x0 + 0.1, -1.4, 0.05, z, z + h, 'plaster', W)
            if s.r.random() < 0.6:      # shirts on a line
                for j in range(int(s.r.integers(2, 6))):
                    q = x0 + 0.4 + 0.42 * j
                    s.quad((q, -0.3, z + 1.5), (q + 0.34, -0.3, z + 1.5), (q + 0.34, -0.3, z + 2.2), (q, -0.3, z + 2.2), 'cloth', s.pick(0xf2f2ee, 0x3b5f9a, 0xc64a3a, 0xe0b23a, 0x4a4f58, 0x7fae8e, 0xe8a0b4))
    x0 = b * 8
    s.box(x0, x0 + 8, -1.4, 0.7, 4.5, 12 * h + 7.4, 'plaster', O, low=True)
    for f in range(12):
        s.window(x0 + 2, x0 + 6, 5.4 + h * f, 7.4 + h * f, 0xf4f4ee, 4, 2, 0.1, 0.84, O)
    s.text(x0 + 0.4, x0 + 7.6, 12 * h + 4.9, 12 * h + 6.7, 0.8, 'KTX KHU B', O, 0xffffff, 'sans')
    s.box(0, 58, -2, 0.3, 12 * h + 4.4, 12 * h + 5.2, 'plaster', 0xe8e4d8, low=True)
    s.h = 12 * h + 7.4
    return shrunk(s, 2.2)


def suoi_tien():
    """The gate of Suối Tiên: three arches under curved roofs, painted all over in red, gold and green."""
    s = Big(62, 215)
    s.dirt = 0.2
    R_, G, V = 0xb5261e, 0xe2ae34, 0x2f7f56
    s.block(0, 62, 0, 7.4, 0, 0xd98a4a)
    for i in range(9):      # reliefs along the walls
        for x0 in (1.5 + 2.1 * i, 42 + 2.1 * i):
            if x0 + 1.7 < 62:
                s.box(x0, x0 + 1.7, 0, 0.14, 1.6, 5.6, 'plaster', G if i % 2 else V)
                s.arch(x0 + 0.85, 1.0, 2.0, 5.2, 0.14, 0xf2dfae, 'plaster', s.pick(R_, 0x2c6aa8, 0xe07b2c), ring=0.12)
    s.box(0, 62, 0, 0.5, 0, 0.9, 'plaster', 0x8a5a34, low=True)
    s.box(0, 62, 0, 0.6, 7.0, 7.6, 'plaster', G, low=True)
    s.block(19.5, 42.5, 0, 12.6, 3.4, R_)
    for m, w, t in ((31, 8.2, 9.6), (23.2, 4.4, 6.8), (38.8, 4.4, 6.8)):
        s.arch(m, w, 0.0, t, 3.4, G, 'plaster', 0x241a16, ring=0.5)
    for q in (20.1, 26.2, 35.8, 41.9):
        s.column(q, 0, 11.4, 0.62, 3.5, R_)
        for z in np.arange(1.0, 10.8, 1.1):      # dragons wind round the columns
            s.box(q - 0.72, q + 0.72, 3.6, 4.32, z, z + 0.34, 'plaster', G)
    s.text(25.0, 37.0, 9.85, 12.3, 3.5, 'SUỐI TIÊN', 0x7c1712, 0xffd768, 'serif')

    def eaves(x0, x1, z, rise, y, back, col):
        """A tiled roof whose corners turn up."""
        n = 30
        for i in range(n):
            u, v = [(-1 + 2 * t / n) for t in (i, i + 1)]
            lift = lambda t: 1.15 * abs(t) ** 5
            p, q = [((x0 + x1) / 2 + (x1 - x0) / 2 * t, lift(t)) for t in (u, v)]
            for j in range(9):
                a, b = j / 9, (j + 1) / 9
                k = lambda t: 1 - 0.32 * t
                m = (x0 + x1) / 2
                s.quad((m + (p[0] - m) * k(a), y + (back - y) * a + 0.05, z + p[1] * (1 - a) + rise * a ** 0.8), (m + (q[0] - m) * k(a), y + (back - y) * a + 0.05, z + q[1] * (1 - a) + rise * a ** 0.8),
                       (m + (q[0] - m) * k(b), y + (back - y) * b, z + q[1] * (1 - b) + rise * b ** 0.8), (m + (p[0] - m) * k(b), y + (back - y) * b, z + p[1] * (1 - b) + rise * b ** 0.8), 'tile', mix(col, 0x3a1a10, s.r.uniform(0, 0.4)))
            s.quad((p[0], y + 0.06, z + p[1] - 0.32), (q[0], y + 0.06, z + q[1] - 0.32), (q[0], y + 0.06, z + q[1]), (p[0], y + 0.06, z + p[1]), 'plaster', G)
        s.low.append(('hip', x0, x1, y, back, z, z + rise, (x1 - x0) * 0.16))

    eaves(17.6, 44.4, 12.5, 3.4, 5.0, 0.4, 0xc7532a)
    s.block(25.5, 36.5, 15.0, 18.2, 1.6, R_)
    for q in np.linspace(26.4, 35.6, 6):
        s.arch(q, 1.2, 15.5, 17.8, 1.6, G, 'plaster', 0x3a1c14, ring=0.14)
    eaves(23.4, 38.6, 18.2, 3.6, 3.4, 0.0, 0xc7532a)
    for x0, x1 in ((3, 14), (48, 59)):
        s.block(x0, x1, 7.4, 9.8, 0.4, 0xc9662f)
        eaves(x0 - 1.6, x1 + 1.6, 9.8, 2.6, 2.2, -1.6, 0x2f7f56)
    k = np.linspace(0, 2 * np.pi, 21)      # the sun on the ridge
    for u, v in zip(k, k[1:]):
        s.quad((31, 0.6, 23.0), (31 + 1.2 * np.cos(u), 0.6, 23.0 + 1.2 * np.sin(u)), (31 + 1.2 * np.cos(v), 0.6, 23.0 + 1.2 * np.sin(v)), (31, 0.6, 23.0), 'paint', 0xffc93c)
    s.low.append(('spire', 31, 1.2, 0.6, 21.8, 24.2, 0.0, 8))
    s.h = 24.2
    return shrunk(s, 1.6)


# --- from chợ Thủ Đức to Nguyễn Huệ
def cho_thu_duc():
    """The market hall of Thủ Đức: a stepped gable between low wings full of goods."""
    s = Big(54, 221)
    s.dirt = 0.6
    W, C, T = 0xe9d49a, 0xf7efda, 0x9a4a34
    s.block(0, 54, 0, 6.2, 0, W)
    for i in range(13):
        x = 54 * (i + 0.5) / 13
        if abs(x - 27) < 7.5:
            continue
        stalls(s, x - 1.6, x + 1.6, 3.7, 0.02)
        s.awning(x - 1.95, x + 1.95, 4.1, 2.0, s.pick(0xb03024, 0x2f6b46, 0x2c5a9a, 0xd98a2c), 0xf0ece0)
        for z in (4.6, 5.05):
            s.box(x - 1.6, x + 1.6, 0, 0.12, z, z + 0.2, 'plaster', C)
    s.box(0, 54, 0, 0.7, 6.0, 6.4, 'plaster', C, low=True)
    s.roof(0, 54, 6.4, 10.2, 0.8, -7, T)
    s.block(18, 36, 0, 11.4, 1.8, W)
    for m, w, t in ((27, 6.0, 7.0), (20.9, 2.6, 5.0), (33.1, 2.6, 5.0)):
        s.arch(m, w, 0.1, t, 1.8, C, 'plaster', 0x2b221c, ring=0.4)
    s.text(20.0, 34.0, 7.9, 10.6, 1.95, 'CHỢ THỦ ĐỨC', 0xf3e8cc, 0xa3261a, 'sans')
    s.cornice(18, 36, 10.9, 1.8, C, 0.8)
    s.block(21.5, 32.5, 11.6, 14.4, 1.4, W)
    s.clock(27, 13.1, 0.95, 1.42)
    s.gable(21, 33, 14.4, 2.4, 1.5, W, C)
    s.h = 17.4
    return shrunk(s, 1.6)


def mall(words='TRUNG TÂM THƯƠNG MẠI', seed=222):
    """A big shopping centre by the highway: a glass hall, coloured panels, a long canopy."""
    s = Big(78, seed)
    s.dirt = 0.08
    s.block(0, 78, 0, 22.6, 0, 0xdadcda)
    for i, x in enumerate(np.arange(0, 78, 3.0)):
        c = (0xdadcda, 0xc9cdcd, 0xe8e9e6, 0xb23a32, 0xdadcda, 0xe0a23a, 0xc9cdcd, 0xe8e9e6)[i % 8]
        if not 26 < x + 1.5 < 54:
            for z in (6.4, 11.8, 17.2):
                s.box(x + 0.06, x + 2.94, 0, 0.12, z + 0.06, z + 5.3, 'metal2', c if (i + int(z)) % 3 else mix(c, 0xffffff, 0.3))
    s.block(26, 54, 0, 25.0, 2.4, 0xe9ecec)
    curtain(s, 27, 53, 6.2, 20.2, 2.45, 0x33708f, wide=2.0, high=2.8)
    s.text(29, 51, 20.8, 24.2, 2.55, words, 0xe9ecec, 0xb3221c, 'sans')
    for x in np.arange(0.6, 77, 6.4):
        y = 0.05 if not 26 < x + 2.7 < 54 else 2.45
        curtain(s, x, x + 5.4, 0.3, 4.7, y, 0x8a7b5c, 0x3a4246, 1.8, 4.4)
        for q in (x + 0.5, x + 2.3, x + 4.0):
            s.box(q, q + 0.9, y, y + 0.05, 0.5, 2.6, 'paint', s.pick(0xc8502e, 0xe9e2d0, 0x2f5f8f, 0xd9a23a, 0x7f3a5a))
    s.box(0, 78, 0, 3.8, 5.0, 5.7, 'metal2', 0x51626c, low=True)
    s.h = 25.0
    return shrunk(s, 2.2)


def riverside(seed=223, w=30, floors=9, night=False):
    """Offices and hotels by the river: a stone base, balconies in the middle, a setback on top."""
    s = Front(w, seed, night)
    s.dirt = 0.12
    wall = s.pick(0xe9e2d2, 0xf1eee6, 0xd9d3c4)
    curtain(s, 1, w - 1, 0.2, 4.8, -0.5, 0x7d6c4e, 0x2f3437, 1.5, 4.6)
    s.wall(0, w, 0, 6.0, 0, [(1 + (w - 2) / 5 * i + 0.4, 1 + (w - 2) / 5 * (i + 1) - 0.4, 0, 4.8) for i in range(5)], 'plaster', mix(wall, 0x6d665a, 0.4))
    s.box(0, w, -1, 1.2, 5.6, 6.0, 'plaster', 0xf4f2ea, low=True)
    storeys(s, 0, w * 0.3, 6.0, floors - 1, 3.5, 0, wall, 2.8)
    storeys(s, w * 0.7, w, 6.0, floors - 1, 3.5, 0, wall, 2.8)
    for f in range(floors - 1):
        z = 6.0 + 3.5 * f
        curtain(s, w * 0.3, w * 0.7, z, z + 3.5, -0.9, 0x3c6a7e, wide=1.5, high=3.5)
        s.rail(w * 0.3, w * 0.7, 0.5, z, 'glass', 0x9fb8c0)
    top = 6.0 + 3.5 * (floors - 1)
    s.box(0, w, -3, 0.5, top, top + 1.2, 'plaster', 0xf4f2ea, low=True)
    s.h = top + 1.2
    return s


# --- from Tân Sơn Nhất to Quận 7
def terminal():
    """The international terminal: a wall of glass under a roof that rises in waves, 150 m long."""
    s = Big(150, 231)
    s.night = True
    s.dirt = 0.08
    s.block(0, 150, 0, 15.0, 0, 0xdfe3e4)
    curtain(s, 1, 149, 6.8, 15.0, 0.05, 0x35708c, wide=2.5, high=4.1)
    hall(s, 1, 149, 0.2, 5.4, 0.05, 7.4, 1.0)
    for x in np.arange(1, 150, 7.4):
        s.box(x - 0.45, x + 0.45, 0, 7.6, 0, 5.4, 'plaster', 0xe6e8e6)
    s.box(0, 150, 0, 8.4, 5.4, 6.6, 'plaster', 0xeef0ee, low=True)      # the upper road
    for x in np.arange(0, 150, 1.5):
        s.box(x, x + 0.08, 8.2, 8.3, 6.6, 7.5, 'metal', 0x9aa4a8)
    s.box(0, 150, 8.2, 8.32, 7.45, 7.55, 'metal', 0x9aa4a8)
    n = 90      # the roof: five long waves
    wave = lambda x: 17.2 + 2.2 * np.sin(x / 150 * 10 * np.pi - np.pi / 2)
    for i in range(n):
        a, b = 150 * i / n, 150 * (i + 1) / n
        s.quad((a, 6.6, wave(a) - 0.9), (b, 6.6, wave(b) - 0.9), (b, 6.6, wave(b)), (a, 6.6, wave(a)), 'metal2', 0xf2f4f4)
        s.quad((a, 0, wave(a) - 0.95), (b, 0, wave(b) - 0.95), (b, 6.6, wave(b) - 0.9), (a, 6.6, wave(a) - 0.9), 'metal2', 0xb7c2c6)
        s.quad((a, 0, 15), (b, 0, 15), (b, 0, wave(b) - 0.9), (a, 0, wave(a) - 0.9), 'glass', 0x2c5a72)
        s.low.append((a, b, -3, 6.6, min(wave(a), wave(b)) - 0.9, max(wave(a), wave(b)))) if i % 3 == 1 else None
    for x in np.arange(7.5, 150, 15.0):      # slanting columns
        for d in (-3.2, 3.2):
            s.bar((x, 5.6, 6.6), (x + d, 6.0, wave(x + d) - 1.0), 0.22, 'metal', 0xe8ecec)
    s.text(51, 99, 9.0, 13.6, 6.75, 'TÂN SƠN NHẤT', 0x1b4f9c, 0xffffff, 'sans')
    s.text(21, 39, 9.6, 12.2, 6.75, 'GA QUỐC TẾ', 0x1b4f9c, 0xffe27a, 'sans')
    s.text(111, 129, 9.6, 12.2, 6.75, 'GA ĐI – GA ĐẾN', 0x1b4f9c, 0xffe27a, 'sans')
    s.h = 19.6
    return shrunk(s, 3.0)


def dinh_doc_lap():
    """The Independence Palace (1966): a white front with stone screens like bamboo, a pavilion with the flag on its roof."""
    s = Big(86, 232)
    s.night = True
    s.dirt = 0.15
    W = 0xf1efe6
    s.block(0, 86, 0, 17.4, 0, W)
    s.block(20, 66, 0, 18.6, 3.0, W)
    for x0, x1, y in ((1, 19.6, 0), (66.4, 85, 0)):
        for f in range(4):
            z = 1.0 + 4.1 * f
            hall(s, x0, x1, z + 0.3, z + 3.5, y + 0.02, 3.1)
            for q in np.arange(x0, x1, 1.55):
                s.box(q, q + 0.34, y, y + 0.7, z + 0.2, z + 3.6, 'plaster', W)
            s.box(x0 - 1, x1 + 0.4, y, y + 1.3, z + 3.55, z + 4.1, 'plaster', 0xfaf8f0, low=f in (0, 3))
    # Ground floor: a dark hall behind slender columns, over it the balcony.
    hall(s, 21, 65, 0.8, 5.0, 3.02, 3.8)
    for q in np.linspace(22, 64, 12):
        s.box(q - 0.24, q + 0.24, 3.0, 6.4, 0.8, 5.0, 'plaster', W)
    s.box(20, 66, 3.0, 6.8, 5.0, 5.7, 'plaster', 0xfaf8f0, low=True)
    s.box(36, 50, 3.0, 9.4, 5.0, 6.7, 'plaster', 0xfaf8f0, low=True)
    # The screen: rows of joints, each like a piece of bamboo.
    hall(s, 21, 65, 5.7, 16.4, 3.03, 4.9)
    for q in np.arange(21.2, 65, 0.98):
        for f, (a, b) in enumerate(((6.0, 9.2), (9.5, 12.7), (13.0, 16.2))):
            s.box(q, q + 0.40, 3.05, 3.9, a + 0.35, b - 0.35, 'plaster', W)
            s.box(q - 0.16, q + 0.56, 3.05, 4.05, a, a + 0.42, 'plaster', 0xfaf8f0)
            s.box(q - 0.16, q + 0.56, 3.05, 4.05, b - 0.42, b, 'plaster', 0xfaf8f0)
    s.box(20, 66, 3.0, 5.2, 16.4, 17.3, 'plaster', 0xfaf8f0, low=True)
    for q in (20, 65):
        s.box(q, q + 1, 3.0, 5.2, 0, 16.4, 'plaster', 0xfaf8f0, low=True)
    # On the roof the four-sided pavilion.
    s.block(33, 53, 17.4, 22.6, 0.6, 0x33423f)
    for q in np.linspace(33, 52.4, 9):
        s.box(q, q + 0.6, 0.6, 1.2, 17.4, 22.0, 'plaster', W)
    s.box(30.5, 55.5, -4, 3.0, 22.0, 23.0, 'plaster', 0xfaf8f0, low=True)
    s.box(38.5, 47.5, -3, 0.2, 23.0, 24.4, 'plaster', W, low=True)
    s.bar((43, -0.6, 24.4), (43, -0.6, 31.4), 0.12, 'metal', 0xd9dcdd)
    for j in range(8):
        a, b = 43 - 0.55 * j, 43 - 0.55 * (j + 1)
        s.quad((a, -0.5 + 0.2 * np.sin(j * .8), 28.4), (b, -0.5 + 0.2 * np.sin(j * .8 + .8), 28.4), (b, -0.5 + 0.2 * np.sin(j * .8 + .8), 31.2), (a, -0.5 + 0.2 * np.sin(j * .8), 31.2), 'cloth', 0xd8201c)
    star(s, 40.8, 29.8, 0.85, -0.2)
    s.low.append((38.4, 43.2, -0.8, -0.4, 28.2, 31.4))
    s.h = 31.4
    return shrunk(s, 2.0)


def chua_vinh_nghiem():
    """Chùa Vĩnh Nghiêm (1971): the hall on its high terrace, two sweeping roofs, the gate of three doors in front."""
    s = Big(58, 233)
    s.night = True
    s.dirt = 0.4
    W, C, T = 0xe6d8b4, 0xf3ead2, 0x8c3f2a
    s.block(4, 54, 0, 5.0, -2.0, 0xd9cba6)
    for i in range(11):
        x = 4 + 50 * (i + 0.5) / 11
        if abs(x - 29) > 7:
            s.arch(x, 2.6, 0.3, 4.2, -2.0, C, 'plaster', 0x2c2620)
    for i in range(12):      # the great stairs
        s.box(23, 35, -2, 5.6 - 0.62 * i, 0.42 * i, 0.42 * (i + 1), 'plaster', mix(0xc9bfa6, 0xffffff, 0.12 * (i % 2)))
    s.balustrade(4, 23, 5.0, -1.9, C)
    s.balustrade(35, 54, 5.0, -1.9, C)
    s.block(10, 48, 5.0, 12.0, -4.6, W, back=-8)
    for q in np.linspace(12, 46, 10):
        s.column(q, 5.0, 11.6, 0.42, -4.4, 0x7d3324)
    for q in np.linspace(14, 44, 9):
        s.quad((q - 1.2, -4.55, 5.2), (q + 1.2, -4.55, 5.2), (q + 1.2, -4.55, 9.8), (q - 1.2, -4.55, 9.8), 'paint', 0x5a2a1c)
    s.roof(6, 52, 11.6, 16.0, -1.6, -8.4, T, 6.0)
    s.block(17, 41, 15.6, 18.4, -6.6, W, back=-9)
    for q in np.linspace(18, 40, 9):
        s.box(q - 0.8, q + 0.8, -6.6, -6.5, 16.0, 17.8, 'paint', 0x5a2a1c)
    s.roof(12, 46, 18.2, 23.4, -4.2, -9.6, T, 7.0)
    for sd in (-1, 1):      # the ends of the ridges turn up
        for (x, y, z), l in (((29 + sd * 23.0, -1.5, 11.7), 1.0), ((29 + sd * 17.0, -4.1, 18.3), 1.0), ((29 + sd * 9.8, -9.4, 23.5), 1.5)):
            p = [(x + sd * l * t * 1.6, y, z + 1.7 * l * t ** 2) for t in (0, 0.4, 0.75, 1)]
            for a, b in zip(p, p[1:]):
                s.bar(a, b, 0.22, 'tile', 0xc9a24a)
    s.box(19.2, 38.8, -9.7, -9.0, 23.2, 23.8, 'plaster', C)
    # The gate.
    for x in (0.8, 9.2, 48.8, 57.2):
        s.box(x - 0.5, x + 0.5, 1.2, 2.2, 0, 5.2, 'plaster', C, low=True)
    for x0, x1 in ((0, 10), (48, 58)):
        s.roof(x0, x1, 5.2, 7.2, 2.8, 0.6, T, 1.4)
    s.text(23, 35, 9.9, 11.5, -3.6, 'CHÙA VĨNH NGHIÊM', 0x7d2418, 0xffd768, 'serif')
    s.h = 24.6
    return shrunk(s, 1.6)


def crescent_row(w=34, seed=234, night=False):
    """The curved row at hồ Bán Nguyệt: cafés under an arcade, light stone, loggias, a dark roof."""
    s = Front(w, seed, night)
    s.dirt = 0.1
    W = 0xeadfc8
    n = 6
    b = w / n
    s.goods(0.4, w - 0.4, 0.1, 3.8, -2.2)
    for i in range(n):
        s.awning(b * i + 0.7, b * (i + 1) - 0.7, 4.0, 1.7, s.pick(0x7a2a24, 0x2f4f46, 0x2c3f5a), 0xefe8d8)
    for i in range(n + 1):
        q = min(max(b * i - 0.5, 0), w - 1.0)
        s.box(q, q + 1.0, -0.6, 0.35, 0, 5.4, 'plaster', 0xcdbf9f)
    s.wall(0, w, 4.4, 5.6, 0, [], 'plaster', 0xcdbf9f)
    s.box(0, w, -1, 0.7, 5.4, 5.8, 'plaster', 0xf6f0e2, low=True)
    for f in range(4):
        z = 5.8 + 3.5 * f
        for i in range(n):
            a = b * i
            if i % 2:
                s.wall(a, a + b, z, z + 3.5, 0, [(a + 0.6, a + b - 0.6, z + 0.15, z + 2.9)], 'plaster', W)
                s.reveal(a + 0.6, a + b - 0.6, z + 0.15, z + 2.9, 0, 1.3, 'plaster', W)
                s.window(a + 0.6, a + b - 0.6, z + 0.15, z + 2.9, 0x4a4f52, 4, 1, 0.06, -1.3, W)
                s.rail(a + 0.6, a + b - 0.6, 0.25, z + 0.15, 'bars', 0x2a2c2f)
            else:
                hs = [(a + b * u - 0.65, a + b * u + 0.65, z + 0.8, z + 2.9) for u in (0.28, 0.72)]
                s.wall(a, a + b, z, z + 3.5, 0, hs, 'plaster', W)
                for h in hs:
                    s.window(*h, 0x4a4f52, 2, 1, 0.16, 0, W)
        s.box(0, w, 0, 0.18, z + 3.34, z + 3.5, 'plaster', 0xf6f0e2)
    s.box(0, w, -2, 0.8, 19.8, 20.5, 'plaster', 0xf6f0e2, low=True)
    s.wall(0, w, 20.5, 22.4, -0.8, [], 'tile', 0x4a4644)
    s.h = 22.4
    return s


# --- pictures of tall houses, 9 x 10.5 m repeated
def flats(seed=241, wall=0xe9e6dd, trim=0xb98a5a, night=False):
    """Apartments: balconies and windows."""
    s = Front(9.0, seed, night)
    s.dirt = 0.1
    for f in range(3):
        z = 3.5 * f
        s.wall(0, 9, z, z + 3.5, 0, [(0.5, 3.9, z + 0.1, z + 2.9), (4.7, 6.0, z + 0.9, z + 2.7), (6.9, 8.3, z + 0.9, z + 2.7)], 'plaster', wall)
        s.reveal(0.5, 3.9, z + 0.1, z + 2.9, 0, 1.2, 'plaster', wall)
        s.window(0.5, 3.9, z + 0.1, z + 2.9, 0x6a7276, 3, 1, 0.05, -1.2, wall)
        s.window(4.7, 6.0, z + 0.9, z + 2.7, 0x6a7276, 2, 1, 0.14, 0, wall)
        s.window(6.9, 8.3, z + 0.9, z + 2.7, 0x6a7276, 2, 1, 0.14, 0, wall)
        s.box(0.3, 4.1, 0, 0.5, z - 0.05, z + 0.12, 'plaster', WHITE)
        s.quad((0.3, 0.5, z + 0.12), (4.1, 0.5, z + 0.12), (4.1, 0.5, z + 1.1), (0.3, 0.5, z + 1.1), 'veil', 0x8fb0ba)
        s.box(6.25, 6.65, 0, 0.12, z, z + 3.5, 'plaster', trim)
    s.h = 10.5
    return s


def slender(seed=242, glass=0x27506a, night=False, lit=0.5, dim=0.0):
    """The skin of a very tall tower: glass between slim bright ribs."""
    s = Front(9.0, seed, night)
    s.dirt = 0.02
    for f in range(3):
        curtain(s, 0, 9, 3.5 * f, 3.5 * (f + 1), 0, glass, 0x9fb2ba, 1.5, 3.5, 0.0, lit, dim)
        s.box(0, 9, 0, 0.06, 3.5 * f, 3.5 * f + 0.55, 'metal', 0x4a6474)
    for q in (0, 3, 6):
        s.box(q, q + 0.22, 0, 0.45, 0, 10.5, 'metal', 0xe2e8ea)
    s.h = 10.5
    return s


# --- single meshes: x along the road, y towards it unless something else is said
def mirrored(ps):
    return ps + [q.moved(np.diag([-1.0, -1, 1])) for q in ps]


def gate_over_road(lines, w, tone=BLUE, col=0xf4f6f5):
    """A gate that spans the road: two piers and a beam with a name on both faces, a guard's lodge beside each pier."""
    x, z = w / 2 + 1.6, 6.3
    out = [bar(s * x - 1.1, s * x + 1.1, -0.9, 0.9, 0, z + 3.2, col, 0.05) for s in (1, -1)]
    out += [bar(s * x - 1.12, s * x + 1.12, -0.92, 0.92, 0, 0.8, tone) for s in (1, -1)] + [bar(s * (x + 1.55) - 0.35, s * (x + 1.55) + 0.35, -0.6, 0.6, 0, z + 1.6, tone, 0.03) for s in (1, -1)]
    out += [bar(-x - 1.1, x + 1.1, -0.55, 0.55, z, z + 2.7, col, 0.04), bar(-x - 1.6, x + 1.6, -0.75, 0.75, z + 2.7, z + 3.05, tone)]
    n = len(lines)
    words = [q for i, t in enumerate(lines) for q in letters(t, (1.05, 0.72)[i], (tone, 0xc4242b)[i], (0, 0.57, z + (1.35 if n == 1 else (1.85, 0.72)[i])), width=w * (0.94, 0.55)[i])]
    out += mirrored(words)
    for s in (1, -1):      # the lodges
        c = s * (x + 4.4)
        out += [bar(c - 1.7, c + 1.7, -1.5, 1.5, 0, 2.7, 0xe9e2d2), bar(c - 2.1, c + 2.1, -1.9, 1.9, 2.7, 2.95, tone), bar(c - 1.2, c + 1.2, 1.5, 1.53, 1.0, 2.2, GLASS), bar(c - 1.2, c + 1.2, -1.53, -1.5, 1.0, 2.2, GLASS)]
    return out


def sign_wall(words, w=34.0, tone=BLUE, stone=0xd8d2c4):
    """The wall with a name that marks the way into the university town, three tall fins beside it."""
    out = [bar(-w / 2, w / 2, -0.7, 0.3, 0, 4.0, stone, 0.05), bar(-w / 2 - 0.5, w / 2 + 0.5, -1.0, 0.7, 0, 0.7, 0x8d877b), bar(-w / 2, w / 2, -0.8, 0.4, 4.0, 4.25, tone)]
    out += letters(words, 1.5, tone, (0, 0.33, 2.3), width=w * 0.92)
    out += [slab([(-0.8 - k * 0.25, 0), (0.9, 0), (0.4, 11.0 + 2.6 * k), (-0.3, 11.6 + 2.6 * k)], w / 2 + 1.6 + 1.5 * k, w / 2 + 2.1 + 1.5 * k, (0xf1f1ec, tone, 0xf1f1ec)[k], 0, 0.02) for k in range(3)]
    out += [bar(-w / 2 - 2.0, w / 2 + 6.5, 0.9, 2.6, 0, 0.45, 0x7d8f4a), bar(-w / 2 - 1.0, w / 2 + 5.5, 1.3, 2.2, 0.45, 0.7, 0xc8463a)]
    return out


def dragon(seed=1):
    """A golden dragon in three waves, 20 m from beard to tail. It looks along -x."""
    G, D, R_ = 0xdba12a, 0x9c6a16, 0xc4301e
    c = bend((9.8, 0, 6.6), (8.6, 0.2, 3.4), (6.2, 0, 1.6), (3.9, -0.2, 4.4), (1.4, 0, 2.0), (-1.2, 0.2, 3.6), (-3.2, 0, 6.6), (-5.4, 0, 6.0), (-7.0, 0.3, 6.9), n=64)
    t = np.linspace(0, 1, len(c))
    r = np.interp(t, [0, 0.12, 0.4, 0.72, 0.9, 1], [0.10, 0.42, 0.82, 0.86, 0.62, 0.66])
    out = [tube(c, r, G, 0, 10), tube(c + np.array([0, 0.0, -0.30]) * r[:, None], r * 0.86, 0xf0d28a, 0, 8)]
    d = np.gradient(c, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    for i in range(4, len(c) - 3, 3):
        n = np.cross(d[i], (0, 1.0, 0))
        n = n if n[2] > 0 else -n
        a = c[i] + n * r[i] * 0.85
        out.append(tube(np.array([a - d[i] * 0.05, a + n * 0.75 + d[i] * -0.32]), [0.20, 0.01], R_, 0, 4))      # the comb
        for k in (0.55, 1.15):      # rows of scales
            q = c[i] + (n * np.cos(k) + np.array([0, 1.0, 0]) * np.sin(k)) * r[i] * 1.0
            q2 = c[i] + (n * np.cos(k) - np.array([0, 1.0, 0]) * np.sin(k)) * r[i] * 1.0
            for e in (q, q2):
                out.append(tube(np.array([e + d[i] * 0.30, e - d[i] * 0.22]), [0.20, 0.02], D, 0, 3))
    for i, s in ((int(len(c) * 0.36), 1), (int(len(c) * 0.36), -1), (int(len(c) * 0.70), 1), (int(len(c) * 0.70), -1)):      # legs
        a = c[i] + np.array([0, s * r[i] * 0.7, -0.2])
        k, f = a + np.array([-0.6, s * 0.9, -1.0]), a + np.array([-1.5, s * 1.0, -1.7])
        out += [tube(np.array([a, k, f]), [0.36, 0.26, 0.17], G, 0, 6)] + [tube(np.array([f, f + np.array([-0.55, s * o, -0.25])]), [0.10, 0.01], 0xf4ecd6, 0, 4) for o in (-0.35, 0, 0.35)]
    h = c[-1]
    ball = lambda at, r, m, n=10: up([(-r, 0.01), (-r * 0.7, r * 0.71), (0, r), (r * 0.7, r * 0.71), (r, 0.01)], m, h + np.array(at), n)
    out += [ball((-0.3, 0, 0.15), 0.95, G, 12), tube(h + np.array([(-0.6, 0, 0.25), (-1.7, 0, 0.32), (-2.6, 0, 0.40), (-2.9, 0, 0.42)]), [0.72, 0.52, 0.46, 0.30], G, 0, 10)]
    out += [tube(h + np.array([(-0.5, 0, -0.45), (-1.4, 0, -0.75), (-2.2, 0, -0.80)]), [0.50, 0.38, 0.20], G, 0, 8), tube(h + np.array([(-0.7, 0, -0.10), (-1.6, 0, -0.30), (-2.3, 0, -0.45)]), [0.34, 0.26, 0.12], R_, 0, 6)]
    out += [ball((-1.0, s * 0.62, 0.62), 0.24, 0xf6f2e4, 8) for s in (1, -1)] + [ball((-1.12, s * 0.74, 0.66), 0.13, 0x14110e, 6) for s in (1, -1)]
    out += [tube(h + np.array([(-2.0 + 0.36 * i, s * 0.36, 0.0), (-2.05 + 0.36 * i, s * 0.36, -0.34)]), [0.08, 0.01], 0xf6f2e4, 0, 4) for i in range(4) for s in (1, -1)]
    out += [tube(h + np.array([(-0.2, s * 0.45, 0.85), (0.7, s * 0.75, 1.7), (1.9, s * 0.9, 2.0), (2.5, s * 0.8, 2.6)]), [0.20, 0.17, 0.11, 0.02], 0xf0e2bc, 0, 6) for s in (1, -1)]      # horns
    out += [tube(h + np.array([(-2.6, s * 0.35, 0.3), (-3.6, s * 1.1, 0.8), (-3.9, s * 1.5, 1.9), (-3.4, s * 1.7, 2.6)]), [0.08, 0.06, 0.05, 0.01], R_, 0, 5) for s in (1, -1)]      # whiskers
    rng = np.random.default_rng(seed)
    for _ in range(16):      # the mane
        a, k = rng.uniform(-1.9, 1.9), rng.uniform(1.1, 2.0)
        q = h + np.array([0.3, 0.75 * np.sin(a), 0.75 * np.cos(a)])
        out.append(tube(np.array([q, q + np.array([0.55 * k, 0.35 * k * np.sin(a), 0.35 * k * np.cos(a)]), q + np.array([1.0 * k, 0.40 * k * np.sin(a), 0.75 * k * np.cos(a)])]), [0.26, 0.17, 0.01], (R_, 0xe8842a)[int(rng.integers(2))], 0, 4))
    out += [tube(h + np.array([(-1.6, o, -0.9), (-1.7, o * 1.5, -1.9)]), [0.14, 0.01], 0xe8842a, 0, 4) for o in (-0.25, 0, 0.25)]
    return out + [bar(-9.0, 9.4, -2.2, 2.2, 0, 0.9, 0x8d877b, 0.08), bar(-8.4, 8.8, -1.8, 1.8, 0.9, 1.2, 0xb5261e, 0.05)]


def dragon_right():
    return [q.moved(np.diag([-1.0, -1, 1])) for q in dragon(2)]


def nha_van_hoa():
    """The round student culture house: six floors of white rings and blue glass."""
    r, h = 22.0, 4.2
    out = [up([(0, r), (6 * h + 0.6, r)], 0x2f6486, sides=40)]
    for f in range(7):
        z, k = f * h + (0 if f else 0.0), 1.5 if f in (0, 6) else 1.0
        out.append(up([(z, r - 0.4), (z, r + 1.3), (z + k, r + 1.5), (z + k, r - 0.4)], 0xf1f2ee, sides=40))
    for a in np.arange(40) * np.pi / 20 + np.pi / 40:
        c = np.array([np.cos(a), np.sin(a)])
        out.append(tube(np.array([(*(c * (r + 0.5)), 1.0), (*(c * (r + 0.5)), 6 * h + 0.2)]), 0.16, 0xe3e7e8, 0, 4))
    out += [up([(6 * h + 1.5, r - 1), (6 * h + 2.6, r - 6), (6 * h + 4.2, 8.0), (6 * h + 4.8, 0.1)], 0x9fb4be, sides=40), up([(6 * h + 4.4, 3.4), (6 * h + 7.6, 3.0), (6 * h + 8.4, 0.1)], 0xf1f2ee, sides=16)]
    out += [bar(-9, 9, r - 1, r + 6.5, 4.4, 5.2, BLUE, 0.05)] + [up([(0, 0.32), (4.4, 0.32)], 0xf1f2ee, (x, r + 5.6, 0), 8) for x in (-8, -3, 3, 8)]
    out += plate('NHÀ VĂN HÓA SINH VIÊN', 19.0, 1.9, (0, r + 6.6, 6.3), 0xf4f6f5, BLUE, BLUE)
    return out


def dai_kiem_soat():
    """The control tower of an airport, 62 m."""
    W = 0xeceeec
    out = [up([(0, 6.5), (3.6, 6.5), (3.7, 3.9), (44, 3.0), (47.5, 4.4), (50.4, 7.6), (51.2, 7.8), (51.3, 6.6)], W, sides=20), up([(51.2, 6.4), (55.6, 7.5)], 0x2b5a72, sides=20), up([(55.5, 8.4), (56.4, 8.5), (57.4, 4.0), (57.5, 1.6), (59.0, 1.6), (59.4, 0.1)], W, sides=20)]
    out += [up([(z, 3.95 - 0.0215 * z + 0.05), (z + 1.3, 3.93 - 0.0215 * z + 0.03)], BLUE, sides=20) for z in (14.0, 24.0, 34.0)]
    out += [rod_((0, 0, 59), (0, 0, 68), 0.09, 0xc4242b, 5), rod_((2.4, 1, 57), (2.4, 1, 62), 0.06, 0xd9dcdd, 4), rod_((-2.0, -1.6, 57), (-2.0, -1.6, 63), 0.06, 0xd9dcdd, 4)]
    return out + [bar(-13, 13, -8, 8, 0, 4.4, 0xdfe3e2, 0.05), bar(-12, 12, 8.0, 8.05, 1.2, 3.2, GLASS)]


def thap_vinh_nghiem():
    """The seven-storey tower beside the pagoda, 40 m."""
    S_, T = 0xd3c6a4, 0x8c3f2a
    turn = np.array([[np.cos(np.pi / 4), -np.sin(np.pi / 4), 0], [np.sin(np.pi / 4), np.cos(np.pi / 4), 0], [0, 0, 1.0]])
    out, z = [up([(0, 8.4), (1.4, 8.4), (1.4, 7.4)], 0xb9ae94, sides=4)], 1.4
    for i in range(7):
        q, h = 6.0 - 0.42 * i, 5.0 - 0.16 * i
        out += [up([(z, q), (z + h * 0.72, q)], S_, sides=4), up([(z + h * 0.70, q), (z + h * 0.66, q * 1.42), (z + h * 0.73, q * 1.45), (z + h * 0.99, q * 0.94)], T, sides=4)]
        z += h
    out = [q.moved(turn) for q in out + [up([(z, 1.4), (z + 0.8, 1.5), (z + 1.6, 0.8), (z + 3.6, 0.35), (z + 5.6, 0.02)], 0xc9a24a, sides=8)]]
    z = 1.4
    for i in range(7):
        q, h = (6.0 - 0.42 * i) * np.sqrt(0.5), 5.0 - 0.16 * i
        for k in range(4):
            c, n = np.cos(k * np.pi / 2), np.sin(k * np.pi / 2)
            R_ = np.array([[c, -n, 0], [n, c, 0], [0, 0, 1.0]])
            out.append(bar(-q * 0.30, q * 0.30, q, q + 0.05, z + 0.5, z + h * 0.58, 0x33241c).moved(R_))
        z += h
    return out


def cau_ba_son():
    """The cable-stayed bridge over the Saigon River: one pylon like an arch that leans over the water. It leaves the road along +y."""
    C, deck = 0xeef0ef, lambda y: 7.0 + 3.4 * np.sin(np.clip(y / 300, 0, 1) * np.pi)
    ys = np.linspace(2, 300, 26)
    out = []
    for x0, x1, a, b, m in ((-9.2, 9.2, -1.7, -0.3, 0xc9ccca), (-9.4, -9.0, -0.4, 0.8, C), (9.0, 9.4, -0.4, 0.8, C), (-7.6, 7.6, -0.32, -0.22, 0x55595c)):
        out.append(slab_x([(y, deck(y) + a) for y in ys] + [(y, deck(y) + b) for y in ys[::-1]], x0, x1, m))
    out += [up([(-8, 1.5), (deck(y) - 1.6, 1.3)], CONCRETE, (x, y, 0), 10) for y in (18, 40, 236, 266, 290) for x in (-5.5, 5.5)]
    top = bend((0, 98, 70), (3.4, 96.5, 66), (8.6, 88, 44), (11.4, 78, 18), (11.0, 74, 4), (9.6, 72, -8), n=16)
    r = np.interp(np.linspace(0, 1, len(top)), [0, 0.3, 1], [1.5, 1.5, 2.4])
    out += [tube(top * np.array([s, 1, 1]), r, C, 0, 8) for s in (1, -1)]
    leg = lambda z: np.array([np.interp(z, top[::-1, 2], top[::-1, k]) for k in range(3)])
    for i in range(15):
        a = leg(66 - 1.9 * i)
        for s in (1, -1):
            y = 226 - 7.6 * i
            out.append(rod_(a * np.array([s, 1, 1]), (s * 9.0, y, deck(y) + 0.6), 0.10, 0xf4f5f4, 3))
            if i < 10:
                y = 8 + 5.4 * i
                out.append(rod_(a * np.array([s, 1, 1]), (s * 9.0, y, deck(y) + 0.6), 0.10, 0xf4f5f4, 3))
    out += [bar(-150, 150, 296, 340, -3, 2.0, 0x4a5a34, 0.4)] + [up([(1.5, 5 + 3 * np.sin(k * 2.1)), (6 + 2 * np.cos(k), 7 + 2 * np.sin(k)), (11 + 2 * np.sin(k * 1.7), 0.1)], (0x3f5a30, 0x4b6a36, 0x557a3c)[k % 3], (-140 + 13.4 * k, 306 + 6 * np.sin(k * 5.0), 0), 7) for k in range(22) if abs(-140 + 13.4 * k) > 13]
    return out


def slab_x(outline, x0, x1, mat):
    return slab(outline, x0, x1, mat, 0, 0.0)


def rainbow(t, v=1.0):
    r, g, b = colorsys.hsv_to_rgb(t % 1, 0.72, v)
    return GLOW | int(r * 255) << 16 | int(g * 255) << 8 | int(b * 255)


def cau_anh_sao():
    """Cầu Ánh Sao, the starlight bridge: 100 m for people on foot, its edges lit in all colours, water falling from it."""
    z = lambda x: 1.6 + 4.2 * np.cos(np.clip(x / 54, -1, 1) * np.pi / 2)
    xs = np.linspace(-52, 52, 27)
    W = 0xdfe4e6
    strip = lambda y0, y1, a, b, m, xs=xs: slab_y(np.array([(x, z(x) + a) for x in xs] + [(x, z(x) + b) for x in xs[::-1]]), y0, y1, m)
    out = [strip(-6.6, 6.6, -0.75, 0.0, W), strip(-6.0, 6.0, 0.0, 0.05, 0x6d5a48)]
    for s in (1, -1):
        out += [strip(s * 6.5 - 0.03, s * 6.5 + 0.03, 0.1, 1.15, 0x8fb4c4), strip(s * 6.5 - 0.06, s * 6.5 + 0.06, 1.15, 1.24, 0xf1f3f3)]
        for i in range(26):
            a, b = xs[i], xs[i + 1]
            y = s * 6.68
            out.append(slab_y(np.array([(a, z(a) - 0.62), (b, z(b) - 0.62), (b, z(b) - 0.18), (a, z(a) - 0.18)]), y - 0.05, y + 0.05, rainbow(i / 26)))
        for i in range(34):      # the curtain of water
            x = -44 + 88 * i / 33
            out.append(tube(np.array([(x, s * 6.7, z(x) - 0.7), (x, s * 7.4, z(x) - 1.6), (x, s * 7.8, -1.0)]), [0.05, 0.08, 0.13], rainbow(i / 34 + 0.05, 0.62), 0, 3))
    out += [up([(-3, 1.0), (z(x) - 0.7, 0.8)], 0xb9bdbb, (x, y, 0), 10) for x in (-34, -12, 12, 34) for y in (-3.6, 3.6)]
    for x in np.linspace(-46, 46, 9):
        for s in (1, -1):
            out += [rod_((x, s * 6.2, z(x)), (x, s * 6.2, z(x) + 3.6), 0.05, 0xdfe4e6, 4), up([(-0.16, 0.02), (0, 0.17), (0.16, 0.02)], GLOW | 0xfff0c8, (x, s * 6.2, z(x) + 3.75), 7)]
    return out


def overpass(w=30.0, long=74.0):
    """A flyover that crosses the road."""
    z = lambda x: 7.4 * np.clip((long + 14 - abs(x)) / 46, 0, 1)
    xs = np.array([-long - 12, -long, -60, -44, -30, 0, 30, 44, 60, long, long + 12.0])
    strip = lambda y0, y1, a, b, m: slab_y(np.array([(x, z(x) + a) for x in xs] + [(x, z(x) + b) for x in xs[::-1]]), y0, y1, m)
    out = [strip(-5.2, 5.2, -1.2, 0.0, 0xaaa69c), strip(-4.7, 4.7, 0.0, 0.06, 0x4b4e50)] + [strip(s * 5.05 - 0.15, s * 5.05 + 0.15, -0.5, 0.95, 0xc9c5bb) for s in (1, -1)]
    x = w / 2 + 3.0
    for c in (-x - 24, -x, x, x + 24):
        out += [up([(0, 0.85), (z(c) - 1.8, 0.85)], CONCRETE, (c, s * 2.4, 0), 12) for s in (1, -1)] + [bar(c - 0.9, c + 0.9, -4.6, 4.6, z(c) - 1.95, z(c) - 1.15, CONCRETE, 0.05)]
    return out


def ga(name):
    """A metro station with a train at its platform."""
    shift = np.eye(3)
    return station(name) + [q.moved(shift, (16.0, 0, 0)) for q in train(3)]


# --- towers one knows from afar: boxes (across, along, wide, deep, from, to, which of the plan's faces)
landmarks.GIANTS.update({
    # 81 storeys: a bundle of square tubes that end at different heights, drawn at 0.62 of its height.
    'toa-81': [(0, 0, 56, 50, 0, 14, 0), (0, 0, 13, 13, 0, 262, 1), (-11.6, 0, 11, 13, 0, 230, 1), (11.6, 0, 11, 13, 0, 212, 1), (0, -11.6, 13, 11, 0, 221, 1), (0, 11.6, 13, 11, 0, 241, 1), (-11.6, -11.6, 11, 11, 0, 184, 1),
               (11.6, 11.6, 11, 11, 0, 196, 1), (-11.6, 11.6, 11, 11, 0, 166, 1), (11.6, -11.6, 11, 11, 0, 148, 1), (0, 0, 4, 4, 262, 276, 1), (0, 0, 1.4, 1.4, 276, 290, 1)],
    # 68 storeys: a bud that swells and closes, with a round deck for helicopters on its side.
    'toa-68': [(0, 0, 40, 36, 0, 16, 0), (0, 0, 26, 23, 16, 52, 1), (0, 0, 28, 25, 52, 88, 1), (0, 0, 26, 23, 88, 112, 1), (0, 0, 22, 19, 112, 130, 1), (0, 0, 16, 14, 130, 145, 1), (0, 0, 9, 8, 145, 156, 1), (0, 0, 2, 2, 156, 170, 1), (17, 0, 14, 12, 103, 104.6, 0)],
})
landmarks.ALL.update({f.__name__: f for f in (ute_main, uit, ktx_a, quoc_te, kinh_te_luat, nhan_van, dorm, suoi_tien, cho_thu_duc, mall, terminal, dinh_doc_lap, chua_vinh_nghiem)})
