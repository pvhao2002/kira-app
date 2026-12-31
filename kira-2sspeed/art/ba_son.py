"""From chợ Bến Thành by Lê Lợi and the walking street Nguyễn Huệ to the river, and over cầu Ba Son to Thủ Thiêm, at eight in the evening. Places count
pieces of the path in maps.ts (`legs`). What lies left and right, and what comes before what, follows the real ways; see
docs/superpowers/specs/2026-12-31-kira-2sspeed-ben-thanh-ba-son-design.md. plans.py explains the entries, vendors.py makes the carts."""
import facades as F
import places as P
import vendors as V
from places import *
from plans import sun, tubes
from routes import BUSY, sign, streets

STONE, BRASS, SAIL = 0xb9b4a8, 0xd8a63c, 0xf0f2f1


def lit(w, seed, dirt=0.1):
    s = Big(w, seed)
    s.night, s.dirt = True, dirt
    return s


def shops(s, x0, x1, high, y, bay=6.0, stone=0xd9d2c2):
    """Tall lit shop windows between piers, a canopy over them."""
    n = max(1, round((x1 - x0) / bay))
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        s.goods(a + 0.5, b - 0.5, 0.25, high - 2.0, y + 0.03)
        curtain(s, a + 0.5, b - 0.5, high - 2.0, high - 0.6, y + 0.05, 0x6d5c40, 0x2c3034, 1.7, 1.4, lit_=0.85, dim=0.35)
        for q in np.linspace(a + 0.5, b - 0.5, 4):
            s.box(q - 0.05, q + 0.05, y + 0.05, y + 0.6, 0.2, high - 2.0, 'metal', 0x2c3034)
        s.box(a - 0.5, a + 0.5, y, y + 0.35, 0, high, 'plaster', stone)
    s.box(x1 - 0.5, x1 + 0.5, y, y + 0.35, 0, high, 'plaster', stone)
    s.box(x0, x1, y, y + 1.9, high - 0.15, high + 0.35, 'metal', 0x3c4246, low=True)
    for q in np.arange(x0 + 1.5, x1 - 1, 3.0):      # what lights the pavement
        s.quad((q - 0.3, y + 0.3, high - 0.17), (q + 0.3, y + 0.3, high - 0.17), (q + 0.3, y + 1.4, high - 0.17), (q - 0.3, y + 1.4, high - 0.17), 'lamp', 0xffe2b0)


# --- buildings that everybody there knows ----------------------------------------------------------------------------------------------------
def bach_hoa():
    """The department store on Lê Lợi: long pale bands that slide over each other, light between them, shop windows below."""
    s = lit(88, 701)
    s.block(0, 88, 6.0, 31.0, 0, 0xd8dad8)
    shops(s, 0, 88, 6.6, 0.0, 7.3, 0xcfd0cc)
    r = np.random.default_rng(3)
    for f in range(6):
        z = 7.2 + 3.9 * f
        a, b = 0.0 + 5 * r.random(), 88 - 5 * r.random()
        s.box(a, b, 0, 1.5 + 0.8 * (f % 2), z + 0.5, z + 3.0, 'metal2', mix(0xe9ebe9, 0xb9c4c8, r.random() * 0.6), low=True)
        for q in np.arange(a + 0.3, b - 2, 2.2):
            s.box(q, q + 0.05, 1.5 + 0.8 * (f % 2), 1.56 + 0.8 * (f % 2), z + 0.55, z + 2.95, 'metal', 0x9fa9ac)
        s.quad((0, 0.05, z + 3.0), (88, 0.05, z + 3.0), (88, 0.05, z + 4.4), (0, 0.05, z + 4.4), 'lamp', (0xffdca4, 0xffeccb)[f % 2])
    s.block(33, 55, 6.8, 29.0, 2.5, 0x20303a)      # a picture that moves on the real one
    curtain(s, 33.6, 54.4, 7.4, 28.4, 2.55, 0x2a5f86, 0x26343c, 2.6, 2.6, lit_=0.35)
    s.text(35, 53, 17.7, 20.6, 2.75, 'BÁCH HÓA', 0x20303a, 0xfff2d8, 'thin')
    s.text(35, 53, 14.8, 17.7, 2.75, 'LÊ LỢI', 0x20303a, 0xfff2d8, 'thin')
    s.h = 31.0
    return shrunk(s, 2.4)


def crown(s, m, z, y, k=1.0):
    """The gilded crown that shines on the roof of the old hotel."""
    for i in range(9):
        a = (i - 4) / 4
        x = m + 2.7 * k * a
        s.bar((x, y, z), (x + 0.45 * k * a, y, z + (2.3 - 0.9 * abs(a)) * k), 0.13 * k, 'lamp', 0xffd36a)
    s.box(m - 2.9 * k, m + 2.9 * k, y - 0.2, y + 0.2, z - 0.2, z + 0.45 * k, 'lamp', 0xffc24a)
    s.box(m - 3.0 * k, m + 3.0 * k, y - 0.2, y + 0.24, z + 1.0 * k, z + 1.22 * k, 'lamp', 0xffdf8f)


def khach_san():
    """The hotel at the corner where the walking street begins: six storeys of cream arcades, a garden on the roof and a crown over it."""
    s = lit(62, 702, 0.15)
    W, C = 0xeadfc2, 0xfaf4e4
    s.block(0, 62, 5.2, 25.4, 0, W)
    shops(s, 0, 62, 5.8, 0.0, 6.2, 0xe3d6b6)
    for f in range(5):
        z = 6.6 + 3.5 * f
        for i in range(17):
            a, b = 62 * i / 17 + 0.55, 62 * (i + 1) / 17 - 0.55
            s.quad((a, 0.03, z + 0.7), (b, 0.03, z + 0.7), (b, 0.03, z + 2.8), (a, 0.03, z + 2.8), 'lamp' if s.r.random() < 0.55 else 'glass', s.pick(0xffd79a, 0xffe9c4) if s.r.random() < 0.8 else 0xe8eeff)
            s.box((a + b) / 2 - 0.05, (a + b) / 2 + 0.05, 0.03, 0.12, z + 0.7, z + 2.8, 'paint', C)
        s.box(0, 62, 0, 0.75, z - 0.35, z + 0.05, 'plaster', C, low=f == 0)
        s.balustrade(0, 62, z + 0.05, 0.6, C, 0.75)
    for i in range(18):
        q = 62 * i / 17
        s.box(q - 0.22, q + 0.22, 0, 0.45, 6.2, 24.6, 'plaster', C)
    s.cornice(0, 62, 24.6, 0.0, C, 1.0)
    s.balustrade(0, 62, 25.6, 0.3, C, 1.0)
    for q in np.arange(1.5, 61, 2.4):      # the roof garden
        s.box(q, q + 1.6, -1.6, -0.4, 25.6, 26.9 + 0.5 * np.sin(q), 'plaster', s.pick(0x3f6b34, 0x55803e, 0x2f5a34))
    s.block(23, 39, 25.6, 29.4, -2.0, W)
    crown(s, 31, 29.8, -1.6, 1.7)
    s.text(20, 42, 24.6, 26.6, 0.62, 'KHÁCH SẠN NGUYỄN HUỆ', 0xeadfc2, 0x8c2a1c, 'serif')
    s.h = 33.6
    return shrunk(s, 1.8)


def quang_truong():
    """The white arcades between Lê Lợi and Đồng Khởi: a shopping house in the old manner, round pavilions at its ends, slate roofs."""
    s = lit(92, 703, 0.08)
    W, C, G = 0xf1ece0, 0xfdfaf2, 0x55656c
    s.block(0, 92, 5.8, 20.6, 0, W)
    s.block(0, 11, 0, 5.8, 0, W)
    s.block(81, 92, 0, 5.8, 0, W)
    shops(s, 11, 81, 6.4, 0.0, 5.8, 0xf1ece0)
    for f in range(3):
        z = 7.2 + 4.4 * f
        for i in range(14):
            x = 11 + 70 * (i + 0.5) / 14
            s.arch(x, 2.6, z + 0.3, z + 3.7, 0.0, C, 'lamp', s.pick(0xffdca4, 0xffeccb, 0xffd08a), 0.2, 0.2) if f < 2 else s.quad((x - 1.2, 0.03, z + 0.5), (x + 1.2, 0.03, z + 0.5), (x + 1.2, 0.03, z + 3.2), (x - 1.2, 0.03, z + 3.2), 'lamp', 0xffdca4)
        s.box(11, 81, 0, 0.6, z - 0.4, z, 'plaster', C, low=f == 0)
    s.cornice(0, 92, 20.0, 0.0, C, 1.0)
    s.roof(9, 83, 21.0, 26.0, 0.0, -5, G)
    for i in range(9):
        x = 14 + 64 * i / 8
        s.box(x - 1.1, x + 1.1, -2.6, -0.1, 21.4, 24.0, 'plaster', C)
        s.quad((x - 0.75, -0.06, 21.8), (x + 0.75, -0.06, 21.8), (x + 0.75, -0.06, 23.6), (x - 0.75, -0.06, 23.6), 'lamp', 0xffe2b0)
    for a, b in ((0, 11), (81, 92)):
        c = (a + b) / 2
        s.block(a, b, 0, 23.0, 1.8, W)
        shops(s, a, b, 6.4, 1.8, 5.5, 0xf1ece0)
        for f in range(3):
            z = 7.2 + 4.8 * f
            curtain(s, c - 3.4, c + 3.4, z, z + 3.9, 1.84, 0x6d5c40, C, 1.7, 3.9, lit_=0.9)
        s.cornice(a, b, 22.4, 1.8, C, 1.0)
        s.roof(a - 0.3, b + 0.3, 23.4, 30.0, 1.9, -6, G, 4.0)
    s.h = 30.6
    return shrunk(s, 2.4)


def kho_bac():
    """The treasury near the river: a square French bank of the 1920s, pillars over two storeys, floodlit."""
    s = lit(48, 704, 0.25)
    W, C = 0xe2cd9c, 0xf6edd4
    s.block(0, 48, 0, 19.0, 0, W)
    s.box(-0.2, 48.2, 0, 0.7, 0, 1.6, 'plaster', 0xa9a08c, low=True)
    for i in range(11):
        x = 48 * (i + 0.5) / 11
        if i != 5:
            s.arch(x, 2.2, 2.2, 6.0, 0, C, 'lamp', 0xffd79a, 0.25, 0.2)
        s.quad((x - 0.95, 0.03, 8.4), (x + 0.95, 0.03, 8.4), (x + 0.95, 0.03, 15.4), (x - 0.95, 0.03, 15.4), 'lamp' if i % 3 else 'glass', 0xffdca4 if i % 3 else 0x223038)
        s.box(x - 0.95, x + 0.95, 0.03, 0.14, 11.6, 12.2, 'plaster', C)
        s.box(x - 0.05, x + 0.05, 0.03, 0.12, 8.4, 15.4, 'paint', 0x4d5a4e)
    for i in range(12):
        s.column(48 * i / 11 * 0.98 + 0.5, 7.4, 16.2, 0.42, 0.45, C)
    s.box(0, 48, 0, 0.8, 6.9, 7.4, 'plaster', C, low=True)
    s.arch(24, 3.6, 0.1, 6.2, 0.35, C, 'lamp', 0xffd08a, 0.5, 0.4)
    s.cornice(0, 48, 16.6, 0.0, C, 1.1)
    s.balustrade(0, 48, 18.0, 0.2, C, 1.0)
    s.text(13, 35, 16.7, 17.9, 0.95, 'KHO BẠC NHÀ NƯỚC', 0xf0e2b8, 0x6b2a1c, 'serif')
    steps(s, 20, 28, 0.6, 5)
    s.h = 19.4
    return shrunk(s, 1.4)


def khach_san_song():
    """The old hotel on the quay: a rounded corner, balconies of iron, blue green domes, its name in lights over the river."""
    s = lit(58, 705, 0.12)
    W, C = 0xf0dfb8, 0xfdf6e4
    s.block(0, 58, 5.4, 23.0, 0, W)
    shops(s, 0, 58, 6.0, 0.0, 5.8, 0xead6a8)
    for f in range(4):
        z = 6.8 + 4.0 * f
        for i in range(14):
            x = 58 * (i + 0.5) / 14
            s.arch(x, 2.1, z + 0.15, z + 3.2, 0, C, 'lamp' if s.r.random() < 0.6 else 'glass', s.pick(0xffd79a, 0xffe9c4), 0.2, 0.18)
            s.box(x - 1.6, x + 1.6, 0, 0.85, z - 0.15, z + 0.05, 'plaster', C)
            for q in np.linspace(x - 1.55, x + 1.55, 9):
                s.bar((q, 0.8, z), (q, 0.8, z + 0.85), 0.025, 'metal', 0x20282a)
            s.box(x - 1.6, x + 1.6, 0.77, 0.83, z + 0.83, z + 0.9, 'metal', 0x20282a)
    s.cornice(0, 58, 22.6, 0.0, C, 1.1)
    s.balustrade(0, 58, 23.8, 0.3, C, 1.0)
    for a, b in ((0.5, 11), (47, 57.5)):
        s.block(a, b, 23.0, 27.4, 0.4, W)
        s.cornice(a, b, 27.0, 0.4, C, 0.8)
        s.roof(a + 0.4, b - 0.4, 27.8, 33.6, 0.2, -7, 0x4f8f86, 3.6)
        for q in np.linspace(a + 2, b - 2, 3):
            s.quad((q - 0.7, 0.44, 24.2), (q + 0.7, 0.44, 24.2), (q + 0.7, 0.44, 26.5), (q - 0.7, 0.44, 26.5), 'lamp', 0xffdca4)
    s.block(17, 41, 24.0, 27.6, -0.6, 0x3a2420)
    s.text(17.4, 40.6, 24.4, 27.2, -0.5, 'KHÁCH SẠN BẾN SÔNG', 0x3a2420, 0xffe08a, 'serif')
    s.h = 34
    return shrunk(s, 1.8)


# --- things that stand alone; y looks at the road, or along it for what stands on the road -----------------------------------------------------
HIGH = [(2414, 13.6), (2560, 15.0), (2673, 13.8), (2987, 0.0), (3240, 0.0)]      # of the road in maps.ts, metres
PYLON = 2752.0


def cau():
    """Cầu Ba Son from above: the one pylon stands on the bank of Thủ Thiêm with a leg to either side of the road, leans that way (+y), and holds the deck
    over the river with ropes to both of its edges. Lamps shine on it from below."""
    deck = lambda y: float(np.interp(PYLON + y, *np.array(HIGH).T) - np.interp(PYLON, *np.array(HIGH).T))
    E, X = 18.9, 21.4      # where the ropes end, where the legs stand
    path = bend((0, 31.0, 104), (3.6, 30.2, 101), (10.6, 25.0, 84), (17.6, 14.5, 48), (20.6, 5.5, 18), (X, -1.0, -11), n=22)
    r = np.interp(np.linspace(0, 1, len(path)), [0, 0.12, 0.5, 1], [2.0, 1.9, 2.2, 3.1])
    leg = lambda z: np.array([np.interp(z, path[::-1, 2], path[::-1, k]) for k in range(3)])
    out = []
    n = len(path) - 1
    for s in (1, -1):      # brightest low down, where the lamps stand
        for i in range(n):
            t = 1 - max(path[i, 2], 0) / 104
            out.append(tube(path[i:i + 2] * np.array([s, 1, 1]), r[i:i + 2], GLOW | mix(0x6f86b8, 0xf4f1e6, 0.30 + 0.55 * t), 0, 8, cap=False))
        out += [up([(-12.5, 4.6), (-6.0, 4.2), (-5.5, 3.2)], CONCRETE, (s * X, -1.0, 0), 12)]
        for k in range(17):      # to the river, close together near the top, far apart on the deck
            a, y = leg(98 - 2.5 * k), -196 + 10.6 * k
            out.append(rod_(a * np.array([s, 1, 1]), (s * E, y, deck(y) + 0.9), 0.11, GLOW | 0xb9c6de, 3))
        for k in range(9):
            a, y = leg(97 - 4.0 * k), 104 - 7.6 * k
            out.append(rod_(a * np.array([s, 1, 1]), (s * E, y, deck(y) + 0.9), 0.11, GLOW | 0xb9c6de, 3))
    out.append(up([(-1.6, 0.05), (0, 2.1), (1.6, 0.05)], GLOW | 0xf4f1e6, (0, 31.0, 104), 10))
    return out


def tru_cau():
    """One of the pillars under the deck, its beam across."""
    return [bar(-17.0, 17.0, -1.1, 1.1, -3.4, -1.6, CONCRETE, 0.1)] + [up([(-17, 1.5), (-3.3, 1.5)], CONCRETE, (x, 0, 0), 10) for x in (-9, 9)]


def tuong():
    """Trần Hưng Đạo on Mê Linh square: he points at the river from a tall plinth of three sides."""
    D, S = 0x3c4038, 0x9a948a
    out = [up([(0, 9.0), (0.25, 9.0), (0.3, 8.4), (0.6, 8.4)], 0xb9b2a4, (0, 0, 0), 24), up([(0.6, 3.4), (1.6, 3.2), (1.8, 2.5), (9.6, 1.55), (10.0, 1.9), (10.3, 1.9)], S, (0, 0, 0), 3, 20)]
    z = 10.3
    out += [up([(z, 1.0), (z + 0.6, 0.95), (z + 2.0, 0.72), (z + 3.1, 0.62), (z + 3.9, 0.72), (z + 4.5, 0.36), (z + 4.7, 0.2)], D, (0, 0, 0), 10, 50), up([(z + 4.6, 0.20), (z + 4.9, 0.34), (z + 5.2, 0.32), (z + 5.35, 0.42), (z + 5.6, 0.2), (z + 5.95, 0.03)], D, (0, 0, 0), 10, 50)]
    out += [tube(bend((0.55, 0, z + 4.2), (0.9, 0.7, z + 4.25), (1.05, 1.7, z + 4.15), n=6), np.linspace(0.24, 0.09, 6), D, 0, 7), tube(bend((-0.55, 0, z + 4.2), (-0.95, 0.1, z + 3.4), (-0.6, 0.5, z + 2.7), n=6), np.linspace(0.24, 0.13, 6), D, 0, 7), rod_((-0.75, 0.55, z + 1.4), (-0.6, 0.35, z + 3.4), 0.05, D, 5)]
    for a in np.radians([30, 150, 270]):      # lamps in the lawn
        out.append(up([(0.6, 0.22), (0.85, 0.22)], GLOW | 0xfff0cc, (6.5 * np.cos(a), 6.5 * np.sin(a), 0), 8))
    return out


def den_sen():
    """A lotus as tall as a man that shines pink on the walking street."""
    out = [up([(0, 0.95), (0.16, 0.95), (0.2, 0.85), (0.42, 0.8)], 0x4e5a52, (0, 0, 0), 14)]
    for ring, (n, lean, long, col) in enumerate(((9, 1.05, 1.15, 0xe8588f), (8, 0.7, 1.35, 0xf489b0), (6, 0.36, 1.45, 0xffc4d8))):
        for i in range(n):
            a = 2 * np.pi * (i + 0.5 * ring) / n
            d, x = np.array([np.cos(a), np.sin(a), 0]), np.array([-np.sin(a), np.cos(a), 0])
            tip = lambda t: d * (0.34 + long * np.sin(lean) * t ** 0.9) + np.array([0, 0, 0.42 + long * np.cos(lean) * t ** 1.15])
            out.append(tube(np.array([tip(t) for t in (0, 0.3, 0.62, 1.0)]), [0.12, 0.30, 0.24, 0.02], GLOW | col, 0, 5))
    return out + [up([(0.4, 0.3), (1.05, 0.34), (1.12, 0.05)], GLOW | 0xffd45a, (0, 0, 0), 9)]


def dai_phun():
    """A round fountain level with the paving: jets in the colours of the evening."""
    out = [up([(0.0, 4.4), (0.30, 4.4), (0.34, 4.1), (0.16, 4.0), (0.14, 0.05)], STONE, (0, 0, 0), 28), up([(0.17, 3.95), (0.18, 0.05)], 0x2c5266, (0, 0, 0), 24)]
    for i in range(14):
        a = 2 * np.pi * i / 14
        d = np.array([np.cos(a), np.sin(a), 0])
        out.append(tube(np.array([d * r_ + np.array([0, 0, z]) for r_, z in ((3.3, 0.2), (2.75, 1.7), (1.9, 2.2), (1.0, 1.3), (0.6, 0.2))]), [0.03, 0.045, 0.06, 0.075, 0.09], GLOW | mix((0x4fb4ff, 0xff7ac0, 0x8f7bff, 0x5fe0d0)[i % 4], 0xffffff, 0.35), 0, 4))
    return out + [up([(0.2, 0.20), (2.6, 0.13), (3.6, 0.02)], GLOW | 0xd8ecff, (0, 0, 0), 7)]


def khung_anh():
    """What everybody takes a picture with."""
    R = 0xd8262c
    out = [bar(-3.1, 3.1, -0.5, 0.5, 0, 0.3, 0x3a3d40, 0.03), *letters('NGUYỄN HUỆ', 0.62, GLOW | 0xfff4dc, (0, 0.14, 2.92), 'sans', 4.6)]
    for x in (-2.7, 2.7):
        out.append(bar(x - 0.16, x + 0.16, -0.14, 0.14, 0.3, 3.6, R, 0.03))
    return out + [bar(-2.86, 2.86, -0.14, 0.12, 2.75, 3.75, R, 0.03), bar(-2.86, 2.86, -0.14, 0.14, 0.3, 0.55, R, 0.03)]


def ga_ben_thanh():
    """The metro station under the square: a low dome of glass like an open flower lets light down, stairs beside it under a white roof."""
    out = [up([(0, 9.6), (0.55, 9.6), (0.6, 9.0)], STONE, (0, 0, 0), 32)]
    for i in range(16):
        a = 2 * np.pi * i / 16
        c, s_ = np.cos(a), np.sin(a)
        rib = [(9.0, 0.6), (7.6, 2.1), (5.0, 3.2), (2.4, 3.7), (0.6, 3.8)]
        out.append(tube(np.array([(r_ * c, r_ * s_, z) for r_, z in rib]), 0.09, SAIL, 0, 4))
    out.append(up([(0.6, 8.9), (2.05, 7.5), (3.12, 4.95), (3.62, 2.4), (3.74, 0.05)], GLOW | 0xcfe6ea, (0, 0, 0), 16, 10))
    X = 16.5
    out += [bar(X - 3.4, X + 3.4, -5.0, 5.0, 3.5, 3.75, SAIL, 0.06), bar(X - 3.0, X + 3.0, -4.6, -4.4, 0, 3.5, GLASS), bar(X - 3.0, X - 2.85, -4.6, 3.0, 0, 1.1, GLASS), bar(X + 2.85, X + 3.0, -4.6, 3.0, 0, 1.1, GLASS), bar(X - 2.8, X + 2.8, -4.4, 3.4, 0.02, 0.06, 0x1d2226)]
    out += [up([(0, 0.13), (3.5, 0.13)], SAIL, (X + x, y, 0), 8) for x in (-3.1, 3.1) for y in (-4.5, 4.6)] + [bar(X - 2.6, X + 2.6, -4.0, 4.0, 3.44, 3.49, GLOW | 0xfff2d8)]
    return out + plate('GA BẾN THÀNH', 6.0, 0.9, (X, 5.1, 4.2), 0x1b4f9c, 0xffffff)


def ben_tau():
    """The pier of the river buses: a glass house with a wave for a roof, its pontoon on the water behind it (-y)."""
    xs = np.linspace(-15, 15, 21)
    top = lambda x: 4.6 + 0.9 * np.sin(x / 15 * np.pi * 1.5)
    out = [slab_y(np.array([(x, top(x)) for x in xs] + [(x, top(x) + 0.35) for x in xs[::-1]]), -6.0, 5.4, SAIL), bar(-13.4, 13.4, -4.4, 3.0, 0, 0.2, STONE), bar(-13.0, 13.0, -4.2, 2.6, 0.2, 1.1, 0x27343b), bar(-12.95, 12.95, -4.15, 2.55, 1.1, 2.9, GLOW | 0x5a4526), bar(-13.0, 13.0, -4.2, 2.6, 2.9, 3.7, GLASS)]
    out += [bar(x - 0.07, x + 0.07, 2.5, 2.74, 0.2, 3.7, 0xd5dade) for x in np.linspace(-13, 13, 18)] + [bar(e - 0.13, e + 0.13, y - 0.07, y + 0.07, 0.2, 3.7, 0xd5dade) for e in (-13, 13) for y in np.linspace(-4.1, 2.5, 5)]
    out += [bar(-13.13, 13.13, -4.3, 2.74, z, z + 0.12, 0xd5dade) for z in (1.04, 2.86)]
    out += [up([(0, 0.14), (top(x), 0.14)], SAIL, (x, y, 0), 8) for x in (-13.8, -4.6, 4.6, 13.8) for y in (-5.2, 4.6)]
    return out + plate('BẾN BẠCH ĐẰNG', 9.0, 1.15, (0, 4.8, 3.95), 0x0f5a8c, 0xffffff) + [bar(-16, 16, -16, -12.4, -1.1, -0.45, 0x596268, 0.05), bar(-1.2, 1.2, -12.6, -5.8, -0.6, -0.35, 0x7c858a)]


landmarks.ALL.update({f.__name__: f for f in (bach_hoa, khach_san, quang_truong, kho_bac, khach_san_song)})
# Towers one knows from afar: (across, along, wide, deep, from, to, which of the plan's faces).
landmarks.GIANTS.update({
    'thap le loi': [(0, 0, 34, 30, 0, 40, 0), (0, 0, 29, 24, 40, 172, 1), (0, 0, 22, 18, 172, 193, 1)],      # over the department store
    'thap doi': [(-24, 0, 26, 26, 0, 158, 1), (24, 0, 26, 26, 0, 165, 1), (0, 0, 74, 34, 0, 26, 0)],      # two alike on one base
    'thap me linh': [(0, 0, 40, 34, 0, 18, 0), (0, 0, 34, 29, 18, 118, 1), (-3, 0, 26, 27, 118, 160, 1), (-7, 0, 16, 24, 160, 186, 1)],      # its top falls away to one side
    'thap khach san': [(0, 0, 36, 26, 0, 154, 0)],
})

WALK = dict(planter=0.9, bench=0.9, umbrella=0.15)      # nothing on two wheels
QUAY = dict(planter=0.6, bench=1.1)

PLAN = dict(
    legs=True, night=True,
    light=dict(sun=sun(185, 5), sunCol=[0.0, 0.0, 0.0], sky=[0.19, 0.20, 0.33], fog=0x47486a, fogK=0.0013, exposure=1.16, seen=760),
    dome=dict(zenith=0x14295a, horizon=0xa8788a, glow=0xe08a6a, cover=0.40, cloud=0x9a7a98, shade=0x2c3458, seed=211, stars=True, bank=dict(colour=0x1e2440, towers=90, seed=17, clear=0.2)),
    **streets(
        houses=tubes(8, 721, 0.35, night=True, floors=(4, 7)) + [lambda: F.colonial(16, 722, 4, None, 0xe9cf8c, night=True), lambda: F.modern(18, 723, 7, night=True)],
        walk=[lambda: F.cafes(21.7, 5, 9, True), lambda: F.modern(20, 731, 8, night=True), lambda: F.colonial(18, 732, 5, None, 0xf0e9da, green=0x5a6d72, night=True), lambda: F.modern(16, 733, 6, night=True)] + tubes(3, 734, 0.25, night=True, floors=(5, 8)),
        quay=[lambda: P.riverside(331, 20, 9, True), lambda: P.riverside(332, 16, 7, True), lambda: F.colonial(18, 735, 4, None, 0xf0e6d2, mansard=True, night=True)]),
    faces=[lambda: P.flats(night=True), lambda: P.slender(night=True), lambda: P.flats(245, 0xdfe4e6, 0x5a7f94, True)], towers=0,
    trees=[('me', 0.5), ('dau', 0.5)], shore=[('cau', 0.45), ('phuong', 0.55)], woods=[('dau', 0.5), ('me', 0.3), ('phuong', 0.2)],
    kinds={
        'park': dict(slope=0, land=[(90, 3.9)]),
        'san': dict(edge='hedge', thicket=9, deep=(46, 80, 10), land=[(12, 2), (90, 3.9)], busy=1.2),      # the square before the market
        'pho': dict(fronts='walk', back=11.0, land=[(14, 2), (30, 3.0)], busy=1.6),      # the walking street is 60 m wide between its houses
        'pho song': dict(fronts='quay', back=5.0, land=[(8, 2), (30, 3.0)]),
        'quang truong': dict(land=[(70, 2)], thicket=6, deep=(40, 70, 8), busy=1.3),
        'song': dict(edge='balustrade', wet=1, land=[(420, 3.0)], tone=0x3a4258, busy=1.2),      # the Saigon River
        'cau': dict(edge='parapet', wet=1, land=[(420, 3.0)], tone=0x3a4258, street=0.0, busy=0.25),
        'thu thiem': dict(verge=1, edge='hedge', thicket=9, deep=(27, 80, 12), land=[(5, 3.9), (75, 3.85)], slope=1, street=0.6, busy=0.3)},
    gap=12, paving='da', water='strips', pave=7.0, tint=0x908b86, lamps='lamp_modern', props=BUSY, people=1.0, cars=0.3, flags=0.25,
    left=[(0, 1.0, 'san'), (1.0, 7.0, 'houses'), (7.0, 9.6, 'pho'), (9.6, 11.4, 'pho song'), (11.4, 13.2, 'quang truong'), (13.2, 14.3, 'pho song'), (14.3, 18.385, 'cau'), (18.385, 19, 'thu thiem')],
    right=[(0, 7.0, 'houses'), (7.0, 9.0, 'pho'), (9.0, 14.3, 'song'), (14.3, 18.385, 'cau'), (18.385, 19, 'thu thiem')],
    parts=[
        (0, 2, dict(name='Quảng trường Quách Thị Trang', people=1.3)), (2, 4, dict(name='Lê Lợi', props=dict(planter=0.8, bench=0.4, parked=0.8, umbrella=0.3), people=1.1, banners=True)), (4, 6, dict(name='Pasteur')),
        (6, 7, dict(name='Lê Thánh Tôn', props=dict(planter=0.8, bench=0.5, parked=0.3), lamps='lamp_classic')),
        (7, 9, dict(name='Nguyễn Huệ', trees=[('cau', 0.7), ('me', 0.3)], gap=21, rows=2, props=WALK, people=1.9, cars=0.0, banners=True, lamps='lamp_classic')),
        (9, 14, dict(name='Tôn Đức Thắng', trees=[('cau', 0.4), ('phuong', 0.6)], props=QUAY, people=1.2, cars=0.15)),
        (14, 18.675, dict(name='Cầu Ba Son', trees=[], props={}, cars=0.0, fence='guard')), (18.675, 19, dict(name='Thủ Thiêm', props=QUAY, people=1.0, cars=0.1, trees=[('cau', 0.6), ('phuong', 0.4)]))],
    marks=[('ben_thanh', 'corner', 0, 14), ('bach_hoa', 'right', 2.55, 4), ('city_hall', 'left', 6.97, 13, 24), ('khach_san', 'right', 8.13, 8), ('quang_truong', 'left', 8.24, 8), ('kho_bac', 'right', 8.86, 9), ('khach_san_song', 'left', 10.40, 6)],
    free=[
        ('ga ben thanh', 'left', 0.42, 17, 0, 24), ('den sen', 'left', 8.05, 3.0, 0, 0), ('den sen', 'right', 8.05, 3.0, 0, 0), ('dai phun', 'left', 8.48, 5.4, 0, 0), ('dai phun', 'right', 8.48, 5.4, 0, 0), ('den sen', 'left', 8.62, 3.0, 0, 0),
        ('den sen', 'right', 8.62, 3.0, 0, 0), ('khung anh', 'left', 8.34, 2.0, 0, 0), ('khung anh', 'right', 8.70, 2.0, 0, 0), ('den sen', 'left', 8.90, 3.0, 0, 0), ('den sen', 'right', 8.96, 3.0, 0, 0), ('tuong', 'left', 12.45, 24, 0, 16),
        ('ben tau', 'right', 10.62, -1.2, 180, 0), ('river_bus', 'off', 10.75, 26), ('river_bus', 'off', 11.6, 70), ('river_bus', 'off', 13.4, 48), ('sampan', 'off', 10.2, 60), ('sampan', 'off', 12.6, 34), ('river_bus', 'in', 18.16, 90), ('river_bus', 'off', 18.2, 130),
        ('cau ba son', 'on', 18.375), *(('tru cau', 'on', x) for x in (14.75, 15.3, 15.8, 16.5, 17.3, 18.06, 18.47, 18.53, 18.59))],
    giants=[('thap le loi', 1, 2.86, 52, 0), ('thap doi', -1, 8.58, 66, 0), ('toa-68', 1, 8.80, 74, 20), ('thap khach san', -1, 11.0, 62, 0), ('thap me linh', -1, 12.0, 78, 20), ('toa-81', -1, 18.30, 430, 20),
            ('thap doi', -1, 14.9, 120, 10), ('thap khach san', -1, 15.5, 175, 30), ('thap doi', -1, 16.4, 210, 40)],
    gantries=[('bien nguyen hue', 5.45), ('bien cau', 13.35), ('bien thu thiem', 18.72)],
    stands=[      # who sells where, one beside the other
        (0.30, -1, 4.6, ['nuoc_mia', 'trai_cay', 'hoa']), (2.2, -1, 4.4, ['banh_trang', 'kem', 'tra_sua']), (4.3, -1, 4.4, ['hu_tieu', 'com_hop']), (8.10, -1, 4.6, ['tra_sua', 'kem', 'hoa', 'banh_trang']), (8.19, 1, 4.6, ['ca_vien', 'nuoc_mia', 'kem']),
        (8.40, 1, 4.6, ['banh_trang', 'xien_nuong', 'hoa']), (8.55, -1, 4.6, ['kem', 'sach_cu', 'tra_sua']), (8.66, 1, 4.6, ['nuoc_mia', 'trai_cay', 'ganh']), (8.78, -1, 4.6, ['ca_vien', 'banh_trang', 'kem']), (8.92, -1, 4.6, ['hoa', 'tra_sua']),
        (10.25, 1, 4.2, ['kem', 'nuoc_mia', 'banh_trang']), (10.85, 1, 4.2, ['ca_vien', 'ganh', 'tra_sua']), (12.2, 1, 4.2, ['kem', 'hoa', 'xien_nuong'])],
    room=V.ROOM, sells={'banh_trang': ('sitting lady', 'cook'), 'xien_nuong': ('cook',), 'ganh': ('vendor',), 'tra_sua': ('denim skirt', 'cook'), 'hoa': ('vendor', 'books'), 'sach_cu': ('sitting', 'student')},
    crowd={'ao dai': 0.9, 'tourist': 1.4, 'dress': 1.3, 'denim skirt': 1.3, 'phone': 1.3, 'guitar': 0.3, 'student': 0.5, 'student girl': 0.4, 'guard': 0.12, 'boy': 0.7, 'girl': 0.7, 'grandfather': 0.4, 'sign': 0.2, 'flag girl': 0.4, 'marshal': 0.15},
    skyline=[(2.1, 4.0, -1, 4, (36, 70), (44, 100), 0), (2.1, 3.9, 1, 3, (60, 120), (60, 130), 2), (4.1, 6.8, -1, 4, (40, 80), (40, 90), 0), (8.1, 8.9, 1, 5, (50, 120), (60, 150), 2), (8.1, 8.9, -1, 5, (45, 100), (60, 150), 1), (9.8, 12.8, -1, 5, (60, 140), (50, 130), 1),
             (13.2, 14.3, -1, 4, (95, 137), (36, 90), 1), (18.42, 18.95, -1, 6, (60, 120), (50, 150), 2), (18.42, 18.95, 1, 6, (50, 110), (50, 150), 1)],
    own={
        **V.ALL, 'cau ba son': cau, 'tru cau': tru_cau, 'tuong': tuong, 'den sen': den_sen, 'dai phun': dai_phun, 'khung anh': khung_anh, 'ga ben thanh': ga_ben_thanh, 'ben tau': ben_tau,
        'bien nguyen hue': sign('LÊ THÁNH TÔN\nNGUYỄN HUỆ', 23.0, 'ĐỒNG KHỞI'), 'bien cau': sign('CẦU BA SON\nTHỦ THIÊM', 24.0, 'NGUYỄN HỮU CẢNH'), 'bien thu thiem': sign('THỦ THIÊM\nTRẦN BẠCH ĐẰNG', 25.0, 'MAI CHÍ THỌ')})
