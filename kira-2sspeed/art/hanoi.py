"""What stands along Trần Duy Hưng and round Hồ Tây: simplified by hand from map data and general knowledge. Places have their names, companies none."""
import numpy as np

import landmarks
from landmarks import Big
from places import curtain, hall, shrunk, steps
from roadside import CONCRETE, GLOW, bar, rod_, slab_y, up
from shape import Piece, lathe, slab, tube
from facades import Front, mix
from signs import SHOPS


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
    s.text(41, 89, 6.7, 10.3, 0.35, 'TRUNG TÂM HỘI NGHỊ', 0x24485a, 0xf6f2e4, 'sans')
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
        y = 0.0 if m == 15.0 else -0.35
        s.block(m - w / 2, m + w / 2, 0, h, y, W, 'plaster', -3)
        s.arch(m, w * 0.46, 0, h * 0.66, y, T, 'plaster', 0x2a2018, ring=0.28)
        for x in (m - w / 2 + 0.28, m + w / 2 - 0.28):
            s.box(x - 0.28, x + 0.28, y, y + 0.22, 0, h, 'plaster', T)
            s.box(x - 0.16, x + 0.16, y + 0.22, y + 0.26, 1.0, h - 0.9, 'plaster', 0xa8321f)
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


def quan_thanh():
    """The gate of the old temple at the foot of the dam: four tall pillars, a small house with two storeys of roofs between them."""
    s = Big(34, 274)
    W, T, R = 0xd9cdb0, 0xefe5cb, 0x7e3524
    s.dirt = 1.1
    for x0, x1 in ((0, 7.0), (27.0, 34)):
        s.block(x0, x1, 0, 2.7, -0.5, W)
        s.roof(x0, x1, 2.7, 3.3, 0.0, -0.9, R)
    for x, h in ((7.6, 7.2), (11.6, 9.4), (22.4, 9.4), (26.4, 7.2)):
        s.box(x - 0.55, x + 0.55, -0.9, 0.35, 0, h, 'plaster', W)
        s.box(x - 0.72, x + 0.72, -1.05, 0.5, 0, 0.9, 'plaster', T)
        s.box(x - 0.36, x + 0.36, 0.35, 0.39, 1.4, h - 1.2, 'plaster', 0x9c3324)
        s.box(x - 0.75, x + 0.75, -1.1, 0.55, h - 0.35, h, 'plaster', T, low=True)
        s.box(x - 0.42, x + 0.42, -0.72, 0.18, h, h + 0.9, 'plaster', W)
        s.box(x - 0.24, x + 0.24, -0.5, 0.0, h + 0.9, h + 1.7, 'plaster', T)
    s.block(12.6, 21.4, 0, 4.8, -0.6, W, 'plaster', -4)
    for x, w, h in ((17.0, 2.8, 3.8), (13.9, 1.6, 2.9), (20.1, 1.6, 2.9)):
        s.arch(x, w, 0, h, -0.6, T, 'paint', 0x3a1e16, ring=0.2)
    s.roof(11.9, 22.1, 4.8, 6.3, 0.6, -3.0, R, 0.5)
    s.block(14.2, 19.8, 6.3, 8.4, -1.2, W, 'plaster', -3.6)
    s.text(15.0, 19.0, 6.6, 8.0, -1.12, 'QUÁN THÁNH', 0x6d1812, 0xffdf8a, 'serif')
    s.roof(13.3, 20.7, 8.4, 10.0, 0.1, -3.4, R, 0.5)
    s.h = 11.1
    return s


def sieu_thi():
    """A hypermarket: a long low box, coloured bands, a glass porch under its big sign, trolleys and offers behind the panes."""
    s = Big(88, 275)
    s.dirt = 0.15
    s.block(0, 88, 0, 13.0, 0, 0xe6e6e0, 'metal2')
    for i, x in enumerate(np.arange(0, 88, 4.4)):
        s.box(x + 0.05, x + 4.35, 0, 0.10, 6.2, 12.6, 'metal2', (0xe9e9e4, 0xdfe0da)[i % 2])
    s.box(0, 88, 0.1, 0.18, 9.9, 11.0, 'metal2', 0x2f8a4c)
    s.box(0, 88, 0.1, 0.18, 9.1, 9.6, 'metal2', 0xe8a81e)
    for x in np.arange(1.0, 86, 5.8):
        if not 32 < x + 2.6 < 56:
            curtain(s, x, x + 5.0, 0.4, 4.6, 0.05, 0x8a7b5c, 0x3a4246, 1.7, 4.2)
            for q in (x + 0.4, x + 2.0, x + 3.6):
                s.box(q, q + 1.1, 0.05, 0.10, 0.6, 2.8, 'paint', s.pick(0xd8322a, 0xf0b52c, 0x2f8a4c, 0xe9e2d0, 0x2c6fc0))
    s.block(33, 55, 0, 16.4, 3.2, 0xf0f0ec, 'metal2')
    curtain(s, 34, 54, 0.3, 9.6, 3.25, 0x3a6f86, wide=2.0, high=3.1)
    s.text(34.5, 53.5, 10.6, 15.4, 3.35, 'SIÊU THỊ', 0xf0f0ec, 0x1f7a3e, 'sans')
    s.box(28, 60, 0, 5.4, 5.0, 5.6, 'metal2', 0x2f8a4c, low=True)
    s.h = 16.4
    return shrunk(s, 1.8)


# --- houses in the rows along the road
SEN, KEM = ('TRÀ SEN HỒ TÂY', 'Trà ướp sen - Mứt sen', 0x2f6b4a, 0xf6e7b8, 0xffffff, 'serif'), ('KEM VEN HỒ', 'Kem ốc quế - Sinh tố', 0xd9567f, 0xffffff, 0xfff0b0, 'sans')
LAKE = [('CÀ PHÊ VEN HỒ', 'Ngắm hoàng hôn', 0x3a2a20, 0xf4d9a0, 0xffffff, 'serif'), SEN, ('BÁNH TÔM', 'Giòn - Nóng - Chấm mắm', 0xb5261e, 0xffe27a, 0xffffff, 'sans'), KEM,
        ('BÚN ỐC', 'Ốc nóng - Ốc nguội', 0xf0c33c, 0x9c1f18, 0x5a1a12, 'sans'), ('CÀ PHÊ TRỨNG', 'Tầng 4 nhìn ra hồ', 0x24404a, 0xf6efe0, 0xf4c96a, 'serif')]


def guest(s, x, y, z, col):
    """Somebody at a table, seen against the light: shoulders and a head."""
    s.quad((x - 0.24, y, z), (x + 0.24, y, z), (x + 0.21, y, z + 0.42), (x - 0.21, y, z + 0.42), 'paint', col)
    s.quad((x - 0.21, y, z + 0.42), (x + 0.21, y, z + 0.42), (x + 0.06, y, z + 0.54), (x - 0.06, y, z + 0.54), 'paint', col)
    for k in (1, -1):
        s.quad((x, y + 0.01, z + 0.54), (x + k * 0.085, y + 0.01, z + 0.60), (x + k * 0.085, y + 0.01, z + 0.74), (x, y + 0.01, z + 0.80), 'paint', 0x3a2a22)


def ca_phe(w, n, seed, shop):
    """A café by the lake: every floor an open terrace with plants, a rail, chairs and strings of small lamps."""
    s = Front(w, seed)
    r = s.r
    wall, wood = s.pick(0xf1ece0, 0xe4d8c2, 0x5b6b60, 0xb9a68c, 0x3f474a), s.pick(0x6b4a30, 0x8a6442, 0x4a3426)
    s.dirt = r.uniform(0.1, 0.4)
    z = 0.0
    for f in range(n):
        h = 4.0 if f == 0 else r.uniform(3.2, 3.5)
        deep = 1.5
        # The room behind the terrace: panes with the evening in them, warm light behind some, a strip of lamps under the ceiling.
        m = max(2, int(w / 1.6))
        for i in range(m):
            a, b = 0.2 + (w - 0.4) * i / m, 0.2 + (w - 0.4) * (i + 1) / m
            lit = r.random() < 0.55
            for z0, z1, dim in ((z, z + 1.0, 0.45), (z + 1.0, z + 2.3, 0.2), (z + 2.3, z + h - 0.3, 0.0)):
                s.quad((a, -deep, z0), (b, -deep, z0), (b, -deep, z1), (a, -deep, z1), 'lamp' if lit else 'glass', mix(0xc98a4a, 0x2a1c14, dim + r.uniform(0.1, 0.4)) if lit else mix(0x3a3a36, 0x1c2226, r.random()))
            if lit and r.random() < 0.8:      # somebody or something against the light
                guest(s, r.uniform(a + 0.3, b - 0.3), -deep + 0.05, z + 0.85, s.pick(0x3a2a20, 0x2c3a46, 0x5a2a24, 0x40382c, 0x6b5a48))
        s.box(0.2, w - 0.2, -deep + 0.02, -deep + 0.2, z + h - 0.46, z + h - 0.36, 'lamp', 0xffd090)
        s.reveal(0.2, w - 0.2, z, z + h - 0.3, 0, deep, 'plaster', wall)
        for i in range(m + 1):
            q = 0.25 + (w - 0.5) * i / m
            s.box(q - 0.04, q + 0.04, -deep, -deep + 0.08, z, z + h - 0.35, 'paint', wood)
        s.box(0.2, w - 0.2, -deep, -deep + 0.08, z + 2.3, z + 2.42, 'paint', wood)
        for x in np.arange(0.55, w - 0.5, 0.62):      # lamps on a string
            s.box(x - 0.05, x + 0.05, -0.32, -0.22, z + h - 0.62 - 0.12 * np.sin((x * 1.7) % np.pi), z + h - 0.52 - 0.12 * np.sin((x * 1.7) % np.pi), 'lamp', 0xffd890)
        for x in np.arange(0.7, w - 0.9, 1.35):       # chairs and tables
            c = s.pick(wood, 0xe9e2d2, 0x2f5f4f, 0xc9542e)
            s.box(x, x + 0.42, -0.95, -0.5, z + 0.42, z + 0.48, 'paint', c)
            s.box(x, x + 0.42, -0.98, -0.93, z + 0.45, z + 0.92, 'paint', c)
            s.box(x + 0.55, x + 1.05, -0.95, -0.45, z + 0.70, z + 0.74, 'paint', 0xe9e2d2)
        if f:
            s.box(0, w, -0.2, 0.55, z - 0.28, z, 'plaster', mix(wall, 0xffffff, 0.35), low=True)
            s.rail(0.05, w - 0.05, 0.5, z, s.pick('iron', 'glass', 'white'), wall)
            s.plants(0.2, w - 0.2, 0.42, z, tall=r.uniform(0.4, 0.8))
            if r.random() < 0.6:      # creepers hang down
                for x in np.arange(0.2, w - 0.2, 0.10):
                    b = z - r.uniform(0.1, 1.1) * (0.6 + 0.4 * np.sin(x * 2.3))
                    for q in np.arange(b, z, 0.11):
                        a = x + r.uniform(-0.05, 0.05)
                        s.quad((a, 0.57, q), (a + 0.10, 0.58, q + 0.02), (a + 0.08, 0.57, q + 0.12), (a - 0.02, 0.58, q + 0.10), 'leaf', s.pick(0x4f7a34, 0x3f6a30, 0x6b8f3c, 0x86a84a))
        for x in (0, w - 0.22):
            s.box(x, x + 0.22, -deep, 0.02, z, z + h, 'plaster', wall)
        s.box(0, w, -deep, 0.05, z + h - 0.3, z + h, 'plaster', wall)
        z += h
    s.board(0.3, w - 0.3, 3.35, 4.35, 0.62, shop, 0.12)
    s.awning(0.2, w - 0.2, 3.25, 1.7, s.pick(0x2f6b4a, 0x8a2f24, 0xe9dcc0, 0x24404a)) if r.random() < 0.7 else None
    # A roof garden under a frame of steel.
    s.box(0, w, 0, 0.10, z, z + 0.9, 'plaster', wall, low=True)
    for x in (0.2, w - 0.3):
        s.box(x, x + 0.1, -0.2, -0.1, z, z + 2.8, 'metal', 0x3a4042)
    s.box(0.1, w - 0.1, -2.4, 0.2, z + 2.75, z + 2.85, 'metal', 0x3a4042, low=True)
    s.plants(0.2, w - 0.2, 0.2, z + 0.9, tall=0.9)
    s.h = z + 2.85
    return s


def gom_su(k=0):
    """Con đường gốm sứ: the wall on the dyke, covered with a picture of small tiles. Four stretches of it: waves, lotus, a drum, houses."""
    s = Front(14.0, 280 + k)
    r = s.r
    s.dirt = 0.4
    top, T = 2.75, 0.115
    s.wall(0, 14, 0, top, 0, [], 'plaster', 0xb8b2a4)
    s.box(0, 14, 0, 0.10, 0, 0.36, 'plaster', 0x8d877a, low=True)
    s.box(0, 14, 0, 0.12, top - 0.12, top + 0.06, 'plaster', 0xa19a8a, low=True)
    BLUE, SEA, SAND, GOLD, RUST, LEAF, PINK, NIGHT = 0x2a5fa8, 0x3f9fb0, 0xefe3c6, 0xe8b03a, 0xb8432a, 0x4f8a45, 0xe58aa6, 0x24386a

    def tone(x, z):
        v = z / top
        if k == 0:      # waves under a red sun
            if np.hypot(x - 10.2, z - 1.75) < 0.72:
                return RUST if np.hypot(x - 10.2, z - 1.75) < 0.5 else GOLD
            for i, c in enumerate((NIGHT, BLUE, SEA, 0x9fd0d2)):
                if z < 0.75 + 0.42 * i + 0.20 * np.sin(x * (1.7 - 0.2 * i) + 1.3 * i):
                    return c if (np.sin(x * 9 + z * 14) < 0.75) else SAND
            return mix(0xf3c98a, SAND, v)
        if k == 1:      # lotus over water
            for cx, cz, R in ((1.9, 1.5, 0.62), (5.0, 1.9, 0.55), (8.3, 1.45, 0.66), (11.7, 1.85, 0.56)):
                a, d = np.arctan2(z - cz, x - cx), np.hypot(x - cx, z - cz)
                if d < R * (0.72 + 0.28 * np.cos(a * 8)) and z > cz - 0.32:
                    return GOLD if d < 0.13 else mix(PINK, 0xffffff, min(1, d / R) * 0.5)
                if abs(x - cx - 0.12 * np.sin(z * 4)) < 0.07 and z < cz:
                    return LEAF
            for cx, R in ((0.4, 0.5), (3.4, 0.62), (6.7, 0.56), (10.0, 0.62), (13.2, 0.5)):
                if ((x - cx) / R) ** 2 + ((z - 0.95) / 0.26) ** 2 < 1:
                    return LEAF if abs(x - cx) > 0.05 else 0x86b45a
            return mix(SEA, 0xd9ead8, v) if np.sin(z * 16 + np.sin(x * 2)) < 0.8 else 0xffffff
        if k == 2:      # the bronze drum and its birds
            for cx in (2.6, 7.0, 11.4):
                d = np.hypot(x - cx, z - 1.42)
                if d < 1.16:
                    a = np.arctan2(z - 1.42, x - cx)
                    if d < 0.36:
                        return GOLD if np.cos(a * 7) * 0.12 + 0.22 > d else RUST
                    return (0x6b4a26, GOLD, 0x7a5a30, 0xd9b86a, 0x6b4a26, GOLD, 0x5a3a20)[int((d - 0.36) / 0.80 * 7) % 7] if int(a * 12) % 2 or d > 0.95 else 0xf0dca0
            return RUST if (int(x / 0.46) + int(z / 0.46)) % 2 else 0x9a3a26
        h = (2.0, 1.5, 2.25, 1.7, 1.95, 1.4, 2.15, 1.8, 1.6, 2.1)[int(x / 1.4) % 10]      # the old town
        u = (x % 1.4) / 1.4
        if z < h - 0.36:
            if 0.30 < u < 0.70 and z < 1.0:
                return 0x5a3a24
            if 0.18 < u < 0.42 and 1.15 < z < 1.55 or 0.58 < u < 0.82 and 1.15 < z < 1.55:
                return LEAF
            return (0xe8c060, SAND, 0xd98a4a, 0xf0dca8, 0xc9d8c0)[int(x / 1.4) % 5]
        if z < h - 0.72 * abs(u - 0.5):
            return RUST
        return mix(0x8fc4d8, 0xe9f0e8, v)

    n, m = int(13.9 / T), int((top - 0.52) / T)
    for i in range(n):
        for j in range(m):
            x, z = 0.05 + i * T, 0.38 + j * T
            c = tone(x + T / 2, z + T / 2)
            c = mix(c, 0xffffff if r.random() < 0.5 else 0x202020, r.uniform(0, 0.16))
            s.quad((x + 0.008, 0.02, z + 0.008), (x + T - 0.006, 0.02, z + 0.008), (x + T - 0.006, 0.02, z + T - 0.006), (x + 0.008, 0.02, z + T - 0.006), 'tile', c)
    s.h = top + 0.06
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


def vanh_dai(shift=18.0, long=520.0):
    """The third ring road on its pillars, 26 m wide, over both sides of the avenue. `shift`: from the middle of this side to the middle of the avenue, to the left."""
    z, c = 10.4, shift
    deck = [(-13, z + 1.5), (-13, z + 0.9), (-6.5, z), (6.5, z), (13, z + 0.9), (13, z + 1.5)]
    out = [slab(deck, c - long, c + long, 0xb4b0a6), bar(c - long, c + long, -12.6, 12.6, z + 1.5, z + 1.56, 0x4c4f51)]
    for y in (-12.85, 12.85, -0.25, 0.25):
        out.append(bar(c - long, c + long, y - 0.15, y + 0.15, z + 1.4, z + 2.45, 0xcfcbc1))
    for x in (*np.arange(-long + 30, -50, 34.0), -33.5, 0.0, 33.5, *np.arange(68.0, long - 10, 34.0)):
        out += [up([(-0.5, 1.15), (z - 2.4, 1.15), (z - 1.4, 1.6)], CONCRETE, (c + x, y, 0), 14) for y in (-4.2, 4.2)] + [slab([(-9.0, z), (-9.0, z - 0.7), (-5.0, z - 1.7), (5.0, z - 1.7), (9.0, z - 0.7), (9.0, z)], c + x - 1.2, c + x + 1.2, CONCRETE)]
    for x in np.arange(-long + 12, long, 32):
        out += [up([(z + 1.5, 0.11), (z + 10.5, 0.06)], 0x8f989c, (c + x, 0, 0), 6)] + [rod_((c + x, 0, z + 10.4), (c + x, k * 2.6, z + 10.9), 0.05, 0x8f989c, 4) for k in (1, -1)]
        out += [bar(c + x - 0.16, c + x + 0.16, k * 2.6 - 0.4, k * 2.6 + 0.4, z + 10.82, z + 10.94, 0xe8ecec) for k in (1, -1)]
    return out


def cau_vuot(shift=18.0, long=78.0):
    """A flyover for the crossing street, 11 m wide, that comes down on either side of the avenue."""
    c = shift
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
    """A stretch of lotus, 15 m by 10: round leaves on and over the water, flowers between them, some still closed."""
    rng = np.random.default_rng(seed)
    out = []
    for i in range(96):
        a, d = rng.uniform(0, 6.28), np.sqrt(rng.random())
        x, y, r, z = 7.4 * d * np.cos(a), 5.0 * d * np.sin(a), rng.uniform(0.36, 0.72), rng.uniform(0.05, 0.8) * (0.4 + 0.6 * d)
        out.append(lathe([(0.02, 0.0), (0.13 if z > 0.3 else 0.03, r)], (0x5f8f4a, 0x4a7a3c, 0x7ba35a, 0x3f6d36)[i % 4], 0, 6, 'z', (x, y, z), 60))
    for i in range(26):
        a, d = rng.uniform(0, 6.28), np.sqrt(rng.random())
        x, y, z = 7.0 * d * np.cos(a), 4.6 * d * np.sin(a), rng.uniform(0.75, 1.3)
        out.append(tube(np.array([(x, y, 0), (x, y, z)]), 0.022, 0x4a7a3c, 0, 3))
        out.append(lathe([(0, 0.05), (0.12, 0.22), (0.36, 0.03)] if i % 3 else [(0, 0.04), (0.12, 0.11), (0.34, 0.0)], (0xe884a8, 0xf3b3c8, 0xe06a94)[i % 3], 0, 5, 'z', (x, y, z), 50))
    return out


landmarks.ALL.update({f.__name__: f for f in (hoi_nghi, phu_tay_ho, quan_thanh, sieu_thi, cho_hoa)})
# 65 storeys south of the lake, two halves with a gap between them, at 0.62 of its height.
landmarks.GIANTS['toa-65'] = [(0, 0, 58, 44, 0, 20, 0), (-9.6, 0, 17, 30, 20, 160, 1), (9.6, 0, 17, 30, 20, 167, 1), (0, 0, 3.4, 25, 20, 150, 1)]
