"""Three cars of our own design: Thăng Long (luxury saloon), Cửu Long (long limousine), Bão 12 (open mid-engined supercar)."""
import shape
from shape import *
from scooters import both, surface_y

FL, REAR, FR = 1, 2, 4


def car_wheel(y, R, w, rim, x, part, design, disc=0.17):
    """One right-hand wheel; its outer face looks along +x."""
    at = (x, y, R)
    h = R - rim
    a = np.linspace(-1.3, 1.3, 9)
    tyre = [(-w * 0.40, rim - 0.004)] + [(w / 2 * np.sin(q) ** 1 if abs(q) > 1.29 else w / 2 * np.sign(q) * abs(np.sin(q)) ** 0.55, R - h * 0.62 + h * 0.62 * np.cos(q) ** 0.6) for q in a] + [(w * 0.40, rim - 0.004)]
    out = [lathe(tyre, 'rubber', part, 44, 'x', at, 50)]
    face = w * 0.40
    out.append(lathe([(-face, rim - 0.01), (-face, rim), (face - 0.004, rim), (face, rim - 0.004), (face, rim - 0.016), (face - 0.012, rim - 0.022), (face - 0.05, rim - 0.036), (-face + 0.02, rim - 0.036), (-face, rim - 0.01)], 'alloy', part, 44, 'x', at, 40))
    out.append(lathe([(-0.01, 0.02), (-0.01, disc), (0.012, disc), (0.012, 0.02)], 'steel', part, 32, 'x', at))
    out.append(lathe([(-face * 0.5, 0.0), (-face * 0.5, rim - 0.036)], 'inside', part, 24, 'x', at))
    hub = face - 0.018
    out.append(lathe([(hub - 0.05, 0.075), (hub - 0.01, 0.066), (hub, 0.052), (hub, 0.030), (hub + 0.004, 0.027), (hub + 0.004, 0.0005)], 'alloy', part, 20, 'x', at))
    out.append(lathe([(hub + 0.0045, 0.022), (hub + 0.007, 0.020), (hub + 0.007, 0.0005)], 'black', part, 16, 'x', at))
    n, wide, tip, sweep, mat = design
    r0, r1 = 0.050, rim - 0.012
    for i in range(n):
        q = i * 2 * np.pi / n
        pts = []
        for s, rr, ww in ((1, r0, wide), (1, (r0 + r1) / 2, wide * 0.72), (1, r1, tip), (-1, r1, tip), (-1, (r0 + r1) / 2, wide * 0.72), (-1, r0, wide)):
            b = q + sweep * (rr / rim) ** 1.5
            d = np.array([np.sin(b), np.cos(b)])
            pts.append(d * rr + s * ww * np.array([d[1], -d[0]]))
        sp = slab(np.array(pts), hub - 0.034, hub - 0.002, mat, part, 0.005)
        # Dished: the spokes lean outwards to the rim.
        rad = np.hypot(sp.v[:, 1], sp.v[:, 2]) / rim
        sp.v[:, 0] += 0.012 * rad ** 2
        out.append(sp.moved(t=(x, y, R)))
    return out


def caliper(y, R, x, mat='brake', disc=0.17):
    return solid(lambda a, b, c: np.maximum(box(a, b, c, (x + 0.005, y - disc * 0.78, R + 0.05), (0.030, 0.035, 0.075), 0.015), -(np.hypot(b - y, c - R) - disc * 0.62)),
                 (x - 0.07, y - disc - 0.08, R - 0.1), (x + 0.07, y, R + 0.18), 0.009, mat, 0, 140)


class Body:
    """Lower body and cabin from side outlines, plan widths and section widths."""

    def __init__(s, body, cabin, plan, section, glass, cabin_plan, axles, arch, nose=0.17, tail=0.11, crown=0.07, edge=0.075, blend=0.03, roof_crown=0.09, flare=0.012, extra=None):
        s.o, s.c = Flat(loop(body, 500), 0.012, 0.25), Flat(loop(cabin, 400), 0.012, 0.25)
        s.plan, s.section, s.glass, s.cabin_plan = curve(*plan), curve(*section), curve(*glass), curve(*cabin_plan)
        s.axles, s.arch, s.nose, s.tail, s.crown, s.edge, s.blend, s.roof_crown, s.flare, s.extra = axles, arch, nose, tail, crown, edge, blend, roof_crown, flare, extra
        s.mid = (max(p[0] for p in body) + min(p[0] for p in body)) / 2

    def wheel_r(s, y, z):
        return np.minimum(*[np.hypot(y - a, z - r) - q for (a, r), q in zip(s.axles, s.arch)])

    def side(s, y, z):
        """Half width of the lower body."""
        r = s.wheel_r(y, z)
        return s.plan(y) * s.section(z) + s.flare * np.exp(-(r / 0.06) ** 2)

    def cabin_side(s, y, z):
        return s.glass(z) * s.cabin_plan(y)

    def lower(s, x, y, z):
        q = x * x
        ys = y + q * np.where(y > s.mid, s.nose * np.clip((y - 0.8) / 1.2, 0, 1), -s.tail * np.clip((-1.0 - y) / 1.0, 0, 1))
        zs = z + s.crown * q * np.clip((z - 0.55) / 0.25, 0, 1)
        return smax(s.o(ys, zs), (np.abs(x) - s.side(y, z)) * 0.96, s.edge)

    def cabin(s, x, y, z):
        q = x * x
        ys = y + q * np.where(y > 0, 0.16, -0.12) * np.clip((np.abs(y) - 0.1) / 0.5, 0, 1)
        return smax(s.c(ys, z + s.roof_crown * q), (np.abs(x) - s.cabin_side(y, z)) * 0.93, 0.055)

    def __call__(s, x, y, z):
        d = smin(s.lower(x, y, z), s.cabin(x, y, z), s.blend)
        if s.extra:
            d = s.extra(s, x, y, z, d)
        return d

    def make(s, lo, hi, step, tris):
        """The skin with round wheel openings, their liners and rolled lips."""
        out = [cut(solid(s, lo, hi, step, 'paint', 0, tris, True), lambda x, y, z: np.maximum(s.wheel_r(y, z), 0.50 - np.abs(x)), 'hole')[1]]
        for (a, r), q in zip(s.axles, s.arch):
            t = np.radians(np.linspace(-32, 212, 27))
            y, z = a + q * np.cos(t), r + q * np.sin(t)
            keep = z > 0.13
            y, z = y[keep], z[keep]
            edge = np.array([s.skin(p, k) for p, k in zip(y, z)])
            g = np.dstack([np.linspace(0.50, 1, 4)[None] * 0 + 0.50 + (edge[:, None] - 0.50) * np.linspace(0, 1, 4)[None], y[:, None] + np.zeros((1, 4)), z[:, None] + np.zeros((1, 4))])
            liner = sheet(g, 0.004, 'inside')
            lip = tube(np.c_[edge - 0.003, y, z], 0.0075, 'paint', 0, 6)
            out += both([liner, lip])
        return out

    def skin(s, y, z):
        """Outermost x of the car at (y, z)."""
        q = np.linspace(1.15, 0.5, 260)
        v = s(q, np.full(260, y), np.full(260, z)) < 0
        return q[np.argmax(v)] if v.any() else 0.6


def spread(shape, xs, z, lo, hi, dz=0.0):
    """Points on the front (or back) of a shape at the given x."""
    out = []
    for x in xs:
        if hi > lo:
            out.append((x, surface_y(shape, x, z + dz * abs(x), lo, hi), z + dz * abs(x)))
        else:
            out.append((x, -surface_y(lambda a, b, c: shape(a, -b, c), x, z + dz * abs(x), -lo, -hi), z + dz * abs(x)))
    return np.array(out)


def trim(b, outline, r, side, reach, n=72):
    """A bright line round a window."""
    if shape.DETAIL < 0.5:
        return None
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.r_[outline, outline[:1]], axis=0), axis=1))]
    q = np.linspace(0, s[-1], n, endpoint=False)
    o = np.r_[outline, outline[:1]]
    y, z = np.interp(q, s, o[:, 0]), np.interp(q, s, o[:, 1])
    x = np.array([first_in(b, a, c, reach) for a, c in zip(y, z)])
    return tube(np.c_[side * (x + 0.001), y, z], r, 'chrome', 0, 5, True)


def first_in(f, y, z, reach):
    """Outermost x of a shape at (y, z), to a tenth of a millimetre."""
    a, b = 0.0, reach
    q = np.linspace(reach, 0, 200)
    v = f(q, np.full(200, y), np.full(200, z)) < 0
    if not v.any():
        return 0.0
    i = int(np.argmax(v))
    a, b = q[i], q[max(0, i - 1)]
    for _ in range(12):
        m = (a + b) / 2
        a, b = (m, b) if f(np.array([m]), np.array([y]), np.array([z]))[0] < 0 else (a, m)
    return a


def seats(rows, w=0.27, mat='leather'):
    """rows: (y, z, height); only the front row has headrests, or they would fill the rear window."""
    out = []
    for i, (y, z, high) in enumerate(rows):
        for x in (-0.37, 0.37):
            def f(a, b, c, x=x, y=y, z=z, high=high, rest=i == 0):
                back = b + (c - z) * 0.30
                d = smin(box(a, b, c, (x, y + 0.02, z + 0.06), (w * 0.86, 0.24, 0.07), 0.06), box(a, back, c, (x, y - 0.20, z + 0.36 * high), (w * 0.84, 0.065, 0.30 * high), 0.06), 0.05)
                return smin(d, box(a, back, c, (x, y - 0.20, z + 0.76 * high), (0.13, 0.05, 0.085 * high), 0.04), 0.03) if rest else d
            out.append(solid(f, (x - 0.32, y - 0.62, z - 0.05), (x + 0.32, y + 0.32, z + 0.92), 0.02, mat, 0, 460))
    return out


def steering_wheel(x, y, z, tilt=24, r=0.185, part=3):
    a = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    t = np.radians(tilt)
    ring = np.c_[r * np.cos(a), -r * np.sin(a) * np.sin(t), r * np.sin(a) * np.cos(t)] + (x, y, z)
    out = [tube(ring, 0.0135, 'black', part, 6, True), solid(lambda p, q, s: blob(p, q, s, (x, y + 0.02, z), (0.07, 0.03, 0.055)), (x - 0.1, y - 0.03, z - 0.08), (x + 0.1, y + 0.08, z + 0.08), 0.012, 'black', part, 90)]
    for q in (0, np.pi, -np.pi / 2):
        e = np.array([r * np.cos(q), -r * np.sin(q) * np.sin(t), r * np.sin(q) * np.cos(t)])
        out.append(tube([np.array([x, y + 0.015, z]), np.array([x, y, z]) + e], 0.010, 'alloy', part, 5))
    return out


def mirrors(x, y, z, size=(0.105, 0.058, 0.066)):
    c = (x, y, z)
    h = solid(lambda a, b, d: smin(smax(blob(a, b, d, c, size), y - 0.030 - b, 0.012), rod(a, b, d, (x - 0.16, y + 0.03, z - 0.055), (x - 0.02, y + 0.01, z - 0.025), 0.020, 0.024), 0.03),
              (x - 0.2, y - 0.09, z - 0.11), (x + 0.15, y + 0.11, z + 0.11), 0.008, 'paint', 0, 420)
    g, rest = cut(h, lambda a, b, d: np.maximum(b - y + 0.024, blob(a, b, d, c, np.array(size) * (0.86, 1.5, 0.84))), 'chrome')
    low, top = cut(rest, lambda a, b, d: d - z + 0.030, 'black')
    return both([q for q in (g, low, top) if q is not None])


def plate_board(y, z, back, tilt=0.0, w=0.235, h=0.082):
    """Number plate 470 x 165 mm (rear, two rows) flat on the bumper."""
    s = -1 if back else 1
    t = np.radians(tilt) * s
    R = np.array([[1, 0, 0], [0, np.cos(t), np.sin(t)], [0, -np.sin(t), np.cos(t)]])
    return [board(w, h, 0.006, 'plate').moved(R, (0, y, z))]


def shell(b, windows, top, tris=1300):
    """What is seen through the windows: the cabin's lining, open where the glass is."""
    f = lambda x, y, z: smax(b.cabin(x, y, z) + 0.035, 0.60 - z, 0.05)
    s = solid(f, (-1.0, b_range(b)[0], 0.5), (1.0, b_range(b)[1], top), 0.028, 'inside', 0, tris, True)
    s = Piece(s.v, s.f[:, ::-1], -s.n, 'inside', 0, None)
    for w in windows:
        s = cut(s, w, 'hole')[1]
    return s


def b_range(b):
    c = b.c
    return c.lo[0] + 0.2, c.lo[0] + c.step * c.d.shape[0] - 0.2


def rims_and_wheels(front, rear, design, wheel_w, rim, track, calipers='brake'):
    out = []
    (fy, fr), (ry, rr) = front, rear
    f = car_wheel(fy, fr, wheel_w[0], rim[0], track[0], FL, design)
    r = car_wheel(ry, rr, wheel_w[1], rim[1], track[1], REAR, design)
    # +x is the driver's right.
    out += [p.copy(part=FR) for p in f] + [p.mirrored() for p in f] + r + [p.mirrored() for p in r]
    c = [caliper(fy, fr, track[0], calipers), caliper(ry, rr, track[1], calipers)]
    return out + both(c)


def thang_long():
    """Thăng Long: calm three-box saloon with a fast roof, a full width light line front and back, a low wide mesh mouth."""
    fa, ra, R = 1.60, -1.42, 0.348
    line = lambda y: 0.775 + 0.030 * (0.6 - y) / 2.4      # the crease along the flanks
    b = Body(
        body=[(2.34, 0.205), (2.455, 0.33), (2.475, 0.52), (2.43, 0.66), (2.28, 0.765), (1.85, 0.860), (1.25, 0.935), (0.80, 0.965), (-0.40, 0.985), (-1.40, 1.030), (-2.05, 1.050), (-2.36, 1.035), (-2.455, 0.955), (-2.475, 0.76), (-2.46, 0.50), (-2.36, 0.27), (-2.10, 0.205), (0, 0.185)],
        cabin=[(1.12, 0.880), (0.62, 1.170), (0.22, 1.352), (-0.12, 1.424), (-0.52, 1.432), (-0.98, 1.376), (-1.50, 1.215), (-2.02, 1.035), (-1.90, 0.90), (-0.40, 0.80)],
        plan=[(2.48, 0.700), (2.30, 0.845), (2.00, 0.915), (1.60, 0.940), (0.6, 0.938), (-0.6, 0.945), (-1.42, 0.952), (-2.00, 0.915), (-2.30, 0.850), (-2.48, 0.735)],
        section=[(0.18, 0.925), (0.30, 0.965), (0.45, 0.985), (0.62, 0.995), (0.78, 1.0), (0.90, 0.970), (1.02, 0.915), (1.10, 0.86)],
        glass=[(0.80, 0.845), (0.98, 0.828), (1.15, 0.752), (1.30, 0.668), (1.44, 0.575)],
        cabin_plan=[(1.15, 0.80), (0.60, 0.945), (0.0, 1.0), (-0.8, 0.985), (-1.4, 0.925), (-2.0, 0.83)],
        axles=((fa, R), (ra, R)), arch=(0.388, 0.388),
        extra=lambda s, x, y, z, d: d - 0.010 * ridge(z - line(y), 0.05) * np.clip((np.abs(x) - 0.7) / 0.1, 0, 1) * np.clip((2.1 - np.abs(y)) / 0.6, 0, 1)
        + 0.012 * ridge(z - 0.42 - 0.02 * y, 0.09) * np.clip((np.abs(x) - 0.7) / 0.1, 0, 1) * np.clip((1.15 - np.abs(y - 0.1)) / 0.3, 0, 1),
    )
    pane = loop([(0.80, 1.012), (0.52, 1.158), (0.20, 1.300), (-0.12, 1.352), (-0.52, 1.356), (-0.95, 1.304), (-1.32, 1.182), (-1.58, 1.068), (-1.30, 1.053), (-0.40, 1.030)], sharp=(0, 7))
    side_win = Flat(pane, 0.008)
    pillar = lambda y, z: np.minimum(np.abs(y + 0.330 - 0.10 * (z - 1.2)) - 0.030, np.abs(y + 1.235 + 0.55 * (z - 1.2)) - 0.012)
    glass_side = lambda x, y, z: np.maximum(np.maximum(side_win(y, z), -pillar(y, z)), 0.40 - np.abs(x))
    front = lambda x, y, z: np.maximum(np.maximum(np.abs(x) - b.cabin_side(y, z) + 0.075, 0.985 - 0.10 * x * x - z), np.maximum(z - 1.355 + 0.10 * x * x, 0.15 - y))
    back = lambda x, y, z: np.maximum(np.maximum(np.abs(x) - b.cabin_side(y, z) + 0.085, 1.090 - z), np.maximum(z - 1.365 + 0.10 * x * x, y + 0.90))
    sun = lambda x, y, z: np.maximum(np.maximum(np.abs(x) - 0.47, np.abs(y + 0.38) - 0.46), 1.2 - z)

    ps = b.make((-1.05, -2.6, 0.15), (1.05, 2.6, 1.48), 0.0145, 10500)
    for g in (glass_side, front, back):
        ps = paint(ps, 'paint', g, 'window')
    ps = paint(ps, 'paint', sun, 'glass')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(side_win(y, z), pillar(y, z)), 0.40 - np.abs(x)), 'black')
    ps = paint(ps, 'paint', lambda x, y, z: z - 0.235 - 0.02 * np.clip(np.abs(y) - 1.9, 0, 1), 'black')
    # Face: lamps joined by a thin line, a low mouth below.
    mid = lambda x: 0.652 + 0.030 * np.clip(np.abs(x) - 0.42, 0, 1)
    lamp = lambda x, z: np.abs(z - mid(x) + 0.010) - 0.016 - 0.026 * np.clip((np.abs(x) - 0.40) / 0.16, 0, 1)
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(lamp(x, z), 1.80 - y), np.abs(x) - 0.86), 'glass', 0.03)
    ps = paint(ps, 'glass', lambda x, y, z: np.maximum(np.maximum(np.abs(z - mid(x) - 0.012 * np.clip((np.abs(x) - 0.40) / 0.16, 0, 1)) - 0.0065, 1.80 - y), np.abs(x) - 0.835), 'head', 0.03)
    ps = paint(ps, 'glass', lambda x, y, z: np.maximum(np.minimum(np.minimum(*[np.hypot(np.abs(x) - q, z - mid(x) + 0.018) - 0.017 for q in (0.60, 0.675)]), np.hypot(np.abs(x) - 0.75, z - mid(x) + 0.018) - 0.017), 1.80 - y), 'lens', 0.012)
    mouth = lambda x, z: np.maximum(np.abs(z - 0.410) - 0.100 + 0.05 * np.clip(np.abs(x) - 0.42, 0, 1) / 0.25, np.abs(x) - 0.62 + (0.51 - z) * 0.35)
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(mouth(x, z), 1.95 - y), 'inside')
    # Tail: one red line from corner to corner.
    tl = lambda x, z: np.abs(z - 0.880 - 0.02 * np.abs(x)) - 0.012 - 0.022 * np.clip((np.abs(x) - 0.42) / 0.3, 0, 1)
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(tl(x, z), y + 2.06 + 0 * z), 'tail', 0.04)
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(z - 0.395 + 0.05 * np.abs(x), y + 2.05), 0 * x - 1), 'black')
    out = ps
    for z in (0.350, 0.382, 0.414, 0.446, 0.478):
        xs = np.linspace(-1, 1, 17) * (0.575 - (0.51 - z) * 0.35)
        out.append(tube(spread(b, xs, z, 2.0, 2.6) + (0, 0.001, 0), 0.0065, 'chrome', 0, 5))
    # Badge: five waves in a ring would be too fine; a plain polished disc.
    out.append(lathe([(0.0, 0.001), (0.004, 0.026), (0.0, 0.030)], 'chrome', 0, 20, 'y', (0, surface_y(b, 0, 0.562, 2.2, 2.6), 0.562)))
    # Exhaust trims and plates.
    out += both([solid(lambda x, y, z: np.maximum(box(x, y, z, (0.60, -2.385, 0.322), (0.095, 0.05, 0.026), 0.02), -box(x, y, z, (0.60, -2.44, 0.322), (0.082, 0.05, 0.015), 0.012)), (0.48, -2.46, 0.27), (0.72, -2.31, 0.37), 0.007, 'chrome', 0, 220)])
    out += plate_board(surface_y(lambda a, q, c: b(a, -q, c), 0, 0.62, 2.2, 2.6) * -1 - 0.004, 0.640, True, 4)
    out += plate_board(surface_y(b, 0, 0.262, 2.2, 2.6) + 0.006, 0.268, False, 0, 0.235, 0.050)
    # Doors, bonnet, boot, handles, window trim.
    for sd in (1, -1):
        for g in ([(0.98, 0.965), (1.02, 0.70), (0.93, 0.36), (0.85, 0.285)], [(-0.335, 1.01), (-0.345, 0.70), (-0.350, 0.285)], [(-1.20, 1.02), (-1.10, 0.88), (-1.02, 0.72), (-0.92, 0.45), (-0.80, 0.285)]):
            out.append(seam(b, g, 0.0032, sd, 34, reach=1.1))
        out.append(seam(b, [(0.85, 0.285), (-0.35, 0.285), (-0.80, 0.285)], 0.0032, sd, 20, reach=1.1))
        out.append(trim(b, pane, 0.0052, sd, 1.1))
        for y in (-0.16, -1.00):
            x = [q for q in np.linspace(1.05, 0.7, 200) if b(np.array([q]), np.array([y]), np.array([0.845]))[0] < 0][0]
            out.append(solid(lambda p, q, r: box(p, q, r, (sd * (x + 0.002), y, 0.845), (0.010, 0.098, 0.011), 0.009), (sd * x - 0.04, y - 0.13, 0.81), (sd * x + 0.04, y + 0.13, 0.88), 0.008, 'chrome', 0, 110))
    out += [tube(np.array([(x, y, z) for x, y, z in top_line(b, xs, ys)]), 0.0030, 'inside', 0, 5) for xs, ys in (
        (np.linspace(-0.74, 0.74, 24), 2.20 - 0.24 * np.linspace(-0.74, 0.74, 24) ** 2), (np.full(16, 0.765), np.linspace(1.05, 2.06, 16)), (np.full(16, -0.765), np.linspace(1.05, 2.06, 16)),
        (np.linspace(-0.68, 0.68, 20), np.full(20, -2.02) + 0.10 * np.linspace(-0.68, 0.68, 20) ** 2))]
    out += mirrors(1.000, 0.700, 1.060)
    out += rims_and_wheels((fa, R), (ra, R), (10, 0.018, 0.013, 0.0, 'alloy'), (0.245, 0.265), (0.262, 0.262), (0.815, 0.815), 'dark')
    out += cabin_fit(b, (glass_side, front, back), 1.42, [(-0.02, 0.31, 1), (-0.86, 0.33, 0.95)], (-0.37, 0.46, 0.850), (-1.12, -1.95, 1.055))
    return out


def top_line(shape, xs, ys):
    from scooters import surface_z
    return [(x, y, surface_z(shape, x, y, 0.5, 1.5)) for x, y in zip(xs, ys)]


def cabin_fit(b, windows, top, rows, wheel, shelf, mat='leather'):
    """Lining, dashboard, seats and steering wheel; `shelf`: (from, to, height) of the board below the rear window."""
    out = [shell(b, windows, top)]
    y1, y2, z1 = shelf
    out.append(solid(lambda x, y, z: smax(box(x, y, z, (0, (y1 + y2) / 2, z1 - 0.10), (0.75, (y1 - y2) / 2, 0.10), 0.02), b.cabin(x, y, z) + 0.040, 0.01), (-0.8, y2 - 0.05, z1 - 0.22), (0.8, y1 + 0.05, z1 + 0.04), 0.016, 'matte', 0, 260))
    y0 = wheel[1]
    out.append(solid(lambda x, y, z: smax(box(x, y, z, (0, y0 + 0.38, wheel[2] - 0.05), (0.72, 0.25, 0.13), 0.06), b.cabin(x, y, z) + 0.05, 0.02), (-0.8, y0 + 0.05, wheel[2] - 0.32), (0.8, y0 + 0.70, wheel[2] + 0.12), 0.02, 'matte', 0, 300))
    return out + seats(rows, mat=mat) + steering_wheel(*wheel)


def cuu_long():
    """Cửu Long: long, tall and quiet. An arched mouth filled with a woven lattice, lamps as short upright bars at the corners."""
    fa, ra, R = 1.93, -1.62, 0.392
    b = Body(
        body=[(2.60, 0.245), (2.765, 0.36), (2.80, 0.62), (2.785, 0.86), (2.69, 0.985), (2.25, 1.050), (1.60, 1.090), (1.00, 1.112), (-0.60, 1.125), (-1.62, 1.128), (-2.30, 1.095), (-2.70, 1.020), (-2.845, 0.895), (-2.875, 0.64), (-2.80, 0.36), (-2.58, 0.255), (0, 0.230)],
        cabin=[(1.24, 1.02), (0.88, 1.270), (0.54, 1.480), (0.22, 1.585), (-0.45, 1.622), (-1.10, 1.600), (-1.66, 1.490), (-2.12, 1.270), (-2.44, 1.080), (-2.2, 0.98), (-0.4, 0.90)],
        plan=[(2.80, 0.800), (2.64, 0.905), (2.30, 0.962), (1.90, 0.985), (0.6, 0.992), (-0.6, 1.0), (-1.62, 1.0), (-2.25, 0.958), (-2.66, 0.880), (-2.88, 0.780)],
        section=[(0.22, 0.945), (0.36, 0.975), (0.55, 0.992), (0.78, 1.0), (0.96, 0.985), (1.08, 0.945), (1.18, 0.89)],
        glass=[(0.95, 0.885), (1.12, 0.862), (1.28, 0.800), (1.46, 0.715), (1.62, 0.620)],
        cabin_plan=[(1.25, 0.83), (0.75, 0.955), (0.1, 1.0), (-1.0, 0.99), (-1.7, 0.94), (-2.4, 0.85)],
        axles=((fa, R), (ra, R)), arch=(0.434, 0.434), nose=0.13, tail=0.09, crown=0.06, edge=0.085, roof_crown=0.08,
        extra=lambda s, x, y, z, d: d - 0.011 * ridge(z - 0.900 - 0.012 * y, 0.045) * np.clip((np.abs(x) - 0.75) / 0.1, 0, 1) * np.clip((2.5 - np.abs(y)) / 0.7, 0, 1)
        - 0.018 * ridge(np.abs(x) - 0.42 + 0.03 * y, 0.10) * np.clip((z - 0.9) / 0.1, 0, 1) * np.clip((y - 1.15) / 0.4, 0, 1) * np.clip((2.62 - y) / 0.5, 0, 1),
    )
    pane = loop([(0.90, 1.155), (0.66, 1.306), (0.42, 1.440), (0.14, 1.510), (-0.45, 1.538), (-1.08, 1.516), (-1.54, 1.418), (-1.86, 1.286), (-2.02, 1.188), (-1.50, 1.172), (-0.40, 1.165)], sharp=(0, 8))
    side_win = Flat(pane, 0.008)
    pillar = lambda y, z: np.minimum(np.abs(y + 0.220 - 0.08 * (z - 1.3)) - 0.034, np.abs(y + 1.470 + 0.45 * (z - 1.3)) - 0.022)
    glass_side = lambda x, y, z: np.maximum(np.maximum(side_win(y, z), -pillar(y, z)), 0.40 - np.abs(x))
    front = lambda x, y, z: np.maximum(np.maximum(np.abs(x) - b.cabin_side(y, z) + 0.085, 1.130 - 0.10 * x * x - z), np.maximum(z - 1.510 + 0.10 * x * x, 0.30 - y))
    back = lambda x, y, z: np.maximum(np.maximum(np.abs(x) - b.cabin_side(y, z) + 0.15, 1.200 - z), np.maximum(z - 1.500 + 0.10 * x * x, y + 1.35))
    ps = b.make((-1.1, -3.0, 0.18), (1.1, 2.95, 1.68), 0.0165, 11000)
    for g in (glass_side, front, back):
        ps = paint(ps, 'paint', g, 'window')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(side_win(y, z), pillar(y, z)), 0.40 - np.abs(x)), 'black')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(np.abs(x) - 0.45, np.abs(y + 0.95) - 0.42), 1.4 - z), 'glass')
    ps = paint(ps, 'paint', lambda x, y, z: z - 0.285, 'black')
    arch = Flat(loop([(-0.44, 0.445), (0.44, 0.445), (0.515, 0.52), (0.475, 0.70), (0.33, 0.845), (0, 0.895), (-0.33, 0.845), (-0.475, 0.70), (-0.515, 0.52)]), 0.006)
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(arch(x, z), 2.2 - y), 'inside')
    bars = lambda x, z: np.maximum(np.minimum(np.minimum(np.abs(np.abs(x) - 0.655) - 0.013, np.abs(np.abs(x) - 0.705) - 0.013), np.abs(np.abs(x) - 0.755) - 0.013), np.abs(z - 0.745) - 0.070)
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(np.maximum(np.abs(np.abs(x) - 0.705) - 0.080, np.abs(z - 0.745) - 0.088), 2.2 - y), 0 * x - 1), 'glass', 0.04)
    ps = paint(ps, 'glass', lambda x, y, z: np.maximum(bars(x, z), 2.2 - y), 'head', 0.03)
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(np.maximum(np.abs(np.abs(x) - 0.60) - 0.15, np.abs(z - 0.395) - 0.035), 2.2 - y), 0 * x - 1), 'inside')
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(np.abs(np.abs(x) - 0.775) - 0.030, np.abs(z - 0.800) - 0.125), y + 2.3), 'tail', 0.04)
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(z - 0.420, y + 2.4), 'black')
    out = ps
    # Woven lattice.
    for k in np.arange(-0.96, 0.97, 0.098):
        for s in (1, -1):
            pts = [(k + s * (z - 0.67) * 0.75, z) for z in np.linspace(0.44, 0.90, 24)]
            pts = [p for p in pts if arch(np.array([p[0]]), np.array([p[1]]))[0] < -0.004]
            if len(pts) > 2:
                pts = [pts[i] for i in np.unique(np.linspace(0, len(pts) - 1, 7).astype(int))]
                out.append(tube(np.array([(x, surface_y(b, x, z, 2.2, 2.95) + 0.001 + 0.003 * s, z) for x, z in pts]), 0.0052, 'chrome', 0, 4))
    o = loop([(-0.44, 0.445), (0.44, 0.445), (0.515, 0.52), (0.475, 0.70), (0.33, 0.845), (0, 0.895), (-0.33, 0.845), (-0.475, 0.70), (-0.515, 0.52)], 54)
    out.append(tube(np.array([(x, surface_y(b, x, z, 2.2, 2.95) + 0.003, z) for x, z in o]), 0.0125, 'chrome', 0, 6, True))
    out += plate_board(surface_y(b, 0, 0.375, 2.2, 2.95) + 0.006, 0.375, False, 0, 0.235, 0.050)
    out += plate_board(-surface_y(lambda a, q, c: b(a, -q, c), 0, 0.70, 2.4, 3.0) - 0.004, 0.700, True, 3)
    out.append(tube(spread(b, np.linspace(-0.66, 0.66, 13), 0.815, -2.4, -3.0) - (0, 0.002, 0), 0.0085, 'chrome', 0, 6))
    for sd in (1, -1):
        for g in ([(1.08, 1.105), (1.12, 0.85), (1.06, 0.52), (0.98, 0.345)], [(-0.225, 1.14), (-0.235, 0.80), (-0.240, 0.345)], [(-1.44, 1.135), (-1.34, 0.98), (-1.22, 0.80), (-1.10, 0.52), (-0.98, 0.345)]):
            out.append(seam(b, g, 0.0034, sd, 34, reach=1.15))
        out.append(seam(b, [(0.98, 0.345), (-0.24, 0.345), (-0.98, 0.345)], 0.0034, sd, 20, reach=1.15))
        out.append(seam(b, [(2.45, 0.955), (1.0, 0.925), (-0.6, 0.905), (-2.45, 0.880)], 0.0035, sd, 40, 'chrome', reach=1.15))
        out.append(trim(b, pane, 0.0064, sd, 1.15))
        out.append(seam(b, [(1.40, 0.330), (0, 0.322), (-1.10, 0.330)], 0.0080, sd, 16, 'chrome', reach=1.15))
        for y in (-0.05, -1.24):
            x = b.skin(y, 0.985)
            out.append(solid(lambda p, q, r: box(p, q, r, (sd * (x + 0.006), y, 0.985), (0.012, 0.115, 0.012), 0.010), (sd * x - 0.04, y - 0.15, 0.95), (sd * x + 0.05, y + 0.15, 1.02), 0.008, 'chrome', 0, 110))
    q = np.linspace(-0.80, 0.80, 24)
    out += [tube(np.array(top_line(b, q, 2.52 - 0.16 * q ** 2)), 0.0032, 'inside', 0, 5)]
    out += [tube(np.array(top_line(b, np.full(16, k), np.linspace(1.18, 2.40, 16))), 0.0032, 'inside', 0, 5) for k in (0.82, -0.82)]
    q = np.linspace(-0.74, 0.74, 20)
    out.append(tube(np.array(top_line(b, q, -2.42 + 0.08 * q ** 2)), 0.0032, 'inside', 0, 5))
    out += mirrors(1.055, 0.830, 1.215, (0.110, 0.062, 0.078))
    out += rims_and_wheels((fa, R), (ra, R), (16, 0.011, 0.010, 0.22, 'alloy'), (0.260, 0.285), (0.292, 0.292), (0.850, 0.850), 'dark')
    out += cabin_fit(b, (glass_side, front, back), 1.62, [(0.09, 0.45, 1), (-1.05, 0.46, 1)], (-0.38, 0.58, 1.000), (-1.40, -2.25, 1.165))
    return out


def bao():
    """Bão 12: open two-seater, engine behind the seats. Round shoulders over the wheels, a wind line of light down each wing."""
    fa, ra, Rf, Rr = 1.30, -1.28, 0.335, 0.356
    b = Body(
        body=[(2.12, 0.150), (2.26, 0.215), (2.265, 0.330), (2.14, 0.435), (1.80, 0.560), (1.40, 0.665), (1.00, 0.755), (0.55, 0.800), (-0.20, 0.815), (-0.70, 0.845), (-1.30, 0.870), (-1.90, 0.900), (-2.17, 0.925), (-2.215, 0.880), (-2.16, 0.70), (-2.19, 0.52), (-2.12, 0.33), (-1.90, 0.215), (-1.2, 0.150), (0, 0.125), (1.2, 0.125)],
        cabin=[(-0.35, 0.60), (-0.50, 0.78), (-0.62, 0.86), (-0.95, 0.86), (-1.2, 0.80), (-0.9, 0.55)],
        plan=[(2.27, 0.700), (2.12, 0.860), (1.80, 0.945), (1.30, 0.965), (0.60, 0.905), (0.0, 0.905), (-0.60, 0.950), (-1.28, 0.995), (-1.80, 0.965), (-2.10, 0.890), (-2.22, 0.800)],
        section=[(0.12, 0.955), (0.24, 0.985), (0.42, 1.0), (0.58, 0.985), (0.70, 0.945), (0.82, 0.880), (0.95, 0.80)],
        glass=[(0.5, 0.60), (0.9, 0.55)], cabin_plan=[(-1, 1), (0, 1)],
        axles=((fa, Rf), (ra, Rr)), arch=(0.372, 0.394), nose=0.24, tail=0.13, crown=0.045, edge=0.055, blend=0.05, flare=0.014,
        extra=lambda s, x, y, z, d: bao_shape(x, y, z, d),
    )
    pit = lambda x, y, z: box(x, y, z, (0, 0.10, 0.98), (0.665, 0.70, 0.62), 0.16)
    ps = b.make((-1.08, -2.4, 0.10), (1.08, 2.45, 1.16), 0.0135, 13500)
    ps = paint(ps, 'paint', lambda x, y, z: pit(x, y, z) - 0.004, 'matte')
    duct = lambda x, y, z: np.maximum(np.maximum(np.abs(z - 0.560 - 0.10 * (y + 0.6)) - 0.150 * np.clip((-0.28 - y) / 0.42, 0, 1) ** 0.8, -0.76 - y - 0.25 * (z - 0.55)), 0.7 - np.abs(x))
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(duct(x, y, z), y + 0.27), 'inside')
    ps = paint(ps, 'paint', lambda x, y, z: z - 0.205 - 0.05 * np.clip(-1.6 - y, 0, 1), 'black')
    # Face.
    mouth = lambda x, z: np.maximum(np.abs(z - 0.290) - 0.052 - 0.030 * np.clip((np.abs(x) - 0.30) / 0.3, 0, 1), np.maximum(0.16 - np.abs(x), np.abs(x) - 0.745))
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(mouth(x, z), 1.7 - y), 'inside')
    wind = lambda x, y: np.abs(np.abs(x) - 0.735 + 0.16 * (y - 1.95) + 0.35 * (y - 1.85) ** 2)
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(wind(x, y) - 0.034 * np.clip((y - 1.50) / 0.25, 0, 1), np.abs(y - 1.80) - 0.30), 0.40 - z), 'glass', 0.03)
    ps = paint(ps, 'glass', lambda x, y, z: np.maximum(np.maximum(np.abs(wind(x, y) - 0.020) - 0.0055, np.abs(y - 1.82) - 0.24), 0.40 - z), 'head', 0.02)
    # Tail.
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(np.maximum(np.abs(z - 0.655) - 0.195, np.abs(x) - 0.83 + 0.3 * np.abs(z - 0.72)), y + 1.96), 'black')
    ps = paint(ps, 'black', lambda x, y, z: np.maximum(np.maximum(np.abs(z - 0.812 + 0.02 * np.abs(x)) - 0.011, np.abs(x) - 0.79), y + 1.96), 'tail', 0.03)
    ps = paint(ps, 'paint', lambda x, y, z: np.maximum(z - 0.420, y + 1.98), 'black')
    # Louvres over the engine.
    for k in range(6):
        y0 = -1.02 - 0.115 * k
        ps = paint(ps, 'paint', lambda x, y, z, y0=y0, k=k: np.maximum(np.maximum(np.abs(y - y0 - 0.12 * np.abs(x)) - 0.026, np.abs(x) - 0.30 + 0.014 * k), 0.75 - z), 'inside', 0.05)
    out = ps
    for x in (0.115, -0.115):
        out += [lathe([(0.10, 0.046), (-0.045, 0.054), (-0.052, 0.050), (-0.045, 0.043), (0.05, 0.041)], 'steel', 0, 24, 'y', (x, -2.16, 0.540)), lathe([(0.02, 0.042), (0.02, 0.0005)], 'inside', 0, 16, 'y', (x, -2.16, 0.540))]
    for x in np.linspace(-0.54, 0.54, 7):
        out.append(slab([(-2.09, 0.275), (-2.00, 0.215), (-1.80, 0.200), (-1.80, 0.33), (-2.07, 0.37)], x - 0.005, x + 0.005, 'black'))
    out += both([slab([(1.85, 0.122), (2.14, 0.134), (2.14, 0.148), (1.85, 0.148)], 0.0, 0.76, 'black')])
    out += plate_board(-surface_y(lambda a, q, c: b(a, -q, c), 0, 0.700, 1.9, 2.4) - 0.008, 0.700, True, -4, 0.17, 0.062)
    # Windscreen in a dark frame.
    u, t = np.linspace(-1, 1, 15)[None], np.linspace(0, 1, 7)[:, None]
    half = 0.735 - 0.135 * t
    g = np.dstack([u * half, 0.925 - 0.50 * t - (0.20 + 0.06 * t) * u ** 2 + 0.06 * t ** 2, 0.745 + 0.345 * t - 0.035 * u ** 2 * (0.4 + t)])
    out.append(sheet(g[:, ::-1], 0.0045, 'window'))
    rim = np.concatenate([g[:, 0], g[-1, 1:-1], g[::-1, -1]])
    out.append(tube(rim, 0.0125, 'black', 0, 6))
    out.append(solid(lambda x, y, z: blob(x, y, z, (0, 0.50, 1.045), (0.105, 0.018, 0.032)), (-0.13, 0.46, 1.0), (0.13, 0.54, 1.09), 0.009, 'black', 0, 120))
    for sd in (1, -1):
        for g_ in ([(0.62, 0.775), (0.70, 0.58), (0.62, 0.34), (0.50, 0.225)], [(-0.30, 0.800), (-0.24, 0.62), (-0.20, 0.40), (-0.22, 0.225)]):
            out.append(seam(b, g_, 0.0032, sd, 30, reach=1.1))
        out.append(seam(b, [(0.50, 0.225), (0.10, 0.220), (-0.22, 0.225)], 0.0032, sd, 14, reach=1.1))
    q = np.linspace(-0.60, 0.60, 20)
    out.append(tube(np.array(top_line(b, q, 1.92 - 0.28 * q ** 2)), 0.0030, 'inside', 0, 5))
    out += mirrors(0.985, 0.560, 0.905, (0.095, 0.060, 0.048))
    # Cockpit.
    out.append(solid(lambda x, y, z: smax(box(x, y, z, (0, 0.62, 0.70), (0.64, 0.20, 0.10), 0.07), 0.2 - y, 0.01), (-0.75, 0.32, 0.5), (0.75, 0.90, 0.86), 0.016, 'matte', 0, 420))
    out.append(solid(lambda x, y, z: box(x, y, z, (0, 0.05, 0.42), (0.10, 0.60, 0.13), 0.05), (-0.18, -0.65, 0.25), (0.18, 0.75, 0.6), 0.016, 'matte', 0, 200))
    out += seats([(0.02, 0.33, 0.86)], 0.26)
    out += steering_wheel(-0.37, 0.40, 0.735, 22, 0.17)
    out += rims_and_wheels((fa, Rf), (ra, Rr), (5, 0.030, 0.020, 0.10, 'dark'), (0.255, 0.325), (0.262, 0.270), (0.830, 0.815), 'brake')
    return out


def bao_shape(x, y, z, d):
    ax = np.abs(x)
    d = smin(d, blob(ax, y, z, (0.800, 1.28, 0.560), (0.175, 0.560, 0.180)), 0.10)      # front wings
    d = smin(d, blob(ax, y, z, (0.800, -1.22, 0.700), (0.205, 0.720, 0.225)), 0.12)    # hips
    d = smin(d, blob(ax, y, z, (0.360, -0.92, 0.880), (0.190, 0.560, 0.185)), 0.08)    # fairings behind the seats
    d = smax(d, -box(x, y, z, (0, 0.10, 0.98), (0.665, 0.70, 0.62), 0.16), 0.035)      # cockpit
    # Air intakes behind the doors.
    hole = np.maximum(np.maximum(np.abs(z - 0.560 - 0.10 * (y + 0.6)) - 0.140 * np.clip((-0.30 - y) / 0.42, 0, 1) ** 0.8, -0.74 - y - 0.25 * (z - 0.55)), np.maximum(y + 0.32, 0.95 + 0.42 * (y + 0.32) - ax))
    d = smax(d, -hole, 0.012)
    # Bonnet scoop lines.
    return d + 0.012 * ridge(ax - 0.36 + 0.12 * (y - 1.4), 0.07) * np.clip((y - 1.05) / 0.3, 0, 1) * np.clip((z - 0.45) / 0.1, 0, 1)
