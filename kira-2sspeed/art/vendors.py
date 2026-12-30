"""Those who sell on the pavement of the university village, and what else stands about there: food carts, a yoke with two baskets, old books on a
mat, the tents of the night market, stone benches, bicycles. Plain coloured meshes like those in roadside.py; a thing looks along +y, at the road,
and whoever sells stands behind it. The words are what is sold, never the name of a shop."""
from roadside import *
from roadside import blob_, _pole
from shape import *

BAMBOO, WOOD, TIN, COAL, PAPER, INK = 0xb88a4a, 0x7a5838, 0xc3c9ca, 0x2a2523, 0xf3efe4, 0x20242a
BULB, EMBER = GLOW | 0xfff0c4, GLOW | 0xff7a2a


def dot(p, r, mat):
    """A small round thing of ten faces: there are dozens of them on a tray."""
    return up([(-r[2], 0), (0, 1.0), (r[2], 0)], mat, (0, 0, 0), 5).moved(np.diag([r[0], r[1], 1.0]), p)


def parasol(x, y, r=1.25, z=2.35, one=TINT, two=0xf4efe2, sides=8):
    """A big umbrella on its pole, every other panel white."""
    a = np.linspace(0, 2 * np.pi, sides + 1)
    out = [up([(0, 0.022), (z + 0.38, 0.022)], STEEL, (x, y, 0), 5), up([(0, 0.24), (0.09, 0.22), (0.10, 0.02)], 0x6d6a64, (x, y, 0), 8)]
    for i in range(sides):
        rim = [(x + r * np.cos(q), y + r * np.sin(q), z) for q in (a[i], a[i + 1])]
        out.append(sheet(np.array([[(x, y, z + 0.42)] * 2, rim])[:, ::-1], 0.01, one if i % 2 else two))
        out.append(sheet(np.array([rim, [(p[0], p[1], z - 0.13) for p in rim]])[:, ::-1], 0.008, one if i % 2 else two))
    return out


def wheels(x, r=0.24, y=0.0, wide=0.03):
    return [lathe([(-wide, r * 0.76), (-wide, r), (wide, r), (wide, r * 0.76)], RUBBER, 0, 12, 'x', (s * x, y, r)) for s in (1, -1)]


def body(w, deep, z0, z1, mat, skirt=None):
    """The box of a cart on four thin legs."""
    out = [bar(-w, w, -deep, deep, z0, z1, mat, 0.012), *[bar(x - 0.02, x + 0.02, y - 0.02, y + 0.02, 0.04, z0, STEEL) for x in (-w + 0.06, w - 0.06) for y in (-deep + 0.06, deep - 0.06)]]
    return out + ([bar(-w + 0.03, w - 0.03, deep, deep + 0.012, z0 + 0.03, z1 - 0.03, skirt)] if skirt is not None else [])


def words(text, w, h, x, y, z, ground, ink, face='sans'):
    """A painted board with one or more lines of text."""
    out = [bar(x - w / 2, x + w / 2, y - 0.012, y, z - h / 2, z + h / 2, ground)]
    rows = text.split('\n')
    for i, t in enumerate(rows):
        out += letters(t, h / len(rows) * 0.52, ink, (x, y + 0.006, z + h / 2 - h / len(rows) * (i + 0.5)), face, w - 0.10)
    return out


def bottle(x, y, z, col, h=0.22, cap=0xf0f0ea):
    return [up([(0, 0.032), (h * 0.68, 0.034), (h * 0.86, 0.012), (h, 0.010)], col, (x, y, z), 6), up([(0, 0.014), (0.03, 0.013), (0.03, 0.0)], cap, (x, y, z + h), 5)]


def cup(x, y, z, drink, lid=0xf4f4f0, h=0.15):
    """Clear plastic is what is in it."""
    return [up([(0, 0.030), (h, 0.044), (h, 0.0)], drink, (x, y, z), 7), up([(0, 0.047), (0.012, 0.047), (0.03, 0.024), (0.03, 0.0)], lid, (x, y, z + h), 7)]


def lamp_(x, y, z):
    return [up([(-0.055, 0.0), (-0.04, 0.04), (0.0, 0.045), (0.05, 0.02)], BULB, (x, y, z), 6), rod_((x, y, z + 0.05), (x, y, z + 0.32), 0.006, DARK, 3)]


def stool_(x, y, col=TINT, h=0.27):
    return [bar(x - 0.14, x + 0.14, y - 0.14, y + 0.14, h - 0.03, h, col), bar(x - 0.115, x + 0.115, y - 0.115, y + 0.115, 0, h - 0.03, col)]


# --- food ---------------------------------------------------------------------------------------------------------------------------------------

def ca_vien():
    """Fried fish balls: a tin cart, a pan of hot oil, skewers in rows, sauces."""
    out = body(0.80, 0.38, 0.42, 0.92, TIN) + wheels(0.84)
    out += words('CÁ VIÊN CHIÊN', 1.52, 0.42, 0, 0.395, 0.67, 0xd8291f, 0xffe23a, 'fun')
    out += [up([(0.92, 0.20), (1.02, 0.25), (1.02, 0.225), (0.98, 0.20), (0.98, 0.0)], DARK, (-0.45, -0.04, 0), 14), up([(1.0, 0.21), (1.0, 0.0)], 0xb9791f, (-0.45, -0.04, 0), 14)]
    rng = np.random.default_rng(5)
    out += [blob_((-0.45 + 0.13 * np.cos(q), -0.04 + 0.13 * np.sin(q), 1.015), (0.036, 0.036, 0.03), 0xd99a3c) for q in np.arange(6) * 1.05]
    out += [bar(-0.12, 0.76, -0.30, 0.32, 0.92, 0.95, 0xe8ebec)]
    for i in range(9):
        x = -0.05 + 0.095 * i
        col = [0xd98a3a, 0xe8b060, 0xc4452c, 0xf0dcb0, 0x9a5a2a][int(rng.integers(5))]
        out.append(rod_((x, -0.24, 0.975), (x, 0.28, 0.975), 0.006, 0xd9c08a, 3))
        out += [dot((x, y, 0.985), (0.034, 0.036, 0.034), col) for y in (0.02, 0.10, 0.18)]
    # A pane keeps the dust off, a shelf of sauces stands on it.
    out += [bar(-0.14, 0.78, 0.35, 0.36, 0.95, 1.22, 0xb4c8cc), *[q for i, c in enumerate((0xb3201c, 0xe09a28, 0x5a2a16, 0xb3201c)) for q in bottle(-0.70 + 0.10 * i, 0.30, 0.92, c)]]
    out += [up([(0, 0.14), (0.40, 0.14), (0.46, 0.06), (0.50, 0.0)], 0x2f6fa8, (-0.35, -0.10, 0.02), 9)]
    return out + parasol(0.10, -0.42) + lamp_(0.35, 0.1, 1.85)


def banh_trang():
    """Grilled rice paper: a clay stove full of embers, the paper on it, eggs, spring onions, low stools for whoever waits."""
    out = [bar(-0.55, 0.55, -0.28, 0.28, 0.30, 0.34, 0xb03024), *[bar(x - 0.02, x + 0.02, y - 0.02, y + 0.02, 0, 0.30, 0xb03024) for x in (-0.5, 0.5) for y in (-0.23, 0.23)]]
    for x in (-0.95, 0.95):
        out += [up([(0, 0.17), (0.22, 0.23), (0.27, 0.23), (0.27, 0.18), (0.23, 0.17), (0.23, 0.0)], 0xa9663c, (x, 0.05, 0), 12), up([(0.245, 0.165), (0.245, 0.0)], EMBER, (x, 0.05, 0), 12)]
        out += [rod_((x - 0.24, 0.05 + o, 0.30), (x + 0.24, 0.05 + o, 0.30), 0.006, STEEL, 3) for o in (-0.12, -0.04, 0.04, 0.12)]
        out += [up([(0.306, 0.19), (0.316, 0.19), (0.318, 0.0)], 0xe9c77c, (x, 0.05, 0), 14), up([(0.318, 0.15), (0.326, 0.10), (0.326, 0.0)], 0xf2a63a, (x, 0.05, 0), 9)]
        out += [dot((x + a, 0.05 + b, 0.330), (0.016, 0.016, 0.008), c) for a, b, c in ((-0.07, 0.03, 0x4f8a32), (0.05, 0.07, 0xc23a26), (0.02, -0.07, 0x4f8a32), (0.09, -0.02, 0xc23a26))]
    out += [up([(0.34, 0.17), (0.44, 0.17), (0.44, 0.0)], 0xf0e2bd, (-0.32, 0.02, 0), 14), bar(-0.08, 0.20, -0.16, 0.16, 0.34, 0.38, 0x8a8f94), *[dot((-0.03 + 0.09 * i, -0.09 + 0.09 * j, 0.40), (0.035, 0.035, 0.042), 0xe8c9a4) for i in range(3) for j in range(3)]]
    out += [up([(0.34, 0.07), (0.42, 0.10), (0.42, 0.0)], 0x5f9a3a, (0.34, 0.10, 0), 8), up([(0.34, 0.07), (0.42, 0.10), (0.42, 0.0)], 0xd4632c, (0.38, -0.14, 0), 8)]
    out += stool_(-1.35, 0.75) + stool_(0.2, 0.85) + stool_(1.45, 0.65)
    out += [bar(-0.03, 0.03, -0.62, -0.58, 0, 1.55, WOOD)] + words('BÁNH TRÁNG\nNƯỚNG', 1.10, 0.62, 0, -0.55, 1.50, 0xffd21f, 0xb3201c, 'fun')
    return out + parasol(0.75, -0.62, 1.15, 2.15) + lamp_(0.1, -0.3, 1.9)


def tra_sua():
    """Milk tea and kumquat tea: a pastel counter under a striped awning, cups in rows, jars, the machine that seals them."""
    pink, cream = 0xf2b3c2, 0xfaf3e6
    out = body(0.95, 0.40, 0.18, 1.02, cream) + wheels(0.99, 0.20)
    out += [bar(-0.93, 0.93, 0.40, 0.412, 0.22, 0.98, pink), bar(-0.98, 0.98, -0.44, 0.46, 1.02, 1.06, 0xffffff, 0.01)] + letters('TRÀ SỮA', 0.27, 0xffffff, (0, 0.42, 0.74), 'fun', 1.6) + letters('TRÀ TẮC · 15K', 0.13, 0x8a2f4a, (0, 0.42, 0.40), 'sans', 1.6)
    drinks = (0xc79a6a, 0xe0a23a, 0x9cb86a, 0xb0785a, 0xd9808a, 0xe0a23a, 0x8a5a3c, 0xc79a6a)
    out += [q for j in range(2) for i in range(8) for q in cup(-0.82 + 0.115 * i, 0.32 - 0.12 * j, 1.06, drinks[(i + 3 * j) % 8])]
    for x, c in ((0.28, 0xd98a2a), (0.50, 0x7a4a2c), (0.72, 0x9cb86a)):
        out += [up([(1.06, 0.085), (1.34, 0.085), (1.36, 0.095), (1.41, 0.095), (1.41, 0.0)], c, (x, -0.12, 0), 10), bar(x - 0.015, x + 0.015, -0.03, 0.02, 1.08, 1.12, STEEL)]
    out += [bar(-0.62, -0.32, -0.36, -0.08, 1.06, 1.42, 0xdfe3e4, 0.02), bar(-0.58, -0.36, -0.08, -0.06, 1.12, 1.24, DARK)]
    out += [bar(s * 0.93 - 0.015, s * 0.93 + 0.015, y - 0.015, y + 0.015, 1.06, 2.05, 0xf4f4f0) for s in (1, -1) for y in (-0.38, 0.42)]
    for i in range(10):      # the awning: stripes, their ends hanging down
        x0, x1 = -1.05 + 0.21 * i, -0.84 + 0.21 * i
        c = pink if i % 2 else 0xffffff
        out += [sheet(np.array([[(x0, -0.50, 2.25), (x1, -0.50, 2.25)], [(x0, 0.72, 1.98), (x1, 0.72, 1.98)]]), 0.012, c), sheet(np.array([[(x0, 0.72, 1.98), (x1, 0.72, 1.98)], [(x0, 0.74, 1.82), (x1, 0.74, 1.82)]]), 0.010, c)]
    return out + lamp_(-0.45, 0.30, 1.72) + lamp_(0.45, 0.30, 1.72)


def nuoc_mia():
    """Sugar cane juice: the press with its rollers and wheel, a sheaf of cane, a bucket of ice."""
    out = body(0.62, 0.36, 0.40, 0.86, 0xdfe3e4) + wheels(0.66)
    out += words('NƯỚC MÍA', 1.16, 0.36, 0, 0.375, 0.64, 0x2f8a3c, 0xfff25e, 'block')
    out += [bar(-0.34, 0.18, -0.22, 0.16, 0.86, 1.30, 0xb9c0c2, 0.015), bar(-0.28, 0.12, 0.16, 0.172, 1.02, 1.24, 0x4a5256)]
    out += [lathe([(-0.18, 0.045), (0.18, 0.045)], 0xe4e8ea, 0, 9, 'x', (-0.08, 0.20, z)) for z in (1.09, 1.18)]
    out += [lathe([(-0.02, 0.19), (-0.02, 0.23), (0.02, 0.23), (0.02, 0.19)], 0xc4241f, 0, 14, 'x', (0.27, -0.03, 1.12)), *[rod_((0.27, -0.03 - 0.2 * np.cos(q), 1.12 - 0.2 * np.sin(q)), (0.27, -0.03 + 0.2 * np.cos(q), 1.12 + 0.2 * np.sin(q)), 0.012, 0xc4241f, 4) for q in (0.3, 1.35, 2.4)]]
    out += [rod_((0.44 + 0.035 * (i % 4), -0.42 + 0.05 * (i // 4), 0.03), (0.52 + 0.06 * (i % 4), -0.50 + 0.05 * (i // 4), 1.95 + 0.07 * ((i * 3) % 5)), 0.022, [0x8f9a3a, 0x7a4a5c, 0xa3a04a][i % 3], 5) for i in range(11)]
    out += [q for i in range(4) for q in cup(-0.52 + 0.10 * (i % 2), 0.26 - 0.12 * (i // 2), 0.86, 0xc9c65a)]
    out += [up([(0, 0.15), (0.30, 0.19), (0.30, 0.0)], 0x2f6fc0, (-0.95, 0.12, 0), 10), *[blob_((-0.95 + a, 0.12 + b, 0.30), (0.05, 0.05, 0.04), 0xeef4f6) for a, b in ((0, 0), (0.09, 0.03), (-0.07, 0.07), (0.02, -0.10))]]
    return out + parasol(-0.15, -0.50, 1.2, 2.25)


def xien_nuong():
    """Skewers over charcoal: a long iron trough of embers, the meat across it, a fan to keep it going."""
    out = [bar(-0.85, 0.35, -0.16, 0.16, 0.66, 0.70, COAL), bar(-0.85, 0.35, 0.14, 0.17, 0.66, 0.84, 0x3a3634), bar(-0.85, 0.35, -0.17, -0.14, 0.66, 0.84, 0x3a3634), bar(-0.82, 0.32, -0.14, 0.14, 0.70, 0.76, EMBER)]
    rng = np.random.default_rng(9)
    out += [dot((x, y, 0.765), (0.045, 0.04, 0.025), COAL) for x, y in zip(rng.uniform(-0.8, 0.3, 16), rng.uniform(-0.11, 0.11, 16))]
    for i in range(12):
        x = -0.79 + 0.096 * i
        col = [0x8f4a24, 0xa85a2a, 0xc07a34, 0x7a3a20][int(rng.integers(4))]
        out += [rod_((x, -0.22, 0.86), (x, 0.32, 0.86), 0.006, 0xd9c08a, 3), blob_((x, 0.02, 0.868), (0.032, 0.13, 0.024), col)]
    out += [bar(x - 0.02, x + 0.02, y - 0.02, y + 0.02, 0, 0.66, DARK) for x in (-0.80, 0.30) for y in (-0.13, 0.13)]
    out += [bar(0.45, 1.05, -0.30, 0.30, 0.70, 0.74, WOOD), *[bar(x - 0.02, x + 0.02, y - 0.02, y + 0.02, 0, 0.70, WOOD) for x in (0.50, 1.0) for y in (-0.25, 0.25)], bar(0.49, 1.01, -0.24, 0.10, 0.74, 0.77, 0xe6e8e6)]
    out += [blob_((0.55 + 0.085 * i, -0.07, 0.80), (0.030, 0.14, 0.026), [0xc9564a, 0xd98a7a, 0x7fa648][i % 3]) for i in range(6)] + [q for i, c in enumerate((0xb3201c, 0x5a2a16)) for q in bottle(0.60 + 0.12 * i, 0.22, 0.74, c)]
    out += [bar(-1.03, -0.97, -0.33, -0.27, 0, 1.95, WOOD)] + words('XIÊN\nNƯỚNG\n10K', 0.62, 0.80, -1.0, -0.26, 1.62, 0x20242a, 0xffb52e, 'fun')
    return out + parasol(0.45, -0.45, 1.3, 2.25) + lamp_(-0.25, 0.0, 1.75)


def hu_tieu():
    """Noodles at night: a glass case with red letters, the big pot, a lamp, bowls."""
    out = body(0.85, 0.36, 0.44, 0.92, 0x9a6a3c, 0x7f5230) + wheels(0.89, 0.27)
    out += [bar(-0.83, 0.12, -0.32, 0.32, 0.92, 1.46, 0xa7bcbf), bar(-0.86, 0.15, -0.35, 0.35, 1.46, 1.50, TIN), *[bar(-0.80 + 0.31 * i, -0.78 + 0.31 * i, 0.32, 0.335, 0.92, 1.46, TIN) for i in range(4)]]
    out += letters('HỦ TIẾU GÕ', 0.17, 0xc4161c, (-0.355, 0.330, 1.30), 'block', 0.88) + letters('HOÀNH THÁNH', 0.09, 0xc4161c, (-0.355, 0.330, 1.06), 'sans', 0.80)
    out += [blob_((-0.66 + 0.16 * i, 0.10, 0.99), (0.07, 0.08, 0.05), c) for i, c in enumerate((0xf0e2b8, 0xf0e2b8, 0xb5583a, 0x6f9a3c, 0xe8b9a0))]
    out += [up([(0.92, 0.22), (1.32, 0.22), (1.35, 0.24), (1.35, 0.20), (1.31, 0.0)], 0xd3d8da, (0.48, -0.02, 0), 14), up([(1.33, 0.20), (1.33, 0.0)], 0xc9a566, (0.48, -0.02, 0), 14), rod_((0.55, 0.05, 1.33), (0.75, 0.15, 1.62), 0.010, STEEL, 4)]
    out += [up([(0, 0.05), (0.07, 0.095), (0.07, 0.0)], 0xf3f1ea, (0.20 + 0.0 * i, 0.22, 0.92 + 0.045 * i), 9) for i in range(5)]
    out += [bar(s * 0.83 - 0.015, s * 0.83 + 0.015, -0.34, -0.31, 0.92, 2.08, TIN) for s in (1, -1)] + [bar(-0.98, 0.98, -0.52, 0.56, 2.06, 2.10, 0x2f6fa8)]
    return out + words('HỦ TIẾU · MÌ', 1.7, 0.24, 0, 0.58, 1.96, 0xc4161c, 0xffffff) + lamp_(0.05, 0.25, 1.72) + lamp_(0.6, 0.25, 1.78)


def bike(col=0x2f6a4a, rider=False):
    """A bicycle, 1.7 m, along +x."""
    out = []
    for x in (-0.52, 0.52):
        out += [lathe([(-0.016, 0.295), (-0.016, 0.33), (0.016, 0.33), (0.016, 0.295)], RUBBER, 0, 14, 'y', (x, 0, 0.33)), *[rod_((x - 0.3 * np.cos(q), 0, 0.33 - 0.3 * np.sin(q)), (x + 0.3 * np.cos(q), 0, 0.33 + 0.3 * np.sin(q)), 0.005, 0xc9cdce, 3) for q in (0.2, 1.25, 2.3)]]
    a, b, c, d, e = (-0.52, 0, 0.33), (-0.10, 0, 0.30), (-0.22, 0, 0.82), (0.38, 0, 0.80), (0.52, 0, 0.33)
    out += [rod_(p, q, 0.017, col, 5) for p, q in ((a, b), (a, c), (b, c), (b, d), (c, d), (d, e))]
    out += [rod_(c, (-0.25, 0, 0.94), 0.014, STEEL, 5), blob_((-0.27, 0, 0.97), (0.13, 0.07, 0.035), INK), rod_(d, (0.36, 0, 0.99), 0.014, STEEL, 5), rod_((0.32, -0.27, 1.02), (0.32, 0.27, 1.02), 0.014, INK, 5)]
    return out


def trai_cay():
    """Fruit off a bicycle: a wide tray across its back, mangoes, guavas and a cut melon."""
    out = bike(0x38507a)
    out += [bar(-0.85, 0.05, -0.55, 0.55, 0.80, 0.84, WOOD), *[bar(x - 0.01, x + 0.01, -0.55, 0.55, 0.84, 0.94, BAMBOO) for x in (-0.84, 0.04)], *[bar(-0.85, 0.05, y - 0.01, y + 0.01, 0.84, 0.94, BAMBOO) for y in (-0.54, 0.54)]]
    rng = np.random.default_rng(2)
    for i in range(7):
        for j in range(8):
            y = -0.46 + 0.13 * j
            col = 0x7fa648 if j < 3 else 0xe8b02c if j < 6 else 0xc23a2c
            out.append(dot((-0.76 + 0.12 * i + rng.uniform(-0.01, 0.01), y, 0.90 + 0.03 * rng.random() + 0.05 * (i % 2)), (0.062, 0.055, 0.055), col))
    out += [rod_((0.55, 0.20, 0), (0.45, 0.02, 0.6), 0.012, STEEL, 4)]
    return out + words('XOÀI · ỔI · CÓC\n15K / BỊCH', 0.86, 0.36, -0.40, 0.565, 0.66, PAPER, 0xb3201c, 'fun') + parasol(-0.95, -0.35, 1.15, 2.10)


def basket(x, y, col=BAMBOO):
    return [up([(0.03, 0.20), (0.22, 0.30), (0.25, 0.31), (0.25, 0.27), (0.18, 0.0)], col, (x, y, 0), 12), *[rod_((x + 0.29 * np.cos(q), y + 0.29 * np.sin(q), 0.24), (x, y, 0.92), 0.006, 0x8a6a3c, 3) for q in (0.6, 2.7, 4.8)]]


def ganh():
    """A yoke with two baskets, set down: sweet tofu in the pot, bowls and spoons in the other."""
    out = basket(-0.62, 0) + basket(0.62, 0) + [tube(bend((-0.95, 0, 0.90), (0, 0, 1.02), (0.95, 0, 0.90), n=7), 0.022, 0x9a7440, 0, 5)]
    out += [up([(0.16, 0.20), (0.42, 0.21), (0.44, 0.16), (0.47, 0.04), (0.50, 0.0)], 0xc9ced0, (-0.62, 0, 0), 12)]
    out += [up([(0, 0.035), (0.05, 0.075), (0.05, 0.0)], [0xf3f1ea, 0x9fc0d4][i % 2], (0.62 + 0.10 * np.cos(i * 2.1), 0.10 * np.sin(i * 2.1), 0.22 + 0.035 * (i // 3)), 8) for i in range(9)]
    return out + stool_(0, -0.42, 0x2f6fc0, 0.22) + stool_(-0.15, 0.62) + stool_(0.45, 0.70)


def kem():
    """Ice cream off a bicycle: a box with a bell, a small umbrella."""
    out = bike(0xc23a2c) + [bar(-0.82, -0.18, -0.24, 0.24, 0.72, 1.16, 0xf4f4f0, 0.02), bar(-0.84, -0.16, -0.26, 0.26, 1.16, 1.20, 0x3aa0d0)]
    out += letters('KEM', 0.22, 0xd8291f, (-0.50, 0.246, 0.95), 'fun', 0.55) + [p.moved(np.diag([-1.0, -1, 1]), (-0.50, 0, 0)) for p in letters('KEM', 0.22, 0xd8291f, (0, 0.246, 0.95), 'fun', 0.55)]
    for i, c in enumerate((0xf6dfe4, 0x8a5a3c, 0xcfe6b0)):      # cones on the lid
        out += [up([(1.20, 0.004), (1.32, 0.035), (1.32, 0.0)], 0xd9a860, (-0.68 + 0.18 * i, 0.08, 0), 7), blob_((-0.68 + 0.18 * i, 0.08, 1.35), (0.042, 0.042, 0.045), c)]
    return out + [rod_((-0.80, -0.20, 1.1), (-0.80, -0.20, 2.0), 0.012, STEEL, 4)] + [p.moved(np.eye(3), (0, 0, -0.1)) for p in parasol(-0.55, -0.1, 0.85, 2.0)[2:]]


def hoa():
    """Flowers for whoever graduates today: buckets of bunches wrapped in paper."""
    rng = np.random.default_rng(11)
    out = [bar(-0.80, 0.80, -0.50, -0.10, 0.36, 0.40, WOOD), bar(-0.76, 0.76, -0.46, -0.14, 0, 0.36, 0x8a6a4a)]
    for (x, y, z), wrap, col in zip([(-0.60, 0.22, 0), (-0.20, 0.26, 0), (0.20, 0.24, 0), (0.60, 0.22, 0), (-0.52, -0.30, 0.40), (0.0, -0.32, 0.40), (0.52, -0.30, 0.40)],
                                    (0xf3efe4, 0xf2c4d0, 0xcfe0ea, 0xf3efe4, 0xe8d8b0, 0xf2c4d0, 0xd8d0ea), (0xf2c230, 0xd8405a, 0xffffff, 0xe8823a, 0xc23a7a, 0xf6d3dc, 0x8a5ac0)):
        out += [up([(z, 0.11), (z + 0.24, 0.14), (z + 0.24, 0.0)], [0x2f6fc0, 0x3f8a5a, 0xc62a20][int(rng.integers(3))], (x, y, 0), 9), up([(z + 0.20, 0.05), (z + 0.50, 0.17), (z + 0.50, 0.0)], wrap, (x, y, 0), 8)]
        out += [dot((x + 0.10 * np.cos(q) * (k > 0), y + 0.10 * np.sin(q) * (k > 0), z + 0.53 + 0.03 * (k == 0)), (0.05, 0.05, 0.045), col if k % 3 else 0x5a8a3c) for k, q in enumerate(np.arange(7) * 1.05)]
    out += [bar(0.97, 1.03, -0.33, -0.27, 0, 1.45, WOOD)] + words('HOA\nTỐT NGHIỆP', 0.84, 0.52, 1.0, -0.26, 1.35, 0xf2b3c2, 0x8a2444, 'fun')
    return out


def sach_cu():
    """Second-hand books on a sheet."""
    rng = np.random.default_rng(4)
    out = [bar(-1.15, 1.15, -0.62, 0.62, 0.0, 0.015, 0x2f5f8a)]
    cols = (0xb3201c, 0x1f4fa8, 0xe0a52e, 0x2f7a4a, 0xf0ece0, 0x6d3a7a, 0xd8632a, 0x20424a)
    for i in range(7):
        for j in range(3):
            n = int(rng.integers(1, 6))
            x, y, a = -0.98 + 0.31 * i, -0.42 + 0.40 * j, rng.normal(0, 0.12)
            R = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1.0]])
            out += [bar(-0.10, 0.10, -0.145, 0.145, 0.015 + 0.03 * k, 0.043 + 0.03 * k, int(rng.choice(cols))).moved(R, (x, y, 0)) for k in range(n)]
    return out + stool_(0.9, -0.95, 0x2f6fc0) + words('SÁCH CŨ\n10K · 20K', 0.66, 0.40, -0.85, 0.66, 0.24, 0xd9b98a, INK, 'fun')


def com_hop():
    """Rice boxes from a folding table."""
    out = [bar(-0.75, 0.75, -0.32, 0.32, 0.70, 0.74, 0xd9dcdc), *[rod_((x * 0.68, y * 0.28, 0), (x * 0.60, y * 0.24, 0.70), 0.014, STEEL, 4) for x in (1, -1) for y in (1, -1)]]
    out += [bar(-0.64 + 0.22 * i, -0.45 + 0.22 * i, -0.16, 0.05, 0.74 + 0.075 * k, 0.808 + 0.075 * k, 0xf6f6f2, 0.008) for i in range(4) for k in range((5, 4, 6, 3)[i])]
    out += [bar(0.32, 0.66, -0.20, 0.10, 0.74, 1.02, 0xd8391f, 0.02), bar(0.30, 0.68, -0.22, 0.12, 1.02, 1.07, 0xf0f0ea, 0.01), *[q for i in range(3) for q in bottle(-0.55 + 0.1 * i, 0.22, 0.74, 0x5a2a16, 0.2)]]
    return out + words('CƠM SINH VIÊN\n25K', 1.30, 0.50, 0, 0.335, 0.46, 0xffcf2a, 0x9a1410, 'block') + parasol(0.0, -0.55, 1.2, 2.2)


# --- the night market ------------------------------------------------------------------------------------------------------------------------------

def leu(word, tone, goods, seed):
    """A tent of the market, 3 m: a peaked striped roof, a table full of things, more of them hanging behind, bulbs along the front."""
    rng = np.random.default_rng(seed)
    w, d, z = 1.45, 1.1, 2.15
    out = [rod_((x * w, y * d, 0), (x * w, y * d, z), 0.022, 0xd8dcdd, 5) for x in (1, -1) for y in (1, -1)]
    n = 8
    for i in range(n):
        x0, x1 = -w + 2 * w * i / n, -w + 2 * w * (i + 1) / n
        c = tone if i % 2 else 0xf4f1ea
        for s in (1, -1):
            g = np.array([[(x0, 0, z + 0.62), (x1, 0, z + 0.62)], [(x0, s * (d + 0.15), z), (x1, s * (d + 0.15), z)]])
            out.append(sheet(g if s > 0 else g[:, ::-1], 0.012, c))
        out.append(sheet(np.array([[(x0, d + 0.15, z), (x1, d + 0.15, z)], [(x0, d + 0.17, z - 0.24), (x1, d + 0.17, z - 0.24)]]), 0.010, c))
    out += [bar(-1.15, 1.15, d + 0.165, d + 0.18, z - 0.24, z - 0.01, 0xfdfaf0)] + letters(word, 0.16, INK, (0, d + 0.186, z - 0.125), 'block', 2.1)
    out += [bar(-w + 0.08, w - 0.08, 0.15, 0.80, 0.68, 0.72, 0xe6e2d6), bar(-w + 0.08, w - 0.08, 0.80, 0.812, 0.12, 0.72, tone)]
    bright = (0xd8391f, 0xf2c230, 0x2f6fc0, 0x3f9a5a, 0xf2a0b8, 0xf0f0ea, 0x20242a, 0x8a5ac0)
    if goods == 'clothes':
        out += [rod_((-w, -0.55, 1.85), (w, -0.55, 1.85), 0.014, STEEL, 4)]
        for i in range(13):
            x, c = -w + 0.16 + 0.215 * i, int(rng.choice(bright))
            h = rng.uniform(0.55, 0.80)
            out += [bar(x - 0.025, x + 0.025, -0.80, -0.30, 1.80 - h, 1.80, c)]
        out += [bar(-1.25 + 0.31 * i, -1.0 + 0.31 * i, 0.22 + 0.29 * j, 0.45 + 0.29 * j, 0.72, 0.76 + 0.05 * int(rng.integers(3)), int(rng.choice(bright)), 0.01) for i in range(9) for j in range(2)]
    elif goods == 'cases':
        out += [bar(-w + 0.1, w - 0.1, -0.62, -0.58, 0.8, 1.95, 0xf0ece0)] + [bar(-1.27 + 0.20 * i, -1.14 + 0.20 * i, -0.58, -0.565, 0.88 + 0.27 * j, 1.09 + 0.27 * j, int(rng.choice(bright))) for i in range(13) for j in range(4)]
        out += [bar(-1.27 + 0.17 * i, -1.16 + 0.17 * i, 0.22 + 0.19 * j, 0.38 + 0.19 * j, 0.72, 0.745, int(rng.choice(bright))) for i in range(15) for j in range(3)]
    elif goods == 'shoes':
        out += [bar(-w + 0.08, w - 0.08, -0.85 + 0.22 * k, -0.60 + 0.22 * k, 1.30 - 0.32 * k, 1.33 - 0.32 * k, 0xe6e2d6) for k in range(3)]
        out += [dot((-1.2 + 0.115 * i, -0.72 + 0.22 * k, 1.37 - 0.32 * k), (0.045, 0.12, 0.045), int(rng.choice(bright))) for k in range(3) for i in range(22)]
        out += [dot((-1.25 + 0.12 * i, 0.32 + 0.28 * j, 0.77), (0.045, 0.12, 0.05), int(rng.choice(bright))) for i in range(21) for j in range(2)]
    else:      # things to eat, in trays, steaming lids
        out += [bar(-1.27 + 0.43 * i, -0.91 + 0.43 * i, 0.22, 0.72, 0.72, 0.76, 0xd3d8da) for i in range(6)]
        out += [dot((-1.20 + 0.43 * i + 0.11 * a, 0.30 + 0.11 * b, 0.785), (0.05, 0.05, 0.04), (0xd98a3a, 0xc4452c, 0xf0dcb0, 0x7fa648, 0xe8b060, 0x9a5a2a)[i]) for i in range(6) for a in range(3) for b in range(4)]
        out += [up([(0, 0.24), (0.30, 0.24), (0.36, 0.05), (0.36, 0.0)], TIN, (x, -0.35, 0.72), 12) for x in (-0.8, 0.0)] + [bar(-1.2, 0.4, -0.65, -0.05, 0.68, 0.72, 0xe6e2d6), bar(-1.2, 0.4, -0.65, -0.05, 0, 0.68, tone)]
    return out + [q for i in range(5) for q in lamp_(-1.2 + 0.6 * i, d - 0.05, 1.84)]


# --- what else stands about there --------------------------------------------------------------------------------------------------------------------

def ghe_da():
    """Two benches and a round table of polished stone, as on every campus."""
    stone, dark = 0xc4bdae, 0x9a9386
    out = [up([(0, 0.10), (0.70, 0.10), (0.70, 0.44), (0.76, 0.44), (0.76, 0.0)], stone, (0, 0, 0), 16), up([(0.761, 0.20), (0.765, 0.20), (0.765, 0.0)], dark, (0, 0, 0), 12)]
    for s in (1, -1):
        out += [bar(-0.62, 0.62, s * 0.86 - 0.17, s * 0.86 + 0.17, 0.40, 0.47, stone, 0.01), *[bar(x - 0.06, x + 0.06, s * 0.86 - 0.13, s * 0.86 + 0.13, 0, 0.40, dark) for x in (-0.45, 0.45)]]
    out += [bar(-0.62, 0.62, -1.05, -0.99, 0.47, 0.88, stone, 0.01), bar(-0.22, 0.10, -0.12, 0.10, 0.765, 0.785, 0x3a4048), bar(-0.22, 0.10, -0.13, -0.115, 0.785, 0.99, 0x8fb0d0)]      # somebody's laptop
    return out + cup(0.24, 0.10, 0.765, 0xc79a6a)


def xe_dap():
    """Bicycles in a rack."""
    out = [bar(-1.7, 1.7, -0.55, -0.50, 0.02, 0.07, STEEL), bar(-1.7, 1.7, 0.50, 0.55, 0.02, 0.07, STEEL)]
    R = np.array([[0, -1.0, 0], [1.0, 0, 0], [0, 0, 1.0]])
    for i, c in enumerate((0x2f8a5a, 0x2f8a5a, 0x3a4a6a, 0x2f8a5a, 0xb3402c)):
        out += [p.moved(R, (-1.4 + 0.70 * i, 0, 0)) for p in bike(c)]
    return out


def phong_tro():
    """The board every student looks for in August."""
    out = [bar(x - 0.02, x + 0.02, -0.02, 0.02, 0, 1.55, WOOD) for x in (-0.42, 0.42)]
    return out + words('PHÒNG TRỌ\nSINH VIÊN\nCÒN PHÒNG', 1.05, 0.84, 0, 0.035, 1.16, 0xffffff, 0xc4161c, 'block')


def xe_buyt():
    """The bus everybody waits for."""
    return [p.moved(np.array([[0, 1.0, 0], [-1.0, 0, 0], [0, 0, 1.0]]), (0, 0, 0)) for p in bus('KTX KHU B')]


MARKET = {
    'leu ao': lambda: leu('ĐỒNG GIÁ 39K', 0xd8391f, 'clothes', 1), 'leu op': lambda: leu('ỐP LƯNG · PHỤ KIỆN', 0x2f6fc0, 'cases', 2), 'leu giay': lambda: leu('GIÀY · DÉP', 0x3f9a5a, 'shoes', 3),
    'leu an': lambda: leu('ĂN VẶT', 0xf2a02a, 'food', 4), 'leu ao 2': lambda: leu('ÁO KHOÁC · ÁO THUN', 0x8a5ac0, 'clothes', 7),
}
FOOD = {f.__name__: f for f in (ca_vien, banh_trang, tra_sua, nuoc_mia, xien_nuong, hu_tieu, trai_cay, ganh, kem, hoa, sach_cu, com_hop)}
OTHER = {f.__name__: f for f in (ghe_da, xe_dap, phong_tro, xe_buyt)}
ALL = FOOD | MARKET | OTHER
# Half length and half width on the pavement, with those who sell and wait.
ROOM = {**{k: (1.35, 0.62) for k in FOOD}, **{k: (1.6, 1.3) for k in MARKET}, 'banh_trang': (1.7, 0.9), 'ganh': (1.1, 0.7), 'ghe_da': (0.8, 1.1), 'xe_dap': (1.8, 0.9), 'phong_tro': (0.6, 0.2), 'xe_buyt': (4.7, 1.35)}
