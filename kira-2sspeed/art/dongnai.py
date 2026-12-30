"""What stands along the road from Xuân Lộc to the mountain Chứa Chan: the high school with its gate, the market of Gia Ray, the railway from north to south that the road
crosses, the cable car up the mountain, and the pagoda half way up. Metres; +y looks at the road. Simplified from how the places are generally known."""
import numpy as np

import landmarks
from dalat import cabin, roofed
from facades import mix
from places import Big, galleries, shrunk, stalls, steps
from roadside import bar, letters, plate, rod_, up
from shape import slab, tube
from wild import rock

BLUE, RED, IRON, GRAVEL = 0x1f5fa8, 0xc4242b, 0x7b6a5e, 0x7d766c


def thpt_xuan_loc():
    """The school: three floors of open corridors in cream and blue, a higher middle with its name, the flag in front."""
    s = Big(72, 551)
    s.dirt = 0.25
    W, T = 0xf6efdc, 0x2f74b5
    galleries(s, 0, 28, 0.3, 3, 3.8, 0, W, T)
    galleries(s, 44, 72, 0.3, 3, 3.8, 0, W, T)
    for x0, x1 in ((0, 28), (44, 72)):
        s.box(x0, x1, -3, 0.35, 11.7, 12.6, 'plaster', 0xf7f7f3, low=True)
        s.box(x0, x1, -3.4, 0.9, 12.6, 12.9, 'plaster', 0xb4452f, low=True)
    s.block(28, 44, 0, 15.6, 1.6, W)
    s.quad((30, 1.64, 0.6), (42, 1.64, 0.6), (42, 1.64, 4.2), (30, 1.64, 4.2), 'glass', 0x1d2c36)
    for f in range(2):
        for i in range(4):
            s.window(29.6 + 3.3 * i, 32.2 + 3.3 * i, 5.6 + 3.8 * f, 8.0 + 3.8 * f, 0xf4f6f5, 2, 2, 0.15, 1.62, T)
    s.box(28.6, 43.4, 1.6, 5.0, 4.4, 5.0, 'plaster', T, low=True)
    for q in np.linspace(29.4, 42.6, 4):
        s.box(q - 0.3, q + 0.3, 4.2, 4.8, 0, 4.4, 'plaster', 0xf7f7f3)
    s.text(28.6, 43.4, 13.0, 15.0, 1.7, 'TRƯỜNG THPT XUÂN LỘC', 0xf7f7f3, 0xc4242b, 'sans')
    s.box(27.4, 44.6, -1, 2.4, 15.6, 16.2, 'plaster', T, low=True)
    steps(s, 30, 42, 5.0, 4)
    s.bar((36, 9.0, 0), (36, 9.0, 12.5), 0.07, 'metal', 0xd8dcde)
    for j in range(7):
        a, b = 36 - 0.4 * j, 36 - 0.4 * (j + 1)
        s.quad((a, 9 + 0.14 * np.sin(j), 10.6), (b, 9 + 0.14 * np.sin(j + 1), 10.6), (b, 9 + 0.14 * np.sin(j + 1), 12.4), (a, 9 + 0.14 * np.sin(j), 12.4), 'cloth', 0xd8201c)
    s.h = 16.2
    return shrunk(s, 1.7)


def cho_gia_ray():
    """The market hall of Gia Ray: a wide gable of blue tin over a row of stalls."""
    s = Big(46, 552)
    s.dirt = 0.5
    s.block(0, 46, 0, 8.2, -3.0, 0xefe6cc)
    s.box(0, 46, -3, 0.2, 7.6, 8.4, 'plaster', BLUE, low=True)
    for q in np.linspace(0.4, 45.6, 11):
        s.box(q - 0.3, q + 0.3, -0.4, 0.2, 0, 7.6, 'plaster', 0xf4ecd4)
    stalls(s, 0.8, 45.2, 4.0, 0.0)
    s.box(0, 46, 0, 2.6, 4.3, 4.5, 'metal', 0xc8452e, low=True)
    for i in range(6):      # the gable, step by step
        a = 7 + 2.6 * i
        s.box(a, 46 - a, -1.0, 0.1, 8.4 + 0.75 * i, 9.15 + 0.75 * i, 'plaster', 0xf4ecd4, low=i in (0, 5))
    s.text(13, 33, 8.7, 11.0, 0.16, 'CHỢ GIA RAY', 0xf4ecd4, RED, 'sans')
    s.h = 12.9
    return shrunk(s, 1.6)


landmarks.ALL.update({'thpt_xuan_loc': thpt_xuan_loc, 'cho_gia_ray': cho_gia_ray})


def cong_truong(w=17.0):
    """The gate of the school beside the road: two posts, a beam with the name, a fence to either side."""
    out = [bar(s * w / 2 - 0.7, s * w / 2 + 0.7, -0.7, 0.7, 0, 5.6, 0xf4efe0, 0.05) for s in (1, -1)] + [bar(-w / 2 - 1.2, w / 2 + 1.2, -0.5, 0.5, 4.4, 6.2, BLUE, 0.05), bar(-w / 2 - 1.6, w / 2 + 1.6, -0.9, 0.9, 6.2, 6.5, 0xb4452f)]
    out += letters('TRƯỜNG THPT XUÂN LỘC', 0.95, 0xffffff, (0, 0.52, 5.45), width=w * 0.92) + letters('SỞ GIÁO DỤC VÀ ĐÀO TẠO ĐỒNG NAI', 0.36, 0xffe27a, (0, 0.52, 4.72), width=w * 0.6)
    for s in (1, -1):
        out += [bar(min(s * w / 2, s * (w / 2 + 14)), max(s * w / 2, s * (w / 2 + 14)), -0.15, 0.15, 0, 0.7, 0xe9e2cd), bar(min(s * w / 2, s * (w / 2 + 14)), max(s * w / 2, s * (w / 2 + 14)), -0.03, 0.03, 1.9, 1.97, BLUE)]
        out += [bar(s * (w / 2 + 0.6 + 0.45 * i) - 0.02, s * (w / 2 + 0.6 + 0.45 * i) + 0.02, -0.02, 0.02, 0.7, 2.1, BLUE) for i in range(30)]
        # The gate stands open.
        out += [bar(s * w / 2 - s * 0.8 - 0.03, s * w / 2 - s * 0.8 + 0.03, -5.0 + 0.4 * i, -4.95 + 0.4 * i, 0.1, 2.5, 0xe4e6e6) for i in range(11)]
    return out


def rails(x0, x1, sleepers=True):
    """A metre-gauge track along x; the rails lie level with the road."""
    out = [bar(x0, x1, y - 0.035, y + 0.035, -0.12, 0.025, IRON) for y in (-0.5, 0.5)]
    if sleepers:
        out += [slab([(-2.1, -0.75), (2.1, -0.75), (1.25, -0.16), (-1.25, -0.16)], x0, x1, GRAVEL)] + [bar(x - 0.11, x + 0.11, -0.95, 0.95, -0.18, -0.10, 0x8d8a82) for x in np.arange(x0 + 0.3, x1, 0.75)]
    return out


def duong_ngang():
    """The level crossing: two rails in the asphalt, white and red barriers that stand open, lamps, the keeper's hut."""
    out = rails(-12.5, 12.5, False) + [bar(-12.5, 12.5, a, b, 0.004, 0.012, 0x6d6a66) for a, b in ((-1.5, -0.62), (-0.38, 0.38), (0.62, 1.5))] + rails(12.5, 46) + rails(-46, -12.5)
    for s in (1, -1):
        y, x = s * 5.2, s * 12.4
        out += [bar(x - 0.25, x + 0.25, y - 0.25, y + 0.25, 0, 1.2, 0xe9b51e)]
        n = 9
        out += [rod_((x - s * 0.10 * i, y, 1.0 + 0.92 * i), (x - s * 0.10 * (i + 1), y, 1.0 + 0.92 * (i + 1)), 0.075, (0xd0281c, 0xf4f4f0)[i % 2], 6) for i in range(n)]
        out += [bar(x + s * 1.1 - 0.06, x + s * 1.1 + 0.06, y - 0.06, y + 0.06, 0, 3.6, 0x3a3f43), bar(x + s * 1.1 - 0.75, x + s * 1.1 + 0.75, y + s * 0.02 - 0.05, y + s * 0.02 + 0.05, 2.5, 3.0, 0x17181a)]
        out += [up([(-0.03, 0.02), (-0.02, 0.17), (0.03, 0.17), (0.04, 0.02)], 0xd8281c, (0, 0, 0), 10).moved(np.array([[1, 0, 0], [0, 0, s], [0, -s, 0]], float), (x + s * 1.1 + k, y + s * 0.09, 2.75)) for k in (-0.45, 0.45)]
        for t in (0.6, -0.6):      # the cross that says: a train
            c, d = np.cos(t), np.sin(t)
            out.append(slab([(-0.85 * c - 0.08 * d, 3.4 - 0.85 * d + 0.08 * c), (-0.85 * c + 0.08 * d, 3.4 - 0.85 * d - 0.08 * c), (0.85 * c + 0.08 * d, 3.4 + 0.85 * d - 0.08 * c), (0.85 * c - 0.08 * d, 3.4 + 0.85 * d + 0.08 * c)],
                            -0.03, 0.03, 0xf0f0ea).moved(np.array([[0, 1, 0], [1, 0, 0], [0, 0, 1]], float), (x + s * 1.1, y + s * 0.1, 0)))
    out += [bar(15.0, 18.6, 3.4, 7.0, -0.4, 2.9, 0xf0d98a), bar(14.6, 19.0, 3.0, 7.4, 2.9, 3.1, 0xa8452e), bar(14.96, 15.0, 4.2, 5.8, 1.1, 2.3, 0x23323a)]
    return out


def tau():
    """The train that waits at the signal: a red and blue engine with four carriages, along x, its nose at x = 0."""
    out = rails(-6, 96)
    floor = 1.0
    out += [slab([(-1.4, floor), (1.4, floor), (1.4, 3.3), (0.9, 3.75), (-0.9, 3.75), (-1.4, 3.3)], 1.2, 15.6, RED, 0, 0.03), slab([(-1.38, floor), (1.38, floor), (1.25, 2.6), (-1.25, 2.6)], 0.0, 1.3, RED, 0, 0.03)]
    out += [bar(0.2, 15.6, s * 1.41 - 0.012, s * 1.41 + 0.012, 1.7, 2.2, 0xf2d23a) for s in (1, -1)] + [bar(1.17, 1.2, -1.1, 1.1, 2.7, 3.35, 0x1d2830), bar(1.2, 15.6, -1.42, 1.42, 1.0, 1.35, 0x1f4f94)]
    out += [bar(1.6, 2.8, s * 1.41 - 0.012, s * 1.41 + 0.012, 2.4, 3.15, 0x1d2830) for s in (1, -1)] + [bar(4 + 1.6 * i, 5.2 + 1.6 * i, s * 1.41 - 0.01, s * 1.41 + 0.01, 2.45, 3.1, 0x7c1c1a) for i in range(6) for s in (1, -1)]
    for i in range(4):
        x0 = 16.6 + 19.6 * i
        out += [slab([(-1.4, floor), (1.4, floor), (1.4, 3.2), (0.8, 3.75), (-0.8, 3.75), (-1.4, 3.2)], x0, x0 + 19, 0x20508f, 0, 0.03)]
        for s in (1, -1):
            out += [bar(x0, x0 + 19, s * 1.41 - 0.01, s * 1.41 + 0.01, 1.25, 1.75, RED), bar(x0, x0 + 19, s * 1.41 - 0.01, s * 1.41 + 0.01, 2.95, 3.1, 0xf0f0ec)]
            out += [bar(x0 + 1.8 + 1.55 * k, x0 + 2.8 + 1.55 * k, s * 1.415 - 0.01, s * 1.415 + 0.01, 1.95, 2.8, 0x22303a) for k in range(11)]
    for x in [2.5, 4.5, 11.5, 13.5] + [16.6 + 19.6 * i + k for i in range(4) for k in (2.2, 4.2, 14.8, 16.8)]:
        out += [bar(x - 0.42, x + 0.42, s * 0.55 - 0.07, s * 0.55 + 0.07, 0.05, 0.9, 0x2b2c2e, 0.12) for s in (1, -1)]
    return out + [bar(1, 95, -1.0, 1.0, 0.75, 1.0, 0x2b2c2e)]


def ga_gia_ray():
    """The little yellow station."""
    out = [bar(-11, 11, -3.5, 3.5, 0, 0.5, 0xa39c8c), bar(-10, 10, -3, 2.4, 0.5, 4.6, 0xeec66a)] + roofed(-10, 10, -3, 3.4, 4.6, 2.3, 0xa8452e, 0.9, 0xeec66a)
    out += [bar(x - 0.7, x + 0.7, 2.4, 2.46, z0, z1, 0x3e6a52) for x, z0, z1 in ((-7.5, 1.6, 3.4), (-4, 0.5, 3.2), (0, 0.5, 3.4), (4, 0.5, 3.2), (7.5, 1.6, 3.4))] + [bar(x - 0.13, x + 0.13, 3.4, 3.66, 0.5, 4.6, 0xf4efe0) for x in np.linspace(-9.6, 9.6, 6)]
    return out + plate('GA GIA RAY', 5.4, 1.0, (0, 3.9, 5.1), BLUE, 0xffffff, 0xffffff)


def cap_treo_nui(long=430.0):
    """The cable car up the mountain, away from the road: pylons, two ropes, cabins."""
    x = np.linspace(0, long, 60)
    f = lambda q: np.interp(q, (0, 60, 120, 175, 235, 330, long), (9, 66, 137, 196, 216, 246, 262)) - 3.0 * np.abs(np.sin(np.asarray(q) / long * np.pi * 7))      # it follows the slope
    out = [tube(np.c_[x, np.full(60, y), f(x)], 0.06, 0x3a4044, 0, 4) for y in (2.6, -2.6)]
    for i in range(1, 8):
        c = long / 7 * i
        z = float(f(c))
        out += [slab([(-1.2, z - 30), (1.2, z - 30), (0.4, z + 0.5), (-0.4, z + 0.5)], c - 0.5, c + 0.5, 0xd5dadb), bar(c - 0.4, c + 0.4, -3.2, 3.2, z + 0.3, z + 0.9, BLUE)]
    out += [q for i, a in enumerate(np.linspace(26, long - 14, 14)) for q in cabin((a, 2.6 if i % 2 else -2.6, float(f(a))), (0xd8332a, 0xe9b820, 0x2f7a4a, 0x2c62b0)[i % 4])]
    return [q.moved(np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1]], float), (0, 0, 0)) for q in out]


def ga_nui():
    """The valley station of the cable car: a glass hall under a swept roof, the name above it, steps in front."""
    out = [bar(-21, 21, -9, 9, 0, 0.8, 0xb7b0a0, 0.05), bar(-19, 19, -8, 5, 0.8, 7.2, 0xf1ede2), bar(-17.5, 17.5, 5, 5.05, 1.2, 6.4, 0x2a4f66)]
    out += [bar(x - 0.22, x + 0.22, 4.95, 5.5, 0.8, 7.2, 0xf6f4ec) for x in np.linspace(-18, 18, 10)]
    a = np.linspace(-1, 1, 15)
    out += [slab([(q * 13.0, 8.6 + 1.7 * q * q) for q in a] + [(q * 13.0, 9.1 + 1.7 * q * q) for q in a[::-1]], -22, 22, 0xc23a2a, 0, 0.04)]
    out += [rod_((x, y, 0.8), (x, y * 1.35, 8.9), 0.2, 0xe6e2d6, 8) for x in (-20, -10, 10, 20) for y in (7.6,)]
    out += [bar(-13, 13, 6.6, 6.9, 6.0, 8.5, 0xf6f4ec, 0.04)] + letters('CÁP TREO NÚI CHỨA CHAN', 1.15, RED, (0, 6.92, 7.5), width=24) + letters('CHÙA GIA LÀO - BỬU QUANG TỰ', 0.5, 0x7a4a1c, (0, 6.92, 6.5), width=16)
    return out + [bar(-9, 9, 9 + 0.5 * i, 9.5 + 0.5 * i, 0, 0.8 - 0.2 * i, 0xc7c0b0) for i in range(4)]


def chua_gia_lao():
    """The pagoda on the mountain: two sweeping roofs in red and gold on a terrace, seen from the road below."""
    out = [bar(-17, 17, -10, 12, -14, 0, 0xb3a892), bar(-17, 17, 11.8, 12, 0, 1.0, 0xe9dcc0), bar(-11, 11, -6, 6, 0, 6.0, 0xe9b84a)]
    for w, d, z in ((14.5, 9.0, 6.0), (9.5, 6.4, 10.6)):
        a = np.linspace(-1, 1, 13)
        out.append(slab([(q * d, z + 0.9 * q * q * q * q) for q in a] + [(q * d * 0.45, z + 3.3 - 0.8 * abs(q)) for q in a[::-1]], -w, w, 0xb23a26, 0, 0.05))
    out += [bar(-7.5, 7.5, -4.4, 4.4, 8.6, 10.8, 0xe9b84a)] + [up([(0, 0.4), (6, 0.4)], 0xb0281e, (x, 6.6, 0), 8) for x in (-9.5, -5.5, -2, 2, 5.5, 9.5)]
    # The Buddha on his lotus, white.
    out += [up([(0, 2.6), (1.2, 3.2), (1.8, 2.4)], 0xf4e6d2, (22, 4, 0), 14), up([(1.8, 2.5), (3.2, 2.2), (4.6, 1.5), (6.6, 1.2), (7.3, 0.55)], 0xf7f7f2, (22, 4, 0), 14), up([(7.1, 0.45), (7.9, 0.85), (8.9, 0.75), (9.4, 0.3), (9.7, 0.05)], 0xf7f7f2, (22, 4, 0), 12)]
    return out


def da_chong(seed):
    """Boulders of granite in a heap, as they lie all over this mountain."""
    rng = np.random.default_rng(seed)
    out = []
    for k, z in ((2.6, 0), (2.0, 0.2), (1.5, 1.7), (1.2, 0.1), (0.9, 0.0)):
        at = (*rng.normal(0, 2.2, 2), z)      # one place for all faces of a boulder
        out += [q.moved(np.diag([k, k, k * 0.9]), at) for q in rock(int(rng.integers(900)))]
    return out
