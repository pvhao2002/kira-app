"""Heads and hands at full detail: the CC0 body shaped into two faces of our own, refined, and its skin painted.
Colours are worked out from where a spot lies (lips, brows, lids, cheeks ...), so they can be read at any resolution."""
import numpy as np
from scipy import sparse

from people import AXES, Human
from tools import BODY

# How tall, slight and strong they are, how much of the second base face is in them, and how far other shapes of the free body are pulled.
BUILD = {
    'nam': dict(tall=0.24, fit=0.55, west=0.50, shape={
        'torso/torso-vshape-incr': 0.60, 'measure/measure-shoulder-dist-incr': 0.25, 'measure/measure-waist-circ-decr': 0.35, 'measure/measure-neck-circ-incr': 0.15,
    }),
    'nu': dict(tall=0.13, slim=0.15, fit=0.15, west=0.45, shape={
        'measure/measure-waist-circ-decr': 0.55, 'stomach/stomach-tone-incr': 0.4, 'measure/measure-upperleg-height-incr': 0.45, 'measure/measure-lowerleg-height-incr': 0.50,
        'measure/measure-neck-height-incr': 0.15, 'measure/measure-neck-circ-decr': 0.45, 'measure/measure-shoulder-dist-decr': 0.40, 'measure/measure-upperarm-circ-decr': 0.30,
    }),
}

# The same for the heads; `*` stands for both sides. The faces are invented.
FACES = {
    'nam': {
        'head/head-square': 0.20, 'head/head-fat-decr': 0.35, 'head/head-scale-horiz-decr': 0.12, 'chin/chin-bones-incr': 0.40, 'chin/chin-prominent-incr': 0.40, 'chin/chin-width-incr': 0.10,
        'cheek/*-cheek-bones-incr': 0.40, 'cheek/*-cheek-volume-decr': 0.35,
        'nose/nose-width1-decr': 0.20, 'nose/nose-width2-decr': 0.35, 'nose/nose-width3-decr': 0.45, 'nose/nose-greek-incr': 0.15, 'nose/nose-volume-decr': 0.15,
        'eyes/*-eye-push1-in': 0.35, 'eyes/*-eye-bag-decr': 0.60, 'eyes/*-eye-scale-incr': 0.25,
        'expression/units/asian/eyebrows-left-down': 0.35, 'expression/units/asian/eyebrows-right-down': 0.35,
        'mouth/mouth-upperlip-volume-decr': 0.15, 'mouth/mouth-lowerlip-volume-incr': 0.15, 'mouth/mouth-angles-up': 0.25,
        'forehead/forehead-scale-vert-decr': 0.35, 'ears/*-ear-scale-decr': 0.35, 'ears/*-ear-wing-decr': 0.50,
    },
    'nu': {
        'head/head-oval': 0.35, 'head/head-age-decr': 0.35, 'head/head-invertedtriangular': 0.30, 'head/head-scale-horiz-decr': 0.18,
        'chin/chin-width-decr': 0.75, 'chin/chin-height-decr': 0.70, 'chin/chin-bones-decr': 0.45, 'chin/chin-prominent-incr': 0.25, 'chin/chin-triangle': 0.30,
        'cheek/*-cheek-bones-incr': 0.20, 'cheek/*-cheek-volume-incr': 0.10,
        'nose/nose-width1-decr': 0.45, 'nose/nose-width2-decr': 0.60, 'nose/nose-width3-decr': 0.65, 'nose/nose-volume-decr': 0.50, 'nose/nose-point-up': 0.30, 'nose/nose-scale-horiz-decr': 0.30,
        'nose/nose-scale-vert-decr': 0.25, 'nose/nose-scale-depth-decr': 0.20, 'nose/nose-nostrils-width-decr': 0.40,
        'eyes/*-eye-scale-incr': 1.00, 'eyes/*-eye-height2-incr': 0.10, 'eyes/*-eye-corner2-up': 0.55, 'eyes/*-eye-bag-decr': 1.00, 'eyes/*-eye-eyefold-up': 0.25,
        'eyes/*-eye-trans-down': 0.20,
        'mouth/mouth-scale-vert-decr': 0.45, 'mouth/mouth-scale-horiz-decr': 0.35, 'mouth/mouth-upperlip-volume-decr': 0.35, 'mouth/mouth-lowerlip-volume-decr': 0.30, 'mouth/mouth-lowerlip-height-decr': 0.45,
        'mouth/mouth-cupidsbow-incr': 0.20, 'mouth/mouth-angles-up': 0.80, 'expression/units/asian/mouth-corner-puller': 0.24,
        'forehead/forehead-scale-vert-decr': 0.30, 'ears/*-ear-scale-decr': 0.45, 'ears/*-ear-wing-decr': 0.70,
    },
}


def moves(path):
    """What a shape file does: vertex numbers and how far they go, in our axes."""
    rows = [line.split() for line in open(BODY / f'targets/{path}.target') if line[0] not in '#\n ']
    return np.array([int(r[0]) for r in rows]), np.array([[float(q) for q in r[1:4]] for r in rows]) @ AXES.T


# How much larger than life the eyes and the whole head are: from the middle of a room a real one is only a few pixels wide.
LARGER = {'nam': dict(eyes=0.16, head=0.03), 'nu': dict(eyes=0.38, head=0.10)}


def larger(h, eyes, head):
    v = h.v.copy()
    foot = np.array((0, 0.020, h.head('neck01')[2]))
    for s in 'lr':
        ball = h.v[np.unique(h.groups[f'helper-{s}-eye'])]
        c = (ball.max(0) + ball.min(0)) / 2
        v += ((h.v - c) * eyes + (0, -0.09 * eyes * 0.12, 0)) * smoothstep(0.044, 0.0160, np.linalg.norm(h.v - c, axis=1))[:, None]
    return v + (v - foot) * (head * smoothstep(foot[2], foot[2] + 0.10, v[:, 2]))[:, None]


def body(who):
    """One of the two, unclothed and in the rest pose."""
    h = Human(who == 'nam', **BUILD[who])
    for name, k in FACES[who].items():
        for side in ('lr' if '*' in name else ' '):
            i, d = moves(name.replace('*', side))
            h.v[i] += d * k
    h.v = larger(h, **LARGER[who])
    return h


def region(n, *paths):
    """1 where these shapes move the skin most, 0 where they leave it alone."""
    w = np.zeros(n)
    for p in paths:
        i, d = moves(p)
        w[i] = np.maximum(w[i], np.linalg.norm(d, axis=1) / np.linalg.norm(d, axis=1).max())
    return w


def refine(quads, n):
    """One Catmull-Clark step: the matrix that makes the new vertices out of the n old ones, and the new quads."""
    m = len(quads)
    a = quads[:, [0, 1, 2, 3]].reshape(-1)
    b = quads[:, [1, 2, 3, 0]].reshape(-1)
    face = np.repeat(np.arange(m), 4)
    key = np.minimum(a, b) * n + np.maximum(a, b)
    edges, first, edge = np.unique(key, return_index=True, return_inverse=True)
    e0, e1 = edges // n, edges % n
    ne = len(edges)
    ones = lambda r, c, w, shape: sparse.csr_matrix((np.broadcast_to(np.asarray(w, float), r.shape), (r, c)), shape)
    F = ones(face, a, 0.25, (m, n))
    count = np.bincount(edge, minlength=ne)
    rim = count != 2
    ends = ones(np.r_[np.arange(ne), np.arange(ne)], np.r_[e0, e1], 0.5, (ne, n))
    sides = ones(edge, face, 1 / np.maximum(count, 1)[edge], (ne, m)) @ F
    inner = sparse.diags((~rim).astype(float))
    E = inner @ (0.5 * ends + 0.5 * sides) + sparse.diags(rim.astype(float)) @ ends
    val = np.bincount(np.r_[e0, e1], minlength=n).astype(float)
    nf = np.bincount(a, minlength=n).astype(float)
    edge_mid = ones(np.r_[e0, e1], np.r_[np.arange(ne), np.arange(ne)], 1.0, (n, ne)) @ ends
    face_mid = ones(a, face, 1.0, (n, m)) @ F
    v = np.maximum(val, 1)
    V = sparse.diags(1 / v / np.maximum(nf, 1)) @ face_mid + sparse.diags(2 / v / v) @ edge_mid + sparse.diags((v - 3) / v)
    on_rim = np.zeros(n, bool)
    on_rim[e0[rim]] = on_rim[e1[rim]] = True
    r = np.flatnonzero(rim)
    along = ones(np.r_[e0[r], e1[r]], np.r_[np.arange(len(r)), np.arange(len(r))], 1.0, (n, len(r))) @ ends[r]
    k = np.maximum(np.bincount(np.r_[e0[r], e1[r]], minlength=n), 1)
    V = sparse.diags((~on_rim).astype(float)) @ V + sparse.diags(on_rim * 0.5) @ (sparse.identity(n) + sparse.diags(1 / k) @ along)
    S = sparse.vstack([V, E, F]).tocsr()
    q = edge.reshape(m, 4) + n
    f = np.arange(m) + n + ne
    new = np.stack([np.c_[quads[:, i], q[:, i], f, q[:, i - 1]] for i in range(4)], 1).reshape(-1, 4)
    return S, new


def finer(quads, data, steps):
    """`data` per vertex, smoothed over a mesh refined `steps` times."""
    for _ in range(steps):
        S, quads = refine(quads, len(data))
        data = S @ data
    return quads, data


def noise(p, size, seed=0):
    """Smooth random numbers in space, -1 to 1, bumps about `size` metres across."""
    q = np.asarray(p, float) / size + seed * 17.31
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
        k = i + o
        r = (k[:, 0] * 73856093 ^ k[:, 1] * 19349663 ^ k[:, 2] * 83492791 ^ seed * 2654435761) & 0x7fffffff
        r = (r * 1103515245 + 12345) & 0x7fffffff
        w = np.prod(np.where(o, f, 1 - f), axis=1)
        out = out + w * (r / 0x3fffffff - 1)
    return out


def rgb(c):
    return np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255]) / 255


def drawn_line(q, n=48):
    """A smooth curve through a few points in a row."""
    from scipy.interpolate import CubicSpline
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    c = CubicSpline(s, q)(np.linspace(0, s[-1], n))
    for _ in range(4):
        c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4
    return c


def mix(a, b, k):
    k = np.clip(np.asarray(k, float), 0, 1)
    return a + (b - a) * (k[:, None] if k.ndim else k)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def along(line, p):
    """For points p: how far along a polyline (0 to 1) their nearest spot lies, and the way there."""
    a, b = line[:-1], line[1:]
    seg = np.linalg.norm(b - a, axis=1)
    s0 = np.r_[0, np.cumsum(seg)]
    best, where, foot = np.full(len(p), np.inf), np.zeros(len(p)), np.zeros_like(p)
    for i in range(len(a)):
        e = b[i] - a[i]
        t = np.clip((p - a[i]) @ e / max(e @ e, 1e-15), 0, 1)
        q = a[i] + t[:, None] * e
        d = np.linalg.norm(p - q, axis=1)
        m = d < best
        best[m], where[m], foot[m] = d[m], (s0[i] + t[m] * seg[i]) / s0[-1], q[m]
    return where, p - foot, best


# --- skin ---------------------------------------------------------------------------------------------------------------

TONE = {
    'nam': dict(skin=0xc99873, red=0xb5604a, lip=0xa8655a, brow=0x1a120e, shade=0x7d5443, iris=0x4a2c19),
    'nu': dict(skin=0xdcac8e, red=0xd4766a, lip=0xcc7f76, brow=0x2a1c16, shade=0x9c6250, iris=0x43281a),
}


class Marks:
    """Where things are on a face, in the rest pose: soft areas per vertex, and lines and spots in space."""

    AREAS = ('upper', 'lower', 'cheek', 'tip', 'ear')

    def __init__(s, h, who):
        n = len(h.v)
        s.who = who
        s.area = np.c_[region(n, 'mouth/mouth-upperlip-volume-incr'), region(n, 'mouth/mouth-lowerlip-volume-incr'),
                       region(n, 'cheek/l-cheek-volume-incr', 'cheek/r-cheek-volume-incr'), region(n, 'nose/nose-point-up', 'nose/nose-volume-incr'),
                       region(n, 'ears/l-ear-wing-incr', 'ears/r-ear-wing-incr')]
        ear = h.v[s.area[:, 4] > 0.1]
        s.ear = ear.min(0), ear.max(0)
        s.eye = {}
        for side, k in (('l', -1), ('r', 1)):
            ball = h.v[np.unique(h.groups[f'helper-{side}-eye'])]
            c = (ball.max(0) + ball.min(0)) / 2
            lids = []
            for strip in (2, 1):                                     # upper lashes, lower lashes: their roots are the lids' edges
                q = h.v[np.unique(h.groups[f'helper-{side}-eyelashes-{strip}'])]
                near = q[np.linalg.norm(q - c, axis=1) < np.ptp(ball, axis=0).max() / 2 + 0.0024]
                lids.append(near[np.argsort(near[:, 0])])
            s.eye[k] = dict(c=c, r=np.ptp(ball, axis=0).max() / 2, upper=lids[0], lower=lids[1])
        e = s.eye[1]['c']
        # Paint is measured on a head whose pupils are 62.2 mm apart, round the eyes on a ball of 12.76 mm: how much larger these two are.
        s.size, s.scale = e[0] / 0.0311, s.eye[1]['r'] / 0.01276
        s.eyes = e * (0, 1, 1) + (0, 0.012, 0)
        # The tip of the nose, and how far from the middle the corner of the mouth is.
        front = h.v[np.unique(h.groups['body'])]
        front = front[(np.abs(front[:, 0]) < 0.004) & (np.abs(front[:, 2] - e[2] + 0.045) < 0.022)]
        s.tip = front[np.argmax(front[:, 1])]
        s.mouth_wide = 1.317 * np.abs(h.v[s.area[:, 0] > 0.2][:, 0]).max()
        # Brows: x and height over the pupils, millimetres; half width at each point.
        s.brow = np.array([(10, 12.6, 2.9), (17, 13.6, 3.7), (26, 15.0, 3.8), (35, 16.2, 3.2), (44, 15.4, 2.3), (52, 12.4, 0.8)] if who == 'nam' else
                          [(12, 14.6, 1.9), (20, 16.6, 2.7), (30, 19.4, 2.6), (40, 21.2, 2.1), (49, 20.4, 1.3), (57, 17.0, 0.4)]) / 1000 * s.size
        s.mouth = h.v[np.unique(h.groups['helper-upper-teeth'])].mean(0)
        s.level = e[2]
        # The lips' foremost line, and the height where they meet.
        both = np.flatnonzero((s.area[:, 0] > 0.8) | (s.area[:, 1] > 0.8))
        s.seam = (h.v[s.area[:, 0] > 0.9][:, 2].min() + h.v[s.area[:, 1] > 0.9][:, 2].max()) / 2
        q = h.v[both]
        s._lips = np.polyfit(np.abs(q[:, 0]), q[:, 1], 2)
        # That height goes up towards the corners of a smile.
        spots = []
        for x in np.linspace(0, 0.026, 14):
            up, low = (h.v[(s.area[:, k] > 0.35) & (np.abs(np.abs(h.v[:, 0]) - x) < 0.0025)][:, 2] for k in (0, 1))
            if len(up) and len(low):
                spots.append((x, (up.min() + low.max()) / 2))
        s._meet = np.polyfit(*np.array(spots).T, 2)
        # The crease between closed lips: how far in and how high its deepest spot is, from the corner of the mouth to the middle.
        q = h.groups['body']
        used, q = np.unique(q[np.linalg.norm(h.v[q].mean(1) - (0, np.polyval(s._lips, 0), s.seam), axis=1) < 0.05], return_inverse=True)
        v = finer(q.reshape(-1, 4), h.v[used], 4)[1]
        spots = []
        for x in np.linspace(0.08, 0.74, 9) * s.mouth_wide:
            p = v[(np.abs(np.abs(v[:, 0]) - x) < 0.0007) & (np.abs(v[:, 2] - s.meet(x)) < 0.0055)]
            k = ((p[:, 2] - p[:, 2].min()) / 0.0004).astype(int)
            front = np.full(k.max() + 1, -np.inf)
            np.maximum.at(front, k, p[:, 1])
            i = int(np.argmin(np.where(np.isfinite(front), front, np.inf)))
            spots.append((x, front[i], p[:, 2].min() + (i + 0.5) * 0.0004))
        x, *yz = np.array(spots).T
        # A spot or two may have found something else.
        ok = np.abs(yz[1] - np.polyval(np.polyfit(x, yz[1], 2, w=1 / (1 + 1e6 * (yz[1] - np.median(yz[1])) ** 2)), x)) < 0.0012
        s._crease = [np.polyfit(x[ok], q[ok], 2) for q in yz]
        if ok.sum() < 6:
            raise ValueError(f'lips not found: {np.round(np.array(spots) * 1000, 1).tolist()}')

    def local(s, p):
        """Millimetres from the point between the eyes, on a head of ordinary size: x to the right, y forwards, z up."""
        return (p - s.eyes) * 1000 / s.size

    def lips(s, x):
        return np.polyval(s._lips, np.abs(x))

    def meet(s, x):
        return np.polyval(s._meet, np.abs(x))

    def crease(s, x):
        return [np.polyval(q, np.abs(x)) for q in s._crease]


def bearing(q):
    """Direction of spots seen from the middle of the head, in degrees from the front; q as `Marks.local` gives it."""
    return np.degrees(np.arctan2(np.abs(q[:, 0]), q[:, 1] + 78))


def soft(x, z, cx, cz, rx, rz, turn=0.0):
    """1 in the middle of an ellipse, 0 well outside it."""
    a, b = x - cx, z - cz
    a, b = a * np.cos(turn) + b * np.sin(turn), b * np.cos(turn) - a * np.sin(turn)
    return np.exp(-(a / rx) ** 2 - (b / rz) ** 2)


def paint_skin(m, p, area):
    """Colour (sRGB, 0 to 1) and roughness of skin at rest positions p with the areas of Marks."""
    t, man = TONE[m.who], m.who == 'nam'
    x, y, z = np.abs(p[:, 0]) * 1000 / m.size, p[:, 1], (p[:, 2] - m.level) * 1000 / m.size
    lip = (m.crease(0)[1] - m.level) * 1000 / m.size
    front = smoothstep(0.045, 0.085, y)
    c = np.tile(rgb(t['skin']), (len(p), 1))
    # Blood under the skin: cheeks, nose, ears; paler and yellower on the forehead.
    red = 0.30 * area[:, 2] ** 1.5 + 0.30 * area[:, 3] + 0.50 * np.clip(area[:, 4], 0, 1)
    red += (0.16 if man else 0.30) * soft(x, z, 42, -34, 17, 13, -0.3) * front
    c = mix(c, c * 0.35 + rgb(t['red']) * 0.65, red * (0.80 if man else 0.62))
    c = mix(c, c * (1.03, 1.0, 0.92), smoothstep(20, 50, z) * front * 0.6)
    # The large shapes of the face once more in paint, for rooms where light comes from everywhere: sockets, the sides of the nose,
    # below the cheekbones, temples, under the lip.
    deep = 0.62 * soft(x, z, 14, 5, 6.5, 8) + 0.30 * soft(x, z, 30, 10.5, 17, 4.0) + (0.34 if man else 0.24) * soft(x, z, 11.5, -16, 3.6, 17, -0.10)
    deep += (0.50 if man else 0.26) * soft(x, z, 56, -50, 21, 9, 0.62) + 0.22 * soft(x, z, 66, 24, 10, 26) + (0.42 if man else 0.34) * soft(x, z, 0, lip - 15.5, 11, 3.4)
    deep += (0.22 if man else 0.08) * soft(x, z, 27, lip + 11, 3.0, 13, -0.62) + 0.26 * soft(x, z, 0, lip + 13, 2.6, 6)
    c = mix(c, c * 0.45 + rgb(t['shade']) * 0.42, np.clip(deep, 0, 1) * front * (0.62 if man else 0.52))
    lit = 0.50 * soft(x, z, 0, -14, 3.0, 20) + 0.42 * soft(x, z, 49, -23, 13, 6.0, 0.45) + 0.30 * soft(x, z, 0, 34, 22, 14) + 0.40 * soft(x, z, 0, lip - 27, 9, 6)
    lit += 0.45 * soft(x, (p[:, 2] - m.tip[2]) * 1000 / m.size, 0, 2.5, 4.2, 4.2) * (y > m.tip[1] - 0.010) + 0.25 * soft(x, z, 33, 11.5, 11, 2.0, 0.15)
    c = mix(c, c * 1.10 + 0.035, np.clip(lit, 0, 1) * front * 0.75)
    # Nostrils.
    c = mix(c, rgb(0x4a231b), 0.85 * soft(x, (p[:, 2] - m.tip[2]) * 1000 / m.size, 5.6, -8.4, 2.9, 1.7) ** 1.3 * (y > m.tip[1] - 0.021))
    # No two spots are quite the same.
    much = 1.0 if man else 0.45
    c = c * (1 + much * (0.022 * noise(p, 0.014, 1) + 0.022 * noise(p, 0.0045, 2) + 0.022 * noise(p, 0.0016, 3)))[:, None]
    c = c * (1 + much * 0.020 * noise(p, 0.007, 4)[:, None] * (0.3, -0.5, -0.8))
    rough = np.full(len(p), 0.52) - 0.10 * np.exp(-(x / 13) ** 2) * (y > 0.12) * (z > -60)
    if man:
        c = paint_stubble(m, p, x, z, lip, c)
    c, rough = paint_lips(m, p, area, c, rough)
    for k in m.eye:
        c, rough = paint_lids(m, p, k, c, rough)
        c, rough = paint_brow(m, p, k, c, rough)
    return np.clip(c, 0, 1), np.clip(rough, 0.2, 0.9)


def paint_stubble(m, p, x, z, lip, c):
    """Two days without a razor: chin, jaw and round the mouth, thinner on the cheeks and down the neck."""
    top = np.interp(bearing(m.local(p)), [0, 7, 13, 18, 26, 38, 52, 64, 74, 80], [lip + 21, lip + 20, lip + 12, lip + 2, lip + 1, lip + 8, lip + 24, lip + 44, -18, -8])
    full = smoothstep(top + 9, top - 15, z) * smoothstep(-0.012, 0.018, p[:, 1]) * smoothstep(-150, -118, z)
    # Bare: a stripe beside the lower lip, the lips themselves.
    full = full * (1 - 0.55 * soft(x, z, 15, lip - 11, 5, 7)) * (1 - 0.35 * soft(x, z, 0, lip + 14, 2.6, 6))
    dots = smoothstep(-0.3, 0.9, noise(p * (1, 1, 0.5), 0.00036, 5) + 0.35 * noise(p * (1, 1, 0.6), 0.0008, 6))
    dark = rgb(TONE[m.who]['brow'])
    c = mix(c, c * (0.66, 0.67, 0.72), full * 0.58)
    return mix(c, dark, full * dots * 0.24)


def paint_lips(m, p, area, c, rough):
    """Their own colour, deeper towards the middle; a clean edge, a dark line where they meet, and a soft light on the lower one."""
    t, man = TONE[m.who], m.who == 'nam'
    x = np.abs(p[:, 0])
    u = x * 0.0245 / m.mouth_wide
    back, high = m.crease(p[:, 0])
    under, off = high - p[:, 2], np.abs(p[:, 2] - high)
    near = (1 - smoothstep(0.0185, 0.0225, u)) * (p[:, 1] > back - 0.03)
    lips = np.zeros(len(p))
    for k, edge in ((0, 0.52), (1, 0.50)):
        lim = edge - (edge - 0.14) * smoothstep(0.010, 0.024 if k == 0 else 0.020, u)
        lips = np.maximum(lips, smoothstep(lim - 0.09, lim + 0.09, area[:, k]))
    tall = np.interp(u, [0, 0.012, 0.022], [1, 0.8, 0.25]) * np.where(under > 0, 1.4, 1)
    lips = np.maximum(lips, (1 - smoothstep(0.0028 * tall, 0.0050 * tall, off)) * near)
    tone = rgb(t['lip']) * np.where(under > 0, 1.04, 0.86)[:, None]
    tone = mix(tone, tone * (0.66, 0.50, 0.52), np.exp(-(off / 0.0030) ** 2) * 0.60)
    tone = mix(tone, tone * 1.12 + 0.05, np.exp(-((u / 0.011) ** 2 + ((under - 0.0060) / 0.0026) ** 2)) * (0.35 if man else 0.75))
    tone = tone * (1 + 0.07 * noise(p * (1, 1, 0.22), 0.0010, 6))[:, None]
    c = mix(c, tone, lips * (0.62 if man else 0.78))
    rough = rough + ((0.42 if man else 0.32) - rough) * lips
    c = mix(c, rgb(0x35150f), near * (1 - 0.75 * smoothstep(0.012, 0.0200, u)) * np.exp(-(off / 0.00075) ** 2) * (0.86 if man else 0.62))
    # A shade at the corners.
    return mix(c, c * (0.66, 0.56, 0.54), np.exp(-(((u - 0.0232) / 0.0032) ** 2 + ((p[:, 2] - m.crease(m.mouth_wide)[1]) / 0.0030) ** 2)) * (p[:, 1] > 0.08) * (0.65 if man else 0.30)), rough


def paint_lids(m, p, k, c, rough):
    """Round one eye: the fold above it, a dark edge where lashes grow, the wet corner, a little shade below."""
    e, man = m.eye[k], m.who == 'nam'
    i = np.flatnonzero(np.linalg.norm(p - e['c'], axis=1) < 0.036 * m.scale)
    if not len(i):
        return c, rough
    # In millimetres of an eye of ordinary size, x outwards.
    local = lambda q: (q - e['c']) * (k, 1, 1) * 1000 / m.scale
    a = local(p[i])
    upper, lower = (drawn_line((lambda q: q[np.argsort(q[:, 0])])(local(e[w]))) for w in ('upper', 'lower'))
    # On to the inner corner, where no lashes grow.
    upper = np.r_[drawn_line(np.array([(-13.2, 13.0, -2.5), (-11.6, 12.4, 0.4), upper[0]]), 12)[:-1], upper]
    corner = upper[-1]
    (at, _, up), (_, _, down) = along(upper, a), along(lower, a)
    split = np.interp(a[:, 0], [-14, *upper[::6, 0]], [-2.7, *((upper[::6, 2] + np.interp(upper[::6, 0], [-13.2, *lower[:, 0]], [-2.7, *lower[:, 2]])) / 2)])
    split = np.where(a[:, 0] > corner[0], corner[2] - 0.6 - 0.25 * (a[:, 0] - corner[0]), split)
    top = smoothstep(-0.7, 0.7, a[:, 2] - split)
    out, span = smoothstep(-12, 14, a[:, 0]), (1 - smoothstep(13, 20, a[:, 0])) * smoothstep(-17, -9, a[:, 0])
    dark = rgb(0x1a100d)
    q = c[i]
    # Shade from the lashes up into the socket, deeper outside; a gleam on the lid and the fold above it.
    q = mix(q, q * (0.72, 0.58, 0.54), (1 - smoothstep(1.5, 9, up)) * span * (0.40 + 0.35 * out) * (1.0 if man else 0.6) * top)
    q = mix(q, q * 1.10 + 0.03, np.exp(-(((a[:, 0] + 0.5) / 5.0) ** 2 + ((up - 2.3) / 1.0) ** 2)) * (0.35 if man else 0.55) * top)
    q = mix(q, q * (0.50, 0.38, 0.35), np.exp(-((up - 4.3) / 0.55) ** 2) * smoothstep(-13, -7, a[:, 0]) * (1 - smoothstep(9, 15, a[:, 0])) * (0.75 if man else 0.62) * top)
    # Below: a soft roll, the shade under it.
    q = mix(q, q * 1.06 + 0.02, np.exp(-((down - 2.6) / 1.3) ** 2) * (1 - smoothstep(9, 14, np.abs(a[:, 0]))) * 0.45 * (1 - top))
    q = mix(q, q * (0.80, 0.68, 0.66), np.exp(-((down - 6.4) / 2.2) ** 2) * (1 - smoothstep(7, 14, np.abs(a[:, 0] + 2))) * (0.45 if man else 0.12) * (1 - top))
    # The edges: hers with a fine liner that runs out a little past the corner.
    q = mix(q, rgb(0xc98a7c), np.exp(-(down / 0.55) ** 2) * 0.55 * (1 - top))
    q = mix(q, dark, np.exp(-((down - 0.7) / (0.75 if man else 0.60)) ** 2) * ((0.20 + 0.25 * out) if man else (0.12 + 0.52 * out)) * (1 - top))
    wide = np.interp(at, [0, 0.12, 0.45, 1], [0.35, 0.7, 1.15, 1.25] if man else [0.50, 1.0, 1.75, 2.10])
    q = mix(q, dark, np.exp(-(up / wide) ** 2) * np.interp(at, [0, 0.15], [0.35, 0.90 if man else 0.97]))
    if not man:
        s = np.clip((a[:, 0] - corner[0] + 3) / 8.0, 0, 1)
        wing = np.abs(a[:, 2] - corner[2] - 0.2 - 2.4 * s ** 1.3)
        q = mix(q, dark, (1 - smoothstep(0.55, 1.0, wing / (1.10 * (1 - 0.92 * s)))) * (a[:, 0] > corner[0] - 3) * (a[:, 0] < corner[0] + 5) * 0.9)
    tear = e['c'] + np.array([-k * 0.0134, 0.0128, -0.0027]) * m.scale
    c[i] = mix(q, rgb(0xb86a60 if man else 0xd08a80), np.exp(-(np.linalg.norm(p[i] - tear, axis=1) / 0.0024) ** 2) * 0.7)
    return c, rough


def paint_brow(m, p, k, c, rough):
    """Short hairs, up at the inner end and outwards from there."""
    man = m.who == 'nam'
    q, z = p * (k, 1, 1), p[:, 2] - m.level
    i = np.flatnonzero((q[:, 0] > 0.004) & (q[:, 1] > 0.09) & (np.abs(z - 0.016 * m.size) < 0.018 * m.size))
    if len(i):
        u = np.c_[q[i, 0], z[i]]
        where, off, d = along(m.brow[:, :2], u)
        half = np.interp(where, np.linspace(0, 1, len(m.brow)), m.brow[:, 2])
        lean = np.radians(np.interp(where, [0, 0.25, 0.6, 1], [70, 42, 16, -18]))
        a, b = u[:, 0] * np.cos(lean) + u[:, 1] * np.sin(lean), -u[:, 0] * np.sin(lean) + u[:, 1] * np.cos(lean)
        hair = 0.5 + 0.5 * noise(np.c_[a / 9, b, b * 0], 0.00042, 7) + 0.25 * noise(np.c_[a / 5, b, b * 0], 0.0009, 8)
        full = (1 - smoothstep(0.45, 1.25, d / half)) * smoothstep(0, 0.10, where + 0.02) * (1 - 0.35 * smoothstep(0.75, 1, where))
        full = full * (0.62 + 0.38 * smoothstep(0.0, 0.22, where))
        c[i] = mix(c[i], rgb(TONE[m.who]['brow']), np.clip(full * (0.62 + 0.62 * hair if man else 0.60 + 0.52 * hair), 0, 1) * (0.95 if man else 0.88))
        rough[i] += full * 0.15
    return c, rough


def paint_eye(m, side, p):
    """Colour and roughness of the eyeball on one side (1 is +x) at rest positions p."""
    e, t = m.eye[side], TONE[m.who]
    big = 0.0062 * m.scale if m.who == 'nam' else 0.0080 * m.scale
    look = np.array([-side * 0.045, 1.0, -0.015])
    look /= np.linalg.norm(look)
    d = (p - e['c']) / np.linalg.norm(p - e['c'], axis=1, keepdims=True)
    off = d - (d @ look)[:, None] * look
    r = np.linalg.norm(off, axis=1) * e['r'] / big
    front = d @ look > 0
    a = np.arctan2(off[:, 2], off[:, 0])
    # Not quite white, pink towards the corners.
    white = mix(np.tile(rgb(0xe4dcd5), (len(p), 1)), rgb(0xcf9186), smoothstep(1.35, 2.5, r) * 0.65)
    ring = 0.5 + 0.5 * noise(np.c_[np.cos(a) * 3, np.sin(a) * 3, r * 0.4], 0.35, 9)
    fine = 0.5 + 0.5 * noise(np.c_[np.cos(a) * 9, np.sin(a) * 9, r * 0.7], 0.35, 10)
    # Dark above, where the lid shades it, glowing below; rays, a dark rim, the pupil.
    up = off[:, 2] / np.maximum(np.linalg.norm(off, axis=1), 1e-9) * np.clip(r, 0, 1)
    iris = mix(np.tile(rgb(t['iris']), (len(p), 1)), rgb(t['iris']) * 0.45, smoothstep(-0.25, 0.85, up) * 0.80)
    iris = mix(iris, rgb(0xa8703f), smoothstep(0.10, -0.80, up) * (0.35 + 0.45 * fine))
    iris = mix(iris, rgb(0xc78d52), np.exp(-((r - 0.58) / 0.12) ** 2) * (0.10 + 0.35 * ring) * smoothstep(0.30, -0.5, up)) * (0.82 + 0.34 * fine)[:, None]
    iris = mix(iris, rgb(0x100a08), smoothstep(0.76, 0.98, r) * 0.92)
    iris = mix(iris, rgb(0x060404), 1 - smoothstep(0.36, 0.45, r))
    c = mix(white, iris, (1 - smoothstep(0.94, 1.07, r)) * front)
    # The upper lid and its lashes throw a shadow.
    return np.clip(c * (1 - 0.55 * smoothstep(0.0006, 0.0052, (p[:, 2] - e['c'][2]) / m.scale))[:, None], 0, 1), np.full(len(p), 0.08)
