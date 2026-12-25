"""Buildings that tell you which street you are on. All have stood there for ninety years or more;
simplified from how they look from the street, and built with the parts of facades.py."""
from facades import *

WHITE, CREAM = 0xf3eee0, 0xf0e2b8


class Big(Front):
    """A wide front with towers and domes. `y` moves the wall forwards for what follows."""

    def __init__(s, w, seed):
        super().__init__(w, seed)
        s.dirt = 0.35

    def block(s, x0, x1, z0, z1, y, col, mat='plaster', back=None):
        """A body with its own front plane; also the game's box."""
        s.box(x0, x1, back if back is not None else -6, y, z0, z1, mat, col, low=True)

    def arch(s, m, w, z0, z1, y, trim, inner='glass', col=0x1c2226, deep=0.5, ring=0.22, wall=None):
        """Dark opening with a round head and a moulded ring, laid on the wall at depth y."""
        r = w / 2
        zc = z1 - r
        k = np.linspace(0, np.pi, 19)
        e = y + 0.012
        s.quad((m - r, e, z0), (m + r, e, z0), (m + r, e, zc), (m - r, e, zc), inner, col)
        for u, v in zip(k, k[1:]):
            p, q = (m + r * np.cos(u), e, zc + r * np.sin(u)), (m + r * np.cos(v), e, zc + r * np.sin(v))
            s.quad((m, e, zc), p, q, (m, e, zc), inner, col)
            a, b = [(m + (r + ring) * np.cos(t), y + 0.10, zc + (r + ring) * np.sin(t)) for t in (u, v)]
            p2, q2 = [(m + r * np.cos(t), y + 0.10, zc + r * np.sin(t)) for t in (u, v)]
            s.quad(p2, a, b, q2, 'plaster', trim)
            s.quad(p, p2, q2, q, 'plaster', trim)
        for x in (m - r - ring, m + r):
            s.box(x, x + ring, y, y + 0.10, z0, zc, 'plaster', trim)
        s.box(m - 0.16, m + 0.16, y, y + 0.18, z1 - 0.05, z1 + ring + 0.15, 'plaster', trim)
        if inner == 'glass':
            for x in np.linspace(m - r, m + r, 5)[1:-1]:
                s.box(x - 0.03, x + 0.03, y + 0.01, y + 0.05, z0, zc + np.sqrt(max(0, r * r - (x - m) ** 2)), 'paint', 0xe8e2d0)
            for z in np.arange(z0 + 1.0, zc + 0.2, 1.0):
                s.box(m - r, m + r, y + 0.01, y + 0.05, z, z + 0.05, 'paint', 0xe8e2d0)

    def column(s, x, z0, z1, r, y, col):
        a = np.linspace(-np.pi / 2, np.pi / 2, 9)
        for u, v in zip(a, a[1:]):
            p, q = (x + r * np.sin(u), y + r * np.cos(u)), (x + r * np.sin(v), y + r * np.cos(v))
            s.quad((*p, z0 + 0.3), (*q, z0 + 0.3), (*q, z1 - 0.35), (*p, z1 - 0.35), 'plaster', col)
        s.box(x - r * 1.35, x + r * 1.35, y - 0.1, y + r * 1.35, z0, z0 + 0.3, 'plaster', col)
        s.box(x - r * 1.45, x + r * 1.45, y - 0.1, y + r * 1.45, z1 - 0.35, z1, 'plaster', col)

    def cornice(s, x0, x1, z, y, col, h=0.7, dentils=True):
        s.box(x0 - 0.15, x1 + 0.15, y - 1, y + 0.25, z, z + h * 0.4, 'plaster', col)
        if dentils:
            for q in np.arange(x0, x1, 0.45):
                s.box(q, q + 0.22, y, y + 0.42, z + h * 0.25, z + h * 0.5, 'plaster', col)
        s.box(x0 - 0.35, x1 + 0.35, y - 1, y + 0.60, z + h * 0.5, z + h, 'plaster', col, low=True)

    def balustrade(s, x0, x1, z, y, col, h=1.0):
        for q in np.arange(x0 + 0.2, x1 - 0.1, 0.34):
            s.box(q - 0.07, q + 0.07, y - 0.12, y + 0.02, z, z + h * 0.8, 'plaster', col)
        s.box(x0, x1, y - 0.2, y + 0.08, z + h * 0.8, z + h, 'plaster', col)

    def gable(s, x0, x1, z, h, y, col, trim, mat='plaster'):
        m = (x0 + x1) / 2
        s.quad((x0, y, z), (x1, y, z), (m, y, z + h), (m, y, z + h), mat, col)
        n = 14
        for a, b in ((x0 - 0.3, m), (x1 + 0.3, m)):
            for i in range(n):
                u, v = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
                z0, z1 = z + h * i / n, z + h * (i + 1) / n
                q = [(u, y + 0.3, z0), (v, y + 0.3, z1), (v, y + 0.3, z1 + 0.45), (u, y + 0.3, z0 + 0.45)]
                s.quad(*q, 'plaster', trim)
        s.low.append(('gable', x0, x1, y, z, z + h))

    def roof(s, x0, x1, z0, z1, y0, y1, col, inset=0.0, dark=0x3a302a):
        """Tiled slope rising from y0 back to y1; `inset` cuts the ends to a hip."""
        n, m = max(8, int((x1 - x0) / 0.45)), max(6, int((z1 - z0) / 0.32))
        for j in range(m):
            t0, t1 = j / m, (j + 1) / m
            a, b = x0 + inset * t0, x1 - inset * t0
            for i in range(n):
                p, q = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
                s.quad((p, y0 + (y1 - y0) * t0 + 0.06, z0 + (z1 - z0) * t0), (q, y0 + (y1 - y0) * t0 + 0.06, z0 + (z1 - z0) * t0),
                       (q, y0 + (y1 - y0) * t1, z0 + (z1 - z0) * t1), (p, y0 + (y1 - y0) * t1, z0 + (z1 - z0) * t1), 'tile', mix(col, dark, s.r.uniform(0, 0.45)))
        s.low.append(('hip', x0, x1, y0, y1, z0, z1, inset))

    def spire(s, m, r, z0, z1, y, col, sides=8, bulge=0.0, mat='tile'):
        """Pointed (or, with bulge, domed) roof on a tower."""
        k = 16
        prof = []
        for i in range(k + 1):
            t = i / k
            prof.append((r * ((1 - t) if not bulge else np.sqrt(max(0, 1 - t ** 2)) ** bulge), z0 + (z1 - z0) * t))
        a = np.linspace(0, 2 * np.pi, (24 if bulge else sides) + 1) + np.pi / sides
        for (r0, p0), (r1, p1) in zip(prof, prof[1:]):
            for u, v in zip(a, a[1:]):
                s.quad((m + r0 * np.cos(u), y + r0 * np.sin(u), p0), (m + r0 * np.cos(v), y + r0 * np.sin(v), p0), (m + r1 * np.cos(v), y + r1 * np.sin(v), p1), (m + r1 * np.cos(u), y + r1 * np.sin(u), p1), mat, mix(col, 0x202428, s.r.uniform(0, 0.25)))
        s.low.append(('dome' if bulge else 'spire', m, r, y, z0, z1, bulge, sides))

    def clock(s, m, z, r, y):
        a = np.linspace(0, 2 * np.pi, 33)
        for u, v in zip(a, a[1:]):
            s.quad((m, y + 0.05, z), (m + r * np.cos(u), y + 0.05, z + r * np.sin(u)), (m + r * np.cos(v), y + 0.05, z + r * np.sin(v)), (m, y + 0.05, z), 'paint', 0xf6f3e8)
            s.quad((m + r * np.cos(u), y + 0.08, z + r * np.sin(u)), (m + r * 1.14 * np.cos(u), y + 0.08, z + r * 1.14 * np.sin(u)), (m + r * 1.14 * np.cos(v), y + 0.08, z + r * 1.14 * np.sin(v)), (m + r * np.cos(v), y + 0.08, z + r * np.sin(v)), 'paint', 0x2b2622)
        for k in range(12):
            q = k * np.pi / 6
            s.bar((m + r * 0.78 * np.cos(q), y + 0.07, z + r * 0.78 * np.sin(q)), (m + r * 0.94 * np.cos(q), y + 0.07, z + r * 0.94 * np.sin(q)), r * 0.025, 'paint', 0x1a1816)
        # Ten past ten, mirrored because x runs to the left.
        for q, l_, t in ((np.radians(150), 0.52, 0.045), (np.radians(30), 0.76, 0.032)):
            s.bar((m, y + 0.09, z), (m + r * l_ * np.cos(q), y + 0.09, z + r * l_ * np.sin(q)), r * t, 'paint', 0x141210)

    def text(s, x0, x1, z0, z1, y, words, bg, fg, face='serif'):
        s.boards.append((x0, z0, x1, z1, y, (words, '', bg, fg, bg, face)))

    def shuttered(s, m, w, z0, z1, y, trim, green, head='flat'):
        s.quad((m - w / 2, y + 0.01, z0), (m + w / 2, y + 0.01, z0), (m + w / 2, y + 0.01, z1), (m - w / 2, y + 0.01, z1), 'glass', 0x1d2529)
        for a, b in ((m - w / 2, m), (m, m + w / 2)):
            if s.r.random() < 0.75:
                s.louvre(a, b, z0, z1, y + 0.02, green)
        for a, b, c, d in ((m - w / 2 - 0.2, m - w / 2, z0, z1), (m + w / 2, m + w / 2 + 0.2, z0, z1), (m - w / 2 - 0.35, m + w / 2 + 0.35, z1, z1 + 0.25), (m - w / 2 - 0.3, m + w / 2 + 0.3, z0 - 0.18, z0)):
            s.box(a, b, y, y + 0.14, c, d, 'plaster', trim)
        if head == 'arc':
            k = np.linspace(0, np.pi, 11)
            for u, v in zip(k, k[1:]):
                s.quad((m, y + 0.12, z1 + 0.25), (m + (w / 2 + 0.35) * np.cos(u), y + 0.12, z1 + 0.25 + 0.55 * np.sin(u)), (m + (w / 2 + 0.35) * np.cos(v), y + 0.12, z1 + 0.25 + 0.55 * np.sin(v)), (m, y + 0.12, z1 + 0.25), 'plaster', trim)
        elif head == 'peak':
            s.quad((m - w / 2 - 0.4, y + 0.14, z1 + 0.25), (m + w / 2 + 0.4, y + 0.14, z1 + 0.25), (m, y + 0.14, z1 + 0.95), (m, y + 0.14, z1 + 0.95), 'plaster', trim)


def city_hall():
    """Trụ sở UBND TP.HCM (1909): cream and white, red roofs, belfry over the middle."""
    s = Big(76, 11)
    W, C, G, R = 0xf0dca6, 0xf8f3e6, 0x6b7f74, 0xa2503a
    m = 38
    s.block(0, 76, 0, 13.5, 0, W)
    for i in range(15):
        x = 76 * (i + 0.5) / 15
        if 28.5 < x < 47.5 or x < 9.5 or x > 66.5:
            continue
        s.arch(x, 2.7, 0.4, 5.0, 0, C)
        s.shuttered(x, 1.9, 7.4, 11.2, 0, C, G, 'arc')
        s.balustrade(x - 1.6, x + 1.6, 6.3, 0.5, C)
        for q in (x - 2.45, x + 2.45):
            s.column(q, 6.4, 12.4, 0.30, 0.1, C)
    s.box(0, 76, 0, 0.35, 5.7, 6.3, 'plaster', C, low=True)
    s.cornice(0, 76, 12.7, 0, C, 0.9)
    s.balustrade(0, 76, 13.6, 0.2, C)
    s.roof(9, 67, 14.2, 18.6, -1.0, -6, R)
    for a, b in ((0, 9.5), (66.5, 76)):      # end pavilions
        s.block(a, b, 0, 15.6, 1.6, W)
        c = (a + b) / 2
        for x in (c - 2.6, c + 2.6):
            s.arch(x, 2.6, 0.4, 5.0, 1.6, C)
        s.arch(c, 3.4, 6.9, 12.4, 1.6, C)
        for x in (a + 0.6, b - 0.6):
            s.column(x, 6.4, 14.2, 0.42, 1.7, C)
        s.box(a, b, 1.6, 1.95, 5.7, 6.3, 'plaster', C)
        s.cornice(a, b, 14.6, 1.6, C, 1.0)
        s.roof(a - 0.2, b + 0.2, 15.6, 22.5, 1.4, -3.0, R, 3.6)
        s.box(c - 1.4, c + 1.4, 1.0, 1.9, 15.8, 19.0, 'plaster', C, low=True)
        s.arch(c, 1.7, 16.2, 18.6, 1.9, C)
    s.block(28.5, 47.5, 0, 17.0, 2.6, W)      # centre
    for x in (32.2, 38, 43.8):
        s.arch(x, 3.5, 0.4, 5.3, 2.6, C)
        s.arch(x, 3.2, 7.0, 13.4, 2.6, C)
    for x in (29.4, 35.1, 40.9, 46.6):
        s.column(x, 6.4, 15.4, 0.5, 2.8, C)
    s.box(28.5, 47.5, 2.6, 3.0, 5.7, 6.3, 'plaster', C)
    s.balustrade(29, 47, 6.3, 3.6, C)
    s.cornice(28.5, 47.5, 15.8, 2.6, C, 1.2)
    s.gable(32.0, 44.0, 17.0, 4.2, 2.7, W, C)
    s.roof(28.3, 32.4, 17.0, 23.5, 2.2, -2.0, R, 1.9)
    s.roof(43.6, 47.7, 17.0, 23.5, 2.2, -2.0, R, 1.9)
    s.block(34.4, 41.6, 17.0, 27.2, 0.6, W)      # belfry
    s.clock(m, 23.4, 1.5, 0.65)
    s.cornice(34.4, 41.6, 26.4, 0.6, C, 0.9)
    s.block(35.3, 40.7, 27.2, 32.0, 0.0, W)
    s.arch(m, 2.4, 27.8, 31.4, 0.0, C, 'plaster', 0x2a2620)
    for x in (35.7, 40.3):
        s.column(x, 27.3, 31.8, 0.30, 0.1, C)
    s.cornice(35.3, 40.7, 31.6, 0.0, C, 0.7)
    s.spire(m, 2.7, 32.3, 36.2, -2.2, 0x6d7a78, 8, 0.9)
    s.spire(m, 0.45, 36.0, 41.0, -2.2, 0x8c8f88, 6)
    s.h = 41.0
    return s


def cathedral():
    """Nhà thờ Đức Bà (1880): red brick, two square towers with iron spires."""
    s = Big(35, 12)
    B, C, D = 0xb5583a, 0xe6d8c2, 0x5c6a70
    s.block(6, 29, 0, 19, 0, B, 'plaster', -9)
    s.gable(9.5, 25.5, 19.0, 8.0, 0.1, B, C)
    for a in (0.8, 25.2):      # towers
        c = a + 4.5
        s.block(a, a + 9, 0, 36.5, 1.2, B, 'plaster', -8)
        for z0, z1, w in ((1.0, 7.0, 2.6), (12.2, 17.6, 2.4), (20.0, 25.0, 2.2)):
            s.arch(c, w, z0, z1, 1.2, C)
        for x in (c - 1.7, c + 1.7):
            s.arch(x, 2.2, 28.0, 34.6, 1.2, C, 'plaster', 0x241c18)
        for z in (9.6, 19.0, 26.6, 35.4):
            s.box(a - 0.25, a + 9.25, 1.2, 1.65, z, z + 0.7, 'plaster', C, low=True)
        for x in (a, a + 8.1):
            s.box(x, x + 0.9, 1.2, 1.55, 0, 35.4, 'plaster', mix(B, 0x5a2c1c, 0.25))
        s.box(a - 0.4, a + 9.4, -8, 1.8, 36.1, 36.9, 'plaster', C, low=True)
        s.spire(c, 5.4, 36.9, 57.0, -3.4, D, 4)
        s.bar((c, -3.4, 57.0), (c, -3.4, 59.5), 0.10, 'metal', 0x2f3436)
        s.bar((c - 0.8, -3.4, 58.6), (c + 0.8, -3.4, 58.6), 0.10, 'metal', 0x2f3436)
    m = 17.5
    s.arch(m, 5.2, 0.4, 9.2, 0.0, C, 'paint', 0x3a2418, ring=0.7)
    for x in (12.0, 23.0):
        s.arch(x, 2.6, 0.4, 5.8, 0.0, C, 'paint', 0x3a2418, ring=0.4)
    k = np.linspace(0, 2 * np.pi, 33)
    for r0, r1, col, y in ((0, 2.4, 0x1c2430, 0.06), (2.4, 3.1, C, 0.22)):
        for u, v in zip(k, k[1:]):
            s.quad(*[(m + r * np.cos(t), y, 15.0 + r * np.sin(t)) for r, t in ((r0, u), (r1, u), (r1, v), (r0, v))], 'glass' if r0 == 0 else 'plaster', col)
    for t in k[::4]:
        s.bar((m, 0.12, 15.0), (m + 2.4 * np.cos(t), 0.12, 15.0 + 2.4 * np.sin(t)), 0.06, 'plaster', C)
    s.box(6, 29, 0, 0.45, 10.8, 11.6, 'plaster', C, low=True)
    for x in np.linspace(12.4, 22.6, 7):
        s.arch(x, 1.0, 19.2, 21.8, 0.12, C, ring=0.14)
    s.h = 59.6
    return s


def opera_sg():
    """Nhà hát Thành phố (1900): one great arch between two pylons."""
    s = Big(34, 13)
    W, C = 0xf1d9c4, 0xfaf3e8
    m = 17
    s.block(0, 34, 0, 14.5, 0, W)
    for x in (2.8, 6.6, 27.4, 31.2):
        s.arch(x, 2.3, 1.6, 5.8, 0, C)
        s.arch(x, 2.0, 7.8, 12.2, 0, C)
    s.box(0, 34, 0, 0.4, 6.4, 7.0, 'plaster', C, low=True)
    s.cornice(0, 34, 13.6, 0, C, 0.9)
    s.balustrade(0, 34, 14.5, 0.1, C)
    s.roof(1, 33, 14.8, 20.0, -2.0, -8, 0x9c5a44, 2)
    s.block(9.2, 24.8, 0, 17.6, 1.8, W)
    s.arch(m, 10.4, 1.6, 14.6, 1.8, C, 'glass', 0x20262a, ring=1.0)
    s.box(12, 22, 1.8, 2.1, 7.0, 7.8, 'plaster', C)
    for x in (10.2, 23.8):
        for q in (x - 0.45, x + 0.45):
            s.column(q, 1.6, 14.4, 0.34, 1.9, C)
        s.box(x - 0.8, x + 0.8, 1.8, 2.9, 1.0, 4.8, 'plaster', C)
        s.box(x - 0.4, x + 0.4, 2.0, 2.8, 4.8, 7.6, 'plaster', mix(C, 0xb8a890, 0.3))      # standing figures
        s.box(x - 0.25, x + 0.25, 2.1, 2.7, 7.6, 8.4, 'plaster', mix(C, 0xb8a890, 0.3))
    s.cornice(9.2, 24.8, 16.8, 1.8, C, 1.0)
    k = np.linspace(0, np.pi, 25)
    for u, v in zip(k, k[1:]):
        s.quad((m + 7.4 * np.cos(v), 1.7, 17.8 + 5.0 * np.sin(v)), (m + 7.4 * np.cos(u), 1.7, 17.8 + 5.0 * np.sin(u)), (m + 7.4 * np.cos(u), 1.7, 17.7), (m + 7.4 * np.cos(v), 1.7, 17.7), 'plaster', W)
        s.quad(*[(m + r * np.cos(t), 2.0, 17.8 + (5.0 if r > 7 else 4.4) * np.sin(t)) for r, t in ((6.6, u), (7.6, u), (7.6, v), (6.6, v))], 'plaster', C)
    s.low.append(('gable', m - 7.4, m + 7.4, 1.7, 17.7, 22.8))
    s.box(m - 1.5, m + 1.5, 1.7, 2.2, 18.6, 21.4, 'plaster', C)
    for i in range(6):
        s.box(8 - i * 0.2, 26 + i * 0.2, 0, 2.2 + 0.42 * (6 - i), 0, 1.6 * (i + 1) / 6, 'plaster', 0xcfc8ba)
    s.low.append((8, 26, 0, 4.4, 0, 0.9))
    s.h = 23.2
    return s


def post_office():
    """Bưu điện trung tâm (1891): long yellow front, arched windows, a clock over the door."""
    s = Big(58, 14)
    W, C, G = 0xe9b95a, 0xfaf3df, 0x3f6b58
    s.block(0, 58, 0, 13.0, 0, W)
    m = 29
    for i in range(12):
        x = 58 * (i + 0.5) / 12
        if abs(x - m) < 8.0:
            continue
        s.arch(x, 2.5, 0.9, 6.2, 0, C)
        s.shuttered(x, 1.8, 8.2, 11.0, 0, C, G)
        s.box(x + 2.05, x + 2.75, 0, 0.3, 0, 12.0, 'plaster', C)
    s.box(0, 58, 0, 0.4, 6.9, 7.5, 'plaster', C, low=True)
    s.cornice(0, 58, 12.2, 0, C, 0.9)
    s.balustrade(0, 58, 13.1, 0.1, C)
    s.roof(1, 57, 13.6, 17.4, -1.4, -7, 0xa85a40)
    s.block(21.5, 36.5, 0, 15.4, 2.2, W)
    s.arch(m, 6.4, 1.2, 10.6, 2.2, C, ring=0.6)
    for x in (22.9, 24.7, 33.3, 35.1):
        s.column(x, 1.0, 13.6, 0.4, 2.3, C)
    s.cornice(21.5, 36.5, 14.4, 2.2, C, 1.0)
    s.gable(23.5, 34.5, 15.4, 4.6, 2.2, W, C)
    s.clock(m, 12.5, 1.15, 2.35)
    s.h = 20.8
    return s


def ben_thanh():
    """Chợ Bến Thành (1914): the clock tower over the south gate, long tiled halls either side."""
    s = Big(66, 15)
    W, C, R = 0xeee0bd, 0xf7efda, 0xa8573e
    m = 33
    s.block(0, 66, 0, 6.6, 0, W)
    for i in range(17):
        x = 66 * (i + 0.5) / 17
        if abs(x - m) < 9:
            continue
        s.quad((x - 1.6, 0.012, 0.1), (x + 1.6, 0.012, 0.1), (x + 1.6, 0.012, 3.9), (x - 1.6, 0.012, 3.9), 'glass', 0x2a2420)
        for k in range(9):
            s.box(x - 1.5 + 0.34 * k, x - 1.24 + 0.34 * k, 0.02, 0.5, 0.2 + 0.5 * (k % 3), 0.65 + 0.5 * (k % 3), 'paint', s.pick(0xc8502e, 0xe0b23a, 0x4f8a46, 0xb03a5a, 0xe9e2d0, 0x3f74a0))
        s.awning(x - 1.75, x + 1.75, 4.5, 1.8, s.pick(0xb03024, 0x2f6b46, 0x2c5a9a), 0xf0ece0)
        for z in (4.9, 5.35, 5.8):
            s.box(x - 1.6, x + 1.6, 0, 0.12, z, z + 0.22, 'plaster', C)
    s.box(0, 66, 0, 0.8, 6.4, 6.8, 'plaster', C, low=True)
    s.roof(0, 66, 6.8, 11.5, 0.9, -8, R)
    s.block(25, 41, 0, 9.5, 2.0, W)
    s.arch(m, 6.4, 0.1, 7.6, 2.0, C, 'plaster', 0x2b221c, ring=0.7)
    for x in (27.2, 38.8):
        s.arch(x, 2.2, 0.1, 5.0, 2.0, C, 'plaster', 0x2b221c)
    s.cornice(25, 41, 8.7, 2.0, C, 0.9)
    s.block(28.2, 37.8, 9.5, 14.2, 1.6, W)
    s.text(28.6, 37.4, 9.9, 11.7, 1.75, 'CHỢ BẾN THÀNH', 0xf3e8cc, 0xa3261a, 'sans')
    for x in np.linspace(29.4, 36.6, 5):
        s.box(x - 0.5, x + 0.5, 1.6, 1.7, 12.1, 13.6, 'plaster', 0x5a4a3c)
    s.cornice(28.2, 37.8, 13.8, 1.6, C, 0.8)
    s.block(29.4, 36.6, 14.6, 21.2, 1.0, W)
    s.clock(m, 17.9, 1.95, 1.02)
    s.box(29.4, 30.2, 1.0, 1.25, 14.6, 21.2, 'plaster', C)
    s.box(35.8, 36.6, 1.0, 1.25, 14.6, 21.2, 'plaster', C)
    s.cornice(29.4, 36.6, 20.8, 1.0, C, 0.8)
    s.roof(28.9, 37.1, 21.6, 25.6, 1.5, -2.6, R, 3.4)
    s.h = 25.8
    return s


def nha_rong():
    """Bến Nhà Rồng (1863): two storeys of arcades, dragons on the ridge."""
    s = Big(46, 16)
    W, C, R = 0xc98a6e, 0xf6ead6, 0x9a4a34
    s.block(0, 46, 0, 11.0, 0, W)
    for i in range(13):
        x = 46 * (i + 0.5) / 13
        s.arch(x, 2.4, 0.4, 4.6, 0, C, 'plaster', 0x3a2a22)
        s.arch(x, 2.4, 5.9, 9.8, 0, C, 'plaster', 0x3a2a22)
        s.balustrade(x - 1.2, x + 1.2, 5.9, 0.15, C, 0.9)
    s.box(0, 46, 0, 0.4, 5.1, 5.6, 'plaster', C, low=True)
    s.cornice(0, 46, 10.4, 0, C, 0.8)
    s.roof(-0.4, 46.4, 11.2, 16.2, 0.9, -6, R, 4.0)
    for sd in (1, -1):      # dragons facing the moon
        p = np.array([(23 + sd * (3.0 + 5.2 * t), -5.6, 16.5 + 0.9 * np.sin(t * 9) * (1 - t * 0.4) + 1.2 * (1 - t) ** 2) for t in np.linspace(0, 1, 24)])
        for i, (a, b) in enumerate(zip(p, p[1:])):
            s.bar(tuple(a), tuple(b), 0.30 * (1 - i / 30), 'plaster', 0x4f8a5a)
    k = np.linspace(0, 2 * np.pi, 17)
    for u, v in zip(k, k[1:]):
        s.quad((23, -5.4, 17.8), (23 + 0.8 * np.cos(u), -5.4, 17.8 + 0.8 * np.sin(u)), (23 + 0.8 * np.cos(v), -5.4, 17.8 + 0.8 * np.sin(v)), (23, -5.4, 17.8), 'paint', 0xe6b23a)
    s.low.append(('gable', 13, 33, -5.5, 16.2, 19.2))
    s.h = 19.2
    return s


def opera_hn():
    """Nhà hát Lớn (1911): yellow and white, columns on the first floor, slate domes."""
    s = Big(52, 17)
    W, C, G, D = 0xeec25e, 0xfaf4e2, 0x4d6b58, 0x59646c
    m = 26
    s.block(0, 52, 0, 16.0, 0, W)
    s.cornice(0, 52, 15.2, 0, C, 1.0)
    s.balustrade(0, 52, 16.2, 0.1, C)
    s.roof(1, 51, 16.4, 21.5, -2.0, -8, D, 2)
    for x in (12.4, 39.6):
        s.arch(x, 2.6, 1.6, 6.0, 0, C)
        s.shuttered(x, 2.0, 8.4, 12.2, 0, C, G, 'peak')
    for a, b in ((0, 9.4), (42.6, 52)):      # side pavilions with small domes
        c = (a + b) / 2
        s.block(a, b, 0, 17.6, 1.8, W)
        s.arch(c, 3.2, 1.6, 6.4, 1.8, C)
        s.arch(c, 3.0, 8.4, 13.6, 1.8, C)
        for x in (a + 0.9, a + 2.0, b - 2.0, b - 0.9):
            s.column(x, 7.6, 15.6, 0.36, 1.9, C)
        s.box(a, b, 1.8, 2.2, 6.9, 7.6, 'plaster', C)
        s.cornice(a, b, 16.4, 1.8, C, 1.1)
        s.spire(c, 4.6, 17.6, 24.4, -2.6, D, 8, 0.8)
        s.spire(c, 0.5, 24.2, 27.2, -2.6, 0x8d9494, 6)
        s.box(c - 1.2, c + 1.2, 1.0, 1.9, 17.8, 21.0, 'plaster', C, low=True)
        s.arch(c, 1.4, 18.2, 20.4, 1.9, C)
    s.block(15.6, 36.4, 0, 18.4, 2.8, W)
    for i in range(5):
        x = 26 + (i - 2) * 4.0
        s.arch(x, 2.7, 1.6, 6.6, 2.8, C)
        s.shuttered(x, 2.2, 8.4, 13.2, 2.8, C, 0x7b8f94, 'arc')
    for i in range(6):
        x = 26 + (i - 2.5) * 4.0
        s.column(x - 0.42 if i in (0, 5) else x, 7.8, 16.6, 0.46, 3.2, C)
    s.box(15.6, 36.4, 2.8, 4.2, 7.0, 7.8, 'plaster', C, low=True)
    s.balustrade(15.8, 36.2, 7.8, 4.1, C)
    s.cornice(15.6, 36.4, 17.0, 2.8, C, 1.3)
    s.gable(20.0, 32.0, 18.3, 3.6, 2.8, W, C)
    s.roof(15.8, 36.2, 18.4, 26.5, 1.6, -5.0, D, 4.6)
    s.box(m - 5.4, m + 5.4, -5.2, -4.8, 26.4, 27.2, 'metal', 0x8d9494)
    for i in range(7):
        s.box(14 - i * 0.2, 38 + i * 0.2, 0, 3.0 + 0.45 * (7 - i), 0, 1.6 * (i + 1) / 7, 'plaster', 0xc9c4b8)
    s.low.append((14, 38, 0, 5.4, 0, 0.9))
    s.h = 27.4
    return s


def north_gate():
    """Cửa Bắc (1805): the one gate of the old citadel that stands as it was."""
    s = Big(40, 18)
    B, S, R = 0x9a6a52, 0x8f8878, 0x7c4632
    s.dirt = 1.1
    s.block(0, 40, 0, 8.7, 0, B, 'plaster', -8)
    for z in np.arange(0.45, 8.6, 0.42):      # courses
        s.box(0, 40, 0, 0.020, z, z + 0.05, 'plaster', 0xc7b8a4)
    s.box(0, 40, 0, 0.5, 0, 1.3, 'plaster', S, low=True)
    s.box(0, 40, 0, 0.6, 8.3, 8.9, 'plaster', S, low=True)
    s.arch(20, 4.0, 0.1, 5.3, 0, S, 'paint', 0x3a1f16, ring=0.7)
    s.text(18.6, 21.4, 6.2, 7.2, 0.08, 'CHÍNH BẮC MÔN', 0xd8cdb8, 0x2a221c)
    for x, z in ((8.5, 5.0), (30.2, 3.7)):      # where cannon balls hit
        k = np.linspace(0, 2 * np.pi, 15)
        for u, v in zip(k, k[1:]):
            r = 0.9 + 0.15 * np.sin(5 * u)
            s.quad((x, 0.03, z), (x + r * np.cos(u), 0.03, z + r * np.sin(u)), (x + r * np.cos(v), 0.03, z + r * np.sin(v)), (x, 0.03, z), 'plaster', 0x3c2a22)
    for q in np.arange(0.4, 39.6, 1.3):
        s.box(q, q + 0.8, -0.4, 0.2, 8.9, 9.7, 'plaster', B)
    s.block(12.5, 27.5, 8.9, 12.4, -1.5, 0x7a4a34, 'paint')
    for x in np.linspace(12.9, 27.1, 7):
        s.box(x - 0.16, x + 0.16, -1.5, -1.2, 8.9, 12.4, 'paint', 0x6b2418)
    for x in np.linspace(14.0, 26.0, 6):
        s.box(x - 0.8, x + 0.8, -1.5, -1.44, 9.2, 11.8, 'paint', 0x4a2a1c)
    s.roof(10.8, 29.2, 12.2, 14.6, 0.4, -3.6, R, 1.6)
    s.block(14.6, 25.4, 14.4, 15.8, -3.0, 0x7a4a34, 'paint')
    s.roof(13.0, 27.0, 15.6, 18.4, -1.6, -5.4, R, 1.8)
    s.box(14.8, 25.2, -5.6, -5.2, 18.3, 18.8, 'plaster', S)
    s.h = 18.9
    return s


def quan_chuong():
    """Ô Quan Chưởng (1749): the last of the old town's gates."""
    s = Big(17, 19)
    B, S, R = 0x8f7a64, 0xb0a48e, 0x5f4436
    s.dirt = 1.3
    s.block(0, 17, 0, 6.6, 0, B, 'plaster', -7)
    for z in np.arange(0.4, 6.4, 0.38):
        s.box(0, 17, 0, 0.018, z, z + 0.04, 'plaster', 0xbfb19c)
    s.arch(8.5, 3.6, 0.0, 5.0, 0, S, 'plaster', 0x1c1814, ring=0.5)
    for x in (2.6, 14.4):
        s.arch(x, 1.8, 0.0, 3.2, 0, S, 'plaster', 0x1c1814, ring=0.3)
    s.text(6.9, 10.1, 5.35, 6.2, 0.10, 'ĐÔNG HÀ MÔN', 0xcfc3ac, 0x2a221c)
    s.box(-0.0, 17, 0, 0.4, 6.4, 6.9, 'plaster', S, low=True)
    s.balustrade(0.2, 16.8, 6.9, 0.1, S, 1.0)
    s.block(4.6, 12.4, 6.9, 10.0, -1.8, 0xc9b896)
    k = np.linspace(0, 2 * np.pi, 9) + np.pi / 8
    for u, v in zip(k, k[1:]):
        s.quad((8.5, -1.74, 8.5), (8.5 + 1.05 * np.cos(u), -1.74, 8.5 + 1.05 * np.sin(u)), (8.5 + 1.05 * np.cos(v), -1.74, 8.5 + 1.05 * np.sin(v)), (8.5, -1.74, 8.5), 'glass', 0x231c16)
    s.roof(3.4, 13.6, 9.9, 12.6, -0.7, -4.6, R, 1.3)
    s.box(5.0, 12.0, -4.9, -4.5, 12.5, 12.95, 'plaster', S)
    s.h = 13.0
    return s


def north_church():
    """Nhà thờ Cửa Bắc (1932): ochre walls, tiled roofs, a square tower."""
    s = Big(34, 20)
    W, C, R = 0xe3b45a, 0xf6ead0, 0x96482f
    s.block(4, 30, 0, 14.0, 0, W, 'plaster', -10)
    s.gable(8, 26, 14.0, 8.0, 0.1, W, C)
    s.arch(17, 4.4, 0.6, 7.4, 0.0, C, 'paint', 0x4a2c1c, ring=0.6)
    for x in (9.2, 24.8):
        s.arch(x, 2.2, 0.6, 5.4, 0.0, C)
    for x in (13.0, 15.7, 18.3, 21.0):
        s.arch(x, 1.3, 9.4, 13.0, 0.1, C, ring=0.16)
    s.box(4, 30, 0, 0.4, 8.2, 8.7, 'plaster', C, low=True)
    s.roof(1.0, 5.0, 9.0, 12.0, 0.4, -4, R)
    s.roof(29.0, 33.0, 9.0, 12.0, 0.4, -4, R)
    s.block(25.6, 32.6, 0, 27.0, 1.4, W, 'plaster', -5.6)
    for z0, z1 in ((9.4, 13.0), (15.0, 18.6)):
        s.arch(29.1, 1.8, z0, z1, 1.4, C, ring=0.18)
    for x in (27.6, 29.1, 30.6):
        s.arch(x, 1.1, 20.6, 25.4, 1.4, C, 'plaster', 0x2a2018, ring=0.15)
    for z in (13.9, 19.4, 26.2):
        s.box(25.4, 32.8, 1.4, 1.8, z, z + 0.5, 'plaster', C, low=True)
    s.spire(29.1, 4.7, 27.0, 33.0, -2.1, R, 4)
    s.bar((29.1, -2.1, 33.0), (29.1, -2.1, 35.6), 0.10, 'metal', 0x2f3436)
    s.bar((28.3, -2.1, 34.7), (29.9, -2.1, 34.7), 0.10, 'metal', 0x2f3436)
    s.h = 35.7
    return s


# Towers everybody knows, put together from boxes: metres to the right and forwards, width, depth, from and to which height, which tower picture.
GIANTS = {}

ALL = {f.__name__: f for f in (city_hall, cathedral, opera_sg, post_office, ben_thanh, nha_rong, opera_hn, north_gate, quan_chuong, north_church)}
