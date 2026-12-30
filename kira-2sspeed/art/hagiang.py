"""What stands along the loop of Hà Giang: the stone at kilometre 0, stones with names on the passes, houses of earth and houses on stilts, the flag tower of Lũng Cú, the
old quarter and the market of Đồng Văn. Metres; +y looks at the road. The looks come from how the places are generally known; simplified."""
import numpy as np

import facades as F
from dalat import cot_km, roofed
from facades import mix
from roadside import bar, letters, plate, rod_, slab_y, up
from shape import Piece, crisp, slab
from wild import rock

EARTH, STONE, TILE, TIMBER = (0xc48f52, 0xb98247, 0xcf9d62, 0xb07a44), 0x77746b, 0x4c4a48, 0x5a3f2c


def stones(x0, x1, y0, y1, z0, z1, seed):
    """A wall of rough blocks: a body with courses that stand out a little."""
    rng = np.random.default_rng(seed)
    out, z = [bar(x0, x1, y0, y1, z0, z1, STONE)], z0
    while z < z1 - 0.2:
        x, h = x0, rng.uniform(0.28, 0.45)
        while x < x1 - 0.3:
            w = rng.uniform(0.4, 0.95)
            if rng.random() < 0.7:
                out.append(bar(x + 0.02, min(x + w, x1) - 0.02, y1, y1 + 0.05, z + 0.02, min(z + h, z1) - 0.02, mix(0x8b887e, 0x5e5c55, rng.random())))
            x += w
        z += h
    return out


def km0():
    """The great white stone where the loop begins."""
    a = np.linspace(0, np.pi, 17)
    out = [bar(-3.4, 3.4, -2.4, 2.4, 0, 0.35, 0x9a9488, 0.04), bar(-2.4, 2.4, -1.5, 1.5, 0.35, 0.75, 0xb8b2a4, 0.04), bar(-1.35, 1.35, -0.55, 0.55, 0.75, 3.1, 0xf1efe8, 0.03)]
    out += [slab_y([(1.35 * np.cos(t), 3.1 + 1.30 * np.sin(t)) for t in a], -0.55, 0.55, 0xc4281e)]
    return out + letters('KM 0', 0.62, 0xffffff, (0, 0.56, 3.62), width=1.9) + letters('HÀ GIANG', 0.44, 0x17181a, (0, 0.56, 2.45), width=2.4) + letters('ĐIỂM KHỞI ĐẦU', 0.20, 0xc4281e, (0, 0.56, 1.65), width=2.2) \
        + letters('QUỐC LỘ 4C', 0.20, 0xc4281e, (0, 0.56, 1.30), width=2.2)


def bia(words, small, w=7.0, seed=1):
    """A grey rock set upright, a name cut into it in red."""
    rng = np.random.default_rng(seed)
    n = 15
    x = np.linspace(-w / 2, w / 2, n)
    top = 2.5 + 0.9 * np.sin(np.linspace(0.3, 2.6, n)) + rng.normal(0, 0.16, n)
    top[[0, -1]] *= 0.62
    face = [(a, -0.4) for a in (x[0], x[-1])] + [(a, t) for a, t in zip(x[::-1], top[::-1])]
    out = [slab_y(face, -0.55, 0.45, 0x8a887f)]
    out += [q.moved(np.diag([k, k, k]), (a, 0.2, 0)) for a, k in ((-w / 2 - 0.4, 0.8), (w / 2 + 0.3, 1.0), (w / 2 - 0.6, 0.55)) for q in rock(int(rng.integers(900)))]
    return out + letters(words, 0.78, 0xb8241a, (0, 0.46, 1.95), width=w * 0.80) + letters(small, 0.34, 0xf1efe8, (0, 0.46, 1.05), width=w * 0.66)


def cong_troi():
    """The pass they call the gate of heaven: two pillars of rock and a beam with its name, over the road."""
    out = []
    for s in (1, -1):
        rng = np.random.default_rng(31 + s)
        for i in range(6):
            r, at = 1.7 - 0.14 * i, (s * 13.6 + rng.normal(0, 0.12), rng.normal(0, 0.12), 1.25 * i)
            out += [q.moved(np.diag([r * 0.95, r * 0.9, r * 1.1]), at) for q in rock(int(rng.integers(900)))]
    out += [bar(-13.6, 13.6, -0.30, 0.30, 6.6, 8.5, 0x6b4a32, 0.05), bar(-14.2, 14.2, -0.45, 0.45, 8.5, 8.8, 0x8c3a26)] + roofed(-13.4, 13.4, -1.1, 1.1, 8.8, 1.0, TILE, 0.5)
    words = letters('CỔNG TRỜI QUẢN BẠ', 1.15, 0xf4d98a, (0, 0.32, 7.55), width=20)
    return out + words + [p.moved(np.diag([-1.0, -1, 1])) for p in words]


def tiles(x0, x1, y0, y1, z, h, over=0.9):
    """A roof of dark half-round tiles: the gable roof with ribs along its slope."""
    out = roofed(x0, x1, y0, y1, z, h, TILE, over)
    m = (y0 + y1) / 2
    for x in np.arange(x0 - over + 0.3, x1 + over, 0.62):
        out += [rod_((x, y, z + 0.06), (x, m, z + h + 0.20), 0.075, 0x5e5b57, 3) for y in (y0 - over, y1 + over)]
    return out + [bar(x0 - over, x1 + over, m - 0.13, m + 0.13, z + h + 0.12, z + h + 0.38, 0x3c3a38)]


def nha_dat(seed):
    """A house of the Lô Lô: walls of beaten earth on stones, a tiled roof, maize drying under the eaves."""
    rng = np.random.default_rng(seed)
    wall, w, d = EARTH[seed % 4], rng.uniform(5.0, 6.2), 3.2
    out = stones(-w - 0.15, w + 0.15, -d - 0.15, d + 0.15, 0, 0.7, seed) + [bar(-w, w, -d - 0.1, d + 0.1, -4.0, 0.0, STONE), bar(-w, w, -d, d, 0.7, 4.3, wall)] + tiles(-w, w, -d, d, 4.3, 2.3)
    out += [slab([(-d, 4.3), (d, 4.3), (0, 6.5)], s * w - 0.02, s * w + 0.02, wall) for s in (1, -1)]
    out += [bar(-0.75, 0.75, d, d + 0.06, 0.7, 2.9, TIMBER), bar(-0.95, 0.95, d, d + 0.04, 0.7, 3.1, mix(TIMBER, 0, 0.3))]
    for x in (-w * 0.58, w * 0.58):
        out += [bar(x - 0.5, x + 0.5, d, d + 0.05, 1.7, 2.8, 0x2b211a), bar(x - 0.62, x + 0.62, d, d + 0.03, 1.58, 2.92, TIMBER)]
    out += [bar(x - 0.07, x + 0.07, d + 0.75, d + 0.89, 0, 3.95, TIMBER) for x in (-w + 0.4, -w * 0.33, w * 0.33, w - 0.4)]
    out += [bar(x - 0.09, x + 0.09, d + 0.35, d + 0.5, 3.2 - rng.uniform(0, 0.25), 3.85, (0xe0a828, 0xd89020)[i % 2]) for i, x in enumerate(np.arange(-w * 0.9, w * 0.9, 0.34)) if abs(x) > 1.1]
    for s in (1, -1):      # lanterns by the door
        out.append(up([(2.75, 0.02), (2.80, 0.14), (2.98, 0.20), (3.16, 0.14), (3.21, 0.02)], 0xd0281c, (s * 1.35, d + 0.3, 0), 8))
    return out + stones(-w - 3.4, -1.6, d + 5.6, d + 6.1, -1.0, 1.05, seed + 1) + stones(1.6, w + 3.4, d + 5.6, d + 6.1, -1.0, 1.05, seed + 2)


def nha_san(seed):
    """A house of the Tày on stilts, thatched with palm leaves."""
    rng = np.random.default_rng(seed)
    w, d, roof = rng.uniform(5.4, 6.8), 4.0, (0x8a7450, 0x776446, 0x6b5a44)[seed % 3]
    out = [rod_((x, y, -3.0), (x, y, 2.2), 0.15, TIMBER, 7) for x in np.linspace(-w + 0.3, w - 0.3, 5) for y in (-d + 0.3, 0, d - 0.3)]
    out += [bar(-w, w, -d, d + 1.4, 2.1, 2.35, 0x7a5a3c), bar(-w + 0.2, w - 0.2, -d + 0.2, d - 0.2, 2.35, 4.7, 0x8c6844)]
    out += [bar(x - 0.55, x + 0.55, d - 0.2, d - 0.14, 2.9, 4.2, 0x2b211a) for x in np.linspace(-w + 1.6, w - 1.6, 4)] + [bar(-0.6, 0.6, d - 0.2, d - 0.12, 2.35, 4.4, 0x3a2a1e)]
    out += [bar(-w, w, d + 1.32, d + 1.38, z, z + 0.07, TIMBER) for z in (2.75, 3.15)] + [bar(x - 0.05, x + 0.05, d + 1.3, d + 1.4, 2.35, 3.2, TIMBER) for x in np.linspace(-w, w, 12)]
    m = 0.5
    out += [slab([(-d - 1.2, 4.1), (0, 7.9), (0, 8.25), (-d - 1.3, 4.35)], -w - m, w + m, roof), slab([(d + 2.0, 3.9), (d + 2.1, 4.15), (0, 8.25), (0, 7.9)], -w - m, w + m, roof)]
    out += [slab([(-d - 1.2, 4.1), (d + 2.0, 3.9), (0, 7.9)], s * (w - 0.1) - 0.05, s * (w - 0.1) + 0.05, mix(roof, 0, 0.25)) for s in (1, -1)]
    for i in range(7):      # the ladder
        out.append(bar(w * 0.5 - 0.55, w * 0.5 + 0.55, d + 1.5 + 0.27 * i, d + 1.75 + 0.27 * i, 2.0 - 0.3 * i, 2.08 - 0.3 * i, 0x7a5a3c))
    return out


def cot_co():
    """The flag tower of Lũng Cú: a base of stone, an eight-sided shaft, the great flag."""
    S_, R_ = 0xb9b2a0, 0xd6231b
    out = [up([(-9, 9.0), (0, 8.4), (0.6, 8.4), (0.6, 6.0), (3.2, 5.4), (3.2, 4.6)], S_, sides=8), up([(3.2, 3.3), (21.0, 2.5), (21.2, 3.4), (22.2, 3.6), (22.3, 2.2), (23.5, 1.6), (23.6, 0.05)], 0xc9c2b0, sides=8)]
    out += [up([(z, 3.32 - 0.045 * (z - 3.2) + 0.12), (z + 0.35, 3.32 - 0.045 * (z - 3.2) + 0.10)], 0x9a9384, sides=8) for z in (6.5, 11.0, 15.5)]
    out += [rod_((0, 0, 23), (0, 0, 35.5), 0.13, 0xd9dcdd, 6), up([(35.4, 0.02), (35.6, 0.25), (35.9, 0.02)], 0xf0c030, sides=8)]
    # Nine metres by six, in the wind.
    n, m = 15, 6
    x, z = np.meshgrid(np.linspace(0, 9, n), np.linspace(0, 6, m), indexing='ij')
    wave = lambda a, b: 0.55 * np.sin(a * 0.95 + b * 0.25) * np.clip(a / 3, 0, 1)
    for s in (1, -1):
        v = np.dstack([-x - 0.15, wave(x, z) + 0.02 * s, 29.2 + z - 0.05 * x]).reshape(-1, 3)
        i, j = (k.ravel() for k in np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij'))
        a, b, c, d = i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1
        f = np.concatenate([np.c_[a, b, c], np.c_[a, c, d]])
        out.append(Piece(v, f if s < 0 else f[:, ::-1], None, R_))
        k = [(4.5 + (1.75 if q % 2 == 0 else 0.68) * np.sin(q * np.pi / 5), 3.0 + (1.75 if q % 2 == 0 else 0.68) * np.cos(q * np.pi / 5)) for q in range(10)]
        v = np.array([(-a - 0.15, wave(a, b) + 0.06 * s, 29.2 + b - 0.05 * a) for a, b in [(4.5, 3.0)] + k])
        f = np.array([(0, 1 + q, 1 + (q + 1) % 10) for q in range(10)])
        g = np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]])[1]
        out.append(Piece(v, f if g * s > 0 else f[:, ::-1], None, 0xffd21f))
    return out


def cho_dong_van():
    """The old market hall: three ranges on columns of stone under dark tiles."""
    out = [bar(-16, 16, -7, 7, 0, 0.5, 0x8d8a80, 0.04)]
    for x0, x1 in ((-15.5, -5.6), (-5.0, 5.0), (5.6, 15.5)):
        h = 4.6 if x0 != -5.0 else 5.4
        out += tiles(x0 + 0.5, x1 - 0.5, -5.6, 5.6, h, 2.5, 0.8) + [up([(0.5, 0.36), (0.8, 0.27), (h - 0.2, 0.25), (h, 0.36)], 0x8f8b80, (x, y, 0), 8) for x in np.linspace(x0 + 0.8, x1 - 0.8, 4) for y in (-5.2, 5.2)]
        out += [slab([(-5.6, h), (5.6, h), (0, h + 2.4)], x - 0.05, x + 0.05, 0xc9a878) for x in (x0 + 0.5, x1 - 0.5)]
    out += [bar(-4.2, 4.2, 5.75, 5.9, 4.1, 5.2, 0x7a1d16, 0.02)] + letters('CHỢ ĐỒNG VĂN', 0.68, 0xf4d06a, (0, 5.92, 4.65), width=7.4)
    rng = np.random.default_rng(6)
    for x in np.arange(-14.5, 14.6, 2.1):      # stalls with cloth and fruit
        c = (0xc8281e, 0x2f62b0, 0xe0a81e, 0x2f8a4a, 0xd8508a, 0x7a3aa0)[int(rng.integers(6))]
        out += [bar(x - 0.85, x + 0.85, 3.4, 4.6, 0.5, 1.25, c), bar(x - 0.7, x + 0.7, 3.5, 4.5, 1.25, 1.42, (0xe8842a, 0xd8c23a, 0xb8382a, 0x6a9a3a)[int(rng.integers(4))], 0.03)]
    return out


def nha_co(w, seed, shop=None):
    """A house of the old quarter of Đồng Văn: stones below, yellow earth above, a balcony of dark wood, lanterns, the roof sloping to the street."""
    s = F.Front(w, seed)
    s.dirt = 0.9
    r = s.r
    wall, wood = s.pick(0xd2a052, 0xc8944c, 0xdab068, 0xbf8a48), s.pick(0x5a3a24, 0x4c3222, 0x6b4630)
    y = -0.9
    for i in range(int(w / 0.45) + 1):      # the plinth
        for j in range(3):
            s.box(0.45 * i, min(w, 0.45 * i + 0.42), y, y + 0.06, 0.3 * j, 0.3 * j + 0.27, 'plaster', mix(0x8b887e, 0x5e5c55, r.random()))
    doors = [(w / 2 - 0.75, w / 2 + 0.75, 0.15, 2.6), (w * 0.10, w * 0.10 + 1.1, 1.1, 2.4), (w * 0.90 - 1.1, w * 0.90, 1.1, 2.4)]
    upper = [(w * k - 0.55, w * k + 0.55, 3.6, 5.4) for k in (0.2, 0.5, 0.8)]
    s.wall(0, w, 0.0, 6.0, y, doors + upper, 'plaster', wall)
    for a, c, d, e in doors + upper:
        s.reveal(a, c, d, e, y, 0.25, 'paint', wood)
        n = max(2, int((c - a) / 0.28))
        for i in range(n):
            s.box(a + (c - a) * i / n + 0.015, a + (c - a) * (i + 1) / n - 0.015, y - 0.2, y - 0.14, d, e, 'paint', mix(wood, 0x9a6a40, r.uniform(0, 0.35)))
    s.box(0, w, y, 0.15, 3.0, 3.18, 'paint', wood, low=True)      # the balcony
    for q in np.arange(0.08, w, 0.17):
        s.bar((q, 0.08, 3.18), (q, 0.08, 4.05), 0.018, 'paint', wood)
    s.box(0, w, 0.02, 0.14, 4.05, 4.14, 'paint', wood)
    for q in np.linspace(0.12, w - 0.12, 4):
        s.box(q - 0.08, q + 0.08, 0.0, 0.15, 0, 5.9, 'paint', mix(wood, 0, 0.15))
    for q in np.linspace(w * 0.2, w * 0.8, 4):      # lanterns
        s.box(q - 0.15, q + 0.15, 0.12, 0.42, 2.35, 2.72, 'paint', 0xd22a1c)
        s.box(q - 0.10, q + 0.10, 0.17, 0.37, 2.28, 2.80, 'paint', 0xe8b83a)
    n = int(w / 0.24)
    for i in range(n):      # tiles, row by row
        a, c = w * i / n, w * (i + 1) / n
        for j in range(13):
            z0, z1, y0, y1 = 5.85 + 1.75 * j / 13, 5.85 + 1.75 * (j + 1) / 13, 0.55 - 2.6 * j / 13, 0.55 - 2.6 * (j + 1) / 13
            s.quad((a, y0, z0), (c, y0, z0), (c, y1, z1 + 0.02), (a, y1, z1 + 0.02), 'tile', mix(0x5a5753, 0x35332f, r.uniform(0, 1)))
    if shop:
        s.board(w * 0.5 - 1.5, w * 0.5 + 1.5, 2.66, 3.0, 0.16, shop, 0.05)
    s.low.append(('awning', 0, w, 0.6, 5.85, 0.3))
    s.h = 7.6
    return s
