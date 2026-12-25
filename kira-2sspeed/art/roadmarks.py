"""One picture of everything that lies on roads and pavements: painted marks, iron covers, patches, sealed cracks, oil, tyre marks,
leaves, tree wells, soft shadows. `src/view/roadmarks.ts` lays them out along the road. Usage: python roadmarks.py"""
import cv2
import numpy as np
from PIL import Image, ImageDraw

import signs
from surface import asphalt, cells, field, srgb, STREETS

# Cell: width and length in pixels, metres it was drawn for. Lengths run along the road; up is where one drives to.
CELLS = {
    'bar': (64, 480, 0.45, 3.4), 'arrow': (128, 480, 1.5, 5.6), 'arrowLeft': (176, 480, 2.1, 5.6), 'arrowBoth': (176, 480, 2.1, 5.6), 'slow': (320, 480, 3.0, 4.5),
    'moto': (320, 224, 2.8, 2.0), 'car': (224, 224, 2.0, 2.0), 'fifty': (208, 288, 2.0, 2.8),
    'cover': (224, 224, 1.36, 1.36), 'hatch': (208, 208, 1.24, 1.24), 'grate': (96, 176, 0.44, 0.80), 'patch': (256, 384, 2.5, 3.75), 'worn': (256, 384, 2.6, 3.9), 'trench': (112, 496, 1.15, 5.1),
    'seal': (240, 480, 2.4, 4.8), 'crackle': (240, 240, 2.4, 2.4), 'oil': (128, 256, 0.9, 1.8), 'skid': (40, 496, 0.24, 9.0), 'seam': (24, 480, 0.12, 3.4), 'sand': (96, 496, 0.9, 4.6),
    'leaves': (240, 240, 1.9, 1.9), 'dry': (240, 240, 1.9, 1.9), 'blob': (64, 64, 1.0, 1.0), 'shade': (88, 176, 0.84, 1.72), 'well': (192, 192, 1.36, 1.36), 'lid': (144, 144, 0.74, 0.74),
}
SIZE = (2048, 1024)
GAP = 10      # pixels between cells, filled with colour, for the small versions of the picture

PAINT = np.array([0.60, 0.60, 0.575])
IRON = np.array([0.070, 0.064, 0.058])


def layout():
    """Cell -> (x, y, w, h) in pixels from the top left: shelves, the longest first."""
    out, x, y, shelf = {}, GAP // 2, GAP // 2, 0
    for name, (w, h, *_) in sorted(CELLS.items(), key=lambda q: (-q[1][1], -q[1][0])):
        if x + w + GAP // 2 > SIZE[0]:
            x, y, shelf = GAP // 2, y + shelf + GAP, 0
        out[name] = (x, y, w, h)
        x, shelf = x + w + GAP, max(shelf, h)
    if y + shelf + GAP // 2 > SIZE[1]:
        raise ValueError(f'The marks need {y + shelf} rows')
    return out


def table():
    """What the browser needs: cell -> [u0, v0, u1, v1, metres across, metres along]; v points up."""
    W, H = SIZE
    return {k: [round(q, 5) for q in (x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H, *CELLS[k][2:])] for k, (x, y, w, h) in layout().items()}


class Cell:
    """A drawing board: coordinates in metres, x to the right from the middle, y forwards from the middle."""

    def __init__(s, name, seed):
        s.w, s.h, s.mx, s.my = CELLS[name]
        s.rng = np.random.default_rng(seed)
        x, y = (np.arange(s.w) + 0.5) / s.w - 0.5, 0.5 - (np.arange(s.h) + 0.5) / s.h
        s.x, s.y = np.meshgrid(x * s.mx, y * s.my)
        s.px = s.mx / s.w

    def noise(s, wave, power=0.8, spread=0.5):
        """Noise with waves about `wave` metres long."""
        size = 512
        k = size * s.px / wave
        a = field(s.rng, size, k * (1 - spread) + 0.5, k * (1 + spread) + 1, power)
        return a[:s.h, :s.w]

    def edge(s, d, soft=1.0):
        """Cover of a shape from its signed distance in metres, negative inside."""
        return np.clip(0.5 - d / (s.px * soft), 0, 1)

    def draw(s, paint, k=4):
        """Cover of something drawn with PIL; `paint(draw, to)` gets a function from metres to pixels."""
        im = Image.new('L', (s.w * k, s.h * k))
        paint(ImageDraw.Draw(im), lambda x, y: ((x / s.mx + 0.5) * s.w * k, (0.5 - y / s.my) * s.h * k))
        return np.asarray(im.resize((s.w, s.h), Image.BOX), float) / 255

    def grain(s):
        """Asphalt under the cell, mean 1."""
        a = STONES[:, :, 1]
        k = s.px / (4.8 / 1024)
        if k > 1.05:
            a = cv2.resize(a, None, fx=1 / k, fy=1 / k, interpolation=cv2.INTER_AREA)
        i, j = s.rng.integers(0, len(a), 2)
        return a[np.ix_((i + np.arange(s.h)) % len(a), (j + np.arange(s.w)) % len(a))] / a.mean()


STONES = asphalt()


def box(x, y, hx, hy, r=0.0):
    qx, qy = np.abs(x) - hx + r, np.abs(y) - hy + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def painted(c, cover, used=1.0):
    """Road paint on asphalt: thin where stones poke through, rubbed away in patches, crazed, grey from tyres. The worn spots are
    painted as asphalt: an alpha full of holes would weigh three times as much."""
    g = c.grain()
    thin = 0.42 * np.clip(g - 1.15, 0, 1.2) + 0.30 * np.clip(c.noise(0.55) - 0.55, 0, 2) + 0.12 * np.clip(c.noise(0.05, 0.2), 0, 3)
    crack = np.clip(1 - np.abs(c.noise(0.35, 1.0)) / 0.05, 0, 1) * 0.55
    on = np.clip(1.02 - used * (thin + crack), 0, 1)[..., None] * 0.96
    dirt = (1 - 0.10 * np.clip(c.noise(0.8), -1, 2) - 0.06 * c.noise(0.09, 0.4)) * (0.90 + 0.10 * g)
    return PAINT * dirt[..., None] * on + 0.115 * g[..., None] * (1 - on), cover


def shaded(height, k):
    """Light from the upper left on a relief."""
    gy, gx = np.gradient(height)
    return np.clip(1 + k * (gx - gy), 0.35, 2.0)


def words(c, *lines):
    """Letters painted long, to be read from a flat angle."""
    f = signs.font('sans', 300)
    im = Image.new('L', (c.w * 3, c.h * 3))
    each = im.height / len(lines)
    for i, t in enumerate(lines):
        b = f.getbbox(t)
        one = Image.new('L', (b[2] - b[0], b[3] - b[1]))
        ImageDraw.Draw(one).text((-b[0], -b[1]), t, font=f, fill=255)
        im.paste(one.resize((int(im.width * 0.96), int(each * 0.86)), Image.LANCZOS), (int(im.width * 0.02), int(each * (i + 0.07))))
    return np.asarray(im.resize((c.w, c.h), Image.BOX), float) / 255


def make(name, seed):
    """Linear colour and cover of one cell."""
    c = Cell(name, seed)
    x, y, rng, px = c.x, c.y, c.rng, c.px
    hx, hy = c.mx / 2, c.my / 2
    rough = 0.006 * c.noise(0.10, 0.4)
    if name == 'bar':
        return painted(c, c.edge(box(x, y, hx - 0.012, hy - 0.02) + rough * 0.8, 1.4))
    if name in ('arrow', 'arrowLeft', 'arrowBoth'):
        def paint(d, to):
            if name != 'arrowLeft':
                x0 = 0.0 if name == 'arrow' else 0.55
                d.rectangle([*to(x0 - 0.085, 0.75), *to(x0 + 0.085, -hy + 0.05)], fill=255)
                d.polygon([to(x0, hy - 0.06), to(x0 + 0.40, 0.70), to(x0 - 0.40, 0.70)], fill=255)
            if name != 'arrow':
                x0 = 0.55
                d.rectangle([*to(x0 - 0.085, 0.10), *to(x0 + 0.085, -hy + 0.05)], fill=255)
                low = 0.0 if name == 'arrowLeft' else 0.95
                d.polygon([to(x0 + 0.085, 0.45 - low), to(x0 + 0.085, -0.25 - low), to(-0.38, 0.62 - low), to(-0.38, 1.25 - low)], fill=255)
                d.polygon([to(-hx + 0.05, 1.05 - low), to(-0.32, 0.25 - low), to(-0.32, 1.95 - low)], fill=255)
        return painted(c, c.draw(paint))
    if name in ('slow', 'moto', 'car', 'fifty'):
        return painted(c, words(c, *dict(slow=('CHẬM', 'ĐI'), moto=('XE MÁY',), car=('Ô TÔ',), fifty=('50',))[name]))
    if name == 'cover':
        # A round iron lid in its frame, set in concrete that was cut into the road.
        r, a = np.hypot(x, y), np.arctan2(y, x)
        k = c.noise(0.10, 0.6)
        stone = np.array([0.215, 0.205, 0.185]) * (1 + 0.10 * k + 0.16 * (c.grain() - 1))[..., None] * (1 - 0.35 * np.clip(1 - (r - 0.43) / 0.07, 0, 1) * (r > 0.43))[..., None]
        lid = c.edge(r - 0.385)
        frame = c.edge(r - 0.432)
        ring = np.floor(r / 0.062)
        studs = np.clip(np.cos(a * (6 * np.maximum(ring, 1))) * 3, -1, 1) * np.clip(np.cos((r / 0.062 - 0.5) * 2 * np.pi) * 2.5 + 0.8, 0, 1)
        h = np.where(r < 0.36, studs * 0.5 + 0.5, 0.2)
        h[r < 0.055] = 1
        iron = IRON * (shaded(cv2.GaussianBlur(h, (0, 0), 0.8), 0.9) * (0.70 + 0.75 * h) * (1 + 0.10 * k))[..., None] + np.array([0.030, 0.013, 0.004]) * np.clip(k * 0.6 + 0.2, 0, 1)[..., None]
        rim = IRON * 1.5 * (1 + 0.25 * np.cos(a - 2.2))[..., None]
        gap = np.clip(1 - np.abs(r - 0.388) / 0.007, 0, 1)[..., None]
        col = stone * (1 - frame[..., None]) + rim * (frame - lid)[..., None] + iron * lid[..., None]
        col = col * (1 - 0.85 * gap)
        d = box(x, y, 0.62, 0.62, 0.03) + rough
        col *= (1 - 0.55 * np.clip(1 - np.abs(d) / 0.012, 0, 1))[..., None]
        return col, c.edge(d - 0.012, 1.5)
    if name == 'hatch':
        # A square cover with two leaves in a ring of newer asphalt.
        d0, d1 = box(x, y, 0.585, 0.585, 0.05) + rough * 1.6, box(x, y, 0.42, 0.42)
        col = STONE_DARK * (0.78 * c.grain())[..., None]
        k = c.noise(0.12, 0.6)
        u, v = (x + y) / 0.034, (x - y) / 0.034
        h = np.where((np.floor(u) + np.floor(v)) % 2 == 0, np.clip(1.1 - 2.4 * np.abs(u % 1 - 0.5), 0, 1), np.clip(1.1 - 2.4 * np.abs(v % 1 - 0.5), 0, 1))
        h = h * (np.abs(x) > 0.016)
        iron = IRON * (shaded(h, 0.7) * (0.75 + 0.6 * h) * (1 + 0.12 * k))[..., None] + np.array([0.034, 0.015, 0.004]) * np.clip(k * 0.6 + 0.3, 0, 1)[..., None]
        iron[np.abs(x) < 0.006] *= 0.2
        for sx, sy in ((-0.2, 0.3), (0.2, -0.3)):      # holes to lift it by
            iron *= (1 - 0.9 * c.edge(box(x - sx, y - sy, 0.045, 0.014, 0.01)))[..., None]
        inside, rim = c.edge(d1 + 0.03), c.edge(d1)
        col = col * (1 - rim[..., None]) + IRON * 1.4 * (rim - inside)[..., None] + iron * inside[..., None]
        col *= (1 - 0.8 * np.clip(1 - np.abs(d1 + 0.03) / 0.006, 0, 1))[..., None]
        return col, c.edge(d0, 2.5) * 0.97
    if name == 'grate':
        # Gutter inlet: bars across, black between them, a frame.
        d = box(x, y, hx - 0.02, hy - 0.02, 0.015)
        bars = np.clip(np.abs(((y / 0.062) % 1) - 0.5) * 4 - 0.75, 0, 1) * (np.abs(x) < hx - 0.065) * (np.abs(y) < hy - 0.06)
        bars = bars * (np.abs(x) > 0.012)
        col = IRON * (1.35 + 0.25 * c.noise(0.05, 0.5))[..., None] * (1 - 0.88 * bars[..., None])
        return col + np.array([0.02, 0.010, 0.003]) * (np.clip(c.noise(0.2), 0, 1) * (1 - bars))[..., None], c.edge(d)
    if name in ('patch', 'worn', 'trench'):
        g = c.grain()
        if name == 'patch':      # newer and darker, cut straight, its joint sealed
            d = box(x, y, hx - 0.06, hy - 0.06, 0.03) + rough * 1.3
            col = STONE_DARK * (0.74 * g * (1 + 0.05 * c.noise(0.6)))[..., None]
        elif name == 'worn':      # an old one, pale, its outline gone
            d = box(x + 0.10 * c.noise(1.2), y + 0.10 * c.noise(1.2), hx - 0.34, hy - 0.34, 0.25)
            col = np.array([0.150, 0.146, 0.138]) * (0.55 + 0.45 * g)[..., None]
            return col, np.clip(0.5 - d / 0.22, 0, 1) * np.clip(0.62 + 0.22 * c.noise(0.4), 0, 1)
        else:      # where a pipe was laid: it goes on beyond both ends of the picture
            wave = lambda f, p: 0.012 * np.sin(2 * np.pi * (y / c.my * f) + p)
            d = np.abs(x + wave(3, 0.4) + wave(7, 2.0)) - (hx - 0.07)
            blend = np.clip((np.abs(y) / hy - 0.90) / 0.10, 0, 1)
            col = STONE_DARK * (0.84 * (g * (1 - blend) + blend) * (1 + 0.05 * np.sin(2 * np.pi * y / c.my + 1)))[..., None]
        tar = np.clip(1 - np.abs(d) / (0.022 + 0.4 * np.abs(rough)), 0, 1)
        col = col * (1 - 0.72 * tar)[..., None]
        return col, np.maximum(c.edge(d, 2), np.clip(tar * 1.6, 0, 1)) * 0.94
    if name == 'seal':
        # Cracks filled with bitumen: a wandering line along the road with branches.
        k = 3
        im = np.zeros((c.h * k, c.w * k), np.uint8)
        def walk(px_, py_, ang, steps, thick):
            pts = []
            for i in range(steps):
                pts.append((px_, py_))
                ang += rng.normal(0, 0.16) - (ang - np.round(ang / np.pi) * np.pi) * 0.06
                px_, py_ = px_ + np.sin(ang) * 14, py_ - np.cos(ang) * 14
                if thick > 6 and rng.random() < 0.10:
                    walk(px_, py_, ang + rng.choice([-1, 1]) * rng.uniform(0.7, 1.3), int(rng.integers(8, 26)), 5)
            for a, b in zip(pts, pts[1:]):
                cv2.line(im, tuple(int(q) for q in a), tuple(int(q) for q in b), 255, int(thick + rng.integers(0, 4)))
        walk(c.w * k * 0.48, c.h * k * 0.97, 0.05, int(c.h * k * 0.94 / 14), 9)
        a = cv2.resize(im, (c.w, c.h), interpolation=cv2.INTER_AREA) / 255
        inside = np.clip((hx - 0.06 - np.abs(x)) / 0.1, 0, 1) * np.clip((hy - 0.06 - np.abs(y)) / 0.1, 0, 1)
        return np.array([0.024, 0.024, 0.026]) * (1 + 0.2 * c.noise(0.05, 0.4))[..., None], a * inside * 0.93
    if name == 'crackle':
        # Asphalt that has broken into scales.
        d, edge, who = cells(rng, 480, 520, 0.42)
        e = cv2.resize(edge.astype(np.float32), (c.w, c.h), interpolation=cv2.INTER_AREA)
        line = np.clip(1 - e / 2.6, 0, 1)
        fade = np.clip(1.25 - np.hypot(x / hx, y / hy) * 1.35 + 0.22 * c.noise(0.6), 0, 1)
        return np.array([0.030, 0.029, 0.027]) * np.ones((c.h, c.w, 1)), line * fade * 0.85
    if name == 'oil':
        r = np.hypot(x / hx, y / hy) + 0.16 * c.noise(0.35)
        drops = np.clip((c.noise(0.07, 0.2) - 1.7) * 2, 0, 1) * np.clip(1.2 - r, 0, 1)
        return np.full((c.h, c.w, 3), (0.020, 0.020, 0.021)), np.clip(np.clip(0.80 - r, 0, 1) * 1.1 + drops * 0.7, 0, 1) * 0.62
    if name == 'skid':
        across = np.clip(1.25 - np.abs(x) / hx * 1.35 + 0.10 * c.noise(0.05), 0, 1)
        grooves = 0.80 + 0.20 * np.cos(x * 2 * np.pi / 0.045)
        g = c.grain()
        return np.full((c.h, c.w, 3), (0.016, 0.016, 0.017)), across * grooves * np.clip(1.15 - 0.30 * g + 0.14 * c.noise(1.5), 0, 1) * np.sin(np.pi * np.clip((y / c.my) + 0.5, 0, 1)) ** 0.7 * 0.66
    if name == 'seam':
        d = np.abs(x + 0.010 * c.noise(0.5)) - 0.010
        return np.full((c.h, c.w, 3), (0.028, 0.028, 0.029)), c.edge(d, 3) * np.clip(0.75 + 0.3 * c.noise(0.4), 0, 1)
    if name == 'sand':
        # Dust and grit swept to the kerb, which lies on the right; it goes on beyond both ends.
        t = np.clip((x + hx) / c.mx, 0, 1)
        swell = 0.10 * np.sin(2 * np.pi * y / c.my * 2 + 1) + 0.07 * np.sin(2 * np.pi * y / c.my * 5)
        fade = np.clip(1 - (np.abs(y) / hy - 0.9) / 0.1, 0, 1)
        a = np.clip(t ** 1.7 + swell + 0.16 * c.noise(0.12, 0.4) * fade * t, 0, 1)
        return np.array([0.235, 0.200, 0.150]) * (1 + 0.18 * c.noise(0.03, 0.2) * fade)[..., None], a * 0.62
    if name in ('leaves', 'dry'):
        # Fallen leaves, each with its shadow.
        tones = [(0.115, 0.130, 0.028), (0.250, 0.175, 0.030), (0.190, 0.105, 0.030), (0.140, 0.080, 0.032)] if name == 'leaves' else [(0.330, 0.190, 0.025), (0.270, 0.110, 0.020), (0.180, 0.080, 0.025), (0.420, 0.280, 0.040)]
        col, a = np.zeros((c.h, c.w, 3)), np.zeros((c.h, c.w))
        for _ in range(58 if name == 'dry' else 34):
            q = rng.normal(0, 0.36, 2)
            if np.abs(q).max() > hx - 0.09:
                continue
            ang, long, slim = rng.uniform(0, 6.28), rng.uniform(0.035, 0.075), rng.uniform(0.30, 0.50)
            u, v = (x - q[0]) * np.cos(ang) + (y - q[1]) * np.sin(ang), -(x - q[0]) * np.sin(ang) + (y - q[1]) * np.cos(ang)
            shape = lambda u, v: np.abs(v) - slim * long * np.clip(1 - (u / long) ** 2, 0, 1) + np.maximum(np.abs(u) - long, 0)
            sh = np.clip(1 - np.maximum(shape(u - 0.008, v + 0.012), 0) / 0.022, 0, 1) * 0.45
            col, a = col * (1 - sh * (a < 0.9))[..., None], np.maximum(a, sh)
            on = c.edge(shape(u, v), 1.6)[..., None]
            tone = np.array(tones[int(rng.integers(len(tones)))]) * rng.uniform(0.75, 1.3) * (1 - 0.35 * np.clip(1 - np.abs(v) / 0.004, 0, 1) + 0.25 * np.sign(v) * rng.choice([-1, 1]))[..., None]
            col, a = col * (1 - on) + tone * on, np.maximum(a, on[..., 0])
        return col, a
    if name == 'blob':
        r = np.hypot(x, y) / 0.5
        return np.zeros((c.h, c.w, 3)), np.clip(1 - r, 0, 1) ** 1.35 * 0.92
    if name == 'shade':
        # Somebody standing in the sun: feet at the bottom, softer towards the head.
        def paint(d, to):
            for sx in (-1, 1):
                d.line([to(sx * 0.13, -hy + 0.02), to(sx * 0.09, 0.02)], fill=255, width=int(0.115 / px * 4))
                d.line([to(sx * 0.21, 0.50), to(sx * 0.27, 0.20), to(sx * 0.21, -0.06)], fill=255, width=int(0.075 / px * 4), joint='curve')
            d.rounded_rectangle([*to(-0.19, 0.58), *to(0.19, -0.04)], radius=int(0.09 / px * 4), fill=255)
            d.rectangle([*to(-0.05, 0.66), *to(0.05, 0.55)], fill=255)
            d.ellipse([*to(-0.095, 0.835), *to(0.095, 0.60)], fill=255)
        a = np.pad(c.draw(paint), 24)
        t = np.clip((y + hy) / c.my, 0, 1)
        near, far = (cv2.GaussianBlur(a, (0, 0), q)[24:-24, 24:-24] for q in (0.7, 4.5))
        return np.zeros((c.h, c.w, 3)), near * (1 - t) + far * t
    if name == 'well':
        # A square opening for a tree: granite edge, earth, some grass and litter.
        d = box(x, y, 0.66, 0.66, 0.02)
        k = c.noise(0.03, 0.2)
        rim = np.array([0.310, 0.300, 0.285]) * (1 + 0.10 * k)[..., None]
        joint = (np.abs(np.abs(x) - np.abs(y)) < 0.006) & (np.maximum(np.abs(x), np.abs(y)) > 0.53)
        rim[joint] *= 0.45
        soil = np.array([0.085, 0.062, 0.042]) * (1 + 0.32 * k + 0.20 * c.noise(0.25))[..., None]
        green = np.clip((c.noise(0.16) + 0.5 * c.noise(0.03, 0.1) - 0.5) * 1.2, 0, 1)[..., None]
        soil = soil * (1 - green) + np.array([0.070, 0.105, 0.026]) * (1 + 0.35 * k)[..., None] * green
        inner = np.maximum(np.abs(x), np.abs(y))
        soil *= (1 - 0.50 * np.clip(1 - (0.545 - inner) / 0.05, 0, 1))[..., None]
        on = c.edge(inner - 0.545)[..., None]
        return rim * (1 - on) + soil * on, c.edge(d)
    if name == 'lid':
        # A stone slab with two iron handles over the drains of a house.
        d = box(x, y, 0.35, 0.35, 0.01)
        col = np.array([0.225, 0.218, 0.200]) * (1 + 0.09 * c.noise(0.02, 0.2) + 0.10 * c.noise(0.3))[..., None]
        col *= (1 - 0.75 * np.clip(1 - np.abs(d + 0.012) / 0.008, 0, 1))[..., None]
        for sx in (-0.2, 0.2):
            r = np.abs(np.hypot(x - sx, y) - 0.032) - 0.007
            col = col * (1 - c.edge(r))[..., None] + IRON * 0.8 * c.edge(r)[..., None]
        return col, c.edge(d)
    raise KeyError(name)


STONE_DARK = np.array([0.074, 0.074, 0.077])


def picture():
    W, H = SIZE
    rgb, a = np.zeros((H, W, 3)), np.zeros((H, W))
    for i, (name, (x, y, w, h)) in enumerate(layout().items()):
        c, m = make(name, 40 + i)
        rgb[y:y + h, x:x + w], a[y:y + h, x:x + w] = np.broadcast_to(c, (h, w, 3)), m
    # Colours grow past the edges of their shapes, so that small versions of the picture do not darken there.
    full, wt = rgb * a[..., None], a.copy()
    for s in (2, 5, 14):
        f, g = cv2.GaussianBlur(full, (0, 0), s), cv2.GaussianBlur(wt, (0, 0), s)
        hole = wt < 0.02
        full[hole], wt[hole] = f[hole] / np.maximum(g[hole, None], 1e-6), np.where(g[hole] > 1e-4, 1, 0)
    rgb = np.where(a[..., None] > 0.05, rgb, full)
    return np.round(np.dstack([np.clip(srgb(rgb), 0, 1), np.clip(a, 0, 1)]) * 255).astype(np.uint8)


if __name__ == '__main__':
    path = STREETS / 'roadmarks.webp'
    Image.fromarray(picture()).save(path, quality=76, alpha_quality=80, method=6, exact=True)
    print(path.stat().st_size // 1024, 'KB', len(CELLS), 'cells')
