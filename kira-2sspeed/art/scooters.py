"""Three scooters of our own design: Sen 110 (everyday), Lốc 155 (sporty), Hạ Long 160 (big wheels, upright)."""
from shape import *

FRONT, REAR, STEER = 1, 2, 3


def wheel(c, R, w, rim, part, spokes=5, twin=True, disc=0.0, turn=0.0, lean=0.35):
    """Tyre, rim and spokes around the axle through c = (y, z)."""
    y, z = c
    h, at = R - rim, (0, y, z)
    a = np.linspace(-1.25, 1.25, 9)
    tyre = [(-w * 0.34, rim - 0.004)] + [(w / 2 * np.sin(q), R - h * 0.72 + h * 0.72 * np.cos(q)) for q in a] + [(w * 0.34, rim - 0.004)]
    out = [lathe(tyre, 'rubber', part, 40, 'x', at, 60)]
    lip = [(-w * 0.36, rim - 0.014), (-w * 0.40, rim + 0.004), (-w * 0.33, rim + 0.004), (-w * 0.27, rim - 0.018), (0, rim - 0.024),
           (w * 0.27, rim - 0.018), (w * 0.33, rim + 0.004), (w * 0.40, rim + 0.004), (w * 0.36, rim - 0.014), (w * 0.2, rim - 0.032), (0, rim - 0.036), (-w * 0.2, rim - 0.032), (-w * 0.36, rim - 0.014)]
    out.append(lathe(lip, 'alloy', part, 40, 'x', at, 40))
    r0, r1 = 0.026, rim - 0.024
    for i in range(spokes):
        for s in ((-1, 1) if twin else (0,)):
            q = turn + i * 2 * np.pi / spokes + s * 0.13
            q2 = q + s * 0.12 + lean * 0.5
            d, e = np.array([np.sin(q), np.cos(q)]), np.array([np.sin(q2), np.cos(q2)])
            n, m = np.array([d[1], -d[0]]), np.array([e[1], -e[0]])
            t0, t1 = 0.013, 0.008
            o = [d * r0 + n * t0, (d * r0 + e * r1) / 2 + n * t1 * 1.05, e * r1 + m * t1 * 1.5, e * r1 - m * t1 * 1.5, (d * r0 + e * r1) / 2 - n * t1 * 1.05, d * r0 - n * t0]
            out.append(slab(np.array(o) + c, -w * 0.13, w * 0.13, 'alloy', part, 0.004))
    out.append(lathe([(-w * 0.42, 0.004), (-w * 0.42, 0.022), (-w * 0.3, 0.036), (w * 0.3, 0.036), (w * 0.42, 0.022), (w * 0.42, 0.004)], 'dark', part, 16, 'x', at))
    if disc:
        x = w * 0.42
        out.append(lathe([(x, disc * 0.55), (x, disc), (x + 0.004, disc), (x + 0.004, disc * 0.55), (x, disc * 0.55)], 'steel', part, 32, 'x', at))
    return out


def fender(c, r, w, a0, a1, drop, mat='paint', part=STEER, rows=20, cols=11, thick=0.004):
    """Mudguard over the wheel at c, from angle a0 (front) to a1 (back), degrees above the horizon."""
    q = np.radians(np.linspace(a0, a1, rows))[:, None]
    t = np.linspace(-1, 1, cols)[None]
    k = np.abs(np.linspace(-1, 1, rows))[:, None]
    ww = w * (1 - 0.40 * k ** 3)
    a = np.abs(t) * np.pi / 2
    x = np.sign(t) * ww * np.sin(a) ** 0.9
    rad = r + 0.018 - (0.014 + drop * (1 - 0.75 * k ** 2)) * (1 - np.cos(a)) ** 1.15
    return sheet(np.dstack([x + 0 * q, c[0] + rad * np.cos(q), c[1] + rad * np.sin(q)]), thick, mat, part)


def spring(a, b, r, turns, mat='steel', part=0):
    a, b = np.array(a, float), np.array(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    u = np.cross(d, [1.0, 0, 0]); u /= np.linalg.norm(u)
    w = np.cross(d, u)
    t = np.linspace(0, 1, turns * 9 + 1)
    p = a + (b - a) * t[:, None] + r * (np.cos(t * turns * 2 * np.pi)[:, None] * u + np.sin(t * turns * 2 * np.pi)[:, None] * w)
    return [tube(p, r * 0.23, mat, part, 5), tube([a - d * 0.03, b + d * 0.03], r * 0.5, 'dark', part, 8)]


def both(pieces):
    pieces = [p for p in pieces if p is not None]
    return pieces + [p.mirrored() for p in pieces]


def drive(rear, engine=(-0.30, 0.32), silencer=((0.158, -0.40, 0.26), (0.168, -0.88, 0.36)), r=0.056, shield='chrome', mat='dark'):
    """Engine, belt case on the left, exhaust on the right, rear suspension."""
    ey, ez = engine
    ry, rz = rear
    out = [solid(lambda x, y, z: smin(box(x, y, z, (0.01, ey, ez), (0.09, 0.13, 0.085), 0.03), rod(x, y, z, (0, ey + 0.05, ez), (0, ey + 0.21, ez + 0.03), 0.062), 0.03),
                 (-0.16, ey - 0.22, ez - 0.16), (0.16, ey + 0.32, ez + 0.17), 0.007, 'dark', 0, 700)]
    # Belt case.
    a, b = np.array([ey + 0.02, ez]), np.array([ry - 0.01, rz])

    def case(x, y, z):
        d = rod(0 * x, y, z, (0, *a), (0, *b), 0.098, 0.082)
        rim = np.abs(rod(0 * x, y, z, (0, *a), (0, *b), 0.074, 0.060)) - 0.004
        return np.minimum(smax(d, np.abs(x + 0.105) - 0.038, 0.016), np.maximum(rim, np.abs(x + 0.105) - 0.042))
    c = solid(case, (-0.17, b[0] - 0.12, ez - 0.14), (-0.05, a[0] + 0.13, ez + 0.14), 0.0055, 'dark', 0, 900)
    out.append(c)
    for q, rad in ((a, 0.048), (b, 0.034)):
        out.append(lathe([(-0.150, 0.002), (-0.150, rad * 0.8), (-0.146, rad), (-0.13, rad)], 'alloy', 0, 24, 'x', (0, *q)))
    # Exhaust.
    s, e = np.array(silencer[0]), np.array(silencer[1])
    out.append(tube(bend((0.05, ey + 0.17, ez - 0.06), (0.09, ey + 0.08, ez - 0.13), (0.14, ey - 0.05, ez - 0.10), s, n=18), 0.017, 'steel', 0, 8))

    def can(x, y, z):
        d = rod((x - s[0]) * 1.25 + s[0], y, z, s, e, r * 0.8, r)
        cap = ((x - e[0]) * (e - s)[0] + (y - e[1]) * (e - s)[1] + (z - e[2]) * (e - s)[2]) / np.linalg.norm(e - s)
        return smax(d, cap, 0.02)
    k = solid(can, np.minimum(s, e) - 0.09, np.maximum(s, e) + 0.09, 0.006, 'black', 0, 450)
    out += [k, lathe([(0.0, 0.012), (0.0, 0.026), (0.018, 0.024), (0.018, 0.012), (0.002, 0.012)], 'steel', 0, 14, 'y', (e[0], e[1] - 0.012, e[2] + 0.004))]
    if shield:
        t, h = np.linspace(0.14, 0.80, 12)[:, None], np.linspace(-1.05, 1.05, 7)[None]
        m = s + (e - s) * t[..., None]
        rr = (r * 0.8 + r * 0.2 * t) + 0.007
        g = np.dstack([m[..., 0] + rr / 1.25 * np.cos(h) + 0.002, m[..., 1] + 0 * h, m[..., 2] + rr * np.sin(h) * (1 - 0.25 * np.abs(2 * t - 0.94))])
        out.append(sheet(g[::-1], 0.003, shield))
        for u in (0.3, 0.47, 0.64):
            m = s + (e - s) * u
            out.append(tube([m + (r / 1.25 * 1.05, -0.028, 0.004), m + (r / 1.25 * 1.05 + 0.001, 0.028, 0.0)], 0.0045, 'black', 0, 5))
    out += spring((0.125, ry + 0.03, rz + 0.06), (0.125, ry + 0.11, rz + 0.33), 0.026, 6)
    out += spring((-0.125, ry + 0.03, rz + 0.08), (-0.125, ry + 0.11, rz + 0.33), 0.026, 6)
    return out


def bars(y, z, wide=0.36, drop=0.0, mirror='oval', up=0.20):
    """Grips, levers, mirrors: one side, mirrored."""
    g0, g1 = np.array([0.245, y - 0.055, z + 0.012]), np.array([wide, y - 0.105, z + drop])
    d = (g1 - g0) / np.linalg.norm(g1 - g0)
    out = [tube([np.array([0.12, y - 0.01, z]), g0], 0.013, 'dark', STEER, 8), tube([g0, g1], 0.0175, 'rubber', STEER, 10),
           tube([g1, g1 + d * 0.014], 0.019, 'alloy', STEER, 10),
           tube([g0 - d * 0.045, g0], 0.024, 'black', STEER, 10),
           tube(bend(g0 + (0, 0.035, -0.002), (g0 + g1) / 2 + (0.02, 0.066, -0.008), g1 + (0.0, 0.060, -0.010), n=9), np.linspace(0.008, 0.0055, 9), 'alloy', STEER, 6),
           tube(bend((0.215, y - 0.03, z + 0.015), (0.245, y + 0.0, z + up * 0.62), (0.30, y + 0.0, z + up), n=8), 0.0062, 'black', STEER, 6)]
    m = np.array([0.335, y + 0.0, z + up + 0.028])
    size = {'oval': (0.066, 0.022, 0.044), 'round': (0.052, 0.020, 0.052), 'blade': (0.082, 0.020, 0.034)}[mirror]

    def head(x, y_, z_):
        return smax(blob(x, y_, z_ + (x - m[0]) * (-0.18 if mirror == 'blade' else 0.0), m, size), m[1] - 0.008 - y_, 0.004)
    h = solid(head, m - 0.11, m + 0.11, 0.0045, 'black', STEER, 420)
    glass, back = cut(h, lambda x, y_, z_: np.maximum(y_ - m[1] + 0.0055, blob(x, y_, z_ + (x - m[0]) * (-0.18 if mirror == 'blade' else 0.0), m, np.array(size) * 0.93)), 'chrome')
    return both(out + [glass, back])


def plate(y, z, tilt=12):
    """Holder, number plate (190 x 140 mm) and its reflector."""
    t = np.radians(tilt)
    R = np.array([[1, 0, 0], [0, np.cos(t), np.sin(t)], [0, -np.sin(t), np.cos(t)]])
    b = board(0.075, 0.115, 0.005, 'black').moved(R, (0, y + 0.012, z + 0.02))
    p = board(0.095, 0.070, 0.0035, 'plate').moved(R, (0, y, z))
    return [b, p]


def shield_shape(yf, yi, w, c, top, bottom, soft=0.030):
    """Leg shield between the surfaces yf (front, swept back by c) and yi (rider's side), half as wide as w; all by height."""
    def f(x, y, z):
        d = smax(y - yf(z) + c(z) * x * x, yi(z) - 0.5 * x * x - y, 0.022)
        d = smax(d * 0.86, (np.abs(x) - w(z)) * 0.92, soft)
        return smax(smax(d, z - top, 0.02), bottom - z, 0.03)
    return f


def seat_piece(outline, width, seams=(), crown=1.6, tris=1100):
    o = Flat(loop(outline))
    z0 = np.mean([p[1] for p in outline])
    lo, hi = np.min(outline, 0), np.max(outline, 0)
    f = lambda x, y, z: smax(o(y, z + crown * x * x * np.clip((z - z0 + 0.03) / 0.05, 0, 1)), np.abs(x) - width(y), 0.030)
    s = solid(f, (-0.2, lo[0] - 0.05, lo[1] - 0.05), (0.2, hi[0] + 0.05, hi[1] + 0.05), 0.006, 'seat', 0, tris, True)
    out = [s]
    for a in seams:
        xs = np.linspace(-1, 1, 11) * (width(a) - 0.012)
        out.append(tube([(x, a, surface_z(f, x, a, lo[1], hi[1] + 0.03) + 0.0005) for x in xs], 0.0022, 'matte', 0, 4))
    return out


def details(shape, gaps, bar):
    """Panel gaps down both sides of the tail and the cables from the bars into the shield."""
    y, z = bar
    out = [q for g in gaps for sd in (1, -1) if (q := seam(shape, g, side=sd)) is not None]
    for sd in (1, -1):
        out.append(tube(bend((0.225 * sd, y - 0.02, z + 0.005), (0.17 * sd, y + 0.045, z + 0.012), (0.09 * sd, y + 0.05, z - 0.045), (0.05 * sd, y + 0.02, z - 0.09), n=10), 0.0036, 'black', STEER, 5))
    out.append(tube([(-0.105, -0.12, 0.215), (-0.165, -0.20, 0.145)], [0.009, 0.007], 'dark', 0, 6))
    out += both([tube([(0.10, -0.235, 0.300), (0.185, -0.245, 0.305)], 0.011, 'dark', 0, 8)])
    return out


def ha_long():
    """Hạ Long 160: tall wheels, flat floor, upright; a round lamp on the bars and two light stems down the shield."""
    wf, wr, R = (0.715, 0.288), (-0.645, 0.292), 0.288
    out = wheel(wf, R, 0.100, 0.208, FRONT, 6, False, 0.115, 0, 0.55) + wheel(wr, 0.292, 0.118, 0.208, REAR, 6, False, 0, 0.3, 0.55)
    out.append(fender(wf, 0.302, 0.068, 16, 168, 0.075))
    out += both([tube([(0.070, 0.50, 0.74), (0.070, 0.715, 0.300)], [0.021, 0.019], 'dark', STEER, 10)])
    out.append(solid(lambda x, y, z: box(x, y, z, (0.062, 0.655, 0.375), (0.014, 0.026, 0.042), 0.01), (0.03, 0.60, 0.31), (0.1, 0.71, 0.45), 0.005, 'brake', STEER, 150))

    yf = curve((0.30, 0.365), (0.42, 0.385), (0.53, 0.440), (0.62, 0.535), (0.72, 0.590), (0.82, 0.575), (0.90, 0.520), (0.97, 0.455))
    yi = curve((0.30, 0.300), (0.45, 0.262), (0.62, 0.262), (0.78, 0.292), (0.97, 0.345))
    w = curve((0.30, 0.150), (0.38, 0.188), (0.50, 0.212), (0.64, 0.222), (0.76, 0.200), (0.88, 0.140), (0.97, 0.088))
    c = curve((0.30, 1.0), (0.50, 2.2), (0.66, 5.0), (0.80, 5.6), (0.97, 9.0))

    base = shield_shape(yf, yi, w, c, 0.955, 0.315)

    def shield(x, y, z):
        # A shallow valley either side of the nose carries the light stems.
        stem = np.abs(np.abs(x) - 0.098 + (z - 0.70) * 0.10)
        return base(x, y, z) + 0.010 * np.exp(-(stem / 0.030) ** 2) * np.clip((y - 0.40) / 0.05, 0, 1)
    s = solid(shield, (-0.25, 0.2, 0.28), (0.25, 0.65, 1.0), 0.006, 'paint', 0, 4200, True)
    side = lambda x, z: np.abs(np.abs(x) - 0.098 + (z - 0.70) * 0.10)
    parts = [s]
    parts = paint(parts, 'paint', lambda x, y, z: np.maximum(y - (yi(z) + 0.022 + 0.35 * np.maximum(0, np.abs(x) - 0.10)), 0.0 * x - 1), 'black')
    parts = paint(parts, 'paint', lambda x, y, z: np.maximum(np.maximum(side(x, z) - 0.0085 * np.clip((0.835 - z) / 0.05, 0, 1) ** 0.5, np.abs(z - 0.715) - 0.125), 0.42 - y), 'head')
    parts = paint(parts, 'paint', lambda x, y, z: np.maximum(np.maximum(np.abs(z - 0.555 + np.abs(x) * 0.25) - 0.018, np.abs(np.abs(x) - 0.150) - 0.036), 0.36 - y), 'amber')
    parts = paint(parts, 'paint', lambda x, y, z: np.maximum(np.maximum(np.abs(z - 0.60) - 0.030 * np.sqrt(np.clip(1 - (x / 0.052) ** 2, 0, 1)), np.abs(x) - 0.052), 0.42 - y), 'black')
    out += parts
    out += [tube(bend((0.006 * k, 0.594 - 0.03 * abs(k), 0.80), (0.0, 0.5985, 0.735), (0, 0.572, 0.655), n=8), 0.0035, 'chrome', 0, 5) for k in (0,)]

    # Bars and lamp.
    def cowl(x, y, z):
        d = smin(blob(x, y, z, (0, 0.385, 1.025), (0.175, 0.080, 0.058)), blob(x, y, z, (0, 0.425, 1.035), (0.092, 0.085, 0.088)), 0.05)
        return smin(d, rod(x, y, z, (0, 0.41, 0.93), (0, 0.39, 1.0), 0.062), 0.03)
    k = solid(cowl, (-0.22, 0.27, 0.9), (0.22, 0.55, 1.15), 0.0055, 'paint', STEER, 2000, True)
    lamp = lambda x, y, z: np.maximum(np.sqrt(x * x + (z - 1.036) ** 2) - 0.070, 0.44 - y)
    ps = paint([k], 'paint', lamp, 'lens')
    ps = paint(ps, 'lens', lambda x, y, z: np.sqrt(x * x + (z - 1.036) ** 2) - 0.046, 'head')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(y - 0.385 + (z - 1.03) * 0.3, 1.035 - z), np.abs(x) - 0.105), 'glass')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(y - 0.372 + (z - 1.03) * 0.3, 0 * x - 1), 'black')
    out += ps
    ring = [(0.0725 * np.cos(q), 0.0, 1.036 + 0.0725 * np.sin(q)) for q in np.linspace(0, 2 * np.pi, 40, endpoint=False)]
    ring = np.array(ring); ring[:, 1] = [surface_y(cowl, x, z, 0.40, 0.56) for x, _, z in ring]
    out.append(tube(ring, 0.0042, 'chrome', STEER, 6, True))
    out += bars(0.385, 1.045, 0.365, 0.005, 'round', 0.205)

    # Floor.
    out.append(solid(lambda x, y, z: smin(box(x, y, z, (0, 0.055, 0.312), (0.150, 0.275, 0.034), 0.028), box(x, y, z, (0, 0.03, 0.255), (0.105, 0.24, 0.045), 0.03), 0.03) , (-0.2, -0.28, 0.17), (0.2, 0.38, 0.37), 0.007, 'black', 0, 1000, True))
    out += [slab(loop([(-0.20 + 0.002, 0.3485), (0.27, 0.3485), (0.27, 0.352), (-0.20, 0.352)], 8, (0, 1, 2, 3)), x - 0.008, x + 0.008, 'rubber') for x in (-0.115, -0.085, -0.055, 0.055, 0.085, 0.115)]

    # Tail body.
    o = Flat(loop([(-0.150, 0.330), (-0.165, 0.55), (-0.135, 0.735), (-0.30, 0.772), (-0.62, 0.800), (-0.90, 0.845), (-1.015, 0.850), (-0.985, 0.790), (-0.86, 0.705), (-0.70, 0.650), (-0.53, 0.600), (-0.42, 0.490), (-0.33, 0.360), (-0.24, 0.318)], sharp=(0, 6)))
    wb = curve((-1.02, 0.040), (-0.95, 0.070), (-0.80, 0.112), (-0.62, 0.146), (-0.42, 0.160), (-0.28, 0.150), (-0.14, 0.112))
    zb = curve((0.30, 0.78), (0.50, 0.93), (0.66, 1.0), (0.74, 0.985), (0.85, 0.86))

    def tail(x, y, z):
        crease = 0.007 * ridge(z - 0.655 + (y + 0.45) * 0.24, 0.04)
        return smax(o(y, z), (np.abs(x) - wb(y) * zb(z) - crease) * 0.93, 0.034)
    t = solid(tail, (-0.2, -1.05, 0.29), (0.2, -0.1, 0.88), 0.0065, 'paint', 0, 3400, True)
    ps = paint([t], 'paint', lambda x, y, z: np.maximum(z - 0.395 - (y + 0.3) * 0.35, 0 * x - 1), 'black')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(y + 0.915 + 0.30 * np.abs(x), np.abs(z - 0.812) - 0.030), 'tail')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(y + 0.80, np.abs(z - 0.755 + 0.18 * (y + 0.85)) - 0.017), -0.90 - y - 0.01), 'amber')
    out += ps
    # Seat: one long cushion with a step.
    ws = curve((-0.90, 0.070), (-0.80, 0.118), (-0.62, 0.138), (-0.40, 0.140), (-0.24, 0.108), (-0.10, 0.052))
    out += seat_piece([(-0.105, 0.752), (-0.125, 0.792), (-0.23, 0.815), (-0.42, 0.806), (-0.52, 0.826), (-0.66, 0.856), (-0.83, 0.866), (-0.885, 0.842), (-0.80, 0.815), (-0.45, 0.768), (-0.20, 0.752)], ws, (-0.42, -0.60))
    out.append(tube(bend((0.105, -0.70, 0.822), (0.118, -0.84, 0.868), (0.085, -0.985, 0.893), (0, -1.018, 0.898), (-0.085, -0.985, 0.893), (-0.118, -0.84, 0.868), (-0.105, -0.70, 0.822), n=34), 0.0115, 'alloy', 0, 8))
    out += drive(wr, (-0.30, 0.315), ((0.158, -0.38, 0.245), (0.170, -0.90, 0.355)), 0.058)
    out.append(fender(wr, 0.306, 0.062, 72, 178, 0.015, 'black', 0, 14, 7))
    out += plate(-0.985, 0.600, 14)
    out += details(t.shape, [[(-0.20, 0.42), (-0.30, 0.55), (-0.52, 0.655), (-0.78, 0.725), (-0.93, 0.775)], [(-0.245, 0.76), (-0.30, 0.66), (-0.34, 0.585)]], (0.385, 1.045))
    out.append(solid(lambda x, y, z: rod(x, y, z, (0, -0.84, 0.735), (0, -0.935, 0.60), 0.030, 0.020), (-0.06, -1.02, 0.55), (0.06, -0.8, 0.79), 0.007, 'black', 0, 200))
    return out


def surface_y(f, x, z, lo, hi):
    """Outermost y where f changes sign between lo (inside) and hi."""
    for _ in range(40):
        m = (lo + hi) / 2
        if f(np.array([x]), np.array([m]), np.array([z]))[0] < 0: lo = m
        else: hi = m
    return lo


def surface_z(f, x, y, lo, hi):
    q = np.linspace(hi, lo, 80)
    v = f(np.full(80, x), np.full(80, y), q) < 0
    if not v.any(): return lo
    a, b = q[np.argmax(v)], q[max(0, np.argmax(v) - 1)]
    for _ in range(20):
        m = (a + b) / 2
        if f(np.array([x]), np.array([y]), np.array([m]))[0] < 0: a = m
        else: b = m
    return a


def sen():
    """Sen 110: small and round, one wide lamp on the bars, petal shaped indicators."""
    wf, wr, R = (0.655, 0.250), (-0.585, 0.254), 0.250
    out = wheel(wf, R, 0.082, 0.180, FRONT, 5, False, 0.095, 0.2, 0.1) + wheel(wr, 0.254, 0.092, 0.180, REAR, 5, False, 0, 0.5, 0.1)
    out.append(fender(wf, 0.264, 0.062, 8, 165, 0.085))
    out += both([tube([(0.058, 0.47, 0.68), (0.058, 0.655, 0.262)], [0.018, 0.016], 'dark', STEER, 10)])
    yf = curve((0.27, 0.325), (0.40, 0.350), (0.50, 0.420), (0.58, 0.505), (0.67, 0.548), (0.77, 0.535), (0.85, 0.480), (0.92, 0.420))
    yi = curve((0.27, 0.262), (0.42, 0.232), (0.60, 0.238), (0.76, 0.270), (0.92, 0.318))
    w = curve((0.27, 0.150), (0.35, 0.190), (0.47, 0.216), (0.62, 0.218), (0.74, 0.190), (0.84, 0.132), (0.92, 0.085))
    c = curve((0.27, 1.4), (0.46, 2.6), (0.62, 4.6), (0.78, 6.0), (0.92, 9.0))
    base = shield_shape(yf, yi, w, c, 0.905, 0.285, 0.045)
    # A soft fold from the shoulder to the nose.
    shape = lambda x, y, z: base(x, y, z) - 0.006 * np.exp(-((z - 0.625 - 0.9 * np.abs(x) * np.abs(x) * 2.2) / 0.022) ** 2) * np.clip((y - 0.33) / 0.06, 0, 1)
    ps = [solid(shape, (-0.25, 0.17, 0.25), (0.25, 0.62, 0.95), 0.006, 'paint', 0, 4200, True)]
    ps = paint(ps, 'paint', lambda x, y, z: y - (yi(z) + 0.020 + 0.35 * np.maximum(0, np.abs(x) - 0.10)), 'black')
    petal = lambda x, z: ((np.abs(x) - 0.128) * 0.86 + (z - 0.700) * 0.50) ** 2 / 0.042 ** 2 + ((z - 0.700) * 0.86 - (np.abs(x) - 0.128) * 0.50) ** 2 / 0.021 ** 2 - 1
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(petal(x, z) * 0.02, 0.33 - y), 'amber')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(np.abs(z - 0.515) - 0.012 + 0.25 * np.abs(x) ** 1.5, np.abs(x) - 0.085), 0.33 - y), 'black')
    out += ps
    out.append(tube(bend((-0.045, 0.527, 0.575), (0, 0.5405, 0.568), (0.045, 0.527, 0.575), n=9), 0.004, 'chrome', 0, 6))

    def cowl(x, y, z):
        d = smin(blob(x, y, z, (0, 0.345, 0.985), (0.185, 0.085, 0.062)), blob(x, y, z, (0, 0.385, 0.990), (0.125, 0.082, 0.078)), 0.06)
        return smin(d, rod(x, y, z, (0, 0.37, 0.88), (0, 0.35, 0.96), 0.060), 0.03)
    k = solid(cowl, (-0.22, 0.23, 0.86), (0.22, 0.50, 1.10), 0.0055, 'paint', STEER, 2000, True)
    lens = lambda x, y, z: np.maximum((x / 0.098) ** 2 + ((z - 0.985 + 0.6 * x * x) / 0.052) ** 2 - 1, (0.385 - y) * 20)
    ps = paint([k], 'paint', lens, 'lens')
    ps = paint(ps, 'lens', lambda x, y, z: np.minimum(np.abs((x / 0.090) ** 2 + ((z - 0.985 + 0.6 * x * x) / 0.045) ** 2 - 1) - 0.10, (x / 0.036) ** 2 + ((z - 0.985) / 0.030) ** 2 - 1), 'head')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(y - 0.345 + (z - 0.99) * 0.3, 0.996 - z), np.abs(x) - 0.095), 'glass')
    ps = paint(ps, 'paint', lambda x, y, z: y - 0.330 + (z - 0.99) * 0.3, 'black')
    out += ps
    out += bars(0.345, 1.000, 0.345, 0.004, 'oval', 0.190)
    out.append(solid(lambda x, y, z: smin(box(x, y, z, (0, 0.045, 0.278), (0.150, 0.245, 0.032), 0.028), box(x, y, z, (0, 0.03, 0.225), (0.100, 0.21, 0.04), 0.03), 0.03), (-0.2, -0.25, 0.15), (0.2, 0.34, 0.34), 0.007, 'black', 0, 1000, True))
    out += [slab([(-0.18, 0.3105), (0.24, 0.3105), (0.24, 0.314), (-0.18, 0.314)], x - 0.008, x + 0.008, 'rubber') for x in (-0.11, -0.075, 0.075, 0.11)]
    o = Flat(loop([(-0.140, 0.296), (-0.150, 0.50), (-0.118, 0.690), (-0.30, 0.728), (-0.60, 0.752), (-0.82, 0.788), (-0.915, 0.780), (-0.905, 0.715), (-0.80, 0.640), (-0.64, 0.580), (-0.48, 0.535), (-0.38, 0.440), (-0.30, 0.325), (-0.22, 0.288)], sharp=(0,)))
    wb = curve((-0.93, 0.055), (-0.86, 0.092), (-0.72, 0.128), (-0.55, 0.152), (-0.38, 0.160), (-0.25, 0.146), (-0.12, 0.108))
    zb = curve((0.28, 0.80), (0.46, 0.95), (0.60, 1.0), (0.70, 0.97), (0.79, 0.82))
    crease = lambda y, z: 0.006 * np.exp(-((z - 0.600 - 0.30 * np.maximum(0, y + 0.62) ** 1.3 + (y + 0.62) * 0.10) / 0.020) ** 2)
    t = solid(lambda x, y, z: smax(o(y, z), (np.abs(x) - wb(y) * zb(z) - crease(y, z)) * 0.93, 0.045), (-0.2, -0.96, 0.26), (0.2, -0.08, 0.83), 0.0065, 'paint', 0, 3400, True)
    ps = paint([t], 'paint', lambda x, y, z: z - 0.352 - (y + 0.3) * 0.30, 'black')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(y + 0.835 + 0.28 * np.abs(x), np.abs(z - 0.735) - 0.034), 'tail')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(y + 0.730, -0.835 - 0.28 * np.abs(x) - y), np.abs(z - 0.715) - 0.018), 'amber')
    out += ps
    ws = curve((-0.82, 0.070), (-0.73, 0.112), (-0.56, 0.132), (-0.36, 0.134), (-0.20, 0.100), (-0.08, 0.050))
    out += seat_piece([(-0.088, 0.708), (-0.105, 0.748), (-0.21, 0.772), (-0.38, 0.764), (-0.48, 0.778), (-0.62, 0.802), (-0.76, 0.810), (-0.815, 0.786), (-0.72, 0.762), (-0.42, 0.726), (-0.18, 0.708)], ws, (-0.44,))
    out.append(tube(bend((0.100, -0.62, 0.774), (0.110, -0.76, 0.812), (0.078, -0.888, 0.835), (0, -0.918, 0.838), (-0.078, -0.888, 0.835), (-0.110, -0.76, 0.812), (-0.100, -0.62, 0.774), n=30), 0.0105, 'alloy', 0, 8))
    out += drive(wr, (-0.265, 0.278), ((0.150, -0.33, 0.215), (0.160, -0.79, 0.300)), 0.052, 'alloy')
    out.append(fender(wr, 0.266, 0.052, 72, 180, 0.012, 'black', 0, 13, 7))
    out += plate(-0.880, 0.535, 12)
    out += details(t.shape, [[(-0.19, 0.38), (-0.29, 0.50), (-0.48, 0.595), (-0.70, 0.655), (-0.835, 0.700)]], (0.345, 1.000))
    out.append(solid(lambda x, y, z: rod(x, y, z, (0, -0.745, 0.665), (0, -0.828, 0.54), 0.028, 0.018), (-0.06, -0.92, 0.49), (0.06, -0.7, 0.72), 0.007, 'black', 0, 160))
    return out


def loc():
    """Lốc 155: a tunnel between the knees, folded panels, slit lamps low in the shield, kicked up tail."""
    wf, wr, R = (0.680, 0.254), (-0.600, 0.258), 0.254
    out = wheel(wf, R, 0.092, 0.180, FRONT, 5, True, 0.105, 0.1, 0.25) + wheel(wr, 0.258, 0.104, 0.180, REAR, 5, True, 0, 0.4, 0.25)
    out.append(fender(wf, 0.268, 0.064, 22, 158, 0.060, 'paint2'))
    out += both([tube([(0.062, 0.485, 0.70), (0.062, 0.680, 0.266)], [0.020, 0.017], 'dark', STEER, 10)])
    out.append(solid(lambda x, y, z: box(x, y, z, (0.056, 0.630, 0.335), (0.013, 0.024, 0.038), 0.01), (0.03, 0.57, 0.27), (0.09, 0.69, 0.40), 0.005, 'brake', STEER, 150))
    yf = curve((0.27, 0.335), (0.38, 0.362), (0.48, 0.420), (0.56, 0.530), (0.63, 0.598), (0.70, 0.592), (0.80, 0.530), (0.90, 0.452))
    yi = curve((0.27, 0.268), (0.42, 0.236), (0.60, 0.244), (0.76, 0.280), (0.92, 0.330))
    w = curve((0.27, 0.130), (0.36, 0.180), (0.50, 0.215), (0.66, 0.232), (0.76, 0.205), (0.85, 0.135), (0.92, 0.085))
    c = curve((0.27, 1.2), (0.46, 2.6), (0.60, 6.2), (0.70, 5.6), (0.82, 7.0), (0.92, 9.0))
    base = shield_shape(yf, yi, w, c, 0.905, 0.285, 0.020)

    def shape(x, y, z):
        ax = np.abs(x)
        front = np.clip((y - 0.33) / 0.06, 0, 1)
        fold = ridge(z - 0.735 - 0.55 * np.sqrt(ax * ax + 1e-4), 0.036) * 0.017      # shoulder line over the lamps
        dent = ridge(z - 0.640 - 0.42 * np.sqrt(ax * ax + 1e-4), 0.044) * 0.014      # the lamps sit in this one
        return base(x, y, z) - (fold - dent) * front
    ps = [solid(shape, (-0.26, 0.17, 0.25), (0.26, 0.66, 0.95), 0.0055, 'paint', 0, 5200, True)]
    ps = paint(ps, 'paint', lambda x, y, z: y - (yi(z) + 0.018 + 0.30 * np.maximum(0, np.abs(x) - 0.10)), 'black')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(z - 0.555 - 0.30 * np.abs(x), 0.2 - y), 'paint2')
    slit = lambda x, z: np.maximum(np.abs(z - 0.650 - 0.40 * np.abs(x)) - 0.020 * np.clip((np.abs(x) - 0.012) / 0.05, 0.25, 1), np.maximum(0.018 - np.abs(x), np.abs(x) - 0.172 + (z - 0.70) * 0.5))
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(slit(x, z), 0.36 - y), 'glass')
    ps = paint(ps, 'glass', lambda x, y, z: np.maximum(np.maximum(np.abs(z - 0.659 - 0.40 * np.abs(x)) - 0.0062, np.maximum(0.030 - np.abs(x), np.abs(x) - 0.155)), 0.36 - y), 'head')
    ps = paint(ps, 'glass', lambda x, y, z: np.maximum(np.maximum(np.abs(z - 0.640 - 0.40 * np.abs(x)) - 0.0035, np.maximum(0.105 - np.abs(x), np.abs(x) - 0.160)), 0.36 - y), 'amber')
    out += ps

    def cowl(x, y, z):
        d = smin(blob(x, y, z, (0, 0.360, 0.975), (0.180, 0.080, 0.050)), box(x, y, z + 0.35 * (y - 0.42), (0, 0.405, 0.972), (0.070, 0.060, 0.030), 0.028), 0.05)
        return smin(d, rod(x, y, z, (0, 0.385, 0.88), (0, 0.365, 0.95), 0.060), 0.03)
    k = solid(cowl, (-0.22, 0.24, 0.86), (0.22, 0.52, 1.07), 0.0055, 'paint2', STEER, 1800, True)
    ps = paint([k], 'paint2', lambda x, y, z: np.maximum(np.maximum(y - 0.375 + (z - 0.98) * 0.4, 0.985 - z), np.abs(x) - 0.100), 'glass')
    out += ps
    # Fly screen.
    u, t = np.linspace(-1, 1, 11)[None], np.linspace(0, 1, 9)[:, None]
    half = 0.115 - 0.055 * t ** 2
    g = np.dstack([u * half, 0.468 - 0.105 * t - 0.055 * u ** 2 * (1 + 0 * t), 0.945 + 0.175 * t - 0.030 * u ** 2 + 0 * u])
    out.append(sheet(g[:, ::-1], 0.004, 'visor', STEER))
    out += bars(0.360, 0.990, 0.350, -0.004, 'blade', 0.170)
    # Floor boards either side of the tunnel.
    out.append(solid(lambda x, y, z: smin(box(x, y, z, (0, 0.045, 0.290), (0.158, 0.250, 0.034), 0.024), box(x, y, z, (0, 0.03, 0.225), (0.105, 0.215, 0.045), 0.03), 0.03), (-0.2, -0.26, 0.14), (0.2, 0.35, 0.35), 0.007, 'black', 0, 1000, True))
    tz = curve((-0.20, 0.660), (-0.05, 0.590), (0.12, 0.560), (0.25, 0.590), (0.33, 0.640))
    tun = lambda x, y, z: smax(smax(z - tz(y), np.abs(x) - 0.072 - 0.05 * np.clip((0.42 - z) / 0.1, 0, 1), 0.030), np.maximum(np.abs(y - 0.07) - 0.27, 0.30 - z), 0.01)
    ps = [solid(tun, (-0.15, -0.25, 0.27), (0.15, 0.38, 0.70), 0.0065, 'paint2', 0, 1300, True)]
    ps = paint(ps, 'paint2', lambda x, y, z: np.maximum(np.abs(z - tz(y) + 0.045) - 0.012, 0.055 - np.abs(x)), 'paint')
    out += ps
    o = Flat(loop([(-0.135, 0.305), (-0.145, 0.50), (-0.110, 0.700), (-0.30, 0.730), (-0.58, 0.758), (-0.82, 0.838), (-0.975, 0.880), (-0.960, 0.838), (-0.80, 0.720), (-0.63, 0.612), (-0.48, 0.555), (-0.38, 0.450), (-0.29, 0.330), (-0.21, 0.298)], sharp=(0, 6, 7)))
    wb = curve((-0.98, 0.040), (-0.88, 0.078), (-0.72, 0.118), (-0.54, 0.148), (-0.38, 0.162), (-0.25, 0.150), (-0.11, 0.108))
    line = lambda y: 0.640 - 0.34 * (y + 0.40)

    def tail(x, y, z):
        q = z - line(y)
        wz = 1.01 - 0.65 * np.sqrt(q * q + 2e-4)      # a fold, falling away both ways
        return smax(o(y, z), (np.abs(x) - wb(y) * np.clip(wz, 0.6, 1.0) - 0.004) * 0.9, 0.022)
    ps = [solid(tail, (-0.2, -1.02, 0.27), (0.2, -0.07, 0.92), 0.0060, 'paint', 0, 3800, True)]
    ps = paint(ps, 'paint', lambda x, y, z: z - line(y) + 0.115 - 0.10 * (y + 0.3), 'paint2')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(y + 0.865 + 0.42 * np.abs(x), np.abs(z - 0.822 + 0.15 * (y + 0.95)) - 0.020), 'tail')
    out += ps
    ws = curve((-0.90, 0.055), (-0.80, 0.100), (-0.60, 0.130), (-0.36, 0.136), (-0.20, 0.102), (-0.08, 0.050))
    out += seat_piece([(-0.082, 0.716), (-0.100, 0.756), (-0.21, 0.782), (-0.38, 0.772), (-0.46, 0.790), (-0.53, 0.828), (-0.68, 0.862), (-0.83, 0.888), (-0.885, 0.872), (-0.76, 0.812), (-0.42, 0.734), (-0.18, 0.716)], ws, (-0.36, -0.58))
    out += both([tube(bend((0.108, -0.62, 0.800), (0.112, -0.76, 0.868), (0.082, -0.90, 0.905), n=12), np.linspace(0.013, 0.010, 12), 'dark', 0, 8)])
    out += drive(wr, (-0.27, 0.290), ((0.155, -0.33, 0.225), (0.172, -0.80, 0.375)), 0.056, 'steel')
    out.append(fender(wr, 0.272, 0.056, 70, 172, 0.012, 'black', 0, 13, 7))
    out += plate(-0.940, 0.560, 16)
    out += details(tail, [[(-0.21, 0.70), (-0.30, 0.655), (-0.34, 0.60)], [(-0.45, 0.735), (-0.62, 0.675), (-0.80, 0.755)]], (0.360, 0.990))
    out += [solid(lambda x, y, z: rod(x, y, z, (0, -0.79, 0.70), (0, -0.888, 0.565), 0.026, 0.016), (-0.06, -0.97, 0.52), (0.06, -0.74, 0.75), 0.007, 'black', 0, 160)]
    out += both([solid(lambda x, y, z: blob(x, y, z, (0.080, -0.895, 0.655), (0.040, 0.014, 0.014)), (0.03, -0.93, 0.62), (0.14, -0.86, 0.69), 0.005, 'amber', 0, 90)])
    return out
