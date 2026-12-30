"""Làng Đại học, the university village between Thủ Đức and Dĩ An: its schools, library, halls of residence, quarry lakes, and those who sell and study
there. Places are shares of the lap; what lies left and right, and what comes before what, follows the real ways; see
docs/superpowers/specs/2026-12-31-kira-2sspeed-lang-dai-hoc-design.md. plans.py explains the entries, vendors.py makes the carts."""
import places as P
import vendors as V
from places import *
from plans import sun, tubes
from routes import BUSY, CALM, STUDENTS, sign, streets

RED, LEAF, KHAKI = 0xc4242b, 0x2f8a4e, 0xe6d9b4


def flags_(s, qs, y, z, cols=(0x2a6cb8, 0xd8201c, 0x2a6cb8)):
    for i, q in enumerate(qs):
        s.bar((q, y, 0), (q, y, z), 0.06, 'metal', 0xd8dcde)
        for j in range(5):
            a, b = q - 0.36 * j, q - 0.36 * (j + 1)
            s.quad((a, y + 0.12 * np.sin(j), z - 1.6), (b, y + 0.12 * np.sin(j + 1), z - 1.6), (b, y + 0.12 * np.sin(j + 1), z - 0.2), (a, y + 0.12 * np.sin(j), z - 0.2), 'cloth', cols[i % len(cols)])


# --- buildings that everybody there knows ----------------------------------------------------------------------------------------------------
def thu_vien():
    """The Central Library: glass behind tall white blades, a deep roof, broad steps."""
    s = Big(64, 601)
    s.dirt = 0.12
    s.block(0, 64, 0, 25, 0, 0xf3f4f2)
    curtain(s, 3, 61, 5.4, 23.4, 0.05, 0x1f5676, wide=2.4)
    s.quad((4, 0.05, 0.9), (60, 0.05, 0.9), (60, 0.05, 5.0), (4, 0.05, 5.0), 'glass', 0x1a2a34)
    for q in np.arange(3, 61.2, 1.45):      # blades, now and then a wide gap
        if int(q * 7) % 5:
            s.box(q - 0.14, q + 0.14, 0.2, 1.5, 6.0, 23.2, 'plaster', 0xf6f7f5)
    for f in range(4):
        s.box(1.5, 62.5, 0, 1.7, 5.2 + 4.55 * f, 5.75 + 4.55 * f, 'plaster', 0xfafaf8)
    s.box(-1.5, 65.5, -4, 4.4, 23.6, 25.0, 'plaster', 0xfafaf8, low=True)
    for q in (5, 18.5, 32, 45.5, 59):
        s.column(q, 0.9, 23.6, 0.55, 3.6, 0xf3f4f2)
    s.box(17, 47, 1.6, 5.4, 5.0, 7.4, 'plaster', BLUE, low=True)
    s.text(17.6, 46.4, 5.3, 7.1, 5.5, 'THƯ VIỆN TRUNG TÂM', BLUE, 0xffffff, 'sans')
    steps(s, 10, 54, 5.6, 6)
    s.h = 25
    return shrunk(s, 1.9)


def dieu_hanh():
    """Headquarters of the National University: a tower of glass between two broad wings, its name on the roof, flags on the square."""
    s = Big(76, 602)
    s.dirt = 0.12
    W = 0xf0f1ee
    for x0, x1 in ((0, 26), (50, 76)):
        s.block(x0, x1, 0, 19.4, 0, W)
        s.quad((x0, 0.02, 0.2), (x1, 0.02, 0.2), (x1, 0.02, 4.0), (x0, 0.02, 4.0), 'glass', 0x25363f)
        for q in np.arange(x0 + 0.2, x1, 3.7):
            s.box(q, q + 0.8, 0, 1.0, 0, 4.4, 'plaster', W)
        storeys(s, x0, x1, 4.4, 4, 3.75, 0.5, W, 3.7, 0.9, trim=0x7fa2bd)
        for q in np.arange(x0 + 3.9, x1 - 1, 3.7):
            s.box(q - 0.2, q + 0.2, 0.5, 1.1, 4.4, 19.0, 'plaster', 0xfafaf8)
        s.box(x0 - 0.4, x1 + 0.4, -2, 1.5, 19.2, 20.2, 'plaster', 0xfafaf8, low=True)
    s.block(26, 50, 0, 37.5, 2.6, 0xf6f7f5)
    curtain(s, 28.6, 47.4, 5.2, 33.0, 2.66, 0x23618c, high=3.7)
    s.quad((29, 2.65, 0.9), (47, 2.65, 0.9), (47, 2.65, 5.0), (29, 2.65, 5.0), 'glass', 0x1a2a34)
    for q in (26, 47.4):
        s.box(q, q + 2.6, 2.6, 3.8, 0, 37.5, 'plaster', 0xfafaf8, low=True)
    s.text(28.9, 47.1, 33.4, 36.8, 2.8, 'ĐHQG-HCM', 0xf6f7f5, BLUE, 'sans')
    s.box(27, 49, 2.6, 7.4, 5.0, 5.9, 'plaster', BLUE, low=True)
    s.text(28, 48, 5.05, 5.85, 7.5, 'ĐẠI HỌC QUỐC GIA THÀNH PHỐ HỒ CHÍ MINH', BLUE, 0xffffff, 'sans')
    for q in np.linspace(28.5, 47.5, 4):
        s.column(q, 0.9, 5.0, 0.42, 6.6, 0xf6f7f5)
    steps(s, 29, 47, 7.4, 6)
    flags_(s, np.linspace(31, 45, 5), 11.0, 12.0, (0x2a6cb8, 0xe8b72c, 0xd8201c, 0xe8b72c, 0x2a6cb8))
    s.h = 37.5
    return shrunk(s, 2.2)


def tu_nhien():
    return college('ĐẠI HỌC KHOA HỌC TỰ NHIÊN', 74, 6, 603, 0xf3f3ee, 0x2a5c9c, 2.1, 0.27)


def bach_khoa():
    """The second campus of the University of Technology: long halls of open corridors, brick between white frames, the name in blue over the entrance."""
    s = Big(92, 604)
    s.dirt = 0.25
    W, B = 0xf1efe8, 0xb4583c
    for x0, x1 in ((0, 36), (56, 92)):
        galleries(s, x0, x1, 0.3, 5, 3.8, 0.4, W, B, 4.5, busy=0.5)
        s.box(x0, x1, -3, 0.9, 19.3, 20.4, 'plaster', 0xfafaf8, low=True)
    for q in (0, 34.2, 56, 90.2):
        s.box(q, q + 1.8, -2, 1.2, 0, 21.0, 'plaster', B, low=True)
    s.block(36, 56, 0, 25.0, 2.4, B)
    curtain(s, 38.4, 53.6, 5.2, 19.8, 2.5, 0x2b6a94, wide=1.9, high=3.65)
    s.quad((39, 2.46, 0.6), (53, 2.46, 0.6), (53, 2.46, 4.8), (39, 2.46, 4.8), 'glass', 0x1a2a34)
    s.text(37.0, 55.0, 20.8, 23.8, 2.5, 'ĐẠI HỌC BÁCH KHOA', B, 0xffffff, 'sans')
    s.box(35.4, 56.6, 1.0, 3.6, 24.6, 25.6, 'plaster', 0xfafaf8, low=True)
    s.box(37, 55, 2.4, 7.0, 4.7, 5.4, 'plaster', 0xfafaf8, low=True)
    for q in np.linspace(38.2, 53.8, 4):
        s.box(q - 0.35, q + 0.35, 5.9, 6.6, 0, 4.7, 'plaster', 0xfafaf8)
    steps(s, 39, 53, 7.0, 4)
    s.h = 25.6
    return shrunk(s, 2.4)


def suc_khoe():
    return college('ĐẠI HỌC KHOA HỌC SỨC KHỎE', 58, 6, 605, 0xf4f6f3, 0x2b8a72, 2.0, 0.27)


def an_ninh():
    """The People's Security University: a long house in cream with a portico, the star over it."""
    s = Big(70, 606)
    s.dirt = 0.2
    W = 0xf0dfae
    for x0, x1 in ((0, 26), (44, 70)):
        s.block(x0, x1, 0, 18.4, 0, W)
        storeys(s, x0, x1, 0.6, 4, 4.3, 0.4, W, 3.7, 1.0, trim=0xfaf6ea)
        for q in np.arange(x0 + 0.1, x1, 3.71):
            s.box(q - 0.25, q + 0.25, 0.4, 0.9, 0, 17.8, 'plaster', 0xfaf6ea)
        s.box(x0 - 0.5, x1 + 0.5, -3, 1.6, 17.8, 18.8, 'plaster', 0xfaf6ea, low=True)
        s.box(x0, x1, -5, 0.6, 18.8, 20.6, 'plaster', 0xb0452e, low=True)
    s.block(26, 44, 0, 23.0, 2.0, W)
    s.quad((28, 2.05, 0.9), (42, 2.05, 0.9), (42, 2.05, 9), (28, 2.05, 9), 'glass', 0x2a2f30)
    for q in np.linspace(27.4, 42.6, 6):
        s.column(q, 0.9, 13.0, 0.62, 5.6, 0xfaf6ea)
    s.box(26, 44, 2.0, 6.6, 13.0, 14.6, 'plaster', 0xfaf6ea, low=True)
    s.text(27, 43, 13.15, 14.45, 6.7, 'VÌ NƯỚC QUÊN THÂN - VÌ DÂN PHỤC VỤ', RED, 0xffe23a, 'sans')
    for i in range(4):
        s.window(28.2 + 3.6 * i, 30.8 + 3.6 * i, 15.6, 18.0, 0xfaf6ea, 2, 2, 0.1, 2.04, W)
    s.box(33, 37, 2.0, 2.5, 18.6, 22.6, 'plaster', RED)
    star(s, 35, 20.6, 1.5, 2.56)
    s.box(25.4, 44.6, 1.0, 3.2, 23.0, 24.0, 'plaster', 0xfaf6ea, low=True)
    steps(s, 28, 42, 6.8, 6)
    s.h = 24.0
    return shrunk(s, 2.2)


def nha_khach():
    """A small one between the trees: the guest house, and the Institute of Environment along the lake looks no different from afar."""
    s = Big(40, 607)
    s.dirt = 0.35
    W, G_ = 0xf4efe2, 0x5a8f6a
    s.block(0, 40, 0, 15.2, 0, W)
    storeys(s, 0, 40, 0.5, 4, 3.6, 0.3, W, 3.33, 1.0, trim=G_)
    s.box(-0.6, 40.6, -3, 1.6, 14.9, 15.9, 'plaster', G_, low=True)
    s.box(14, 26, 0.3, 4.6, 3.7, 4.5, 'plaster', G_, low=True)
    s.text(14.4, 25.6, 3.75, 4.45, 4.7, 'VIỆN MÔI TRƯỜNG VÀ TÀI NGUYÊN', G_, 0xffffff, 'sans')
    for q in (14.6, 25.4):
        s.box(q - 0.25, q + 0.25, 3.8, 4.3, 0, 3.7, 'plaster', W)
    s.h = 15.9
    return shrunk(s, 1.7)


landmarks.ALL.update({f.__name__: f for f in (thu_vien, dieu_hanh, tu_nhien, bach_khoa, suc_khoe, an_ninh, nha_khach)})


# --- gates, fields, what stands alone ----------------------------------------------------------------------------------------------------------
def cong(words, small, tone=BLUE, w=17.0):
    """The gate of a campus beside the road: two piers and a slab with the name, a sliding fence, the lodge of the guard, name walls either side."""
    out = [bar(s * w / 2 - 0.7, s * w / 2 + 0.7, -0.6, 0.6, 0, 5.6, 0xf2f1ec, 0.04) for s in (1, -1)] + [bar(s * w / 2 - 0.72, s * w / 2 + 0.72, -0.62, 0.62, 0, 0.9, tone) for s in (1, -1)]
    out += [bar(-w / 2 - 1.3, w / 2 + 1.3, -0.8, 0.8, 5.6, 7.7, tone, 0.04), bar(-w / 2 - 1.6, w / 2 + 1.6, -1.0, 1.0, 7.7, 7.95, 0xf2f1ec)]
    out += letters(words, 0.90, 0xffffff, (0, 0.82, 6.88), width=w * 0.96) + letters(small, 0.42, 0xffe9a0, (0, 0.82, 6.02), width=w * 0.7)
    # Half open.
    out += [bar(-w / 2 + 0.7 + 0.42 * i, -w / 2 + 0.76 + 0.42 * i, -0.05, 0.05, 0.1, 1.8, 0xb9c0c4) for i in range(18)] + [bar(-w / 2 + 0.7, -w / 2 + 8.1, -0.06, 0.06, z, z + 0.08, 0xb9c0c4) for z in (0.15, 1.0, 1.75)]
    x = w / 2 + 2.6
    out += [bar(x - 1.4, x + 1.4, -1.5, 1.2, 0, 2.7, KHAKI), bar(x - 1.8, x + 1.8, -1.9, 1.7, 2.7, 2.95, tone), bar(x - 1.0, x + 1.0, 1.2, 1.23, 1.0, 2.2, GLASS)]
    for s in (1, -1):
        a = s * (w / 2 + (8.6 if s > 0 else 5.4))
        out += [bar(a - 4.2, a + 4.2, -0.25, 0.25, 0, 1.5, 0xe6e1d3), bar(a - 4.3, a + 4.3, -0.35, 0.35, 1.5, 1.68, tone), bar(a - 4.0, a + 4.0, 0.5, 1.3, 0, 0.4, 0x5f8a3c), *[bar(a - 3.7 + 1.05 * i, a - 3.2 + 1.05 * i, 0.6, 1.2, 0.4, 0.62, (0xd8405a, 0xf2c230)[i % 2]) for i in range(8)]]
    return out


def san_bong():
    """A football pitch with its goals, a net behind them and four masts of lamps; somebody always plays."""
    L, W = 27.0, 17.0
    out = [bar(-L - 2, L + 2, -W - 2, W + 2, 0, 0.05, 0x4f8f3a)] + [bar(-L + 2 * L * i / 8, -L + 2 * L * (i + 1) / 8, -W, W, 0.05, 0.07, 0x5ea245) for i in range(0, 8, 2)]
    line = lambda x0, x1, y0, y1: bar(x0, x1, y0, y1, 0.07, 0.09, 0xf4f6f0)
    out += [line(-L, L, s * W - 0.08, s * W + 0.08) for s in (1, -1)] + [line(s * L - 0.08, s * L + 0.08, -W, W) for s in (1, 0, -1)]
    a = np.linspace(0, 2 * np.pi, 21)
    out += [rod_((5 * np.cos(p), 5 * np.sin(p), 0.08), (5 * np.cos(q), 5 * np.sin(q), 0.08), 0.07, 0xf4f6f0, 4) for p, q in zip(a, a[1:])]
    for s in (1, -1):
        out += [rod_((s * L, y, 0), (s * L, y, 2.1), 0.06, 0xffffff, 5) for y in (-2.6, 2.6)] + [rod_((s * L, -2.6, 2.1), (s * L, 2.6, 2.1), 0.06, 0xffffff, 5)]
        out += [rod_((s * L, y, 2.1), (s * (L + 1.4), y, 0), 0.03, 0xd9dcdd, 3) for y in np.linspace(-2.6, 2.6, 7)] + [rod_((s * (L + 1.4 * (1 - z / 2.1)), -2.6, z), (s * (L + 1.4 * (1 - z / 2.1)), 2.6, z), 0.02, 0xd9dcdd, 3) for z in (0.4, 0.9, 1.4)]
        for y in (-W - 1.4, W + 1.4):
            x = s * (L - 7)
            out += [up([(0, 0.16), (11.5, 0.09)], 0xb9c0c4, (x, y, 0), 7), bar(x - 1.1, x + 1.1, y - 0.12, y + 0.12, 11.3, 12.1, 0x8d9498), *[bar(x - 0.95 + 0.7 * i, x - 0.45 + 0.7 * i, y - np.sign(y) * 0.2 - 0.05, y - np.sign(y) * 0.2 + 0.05, 11.4, 12.0, GLOW | 0xfff6dc) for i in range(3)]]
    # Two sides, red and blue, and the ball.
    rng = np.random.default_rng(6)
    for i in range(12):
        x, y, c = rng.uniform(-L + 3, L - 3), rng.uniform(-W + 2, W - 2), (0xd8291f, 0x2257b0)[i % 2]
        lean = rng.uniform(-0.25, 0.25)
        out += [rod_((x - 0.22, y, 0.05), (x, y, 0.85), 0.075, 0xc08d66, 5), rod_((x + 0.30, y, 0.05), (x, y, 0.85), 0.075, 0xc08d66, 5), up([(0.75, 0.17), (1.0, 0.15), (1.42, 0.21), (1.50, 0.07)], c, (x + lean * 0.3, y, 0), 7),
                up([(1.50, 0.07), (1.58, 0.10), (1.72, 0.09), (1.78, 0.0)], 0x2a1d16, (x + lean * 0.5, y, 0), 6), rod_((x - 0.18, y, 1.38), (x - 0.42, y + 0.1, 0.95), 0.05, 0xc08d66, 4), rod_((x + 0.2, y, 1.38), (x + 0.45, y - 0.1, 1.05), 0.05, 0xc08d66, 4)]
    return out + [up([(-0.11, 0.0), (0, 0.11), (0.11, 0.0)], 0xffffff, (2.2, 1.4, 0.18), 7)]


def nha_thi_dau():
    """The sports hall: a curved roof on slanting ribs."""
    n, w, d = 10, 26.0, 17.0
    arc = lambda x: 9.0 + 5.0 * np.sqrt(max(0.0, 1 - (x / (w + 1.5)) ** 2))
    out = [bar(-w, w, -d, d, 0, 8.6, 0xe9ebe8), bar(-w + 1, w - 1, d, d + 0.05, 1.0, 5.6, GLASS), bar(-w, w, d, d + 0.06, 6.2, 7.0, BLUE)]
    xs = np.linspace(-w - 1.5, w + 1.5, 2 * n + 1)
    for a, b in zip(xs, xs[1:]):
        out.append(sheet_([(a, -d - 2, arc(a)), (b, -d - 2, arc(b)), (b, d + 2.5, arc(b)), (a, d + 2.5, arc(a))], 0x3f7fbf if int(round((a + w + 1.5) / (xs[1] - xs[0]))) % 4 else 0xf2f4f4))
        m = (a + b) / 2
        out.append(bar(a, b, d - 0.2, d, 8.6, arc(m) - 0.1, GLASS))
    out += [rod_((x, d + 2.6, 0), (x * 0.96, d + 2.0, arc(x) - 0.2), 0.28, 0xf2f4f4, 6) for x in xs[1:-1:3]]
    return out + plate('NHÀ THI ĐẤU TDTT', 17.0, 1.7, (0, d + 3.0, 7.4), 0xf4f6f5, RED, RED)


def sheet_(p, col):
    from shape import sheet
    return sheet(np.array([[p[0], p[1]], [p[3], p[2]]], float), 0.25, col)


def bat_ngoi():
    """A sheet on the grass by the lake: snacks, cups, sandals beside it."""
    out = [bar(-1.5, 1.5, -1.0, 1.0, 0, 0.02, 0x3a7fb8), *[bar(-1.5 + 0.6 * i, -1.2 + 0.6 * i, -1.0, 1.0, 0.02, 0.025, 0xe9eef0) for i in range(5)]]
    out += [q for i, c in enumerate((0xc79a6a, 0xe0a23a, 0x9cb86a)) for q in V.cup(-0.5 + 0.42 * i, 0.15 * (-1) ** i, 0.02, c)]
    out += [up([(0.02, 0.16), (0.05, 0.19), (0.05, 0.0)], 0xf2f0ea, (0.75, -0.2, 0), 12), *[V.dot((0.75 + 0.07 * np.cos(q), -0.2 + 0.07 * np.sin(q), 0.09), (0.05, 0.05, 0.04), (0xd98a3a, 0xc4452c)[i % 2]) for i, q in enumerate(np.arange(6) * 1.05)]]
    out += [bar(-1.0, -0.62, -0.62, -0.38, 0.02, 0.16, 0xe8b02c), bar(-0.98, -0.64, -0.60, -0.40, 0.16, 0.17, RED)]
    return out + [bar(x, x + 0.10, 1.10, 1.36, 0, 0.05, c) for x, c in ((-1.0, 0x2a2c30), (-0.86, 0x2a2c30), (0.4, 0xc4626a), (0.54, 0xc4626a))]


def ban_do():
    """The map of the village at the crossroads."""
    out = [bar(x - 0.08, x + 0.08, -0.08, 0.08, 0, 3.0, 0x5d6468) for x in (-2.0, 2.0)] + [bar(-2.3, 2.3, -0.1, 0.1, 0.9, 3.4, 0xf4f6f5, 0.02), bar(-2.3, 2.3, 0.1, 0.12, 2.9, 3.4, BLUE), bar(-2.1, 2.1, 0.1, 0.115, 1.0, 2.8, 0xcfe0b4)]
    out += letters('KHU ĐÔ THỊ ĐẠI HỌC QUỐC GIA', 0.28, 0xffffff, (0, 0.125, 3.15), width=4.2)
    out += [bar(-2.0 + a, -2.0 + a + w, 0.115, 0.125, 1.1 + z, 1.1 + z + h, c) for a, z, w, h, c in ((0.3, 0.9, 1.1, 0.45, 0x5fb4b8), (2.2, 0.2, 0.7, 0.35, 0x5fb4b8), (0, 0.72, 4.0, 0.06, 0xffffff), (1.6, 0, 0.07, 1.6, 0xffffff), (0.2, 0.32, 1.4, 0.06, 0xffffff), (3.1, 0.1, 0.07, 1.4, 0xffffff), (2.3, 1.0, 0.4, 0.3, 0xe8a07a), (3.3, 0.3, 0.4, 0.3, 0xe8a07a), (0.5, 0.05, 0.6, 0.2, 0xe8a07a))]
    return out + [up([(-0.02, 0.07), (0.02, 0.0)], RED, sides=8).moved(np.array([[1.0, 0, 0], [0, 0, 1.0], [0, 1.0, 0]]), (0.4, 0.14, 1.7))]


def bien_cam():
    """What every lake there has beside it, for good reason."""
    return [bar(x - 0.04, x + 0.04, -0.04, 0.04, 0, 2.2, 0x9aa0a4) for x in (-0.7, 0.7)] + V.words('HỒ NƯỚC SÂU\nCẤM TẮM', 1.9, 1.05, 0, 0.06, 1.75, 0xf4f6f5, RED, 'block')


# --- shops of a street that lives from students -------------------------------------------------------------------------------------------------
QUAN = [
    ('PHÒNG TRỌ SINH VIÊN', 'Giờ giấc tự do - Có wifi', 0xf4f4f0, 0xc4161c, 0x20242a, 'block'), ('GIẶT ỦI SẤY', '10K / KG - Lấy trong ngày', 0x2f8fd0, 0xffffff, 0xfff25e, 'round'), ('CƠM TẤM', 'Sườn bì chả - Trứng ốp la', 0xc8261c, 0xffe23a, 0xffffff, 'fun'),
    ('BÚN ĐẬU MẮM TÔM', 'Mẹt 35K - Freeship KTX', 0x3f7a3a, 0xfff2c0, 0xffffff, 'brush'), ('GAME - NET', 'Máy lạnh - Mở suốt đêm', 0x17181f, 0x35e0ff, 0xff4fa8, 'cond'), ('MÌ CAY 7 CẤP ĐỘ', 'Lẩu ly - Tokbokki', 0xe03a1a, 0xffffff, 0xffe27a, 'fun'),
    ('CÀ PHÊ VÕNG', 'Học bài - Ngủ trưa', 0x4a2c1c, 0xf4d9a0, 0xffffff, 'script'), ('TIỆM TÓC SINH VIÊN', 'Cắt nam 30K - Uốn - Nhuộm', 0x7a3fa0, 0xffffff, 0xffc0e0, 'round'), ('BÚN BÒ HUẾ', 'Tô 30K', 0xf2c230, 0x9a1410, 0x9a1410, 'tall'),
    ('XE ĐẠP CŨ', 'Mua bán - Sửa chữa', 0x1c5fa8, 0xffffff, 0xffd23a, 'sans'),
] + STUDENTS

STAY = dict(parked=1.6, stools=1.5, umbrella=0.7, cart=0.5, cabinet=0.3, banh_mi=0.4, coconuts=0.2, planter=0.1, ca_vien=0.25, tra_sua=0.25, hu_tieu=0.2, trai_cay=0.2, phong_tro=0.2)
LAWN = dict(planter=0.35, bench=0.8, ghe_da=0.8, xe_dap=0.35, parked=0.4, kem=0.12, ganh=0.12)
SHORE = dict(props={}, lamps='pole', people=0.45, cars=0.05, gap=15)
SCHOOLS = dict(props=LAWN, banners=True, people=0.9, cars=0.3)

PLAN = dict(
    light=dict(sun=sun(236, 27), sunCol=[3.75, 2.95, 2.0], sky=[0.64, 0.75, 0.98], fog=0xe3dccb, fogK=0.0018, exposure=0.84, seen=540),
    dome=dict(zenith=0x3877c8, horizon=0xeadfc6, glow=0xffd79a, cover=0.44, cloud=0xfff2dc, shade=0xa7a8b8, seed=201, bank=dict(colour=0x5d7044, towers=30, seed=29, clear=0.45)),
    **streets(houses=tubes(7, 611, 0.45, floors=(2, 5), shops=QUAN[:10]) + tubes(3, 612, 0.6), student=tubes(9, 613, 0.6, floors=(2, 5), shops=QUAN),
              campus=[lambda: P.school(26, 4, 301), lambda: P.school(21, 3, 302, 0xf2ead6, 0x2f6d9c, False), lambda: P.workshop_block(22, 303)]),
    faces=[P.flats, lambda: P.flats(243, 0xf0ead8, 0xd9803a)], towers=0,
    trees=[('phuong', 0.4), ('dau', 0.35), ('me', 0.25)], woods=[('dau', 0.4), ('xa-cu', 0.35), ('phuong', 0.25)], shore=[('phuong', 0.7), ('xa-cu', 0.3)],
    climbs=True,
    kinds={**{k: dict(slope=0) for k in ('park', 'campus', 'forest', 'avenue', 'yard')},
           'quarry': dict(block=3.4, green=0.55),
           'san': dict(edge='hedge', thicket=9, deep=(48, 80, 10), land=[(90, 3.9)], busy=1.0),      # a lawn with room for what stands on it
           'ho': dict(edge='balustrade', wet=1, land=[(120, 3.0)], tone=0x3f7f78, busy=1.0),      # a lake with a promenade
           'ngam': dict(edge='balustrade', rocks=8, wet=1, land=[(150, 3.0)], shore=5, cliff=6.5, block=3.4, green=0.55, tone=0x1f8f8a, busy=1.0)},      # where one stops for a look at the quarry lake
    gap=12, paving='terrazzo', water='strips', pave=7.0, tint=0x98938a, lamps='lamp_modern', props=CALM, people=0.9, cars=0.3, flags=0.2, fence='guard',
    left=[(0, 0.027, 'campus'), (0.027, 0.050, 'san'), (0.050, 0.069, 'campus'), (0.069, 0.082, 'ho'), (0.082, 0.107, 'campus'), (0.107, 0.140, 'campus'), (0.140, 0.182, 'forest'), (0.182, 0.194, 'park'), (0.194, 0.236, 'quarry'),
          (0.236, 0.262, 'park'), (0.262, 0.296, 'houses'), (0.296, 0.330, 'campus'), (0.330, 0.420, 'quarry'), (0.420, 0.436, 'forest'), (0.436, 0.482, 'park'), (0.482, 0.594, 'houses'), (0.594, 0.640, 'san'), (0.640, 0.690, 'campus'),
          (0.690, 0.716, 'forest'), (0.716, 0.752, 'ho'), (0.752, 0.800, 'forest'), (0.800, 0.818, 'san'), (0.818, 0.862, 'campus'), (0.862, 0.902, 'park'), (0.902, 0.946, 'houses'), (0.946, 0.975, 'san'), (0.975, 1, 'campus')],
    right=[(0, 0.027, 'san'), (0.027, 0.049, 'campus'), (0.049, 0.078, 'san'), (0.078, 0.108, 'park'), (0.108, 0.141, 'san'), (0.141, 0.178, 'campus'), (0.178, 0.190, 'park'), (0.190, 0.232, 'campus'), (0.232, 0.262, 'ngam'), (0.262, 0.298, 'forest'),
           (0.298, 0.334, 'quarry'), (0.334, 0.362, 'ngam'), (0.362, 0.424, 'quarry'), (0.424, 0.446, 'park'), (0.446, 0.560, 'houses'), (0.560, 0.592, 'houses'), (0.592, 0.612, 'san'), (0.612, 0.628, 'ngam'), (0.628, 0.655, 'quarry'), (0.655, 0.752, 'forest'),
           (0.752, 0.798, 'park'), (0.798, 0.888, 'campus'), (0.888, 0.945, 'houses'), (0.945, 1, 'san')],
    parts=[(0, 0.050, dict(name='Quảng trường Sáng Tạo', **SCHOOLS)), (0.050, 0.080, dict(name='Isaac Newton', **SCHOOLS)), (0.080, 0.108, dict(name='Võ Trường Toản', **SCHOOLS)), (0.108, 0.178, dict(name='Isaac Newton', **SCHOOLS)),
           (0.178, 0.25, dict(name='Marie Curie', **{**SHORE, 'people': 0.7})), (0.25, 0.296, dict(name='William Shakespeare', props=LAWN, people=0.9)), (0.296, 0.434, dict(name='Nguyễn Du', **SHORE)), (0.334, 0.362, dict(people=1.3, props=LAWN)),
           (0.434, 0.482, dict(name='Mạc Đĩnh Chi', props=STAY, people=1.3, cars=0.35, houses='student')), (0.482, 0.560, dict(name='Phùng Khắc Khoan', props=STAY, people=1.3, cars=0.25, houses='student', gap=17)),
           (0.560, 0.594, dict(name='Tôn Thất Tùng', props=BUSY, people=0.9)), (0.594, 0.712, dict(name='Hải Thượng Lãn Ông', props=LAWN, people=0.8)), (0.690, 0.798, dict(name='Lê Quý Đôn', people=0.5, cars=0.1, props=LAWN)),
           (0.798, 0.864, dict(name='Thánh Gióng', **SCHOOLS)), (0.864, 0.946, dict(name='Tạ Quang Bửu', props=STAY, people=1.3, cars=0.3, houses='student', gap=15)), (0.946, 1, dict(name='Quảng trường Sáng Tạo', **{**SCHOOLS, 'people': 1.2}))],
    marks=[('an_ninh', 'left', 0.013, 24), ('nhan_van', 'left', 0.0595, 13), ('thu_vien', 'left', 0.0875, 20), ('dieu_hanh', 'left', 0.1035, 24), ('tu_nhien', 'right', 0.160, 14), ('nha_khach', 'left', 0.312, 14),
           ('dorm', 'left', 0.4415, 14), ('dorm', 'left', 0.4555, 14), ('dorm', 'left', 0.4695, 14), ('suc_khoe', 'left', 0.660, 14), ('bach_khoa', 'right', 0.826, 15), ('bach_khoa', 'right', 0.853, 15), ('ktx_a', 'left', 0.8735, 12), ('ktx_a', 'left', 0.889, 12)],
    free=[('nha_van_hoa', 'right', 0.012, 31, 0, 25), ('cong an ninh', 'left', 0.0005, 3, 0, 15), ('nha thi dau', 'right', 0.064, 30, 0, 28), ('san bong', 'right', 0.1235, 24, 0, 30), ('cong nong lam', 'left', 0.128, 3, 0, 15), ('cong khu b', 'left', 0.4845, 3, 0, 13),
          ('cong khu a', 'left', 0.8995, 3, 0, 13), ('ban do', 'right', 0.0345, 1.5, 0, 3), ('ban do', 'left', 0.180, 1.5, 0, 3), ('cong bach khoa', 'right', 0.8395, 3, 0, 14), ('cam tam', 'right', 0.2395, -1.2, 0, 0), ('cam tam', 'right', 0.3395, -1.2, 0, 0),
          ('cam tam', 'right', 0.6165, -1.2, 0, 0), ('san bong', 'left', 0.619, 24, 0, 30), ('cong the thao', 'right', 0.1005, 3, 0, 14)],
    gantries=[('cong lang', 0.0195), ('bien ho da', 0.285), ('bien khu b', 0.424), ('bien bach khoa', 0.7905), ('bien khu a', 0.936)],
    stands=[      # who sells where, one beside the other; None is a gap
        (0.957, 1, 5.0, ['leu ao', 'leu op', 'leu an', 'leu giay', 'leu ao 2']), (0.9835, 1, 5.0, ['leu op', 'leu ao 2', 'leu an', 'leu ao']), (0.0035, 1, 5.0, ['leu an', 'leu ao']), (0.0055, 1, 4.4, ['tra_sua', 'ca_vien', 'banh_trang', 'nuoc_mia']),
        (0.985, -1, 4.4, ['hoa', 'com_hop', 'kem', 'xe_dap']), (0.030, -1, 4.4, ['banh_trang', 'trai_cay', 'ghe_da']), (0.0545, -1, 4.4, ['hoa', 'sach_cu', 'tra_sua', 'ganh']), (0.0705, -1, 4.4, ['kem', 'bat_ngoi', 'ghe_da']), (0.080, -1, 4.4, ['sach_cu', 'xe_dap', 'nuoc_mia']),
        (0.093, -1, 4.4, ['ghe_da', 'xe_dap', 'hoa']), (0.112, 1, 4.4, ['nuoc_mia', 'trai_cay', 'kem']), (0.151, 1, 4.4, ['com_hop', 'tra_sua', 'xe_dap', 'ca_vien']), (0.236, 1, 4.6, ['bat_ngoi', 'ganh', 'bat_ngoi', 'xien_nuong']), (0.266, -1, 4.4, ['trai_cay', 'hu_tieu']),
        (0.336, 1, 4.6, ['kem', 'bat_ngoi', 'banh_trang', 'bat_ngoi', None, 'xien_nuong', 'ganh', 'bat_ngoi']), (0.430, 1, 4.4, ['nuoc_mia', 'phong_tro', 'trai_cay']), (0.437, -1, 4.4, ['tra_sua', 'xien_nuong', 'xe_dap', 'com_hop']), (0.450, -1, 4.4, ['ca_vien', 'banh_trang', 'hu_tieu', 'ganh', 'sach_cu']),
        (0.466, -1, 4.4, ['xe_buyt', 'trai_cay', 'com_hop']), (0.506, -1, 4.4, ['hu_tieu', 'phong_tro', 'ca_vien']), (0.512, 1, 4.4, ['xien_nuong', 'tra_sua', 'phong_tro']), (0.528, -1, 4.4, ['banh_trang', 'nuoc_mia', 'com_hop']), (0.535, 1, 4.4, ['trai_cay', 'hu_tieu', 'ganh']),
        (0.4605, 1, 4.4, ['banh_trang', 'nuoc_mia', 'ca_vien']), (0.4755, -1, 4.4, ['hu_tieu', 'kem', 'banh_trang']), (0.4965, 1, 4.4, ['com_hop', 'sach_cu']), (0.5215, 1, 4.4, ['ca_vien', 'hoa', 'kem']), (0.5480, -1, 4.4, ['tra_sua', 'xien_nuong', 'ganh']),
        (0.570, -1, 4.4, ['com_hop', 'phong_tro']), (0.5765, 1, 4.4, ['nuoc_mia', 'trai_cay']), (0.6035, -1, 4.4, ['bat_ngoi', 'ganh', 'bat_ngoi']), (0.6235, 1, 4.6, ['bat_ngoi', 'nuoc_mia']), (0.7425, -1, 4.6, ['bat_ngoi', 'kem', 'ca_vien']), (0.6135, 1, 4.6, ['bat_ngoi', 'kem', 'bat_ngoi']), (0.650, -1, 4.4, ['com_hop', 'hoa', 'xe_dap']), (0.7265, -1, 4.6, ['ganh', 'bat_ngoi', 'trai_cay']), (0.815, 1, 4.4, ['xe_dap', 'nuoc_mia', 'sach_cu', 'com_hop']),
        (0.848, 1, 4.4, ['tra_sua', 'ca_vien', 'xe_dap', 'phong_tro']), (0.866, -1, 4.4, ['xe_buyt', 'banh_trang', 'com_hop', 'tra_sua', 'xe_dap', 'ca_vien', 'sach_cu', 'xien_nuong', 'nuoc_mia', 'trai_cay']),
        (0.905, 1, 4.4, ['hu_tieu', 'banh_trang', 'xien_nuong', 'tra_sua', 'phong_tro', 'com_hop']), (0.9075, -1, 4.4, ['ca_vien', 'nuoc_mia', 'ganh', 'hu_tieu', 'trai_cay', 'xien_nuong']), (0.926, 1, 4.4, ['com_hop', 'kem', 'ca_vien']), (0.950, -1, 4.4, ['ghe_da', 'tra_sua', 'xe_dap'])],
    room={**V.ROOM, 'bat_ngoi': (1.6, 1.1)},
    sells={'banh_trang': ('sitting lady', 'cook'), 'xien_nuong': ('cook',), 'ganh': ('vendor',), 'tra_sua': ('student girl', 'denim skirt', 'cook'), 'hoa': ('vendor', 'books'), 'sach_cu': ('sitting', 'student'), 'bat_ngoi': ('guitar', 'sitting', 'sitting lady'),
           'leu ao': ('denim skirt', 'student girl'), 'leu ao 2': ('denim skirt', 'phone'), 'leu op': ('student', 'phone'), 'leu giay': ('student', 'cook'), 'leu an': ('cook', 'vendor'), **dict.fromkeys(('ghe_da', 'xe_dap', 'phong_tro', 'xe_buyt'), ())},
    crowd={'student': 3.4, 'student girl': 3.4, 'books': 2.2, 'volunteer': 0.8, 'graduate': 0.7, 'guard': 0.12, 'guitar': 0.12, 'cook': 0.1, 'phone': 1.2, 'denim skirt': 1.4, 'ao dai': 0.5, 'office man': 0.25, 'office woman': 0.25, 'uncle': 0.2, 'vendor': 0.2, 'fan': 0.25,
           'flag girl': 0.3, 'rider': 0.6, 'sun jacket': 0.5, 'boy': 0.1, 'girl': 0.1, 'tourist': 0.1, 'sign': 0.3, 'grandfather': 0.12, 'marshal': 0.1, 'dress': 0.5},
    skyline=[(0.0, 0.05, 1, 4, (44, 70), (90, 150), 0), (0.14, 0.24, 1, 4, (40, 58), (90, 150), 1), (0.44, 0.48, -1, 4, (40, 54), (70, 120), 1), (0.49, 0.59, 1, 5, (40, 62), (60, 120), 0), (0.80, 0.90, 1, 4, (40, 56), (90, 150), 1), (0.87, 0.94, -1, 4, (38, 52), (70, 120), 1)],
    own={**V.ALL, 'bat_ngoi': bat_ngoi, 'nha_van_hoa': P.nha_van_hoa, 'nha thi dau': nha_thi_dau, 'san bong': san_bong, 'ban do': ban_do, 'cam tam': bien_cam,
         'cong an ninh': lambda: cong('ĐẠI HỌC AN NINH NHÂN DÂN', 'KỶ LUẬT LÀ SỨC MẠNH', LEAF, 18.0), 'cong nong lam': lambda: cong('ĐẠI HỌC NÔNG LÂM', 'THÀNH PHỐ HỒ CHÍ MINH', 0x2a7a3e), 'cong the thao': lambda: cong('ĐẠI HỌC THỂ DỤC THỂ THAO', 'THÀNH PHỐ HỒ CHÍ MINH', RED),
         'cong khu b': lambda: cong('KÝ TÚC XÁ KHU B', 'TRUNG TÂM QUẢN LÝ KÝ TÚC XÁ', 0xd9702a, 15.0), 'cong khu a': lambda: cong('KÝ TÚC XÁ KHU A', 'TRUNG TÂM QUẢN LÝ KÝ TÚC XÁ', LEAF, 15.0), 'cong bach khoa': lambda: cong('ĐẠI HỌC BÁCH KHOA', 'CƠ SỞ DĨ AN', BLUE, 16.0),
         'cong lang': lambda: P.gate_over_road(['LÀNG ĐẠI HỌC', 'THỦ ĐỨC - DĨ AN'], 25.0), 'bien ho da': sign('HỒ ĐÁ\nKTX KHU B', 20.0, 'NGUYỄN DU'), 'bien khu b': sign('KTX KHU B\nMẠC ĐĨNH CHI', 19.0, 'KHU TRỌ\nSINH VIÊN'),
         'bien bach khoa': sign('BÁCH KHOA\nKTX KHU A', 20.0, 'THÁNH GIÓNG'), 'bien khu a': sign('QUẢNG TRƯỜNG\nSÁNG TẠO', 22.0, 'NHÀ VĂN HÓA\nSINH VIÊN')})
