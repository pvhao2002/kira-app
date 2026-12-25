"""What stands beside real roads: parked cars, a taxi, vans and buses, traffic lights and signs, bus stops, flags, food carts, footbridges, the metro
line on its piers. Plain coloured meshes like those in props.py, which puts them into the kit. Invented vehicles, no brands.
A piece looks along +y; what belongs over the road reaches out along +y."""
import mapbox_earcut as earcut
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont

from shape import *
from signs import TYPE
from tools import FONTS

TINT, GLOW = -1, 1 << 24
STEEL, DARK, RUBBER, GLASS, CONCRETE, WHITE, RED, YELLOW = 0x9aa1a5, 0x2d3336, 0x1b1c1e, 0x1c262b, 0xa9a59b, 0xf1f1ec, 0xc4241f, 0xf2c230


def bar(x0, x1, y0, y1, z0, z1, mat, bevel=0.0):
    return slab([(y0, z0), (y1, z0), (y1, z1), (y0, z1)], x0, x1, mat, 0, bevel)


def rod_(a, b, r, mat, sides=6):
    return tube(np.array([a, b], float), r, mat, 0, sides)


def up(profile, mat, at=(0, 0, 0), sides=10, angle=35):
    """Spins (height, radius) points round an upright axis."""
    return lathe(profile, mat, 0, sides, 'z', at, angle)


def disc(r, mat, at, thick=0.012, sides=16, inner=0.0):
    """A round plate that faces +y."""
    return lathe([(thick, inner), (thick, r), (0, r), (0, inner)], mat, 0, sides, 'y', at, 40)


# --- letters ------------------------------------------------------------------------------------------------------------------------------

_faces = {}


def outlines(text, face='sans'):
    """Closed outlines of a line of text, in em, and how long the line is."""
    if face not in _faces:
        f = TTFont(FONTS / f'{TYPE[face]}.ttf')
        _faces[face] = f, f.getGlyphSet(), f.getBestCmap(), f['head'].unitsPerEm
    f, glyphs, cmap, em = _faces[face]
    out, x = [], 0.0
    for ch in text:
        g = glyphs[cmap[ord(ch)]]
        pen = DecomposingRecordingPen(glyphs)
        g.draw(pen)
        line = []
        for op, a in pen.value:
            if op == 'moveTo':
                line = [a[0]]
            elif op == 'lineTo':
                line.append(a[0])
            elif op == 'qCurveTo':
                p0, pts = line[-1], list(a)
                for i, c in enumerate(pts[:-1]):
                    e = pts[-1] if i == len(pts) - 2 else ((c[0] + pts[i + 1][0]) / 2, (c[1] + pts[i + 1][1]) / 2)
                    line += [tuple((1 - t) ** 2 * np.array(p0) + 2 * t * (1 - t) * np.array(c) + t * t * np.array(e)) for t in (0.5, 1.0)]
                    p0 = e
            elif op == 'curveTo':
                p0, (b, c, e) = line[-1], a
                line += [tuple((1 - t) ** 3 * np.array(p0) + 3 * t * (1 - t) ** 2 * np.array(b) + 3 * t * t * (1 - t) * np.array(c) + t ** 3 * np.array(e)) for t in (0.33, 0.67, 1.0)]
            elif op in ('closePath', 'endPath') and len(line) > 2:
                q = np.array(line, float)
                q = q[np.r_[True, np.hypot(*np.diff(q, axis=0).T) > 1e-6]]
                if np.allclose(q[0], q[-1]):
                    q = q[:-1]
                out.append(np.c_[q[:, 0] + x, q[:, 1]] / em)
        x += g.width
    return out, x / em


def letters(text, high, mat, at=(0, 0, 0), face='sans', width=None, spread=0.0):
    """Flat letters that face +y, their middle at `at`, capitals `high` metres tall, squeezed to `width` if they are longer."""
    rings, long = outlines(text, face)
    if not rings:
        return []
    cap = max(q[:, 1].max() for q in outlines('H', face)[0])
    area = lambda q: 0.5 * np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])
    inside = lambda p, q: sum(((a[1] > p[1]) != (b[1] > p[1])) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0] for a, b in zip(q, np.roll(q, -1, 0))) % 2 == 1
    # An outline inside an even number of others is a letter's edge, otherwise a hole in one.
    depth = [sum(inside(q[0], o) for o in rings if o is not q) for q in rings]
    V, F, n = [], [], 0
    for q, d in zip(rings, depth):
        if d % 2:
            continue
        holes = [h for h, e in zip(rings, depth) if e == d + 1 and inside(h[0], q)]
        pts = np.concatenate([q] + holes)
        t = earcut.triangulate_float64(pts, np.cumsum([len(p) for p in [q] + holes]).astype(np.uint32)).reshape(-1, 3).astype(int)
        V.append(pts)
        F.append(t + n)
        n += len(pts)
    p, f = np.concatenate(V), np.concatenate(F)
    s = high / cap
    k = min(1.0, width / (long * s)) if width else 1.0
    # Read from in front, the text runs along our -x.
    v = np.c_[-(p[:, 0] - long / 2) * s * k, np.zeros(len(p)), (p[:, 1] - cap / 2) * s] + np.asarray(at, float)
    g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    f = np.where((g[:, 1] < 0)[:, None], f[:, ::-1], f)
    return [Piece(v, f, np.tile((0, 1.0, 0), (len(v), 1)), mat)]


def plate(text, w, h, at, ground=0x1d4f9c, ink=WHITE, rim=WHITE, face='sans', lines=1.0):
    """A sign with a rim. `text` may have several lines. Big ones are read from far away: their layers lie further apart, or one hides the other."""
    x, y, z = at
    lift = 0.008 * max(1.0, h / 0.5)
    out = [bar(x - w / 2, x + w / 2, y - 0.03, y, z - h / 2, z + h / 2, rim), bar(x - w / 2 + 0.05, x + w / 2 - 0.05, y, y + lift, z - h / 2 + 0.05, z + h / 2 - 0.05, ground)]
    rows = text.split('\n')
    each = (h - 0.12) / len(rows)
    for i, t in enumerate(rows):
        out += letters(t, each * 0.52 * lines, ink, (x, y + 2 * lift, z + h / 2 - 0.06 - each * (i + 0.5)), face, w - 0.3)
    return out


# --- vehicles --------------------------------------------------------------------------------------------------------------------------------

def tyre(c, r, wide, side, mat=RUBBER):
    """A wheel at c with its rim on the outer side."""
    return [lathe([(-wide, r * 0.62), (-wide, r - 0.02), (-wide * 0.6, r), (wide * 0.6, r), (wide, r - 0.02), (wide, r * 0.62)], mat, 0, 12, 'x', c, 40),
            lathe([(side * wide * 0.55, r * 0.64), (side * wide * 0.9, r * 0.18), (side * wide * 0.9, 0.0)], 0xaab0b4, 0, 9, 'x', c, 20)]


def vehicle(long=4.4, wide=1.76, high=1.47, belt=0.93, hood=(1.05, 0.72), front=(1.02, 0.28), back=(-1.28, -1.86), low=0.20, wheel=0.315, axles=(1.32, -1.30), taper=0.17, tris=520, pillars=(-0.22,), colour=TINT, band=None):
    """A car standing on its wheels, nose towards +y. hood: where it begins and how high its front edge is; front, back: where the windscreens stand on the
    belt line and where they meet the roof (y); pillars: between the side windows."""
    half, w = long / 2, wide / 2
    yb = np.array([-half, back[1] - 0.05, back[1], front[0], front[0] + 0.05, half])
    zb = np.array([belt - 0.05, belt + 0.02, belt + 0.02, belt, belt - 0.02, hood[1]])
    up_ = high - belt

    def lower(x, y, z):
        ax = np.abs(x)
        side = w * (1 - 0.055 * np.clip((z - 0.55) / 0.42, -1, 1) ** 2) - 0.10 * np.clip(np.abs(y) / half, 0, 1) ** 5
        end = np.abs(y) - half + 0.16 * (ax / w) ** 3 + 0.05 * np.abs(z - 0.48)
        return smax(smax(ax - side, end, 0.10), smax(z - np.interp(y, yb, zb), low - z, 0.02), 0.07)

    def cabin(x, y, z):
        t = np.clip((z - belt) / up_, -0.2, 1.2)
        nose, tail = front[0] + (front[1] - front[0]) * t, back[1] + (back[0] - back[1]) * t
        sides = np.abs(x) - (w - 0.055) + taper * np.clip(t, 0, 1.2) ** 1.25
        return smax(smax(np.maximum(y - nose, tail - y) * 0.85, sides, 0.08), smax(z - high + 0.03 * (y - (front[1] + back[0]) / 2) ** 2, belt - 0.12 - z, 0.03), 0.09)

    def f(x, y, z):
        d = smin(lower(x, y, z), cabin(x, y, z), 0.035)
        for a in axles:
            d = np.maximum(d, -np.maximum(np.hypot(y - a, z - wheel) - wheel - 0.045, w - 0.26 - np.abs(x)))
        return d
    step = 0.062 if long < 5.5 else 0.10
    out = [solid(f, (-w - 0.1, -half - 0.1, low - 0.1), (w + 0.1, half + 0.1, high + 0.1), step, 'body', 0, 2600, True)]

    def glass(x, y, z):
        t = (z - belt) / up_
        band = np.maximum(belt + 0.055 - z, z - high + 0.085 + 0.03 * (y - (front[1] + back[0]) / 2) ** 2)
        nose, tail = front[0] + (front[1] - front[0]) * t, back[1] + (back[0] - back[1]) * t
        edge = (w - 0.055 - taper * np.clip(t, 0, 1.2) ** 1.25) - np.abs(x)
        corner = 0.075 - np.maximum(edge, np.minimum(np.abs(nose - y), np.abs(tail - y)))
        post = np.max([0.032 - np.abs(y - q) for q in pillars] or [np.full(len(z), -1.0)], 0) if len(pillars) else np.full(len(z), -1.0)
        post = np.where(edge < 0.06, post, -1.0)
        return np.max([band, corner, post], 0)
    out = paint(out, 'body', glass, GLASS, 0.10)
    out = paint(out, 'body', lambda x, y, z: z - low - 0.10, 0x232527)
    lamp = lambda sg, z0, z1, x0: lambda x, y, z: np.max([half - 0.30 - sg * y, z0 - z, z - z1, x0 - np.abs(x)], 0)
    out = paint(out, 'body', lamp(1, hood[1] - 0.20, hood[1] - 0.06, w - 0.44), 0xe9eef2, 0.08)
    out = paint(out, 'body', lamp(-1, belt - 0.27, belt - 0.12, w - 0.40), 0xb01c1c, 0.08)
    out = paint(out, 'body', lambda x, y, z: np.max([half - 0.14 - y, 0.36 - z, z - hood[1] + 0.20, np.abs(x) - w + 0.50], 0), 0x26292c)
    if band:
        out = paint(out, 'body', lambda x, y, z: np.maximum(band[0] - z, z - band[1]), band[2], 0.12)
    out = [p.copy(mat=colour) if p.mat == 'body' else p for p in out]
    out, wheels = coarse(out, tris), []
    for a in axles:
        for s in (1, -1):
            c = (s * (w - 0.125), a, wheel)
            wheels += tyre(c, wheel, 0.10, s)
    out += wheels
    for s in (1, -1):
        out += [bar(-0.24, 0.24, s * (half - 0.012) - 0.012, s * (half - 0.012) + 0.012, 0.43, 0.55, WHITE), bar(s * (w - 0.02) - 0.09, s * (w - 0.02) + 0.09, front[0] - 0.36, front[0] - 0.24, belt + 0.02, belt + 0.14, colour)]
    return out


def car():
    return vehicle(4.42, 1.74, 1.47, 0.92, (1.05, 0.72), (0.98, 0.22), (-0.92, -1.62), pillars=(-0.30,))


def hatch():
    """The small one that every second family drives."""
    return vehicle(3.75, 1.65, 1.50, 0.93, (1.10, 0.74), (0.98, 0.40), (-1.38, -1.74), 0.19, 0.29, (1.18, -1.18), 0.15, 480, (-0.20,))


def suv():
    return vehicle(4.55, 1.85, 1.70, 1.06, (1.10, 0.86), (1.10, 0.52), (-1.86, -2.12), 0.24, 0.36, (1.36, -1.36), 0.14, pillars=(0.02, -1.02))


def taxi():
    """Seven seats, two colours, a lit sign on the roof."""
    out = vehicle(4.50, 1.80, 1.72, 1.02, (1.20, 0.80), (1.42, 0.55), (-1.86, -2.10), 0.20, 0.32, (1.36, -1.36), 0.14, 640, (0.10, -0.95), band=(0.55, 0.80, 0x1f8a4a))
    return out + [bar(-0.32, 0.32, 0.02, 0.24, 1.70, 1.88, GLOW | 0xf6e27a)] + letters('TAXI', 0.11, 0x20242a, (0, 0.248, 1.79)) + [p.moved(np.diag([-1.0, -1, 1]), (0, 0.26, 0)) for p in letters('TAXI', 0.11, 0x20242a, (0, 0.248, 1.79))]


def van():
    """Sixteen seats."""
    return vehicle(5.6, 1.95, 2.35, 1.22, (2.05, 1.00), (2.28, 1.42), (-2.62, -2.74), 0.24, 0.35, (1.75, -1.55), 0.10, 640, (1.05, 0.0, -1.1, -2.0))


def truck():
    """The small lorry that brings everything: a cab and a box."""
    out = vehicle(1.75, 1.72, 2.05, 1.12, (0.62, 0.98), (0.84, 0.52), (-0.80, -0.84), 0.36, 0.36, (0.10,), 0.06, 380, (), colour=0xe9ebea)
    out = [p.moved(np.eye(3), (0, 1.75, 0)) for p in out]
    out += [bar(-0.92, 0.92, -2.65, 0.78, 0.80, 2.72, TINT, 0.03), bar(-0.80, 0.80, -2.60, 0.9, 0.48, 0.80, 0x2a2c2e)]
    out += [bar(-0.93, 0.93, y - 0.015, y + 0.015, 0.82, 2.70, 0xc9cdce) for y in (-1.95, -1.25, -0.55, 0.15)]
    for s in (1, -1):
        out.append(lathe([(-0.17, 0.22), (-0.17, 0.36), (0.17, 0.36), (0.17, 0.22)], RUBBER, 0, 14, 'x', (s * 0.68, -1.75, 0.36), 40))
        out.append(lathe([(s * 0.10, 0.24), (s * 0.15, 0.0)], 0x9a9fa2, 0, 9, 'x', (s * 0.70, -1.75, 0.36), 20))
    return out


def bus():
    """A town bus, 9 m, with its door on the right."""
    out = [bar(-1.20, 1.20, -4.50, 4.50, 0.32, 1.27, TINT, 0.05), bar(-1.20, 1.20, -4.50, 4.50, 2.50, 2.98, TINT, 0.10), bar(-1.14, 1.14, -4.42, 4.42, 1.25, 2.52, GLASS), bar(-1.08, 1.08, -4.40, 4.40, 0.24, 0.34, 0x232527),
           bar(-0.75, 0.75, -2.6, 0.4, 2.96, 3.16, 0xdfe2e2, 0.04)]
    for s in (1, -1):
        out += [bar(s * 1.155 - 0.045, s * 1.155 + 0.045, y - 0.05, y + 0.05, 1.25, 2.52, TINT) for y in (-4.36, -2.95, -1.55, -0.15, 1.25, 2.65, 4.36)]
        out += [bar(s * 1.203 - 0.004, s * 1.203 + 0.004, -4.42, 4.42, 0.84, 1.02, WHITE), bar(-1.0, 1.0, s * 4.503 - 0.004, s * 4.503 + 0.004, 0.84, 1.02, WHITE)]
        out += [bar(s * 0.95 - 0.17, s * 0.95 + 0.17, 4.49, 4.515, 0.55, 0.74, 0xe9eef2), bar(s * 1.02 - 0.10, s * 1.02 + 0.10, -4.515, -4.49, 1.04, 1.22, 0xb01c1c)]
        out += [tube(bend((s * 1.10, 4.35, 2.60), (s * 1.40, 4.66, 2.50), (s * 1.43, 4.66, 2.20), n=4), 0.02, DARK, 0, 4), bar(s * 1.43 - 0.09, s * 1.43 + 0.09, 4.63, 4.69, 1.78, 2.20, DARK)]
        for y in (2.75, -2.55):
            side = [lathe([(0.0, 0.54), (0.006, 0.54), (0.006, 0.0)], 0x141516, 0, 14, 'x', (1.20, y, 0.48), 20), *tyre((1.075, y, 0.46), 0.46, 0.155, 1)]
            out += side if s > 0 else [p.mirrored() for p in side]
    out += [bar(1.196, 1.208, 3.15, 4.15, 0.40, 2.45, 0x2c3a40), bar(1.200, 1.212, 3.62, 3.68, 0.40, 2.45, TINT)]
    return out + [bar(-0.72, 0.72, 4.49, 4.52, 2.58, 2.86, 0x17191b)] + letters('CHỢ BẾN THÀNH', 0.14, GLOW | 0xffb43a, (0, 4.53, 2.71), width=1.3)


# --- lights and signs ----------------------------------------------------------------------------------------------------------------------------

def traffic_light():
    """A mast with an arm over the road along +y; green, with the seconds that are left. Its lamps look along -x: on the right side of a road at
    whoever comes, on the left side at the traffic the other way."""
    out = [up([(0, 0.15), (0.3, 0.14), (0.35, 0.10), (6.1, 0.07)], 0x6b7276), tube(bend((0, 0, 5.7), (0, 1.2, 6.15), (0, 4.6, 6.3), n=6), 0.05, 0x6b7276, 0, 6)]
    for x, y, z in ((0, 4.3, 5.75), (0, 0.16, 3.1)):
        # The cars come from +x: lamps look that way.
        out += [bar(x - 0.10, x + 0.12, y - 0.17, y + 0.17, z - 0.52, z + 0.52, 0x1b1e20, 0.01), bar(x - 0.10, x + 0.12, y + 0.20, y + 0.62, z - 0.20, z + 0.24, 0x1b1e20, 0.01)]
        for dz, c in ((0.34, 0x5a1a18), (0.0, 0x5a4a18), (-0.34, GLOW | 0x36e08a)):
            out.append(lathe([(0.125, 0.125), (0.135, 0.0)], c, 0, 12, 'x', (x, y, z + dz), 60))
        t = letters('28', 0.24, GLOW | 0x36e08a)
        # Mirrored below, so written the wrong way round here.
        out += [p.moved(np.array([[0, 1.0, 0], [1.0, 0, 0], [0, 0, 1.0]]), (x + 0.13, y + 0.41, z + 0.02)) for p in t]
    return [p.mirrored() for p in out]


def _pole(high=2.9):
    return up([(0, 0.035), (high, 0.035)], 0xb9bdbe, sides=7)


def no_parking():
    return [_pole(2.75), disc(0.33, RED, (0, 0.045, 2.45)), disc(0.265, 0x1d4f9c, (0, 0.058, 2.45)), turned_y(bar(-0.30, 0.30, 0.066, 0.074, 2.41, 2.49, RED), 45, (0, 0, 2.45))]


def warning():
    a = np.radians((90, 210, 330))
    tri = lambda r, y, mat: slab_y(np.c_[r * np.cos(a), 2.45 + r * np.sin(a)], y, y + 0.012, mat)
    return [_pole(2.75), tri(0.44, 0.045, RED), tri(0.33, 0.058, YELLOW), bar(-0.025, 0.025, 0.070, 0.076, 2.42, 2.62, 0x1a1a1a), bar(-0.025, 0.025, 0.070, 0.076, 2.34, 2.385, 0x1a1a1a)]


def nameplate(name):
    """The blue plate with the name of the street. Without a name: how it looks from afar."""
    z, w, h = 2.42, 1.16, 0.46
    out = [_pole(2.75), bar(-w / 2, w / 2, 0.036, 0.052, z - h / 2, z + h / 2, WHITE), bar(-w / 2 + 0.018, w / 2 - 0.018, 0.052, 0.056, z - h / 2 + 0.018, z + h / 2 - 0.018, 0x17489c)]
    return out + (letters('ĐƯỜNG', 0.065, WHITE, (0, 0.060, z + 0.135)) + letters(name, 0.125, WHITE, (0, 0.060, z - 0.045), width=w - 0.14) if name else [])


def turned_y(p, deg, about):
    """Turns a piece round an axis along y through `about`."""
    c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
    R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    return p.moved(R, np.asarray(about, float) - R @ np.asarray(about, float))


def slab_y(outline, y0, y1, mat):
    """A plate with an outline in (x, z), from y0 to y1."""
    p = slab(outline, y0, y1, mat)
    return p.moved(np.array([[0, 1.0, 0], [1.0, 0, 0], [0, 0, 1.0]]))


def bus_stop():
    """A shelter: glass back, a bench, a lit panel."""
    out = [bar(-1.9, 1.9, -0.75, 0.75, 2.42, 2.52, 0x3f6f9a, 0.02), bar(-1.75, 1.75, -0.66, -0.62, 0.5, 2.25, 0x9fb6bd)]
    out += [bar(x - 0.04, x + 0.04, -0.70, -0.60, 0, 2.42, 0x5a6266) for x in (-1.75, 0.0, 1.75)]
    out += [bar(-1.3, 0.4, -0.50, -0.12, 0.44, 0.49, 0xb9bdbe), bar(-1.2, -1.12, -0.45, -0.17, 0, 0.44, 0x5a6266), bar(0.2, 0.28, -0.45, -0.17, 0, 0.44, 0x5a6266)]
    out += [bar(1.62, 1.74, -0.62, 0.55, 0.35, 2.15, 0x5a6266), bar(1.60, 1.62, -0.55, 0.48, 0.45, 2.05, GLOW | 0xdfe8ee)]
    out += [up([(0, 0.03), (3.0, 0.03)], 0x5a6266, (-2.35, 0.95, 0), 6), bar(-2.62, -2.08, 0.93, 0.97, 2.30, 3.0, 0x1d5fae)] + letters('BUS', 0.18, WHITE, (-2.35, 0.978, 2.79)) + letters('19 · 30', 0.10, YELLOW, (-2.35, 0.978, 2.48))
    return out


def banner():
    """Red cloth on a lamp post, as on every holiday."""
    out = [rod_((0, 0.10, 3.35), (0, 0.80, 3.35), 0.018, STEEL, 5), rod_((0, 0.10, 5.15), (0, 0.80, 5.15), 0.018, STEEL, 5)]
    z = np.linspace(3.37, 5.13, 6)
    g = np.array([[(0.03 * np.sin(q * 3.1 + y * 5), y, q) for y in (0.14, 0.46, 0.78)] for q in z])
    out.append(sheet(g, 0.006, RED))
    star = star_(0.17)
    for s in (1, -1):
        out.append(slab(np.c_[star[:, 0] + 0.46, star[:, 1] + 4.55], s * 0.045 - 0.003, s * 0.045 + 0.003, YELLOW))
        out.append(slab([(0.24, 3.70), (0.68, 3.70), (0.68, 3.76), (0.24, 3.76)], s * 0.045 - 0.003, s * 0.045 + 0.003, YELLOW))
        out.append(slab([(0.24, 3.86), (0.68, 3.86), (0.68, 3.92), (0.24, 3.92)], s * 0.045 - 0.003, s * 0.045 + 0.003, YELLOW))
    return out


def star_(r):
    a = np.radians(90 + 36 * np.arange(10))
    q = np.where(np.arange(10) % 2 == 0, r, r * 0.40)
    return np.c_[q * np.cos(a), q * np.sin(a)]


def flag():
    """The flag at a house front: a slanting staff, the cloth hanging in folds."""
    out = [rod_((0, 0, 0), (0, 1.55, 1.35), 0.018, 0xd8d4c8, 5)]
    c, s = 1.55 / np.hypot(1.55, 1.35), 1.35 / np.hypot(1.55, 1.35)
    u, v = np.linspace(0, 1, 7), np.linspace(0, 1, 4)
    g = np.array([[(0.07 * np.sin(a * 7 + b), (1.02 + 0.98 * (1 - b)) * c, (1.02 + 0.98 * (1 - b)) * s - a * 1.15 * (1 - 0.10 * b)) for b in v] for a in u])
    out.append(sheet(g, 0.006, 0xd4202a))
    star = star_(0.21)
    for k in (1, -1):
        out.append(slab(np.c_[star[:, 0] + 1.02 * c + 0.40 * c, star[:, 1] + 1.45 * s - 0.55], k * 0.085 - 0.002, k * 0.085 + 0.002, 0xf5cf2c))
    return out


# --- selling things ----------------------------------------------------------------------------------------------------------------------------

def banh_mi():
    """A bánh mì cart: glass case, loaves, a sign, an umbrella."""
    out = [bar(-0.70, 0.70, -0.32, 0.32, 0.50, 0.95, 0xc8cdce, 0.01), bar(-0.66, 0.66, -0.28, 0.28, 0.95, 1.40, 0xa9c0c4), bar(-0.74, 0.74, -0.36, 0.36, 1.40, 1.46, RED)]
    out += [bar(-0.70, 0.70, 0.325, 0.335, 0.54, 0.92, 0xf3d23c)] + letters('BÁNH MÌ', 0.22, RED, (0, 0.342, 0.71), width=1.2)
    out += [blob_((x, 0.04, 1.54), (0.13, 0.055, 0.05), 0xc98a3f) for x in (-0.45, -0.18, 0.09, 0.36)] + [blob_((x, -0.10, 1.53), (0.13, 0.055, 0.05), 0xb97a34) for x in (-0.33, -0.05, 0.22, 0.50)]
    out += [bar(x - 0.02, x + 0.02, y - 0.02, y + 0.02, 0.05, 0.5, STEEL) for x in (-0.6, 0.6) for y in (-0.25, 0.25)]
    out += [lathe([(-0.02, 0.18), (-0.02, 0.23), (0.02, 0.23), (0.02, 0.18)], RUBBER, 0, 12, 'x', (s * 0.68, 0.0, 0.23)) for s in (1, -1)]
    a = np.linspace(0, 2 * np.pi, 9)
    out.append(up([(0.95, 0.018), (2.55, 0.018)], STEEL, (0.0, -0.34, 0), 5))
    for i in range(8):
        g = np.array([[(0, -0.34, 2.62)] * 2, [(1.15 * np.cos(q), -0.34 + 1.15 * np.sin(q), 2.24) for q in (a[i], a[i + 1])]])
        out.append(sheet(g[:, ::-1], 0.01, TINT if i % 2 else 0xf0ebe0))
    return out


def blob_(c, r, mat):
    """A small round thing, half axes r, long along x."""
    q = np.radians((-90, -42, 0, 42, 90))
    p = lathe(np.c_[np.sin(q), np.maximum(np.cos(q), 1e-4)], mat, 0, 7, 'x', angle=80)
    return p.moved(np.diag(np.asarray(r, float)), c)


def coconuts():
    """A cart with coconuts and sugar cane."""
    out = [bar(-0.8, 0.8, -0.4, 0.4, 0.55, 0.62, WOOD_), bar(-0.8, 0.8, 0.38, 0.42, 0.62, 0.86, TINT), *[bar(s * 0.78 - 0.02, s * 0.78 + 0.02, -0.4, 0.4, 0.62, 0.86, TINT) for s in (1, -1)]]
    rng = np.random.default_rng(3)
    out += [blob_((x + rng.uniform(-0.03, 0.03), y, 0.74 + dz), (0.115, 0.115, 0.125), [0x6f9a3c, 0x7fa648, 0x5f8a34][int(rng.integers(3))]) for dz, xs in ((0, (-0.6, -0.36, -0.12, 0.12)), (0.17, (-0.48, -0.24, 0.0))) for x in xs for y in (-0.18, 0.08)]
    out += [rod_((0.32 + 0.05 * i, -0.3, 0.64), (0.40 + 0.05 * i, 0.1, 2.0 - 0.05 * i), 0.022, [0x8a9a3a, 0x6a4a5a][i % 2], 5) for i in range(7)]
    out += [lathe([(-0.02, 0.26), (-0.02, 0.32), (0.02, 0.32), (0.02, 0.26)], RUBBER, 0, 14, 'x', (s * 0.84, 0.0, 0.32)) for s in (1, -1)]
    return out + [bar(-0.55, 0.15, 0.425, 0.435, 0.64, 0.84, 0xf0ebe0)] + letters('DỪA LẠNH', 0.12, 0x2f7a3a, (-0.2, 0.44, 0.74), width=0.62)


WOOD_ = 0x7a5838


# --- over the road -----------------------------------------------------------------------------------------------------------------------------------

def frame(text, w=24.0, high=5.9, ground=0x1d6b45, second=None):
    """A gantry with a direction sign; w: from post to post. Read by whoever comes along +y ... looking at its +y side."""
    out = [up([(0, 0.26), (0.5, 0.24), (0.55, 0.17), (high + 1.9, 0.14)], 0x8c9498, (s * w / 2, 0, 0), 9) for s in (1, -1)]
    for z in (high + 0.35, high + 1.75):
        out.append(bar(-w / 2, w / 2, -0.07, 0.07, z - 0.07, z + 0.07, 0x8c9498))
    n = int(w / 1.6)
    out += [rod_((-w / 2 + w * i / n, 0, high + (0.35 if i % 2 else 1.75)), (-w / 2 + w * (i + 1) / n, 0, high + (1.75 if i % 2 else 0.35)), 0.035, 0x8c9498, 4) for i in range(n)]
    boards = [text] if second is None else [text, second]
    for i, t in enumerate(boards):
        each = min(7.0, w / len(boards) - 1.4)
        out += plate(t, each, 2.3, ((0 if len(boards) == 1 else (0.5 - i) * (w / 2 + 0.4)), 0.16, high + 1.10), ground)
    return out


def arch(text, w, tone=0x0b4ea2):
    """A gate across the road with a word on it, chequers below. So high that those who wait right behind it see the street and not the gate."""
    h, x = 9.0, w / 2 + 0.55
    out = [bar(s * x - 0.40, s * x + 0.40, -0.35, 0.35, 0, h, tone, 0.03) for s in (1, -1)]
    out += [bar(-x - 0.4, x + 0.4, -0.30, 0.30, h - 1.9, h, tone, 0.02), bar(-x - 0.4, x + 0.4, -0.32, 0.32, h, h + 0.12, WHITE)]
    n = int(2 * x / 0.5)
    for s in (1, -1):
        for j in range(2):
            z = h - 1.9 - 0.32 * (j + 1)
            out.append(bar(-x, x, s * 0.31 - 0.004, s * 0.31 + 0.004, z, z + 0.32, WHITE))
            out += [bar(-x + 0.5 * i, -x + 0.5 * (i + 1), s * 0.318 - 0.004, s * 0.318 + 0.004, z, z + 0.32, 0x15181c) for i in range(j % 2, n, 2)]
        t = letters(text, 1.10, WHITE, (0, 0.312, h - 0.95), width=w * 0.8)
        out += t if s > 0 else [p.moved(np.diag([-1.0, -1, 1])) for p in t]
    return out


def footbridge(w=30.0):
    """A bridge for people over a wide road: steel trusses under a blue roof, stairs at both ends."""
    z, h, x = 5.6, 2.5, w / 2
    out = [bar(-x, x, -1.25, 1.25, z - 0.35, z, 0x9aa3a6), bar(-x - 0.2, x + 0.2, -1.6, 1.6, z + h, z + h + 0.10, 0x2f6fae)]
    n = int(w / 2.5)
    for s in (1, -1):
        out += [bar(-x, x, s * 1.2 - 0.05, s * 1.2 + 0.05, z + q, z + q + 0.08, 0xdfe3e4) for q in (0.0, 0.55, 1.1, h - 0.1)]
        out += [bar(-x + w * i / n - 0.05, -x + w * i / n + 0.05, s * 1.2 - 0.05, s * 1.2 + 0.05, z, z + h, 0xdfe3e4) for i in range(n + 1)]
        for q in (-1.0, 1.0):
            out.append(up([(0, 0.32), (z - 0.35, 0.30)], CONCRETE, (s * (x - 0.6), q * 0.7, 0), 10))
        # Stairs down along the pavement.
        a = np.array([(2.2 + 0.0, z), (2.2 + 8.6, 0.12), (2.2 + 8.6, 0.0), (2.2, z - 0.4)])
        out.append(slab(a, s * (x - 0.1) - 1.0, s * (x - 0.1) + 1.0, CONCRETE))
        for e in (-0.95, 0.95):
            out += [rod_((s * (x - 0.1) + e, 2.2, z + 1.0), (s * (x - 0.1) + e, 10.8, 1.1), 0.035, 0xdfe3e4, 5)]
            out += [rod_((s * (x - 0.1) + e, 2.2 + 8.6 * k / 5, z * (1 - k / 5) + 0.1), (s * (x - 0.1) + e, 2.2 + 8.6 * k / 5, z * (1 - k / 5) + 1.05), 0.025, 0xdfe3e4, 4) for k in range(6)]
        out.append(bar(s * (x - 0.1) - 1.0, s * (x - 0.1) + 1.0, 1.0, 2.3, z - 0.35, z, 0x9aa3a6))
    return out


# --- the metro ------------------------------------------------------------------------------------------------------------------------------------------

def viaduct(long=30.0):
    """One span of the elevated metro line along +x: a pier at its beginning and the trough the trains run in."""
    z = 9.6
    out = [up([(0, 1.15), (z - 2.6, 1.15)], CONCRETE, (0, 0, 0), 14)]
    head = [(-1.2, z - 2.9), (1.2, z - 2.9), (3.4, z - 1.35), (3.4, z - 0.95), (-3.4, z - 0.95), (-3.4, z - 1.35)]
    out.append(slab(head, -1.05, 1.05, CONCRETE))
    deck = [(-2.0, z - 0.95), (2.0, z - 0.95), (4.35, z + 0.35), (4.55, z + 1.55), (4.20, z + 1.55), (4.05, z + 0.55), (-4.05, z + 0.55), (-4.20, z + 1.55), (-4.55, z + 1.55), (-4.35, z + 0.35)]
    out.append(slab(deck, 0.0, long, 0xb7b3a9))
    out += [bar(0, long, s * y - 0.05, s * y + 0.05, z + 0.55, z + 0.72, 0x6a6058) for s in (1, -1) for y in (1.25, 2.75)]
    # A mast for the wire.
    out += [bar(-0.12, 0.12, 4.05, 4.3, z + 0.5, z + 6.4, 0x8c9498), bar(-0.06, 0.06, 0.6, 4.2, z + 5.7, z + 5.82, 0x8c9498), rod_((0, 2.0, z + 5.35), (long, 2.0, z + 5.35), 0.025, 0x3a3d3f, 3), rod_((0, 2.0, z + 5.95), (long, 2.0, z + 5.95), 0.025, 0x3a3d3f, 3)]
    if long > 40:      # a box under the deck carries it across a road
        out.append(slab([(-1.5, z - 2.5), (1.5, z - 2.5), (2.0, z - 0.9), (-2.0, z - 0.9)], 0.0, long, 0xb7b3a9))
    return out


def train(cars=3):
    """The metro: white and blue, three cars of 20 m, along +x on the near track of the viaduct."""
    z, W = 10.35, 2.95
    out = []
    for i in range(cars):
        x0, x1 = i * 20.4 + 0.2, i * 20.4 + 20.2
        out.append(slab([(2.0 - W / 2, z + 0.05), (2.0 + W / 2, z + 0.05), (2.0 + W / 2 + 0.04, z + 1.4), (2.0 + W / 2 - 0.08, z + 3.0), (2.0 + 0.95, z + 3.55), (2.0 - 0.95, z + 3.55), (2.0 - W / 2 + 0.08, z + 3.0), (2.0 - W / 2 - 0.04, z + 1.4)], x0, x1, 0xe6e9ea, 0, 0.05))
        for s in (1, -1):
            y = 2.0 + s * (W / 2 + 0.03)
            out += [bar(x0 + 0.3, x1 - 0.3, y - 0.02, y + 0.02, z + 0.95, z + 1.18, 0x1b5fae), bar(x0 + 0.6, x1 - 0.6, y - 0.025 - s * 0.03, y + 0.005 - s * 0.03, z + 1.65, z + 2.55, GLASS)]
            out += [bar(x0 + q - 0.72, x0 + q + 0.72, y - 0.012 - s * 0.01, y + 0.012, z + 0.35, z + 2.75, 0xd2d8db) for q in (2.6, 7.6, 12.6, 17.6)]
            out += [bar(x0 + q - 0.45, x0 + q + 0.45, y - 0.012, y + 0.022, z + 1.5, z + 2.5, GLASS) for q in (2.6, 7.6, 12.6, 17.6)]
        if i in (0, cars - 1):
            x = x0 - 0.02 if i == 0 else x1 + 0.02
            out += [bar(min(x, x + 0.03), max(x, x + 0.03), 2.0 - 1.2, 2.0 + 1.2, z + 1.5, z + 2.8, GLASS), *[bar(min(x, x + 0.04), max(x, x + 0.04), 2.0 + s * 1.05 - 0.15, 2.0 + s * 1.05 + 0.15, z + 0.75, z + 0.92, GLOW | 0xfff3cf) for s in (1, -1)]]
    return out


def station(name, long=96.0):
    """An elevated station: a hall under the tracks, platforms and a vaulted roof. Along +x, its front towards +y."""
    z = 9.6
    out = [bar(0, long, -8.4, 8.4, 4.6, 5.1, CONCRETE), bar(0, long, -9.0, 9.0, z + 0.35, z + 1.45, 0xc9c5bb)]
    out += [bar(4, long - 4, s * 8.2 - 0.06, s * 8.2 + 0.06, 5.1, z + 0.35, 0x8fa9b4) for s in (1, -1)]
    out += [up([(0, 0.8), (4.6, 0.8)], CONCRETE, (x, y, 0), 10) for x in np.arange(6, long, 14) for y in (-6.2, 6.2)]
    out += [bar(x - 0.12, x + 0.12, s * 8.2 - 0.12, s * 8.2 + 0.12, 5.1, z + 0.4, 0xe4e6e4) for x in np.arange(4, long, 5.5) for s in (1, -1)]
    # Roof: a shallow vault with its edges turned up.
    a = np.linspace(-1, 1, 11)
    prof = np.c_[a * 9.8, z + 7.4 - 2.2 * np.abs(a) ** 2.2]
    out.append(sheet(np.array([[(x, y, q) for y, q in prof] for x in (0.0, long / 2, long)]), 0.18, 0xd9dcdb))
    out.append(sheet(np.array([[(x, y, q - 0.22) for y, q in prof[::-1]] for x in (0.0, long / 2, long)]), 0.05, 0xbfc4c4))
    out += [tube(np.array([(x, s * 8.6, z + 1.4), (x, s * 9.2, z + 5.7)]), 0.14, 0xe4e6e4, 0, 6) for x in np.arange(3, long, 7.5) for s in (1, -1)]
    # Stairs to the pavement under their own roofs.
    for x, d in ((10, 1), (long - 10, -1)):
        out.append(slab_y(np.array([(x, 5.0), (x + d * 9.5, 0.2), (x + d * 9.5, 0.0), (x, 4.4)]), 8.6, 11.4, CONCRETE))
        out.append(slab_y(np.array([(x - d * 0.5, 7.9), (x + d * 10.0, 3.1), (x + d * 10.0, 2.95), (x - d * 0.5, 7.75)]), 8.4, 11.6, 0x2f6fae))
        out += [bar(x + d * q - 0.07, x + d * q + 0.07, y - 0.07, y + 0.07, 5.0 - 0.5 * q, 7.8 - 0.457 * q, 0xe4e6e4) for q in (0.3, 4.7, 9.2) for y in (8.6, 11.4)]
    out += plate(name, min(26, 1.0 + 0.62 * len(name)), 1.5, (long / 2, 9.14, z + 0.92), 0x1b4f9c)
    return out


ROADSIDE = {f.__name__: f for f in (car, hatch, suv, taxi, van, truck, bus, traffic_light, no_parking, warning, bus_stop, banner, flag, banh_mi, coconuts, viaduct)}
FAR_ROADSIDE = {'car': 150, 'hatch': 150, 'suv': 150, 'taxi': 190, 'van': 160, 'truck': 150, 'bus': 170, 'traffic_light': 90, 'no_parking': 40, 'warning': 30, 'bus_stop': 90, 'banner': 40, 'flag': 40, 'banh_mi': 110, 'coconuts': 110}
