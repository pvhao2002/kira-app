"""The Japanese quarter round Thái Văn Lung: narrow eating houses with paper doors, short curtains, red lanterns and boards written downwards."""
import numpy as np

import landmarks
from facades import WALLS, Front, mix
from shape import lathe, tube
from signs import NHAT, SHOPS

WOOD = (0x3b261b, 0x4d3222, 0x2b1e19, 0x5e4029)
RED, INK = 0xe0301c, 0x181210


def barrel(s, x, y, z, r, h, col, mat='neon'):
    """A paper lantern on a front: a barrel of eight sides, black rings above and below."""
    a = np.linspace(0, 2 * np.pi, 9)
    rings = [(-0.50, 0.62), (-0.26, 0.96), (0.0, 1.0), (0.26, 0.96), (0.50, 0.62)]
    for (z0, r0), (z1, r1) in zip(rings, rings[1:]):
        for p, q in zip(a, a[1:]):
            s.quad((x + r * r0 * np.cos(p), y + r * r0 * np.sin(p), z + h * z0), (x + r * r0 * np.cos(q), y + r * r0 * np.sin(q), z + h * z0),
                   (x + r * r1 * np.cos(q), y + r * r1 * np.sin(q), z + h * z1), (x + r * r1 * np.cos(p), y + r * r1 * np.sin(p), z + h * z1), mat, col)
    for k in (-0.55, 0.55):
        s.box(x - r * 0.6, x + r * 0.6, y - r * 0.6, y + r * 0.6, z + h * k - 0.03, z + h * k + 0.03, 'paint', INK)


def quan(w, n, seed, shop=None):
    """One of them, n floors high: what looks like a wooden house below, an ordinary narrow one above."""
    s = Front(w, seed, True)
    r = s.r
    s.dirt = r.uniform(0.15, 0.6)
    shop = shop or NHAT[int(r.integers(len(NHAT)))]
    wood = s.pick(*WOOD)
    wall = s.pick(0xe6dcc6, 0x4a4541, 0xcfc4ae, 0x6b5d50, *WALLS[:3])
    h0, top = r.uniform(3.9, 4.3), 2.65
    # Paper doors with the light behind them, a lattice of thin laths.
    s.quad((0.15, -0.30, 0), (w - 0.15, -0.30, 0), (w - 0.15, -0.30, top), (0.15, -0.30, top), 'lamp', s.pick(0xd99a54, 0xe2ad6c, 0xcf8f48))
    door = r.uniform(0.35, w - 1.75)
    low = s.pick(0.0, 0.75)
    for x in np.arange(0.2, w - 0.2, 0.115):
        if not door - 0.05 < x < door + 1.35:
            s.box(x, x + 0.042, -0.26, -0.20, low, top, 'paint', wood)
    if low:
        for a, b in ((0.15, door), (door + 1.4, w - 0.15)):
            if b > a + 0.1:
                s.box(a, b, -0.28, -0.14, 0, low, s.pick('paint', 'tile'), s.pick(wood, 0x8a8378))
    for z in (1.05, 1.95):
        s.box(0.15, w - 0.15, -0.25, -0.19, z, z + 0.05, 'paint', wood)
    for x in (0.0, w - 0.16, door - 0.08, door + 1.36):
        s.box(x, x + 0.12, -0.34, 0.02, 0, top + 0.1, 'paint', mix(wood, 0, 0.25))
    # The curtain over the door, in strips.
    cloth = s.pick(0x1f2f5a, 0x8f1a1a, 0x26201c, 0xe9e0cc)
    for i in range(4):
        a = door + 0.06 + 0.32 * i
        s.quad((a, -0.05, 1.62), (a + 0.30, -0.05 + 0.03 * (i % 2), 1.62), (a + 0.30, -0.05, top), (a, -0.05, top), 'cloth', cloth)
        s.box(a + 0.08, a + 0.22, -0.045, -0.02, 1.95, 2.15, 'paint', 0xf4ecd8 if cloth != 0xe9e0cc else 0x1f2f5a)
    # A small tiled roof, lanterns under it.
    s.wall(0, w, top, h0, 0, [], 'plaster', mix(wood, 0x000000, 0.2) if r.random() < 0.5 else wall)
    for i in range(int(w / 0.24)):
        a = i * 0.24
        s.quad((a, 1.0, top + 0.12), (a + 0.225, 1.0, top + 0.12), (a + 0.225, 0.0, top + 0.50), (a, 0.0, top + 0.50), 'tile', mix(0x33393f, 0x4a5056, r.random()))
    s.box(0, w, 0.94, 1.03, top + 0.03, top + 0.13, 'paint', 0x24282c, low=True)
    m = max(2, int((w - 0.5) / 0.75))
    white = r.random() < 0.25
    for i in range(m):
        barrel(s, 0.45 + (w - 0.9) * i / (m - 1), 0.80, top - 0.27, 0.17, 0.46, 0xffe2b8 if white else RED)
    s.board(0.12, w - 0.12, top + 0.56, h0 + 0.12, 0.04, shop, 0.10)
    z = h0 + 0.18
    kind = s.pick('glass', 'slats', 'balcony', 'glass')
    for f in range(1, n):
        h = r.uniform(3.1, 3.4)
        side = w - 1.05
        if kind == 'balcony':
            hole = (0.35, side - 0.1, z + 0.05, z + 2.4)
            s.wall(0, w, z, z + h, 0, [hole], 'plaster', wall)
            s.window(*hole, 0x2f3336, 3, 3, 0.12, 0, wall)
            s.rail(0.06, side, 0.8, z, s.pick('iron', 'glass', 'white'), wall)
            s.plants(0.3, side - 0.3, 0.6, z, tall=r.uniform(0.3, 0.6))
        else:
            hole = (0.25, side - 0.05, z + (0.75 if kind == 'glass' else 0.35), z + h - 0.45)
            s.wall(0, w, z, z + h, 0, [hole], 'plaster', wall)
            s.window(*hole, s.pick(0x2f3336, wood), max(3, int(w)), 2, 0.12, 0, wall)
            if kind == 'slats':
                for x in np.arange(0.25, side - 0.1, 0.16):
                    s.box(x, x + 0.05, 0.06, 0.13, z + 0.2, z + h - 0.25, 'paint', wood)
        if r.random() < 0.6:
            s.ac(r.uniform(0.15, max(0.2, side - 1.1)), 0.05, z + h - 0.75)
        z += h
        s.box(0, w, 0, 0.08, z - 0.10, z + 0.02, 'plaster', mix(wall, 0xffffff, 0.3))
    # The board written downwards, over two or three floors; lit laths beside it.
    long = min(z - h0 - 0.6, r.uniform(3.6, 5.6))
    other = NHAT[int(r.integers(len(NHAT)))]
    s.board(w - 0.98, w - 0.14, z - 0.35 - long, z - 0.35, 0.10, shop if r.random() < 0.5 else other, 0.35)
    if r.random() < 0.5:
        s.box(0.05, 0.10, 0, 0.07, h0 + 0.4, z - 0.2, 'neon', s.pick(0xff4a2a, 0xffb54a, 0x49e0ff, 0xff5fb0))
    if n > 3 and r.random() < 0.5:
        s.board(0.3, w - 1.2, h0 + 3.25, h0 + 4.15, 0.12, SHOPS[int(r.integers(len(SHOPS)))] if r.random() < 0.4 else other, 0.10)
    s.wall(0, w, z, z + 0.9, 0, [], 'plaster', wall)
    s.box(0, w, 0, 0.14, z + 0.9, z + 1.02, 'plaster', mix(wall, 0xffffff, 0.3), low=True)
    s.h = z + 1.02
    s.pipe(r.uniform(0.02, 0.10), h0 + 0.3, s.h - 0.3)
    return s


def stage(seed=260):
    """The small theatre at the corner of Lê Thánh Tôn: a low white house from the sixties behind old trees."""
    s = Front(26, seed, True)
    s.dirt = 0.35
    c = 0xe9e4d6
    s.quad((9, -1.6, 0), (17, -1.6, 0), (17, -1.6, 3.6), (9, -1.6, 3.6), 'lamp', 0xffdca6)
    s.reveal(9, 17, 0, 3.6, 0, 1.6, 'plaster', c)
    s.wall(0, 26, 0, 4.4, 0, [(9, 17, 0, 3.6), (1.2, 7.6, 0.9, 3.4), (18.4, 24.8, 0.9, 3.4)], 'plaster', c)
    for a in (1.2, 18.4):
        s.window(a, a + 6.4, 0.9, 3.4, 0x6d4a2e, 5, 2, 0.15, 0, c)
    for x in (10.6, 13.0, 15.4):
        s.box(x - 0.12, x + 0.12, 0.6, 0.84, 0, 3.7, 'metal', 0x9aa0a2)
    s.box(8.2, 17.8, -0.2, 1.5, 3.7, 4.05, 'plaster', 0xf6f2e8, low=True)
    s.wall(0, 26, 4.4, 8.6, 0, [(x, x + 0.9, 5.0, 8.0) for x in np.arange(1.0, 25, 1.5)], 'plaster', c)
    for x in np.arange(1.0, 25, 1.5):
        s.window(x, x + 0.9, 5.0, 8.0, 0x55585a, 1, 3, 0.25, 0, c)
        s.box(x - 0.16, x - 0.06, 0, 0.55, 4.8, 8.2, 'plaster', 0xf4f0e6)
    s.box(0, 26, -0.3, 0.6, 8.6, 9.0, 'plaster', 0xf6f2e8, low=True)
    s.board(8.6, 17.4, 4.12, 5.0, 0.62, ('SÂN KHẤU KỊCH', 'Tối nay 19 giờ 30', 0x8f1420, 0xffe9c0, 0xffffff, 'serif'), 0.10)
    for a, k in ((2.0, 0x9c2a20), (4.6, 0x2a4f8a), (19.2, 0x3f6b46), (21.8, 0xc98a1e)):      # posters
        s.box(a, a + 1.7, 0.02, 0.09, 1.0, 3.3, 'paint', k)
        s.box(a + 0.2, a + 1.5, 0.09, 0.10, 1.7, 2.9, 'paint', mix(k, 0xffffff, 0.45))
    s.h = 9.0
    return s


def chochin():
    """A red paper lantern on a string over the street; it is drawn from its middle."""
    return [lathe([(-0.27, 0.0), (-0.27, 0.12), (-0.22, 0.20), (-0.10, 0.255), (0.06, 0.26), (0.18, 0.215), (0.25, 0.13), (0.25, 0.0)], 1 << 24 | 0xa8140a, 0, 10, 'z', (0, 0, 0)),
            lathe([(0.25, 0.0), (0.25, 0.14), (0.31, 0.13), (0.31, 0.0)], 0x1a1412, 0, 8, 'z', (0, 0, 0)), lathe([(-0.33, 0.0), (-0.33, 0.12), (-0.27, 0.13), (-0.27, 0.0)], 0x1a1412, 0, 8, 'z', (0, 0, 0)),
            tube(np.array([(0, 0, 0.30), (0, 0, 0.52)]), 0.012, 0x1a1412, 0, 5)]


landmarks.ALL['stage'] = stage
