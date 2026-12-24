"""Heads and hands at full detail: the CC0 body shaped into two faces of our own, refined, and its skin painted.
Colours are worked out from where a spot lies (lips, brows, lids, cheeks ...), so they can be read at any resolution."""
import numpy as np
from scipy import sparse

from people import AXES, Human
from tools import BODY

# How tall and how slight, and how far other shapes of the free body are pulled.
BUILD = {
    'nam': (0.45, 0.75, {'torso/torso-scale-horiz-decr': 0.45}),
    'nu': (0.12, 0.70, {
        'torso/torso-scale-horiz-decr': 0.55, 'measure/measure-waist-circ-decr': 0.75, 'stomach/stomach-tone-incr': 0.5, 'measure/measure-upperarm-circ-decr': 0.40,
        'measure/measure-upperleg-height-incr': 0.65, 'measure/measure-lowerleg-height-incr': 0.75, 'measure/measure-thigh-circ-decr': 0.35, 'measure/measure-calf-circ-decr': 0.25,
        'measure/measure-knee-circ-decr': 0.30, 'measure/measure-neck-height-incr': 0.3, 'measure/measure-neck-circ-decr': 0.3,
    }),
}

# The same for the heads; `*` stands for both sides. The faces are invented.
FACES = {
    'nam': {
        'head/head-oval': 0.30, 'head/head-scale-horiz-decr': 0.45, 'ears/*-ear-scale-decr': 0.45, 'head/head-fat-decr': 0.30, 'head/head-scale-vert-decr': 0.10, 'chin/chin-jaw-drop-decr': 0.10,
        'chin/chin-width-decr': 0.25, 'chin/chin-prominent-incr': 0.35, 'chin/chin-height-decr': 0.15, 'chin/chin-bones-incr': 0.20,
        'cheek/*-cheek-bones-incr': 0.20, 'cheek/*-cheek-volume-decr': 0.30,
        'nose/nose-width1-decr': 0.35, 'nose/nose-width2-decr': 0.45, 'nose/nose-width3-decr': 0.45, 'nose/nose-scale-horiz-decr': 0.25,
        'nose/nose-greek-incr': 0.30, 'nose/nose-point-up': 0.20, 'nose/nose-trans-forward': 0.15, 'nose/nose-nostrils-width-decr': 0.30, 'nose/nose-scale-vert-decr': 0.15,
        'eyes/*-eye-scale-incr': 0.35, 'eyes/*-eye-height2-incr': 0.25, 'eyes/*-eye-corner2-up': 0.20, 'eyes/*-eye-bag-decr': 0.3, 'eyes/*-eye-push1-in': 0.20,
        'mouth/mouth-scale-horiz-incr': 0.15, 'mouth/mouth-angles-up': 0.35, 'mouth/mouth-upperlip-volume-incr': 0.10, 'mouth/mouth-lowerlip-volume-incr': 0.25, 'mouth/mouth-trans-up': 0.15,
        'forehead/forehead-scale-vert-decr': 0.15, 'expression/units/asian/mouth-corner-puller': 0.16, 'expression/units/asian/mouth-compression': 0.10,
    },
    'nu': {
        'head/head-oval': 0.30, 'head/head-scale-horiz-decr': 0.50, 'ears/*-ear-scale-decr': 1.0, 'ears/*-ear-wing-decr': 1.0, 'head/head-fat-decr': 0.15, 'chin/chin-width-decr': 0.60, 'chin/chin-triangle': 0.35, 'chin/chin-height-decr': 0.10, 'chin/chin-bones-decr': 0.20,
        'chin/chin-prominent-incr': 0.25, 'cheek/*-cheek-volume-incr': 0.42,
        'nose/nose-width1-decr': 0.35, 'nose/nose-width2-decr': 0.50, 'nose/nose-width3-decr': 0.60, 'nose/nose-scale-horiz-decr': 0.35, 'nose/nose-scale-vert-decr': 0.18,
        'nose/nose-point-up': 0.28, 'nose/nose-volume-decr': 0.30, 'nose/nose-nostrils-width-decr': 0.35, 'nose/nose-greek-incr': 0.20,
        'eyes/*-eye-scale-incr': 0.95, 'eyes/*-eye-height2-incr': 0.25, 'eyes/*-eye-corner2-up': 0.50, 'eyes/*-eye-bag-decr': 0.5, 'eyes/*-eye-eyefold-up': 0.20,
        'expression/units/asian/eye-left-closure': 0.12, 'expression/units/asian/eye-right-closure': 0.12,
        'mouth/mouth-scale-horiz-incr': 0.25, 'mouth/mouth-angles-up': 0.28, 'mouth/mouth-upperlip-volume-incr': 0.25, 'mouth/mouth-lowerlip-volume-incr': 0.12, 'mouth/mouth-lowerlip-height-decr': 0.90, 'mouth/mouth-cupidsbow-incr': 0.40, 'mouth/mouth-lowerlip-middle-up': 0.45,
        'mouth/mouth-trans-up': 0.20, 'forehead/forehead-scale-vert-decr': 0.10, 'neck/neck-scale-horiz-decr': 0.35,
        'expression/units/asian/mouth-corner-puller': 0.20, 'expression/units/asian/mouth-compression': 0.10,
    },
}


def moves(path):
    """What a shape file does: vertex numbers and how far they go, in our axes."""
    rows = [line.split() for line in open(BODY / f'targets/{path}.target') if line[0] not in '#\n ']
    return np.array([int(r[0]) for r in rows]), np.array([[float(q) for q in r[1:4]] for r in rows]) @ AXES.T


# How far her head is from a real one to a drawn one: how much larger the eyes are, nose and mouth smaller, the jaw narrower, how many
# metres nose, mouth and chin move up, how much larger the head is.
DRAWN = dict(eyes=0.34, nose=-0.20, mouth=-0.24, jaw=0.015, up=0.0060, head=0.05)


def drawn(h):
    """Bends the head of a grown woman a little towards a drawing of one: large eyes, small nose and mouth. Eyeballs stay round."""
    v = h.v.copy()
    middle = lambda g: (h.v[np.unique(h.groups[g])].max(0) + h.v[np.unique(h.groups[g])].min(0)) / 2
    teeth = h.v[np.unique(h.groups['helper-upper-teeth'])].mean(0)
    eyes = [middle(f'helper-{s}-eye') for s in 'lr']
    head = v[:, 2] > h.head('neck01')[2]
    front = h.v[np.unique(h.groups['body'])]
    nose = front[(np.abs(front[:, 0]) < 0.004) & (front[:, 2] < eyes[0][2] - 0.02) & (front[:, 2] > teeth[2] + 0.012)]
    tip = nose[np.argmax(nose[:, 1])]

    def swell(c, k, near, far, shift=(0, 0, 0)):
        w = smoothstep(far, near, np.linalg.norm(v - c, axis=1)) * head
        return ((v - c) * k + shift) * w[:, None]
    # The jaw from below the cheekbones down to the chin, not the neck.
    chin = teeth[2] - 0.045
    v[:, 2] += 0.0045 * smoothstep(teeth[2] - 0.016, chin + 0.006, v[:, 2]) * smoothstep(chin - 0.060, chin - 0.012, v[:, 2]) * smoothstep(-0.020, 0.045, v[:, 1]) * head
    low = (0.35 * smoothstep(eyes[0][2] - 0.006, teeth[2] + 0.030, v[:, 2]) + 0.65 * smoothstep(teeth[2] + 0.030, chin + 0.010, v[:, 2])) * smoothstep(chin - 0.040, chin - 0.012, v[:, 2]) * smoothstep(-0.010, 0.050, v[:, 1]) * head
    v += swell(tip + (0, -0.010, 0.004), DRAWN['nose'], 0.012, 0.034) - np.c_[v[:, 0] * DRAWN['jaw'] * low, np.zeros((len(v), 2))]
    v += swell(teeth + (0, 0.004, 0.002), DRAWN['mouth'], 0.026, 0.046)
    v[:, 2] += DRAWN['up'] * smoothstep(eyes[0][2] - 0.014, eyes[0][2] - 0.046, v[:, 2]) * smoothstep(chin - 0.070, chin - 0.012, v[:, 2]) * smoothstep(-0.020, 0.045, v[:, 1]) * head
    v += sum(swell(c, DRAWN['eyes'], 0.0165, 0.046, (0, -0.0022, 0)) for c in eyes)
    foot = np.array((0, 0.020, h.head('neck01')[2]))
    v += (v - foot) * (DRAWN['head'] * smoothstep(foot[2], foot[2] + 0.10, v[:, 2]))[:, None]
    return v


def body(who):
    """One of the two, unclothed and in the rest pose."""
    h = Human(who == 'nam', *BUILD[who])
    for name, k in FACES[who].items():
        for side in ('lr' if '*' in name else ' '):
            i, d = moves(name.replace('*', side))
            h.v[i] += d * k
    if who == 'nu':
        h.v = drawn(h)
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
    'nam': dict(skin=0xd3a689, red=0xc4705a, lip=0xb9706a, brow=0x261a15, shade=0x9c7a6b, iris=0x3a2116),
    'nu': dict(skin=0xf2ccb8, red=0xe88a78, lip=0xcf4257, brow=0x46322a, iris=0x4a2a1a),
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
        man = who == 'nam'
        # How much larger than a real one her eye is, the tip of the nose, and how far from the middle the corner of the mouth is.
        s.scale = 1 if man else s.eye[1]['r'] / 0.01276
        s.closed = FACES[who].get('expression/units/asian/eye-left-closure', 0)
        front = h.v[np.unique(h.groups['body'])]
        front = front[(np.abs(front[:, 0]) < 0.004) & (np.abs(front[:, 2] - e[2] + 0.045) < 0.022)]
        s.tip = front[np.argmax(front[:, 1])]
        s.mouth_wide = 1.317 * np.abs(h.v[s.area[:, 0] > 0.2][:, 0]).max()
        # Brows: x and height over the pupils, millimetres; half width at each point.
        s.brow = np.array([(12, 15.0, 3.2), (19, 17.0, 4.0), (28, 19.0, 4.0), (37, 20.0, 3.3), (45, 18.0, 2.4), (53, 13.5, 0.9)] if man else
                          [(13, 13.6, 2.0), (21, 14.7, 2.4), (31, 16.0, 2.4), (40, 16.6, 2.1), (49, 14.9, 1.4), (57, 11.6, 0.4)]) / 1000
        s.brow[:, 1:] *= s.scale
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
        if who == 'nu' and ok.sum() < 6:
            raise ValueError(f'lips not found: {np.round(np.array(spots) * 1000, 1).tolist()}')

    def lips(s, x):
        return np.polyval(s._lips, np.abs(x))

    def meet(s, x):
        return np.polyval(s._meet, np.abs(x))

    def crease(s, x):
        return [np.polyval(q, np.abs(x)) for q in s._crease]


def paint_skin(m, p, area):
    """Colour (sRGB, 0 to 1) and roughness of skin at rest positions p with the areas of Marks."""
    t = TONE[m.who]
    man = m.who == 'nam'
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2] - m.level
    c = np.tile(rgb(t['skin']), (len(p), 1))
    # Blood under the skin: cheeks, nose, ears, chin; paler and yellower on the forehead.
    red = 0.34 * area[:, 2] ** 1.5 + 0.30 * area[:, 3] + 0.55 * np.clip(area[:, 4], 0, 1)
    red += 0.18 * np.exp(-((x / 0.022) ** 2 + ((z + 0.112) / 0.016) ** 2)) * (y > 0.1)
    red = red * (0.75 if man else 0.45)
    c = mix(c, c * 0.35 + rgb(t['red']) * 0.65, red)
    c = mix(c, c * (1.02, 1.0, 0.93), smoothstep(0.02, 0.05, z) * (0.7 if man else 0.3))
    if man:
        # Tired corner of the eye, a hint of beard.
        under = np.exp(-(((x - 0.030) / 0.017) ** 2 + ((z + 0.017) / 0.0075) ** 2)) * (y > 0.11)
        c = mix(c, rgb(t['shade']), under * 0.20)
        beard = smoothstep(-0.045, -0.062, z) * smoothstep(0.075, 0.105, y) * smoothstep(-0.150, -0.130, z)
        c = mix(c, c * (0.86, 0.89, 0.93), beard * (0.42 + 0.10 * noise(p, 0.0012, 5)))
    # No two spots are quite the same; hers is evened out.
    much = 1 if man else 0.35
    c = c * (1 + much * (0.022 * noise(p, 0.014, 1) + 0.020 * noise(p, 0.0045, 2) + 0.018 * noise(p, 0.0016, 3)))[:, None]
    c = c * (1 + much * 0.020 * noise(p, 0.007, 4)[:, None] * (0.3, -0.5, -0.8))
    rough = np.full(len(p), 0.52 if man else 0.50)
    rough -= 0.10 * np.exp(-(x / 0.013) ** 2) * (y > 0.12) * (z > -0.06)              # forehead, bridge of the nose
    return make_up(m, p, area, c, rough) if not man else shave(m, p, area, c, rough)


def shave(m, p, area, c, rough):
    """His lips, lids and brows."""
    t = TONE[m.who]
    x, y = np.abs(p[:, 0]), p[:, 1]
    for k, edge in ((0, 0.52), (1, 0.50)):
        a = area[:, k]
        lim = edge - (edge - 0.14) * smoothstep(0.010, 0.024 if k == 0 else 0.020, x)
        lip = smoothstep(lim - 0.10, lim + 0.10, a)
        tone = rgb(t['lip']) * (0.90 if k == 0 else 1.0)
        tone = np.tile(tone, (len(p), 1)) * (1 + 0.05 * noise(p * (1, 1, 0.25), 0.0011, 6))[:, None]
        c = mix(c, tone, lip * 0.50)
        rough = rough + (0.38 - rough) * lip * 0.4
    # Between the lips.
    deep, off = m.lips(p[:, 0]) - y, np.abs(p[:, 2] - m.meet(p[:, 0]))
    near = (1 - smoothstep(0.026, 0.030, x)) * (y > 0.10)
    c = mix(c, rgb(t['lip']) * 0.74, smoothstep(0.0004, 0.0022, deep) * (1 - smoothstep(0.0038, 0.0065, off)) * near * 0.75)
    c = mix(c, rgb(0x4a201f), smoothstep(0.0020, 0.0050, deep) * np.clip(2.2 - off / 0.0028, 0, 1) * near)
    for k, e in m.eye.items():
        # Lids: shade towards the lashes; a dark line where they grow, longer at the outer corner.
        i = np.flatnonzero(np.linalg.norm(p - e['c'], axis=1) < 0.034)
        if len(i):
            for line, wide, dark in ((e['upper'], 0.0016, 0.75), (e['lower'], 0.0011, 0.32)):
                _, off, d = along(line, p[i])
                c[i] = mix(c[i], rgb(0x1c1210), np.exp(-(d / wide) ** 2) * dark)
            d = np.linalg.norm(p[i] - e['c'], axis=1) - e['r']
            above = smoothstep(-0.002, 0.006, p[i, 2] - e['c'][2]) * np.exp(-((d - 0.002) / 0.0055) ** 2)
            c[i] = mix(c[i], c[i] * (0.80, 0.68, 0.64), above * 0.35)
            tear = e['c'] + np.array([-k * 0.0132, 0.012, -0.0015])
            c[i] = mix(c[i], rgb(0xc77a70), np.exp(-(np.linalg.norm(p[i] - tear, axis=1) / 0.0026) ** 2) * 0.7)
        c, rough = paint_brow(m, p, k, c, rough, 0.92)
    return np.clip(c, 0, 1), np.clip(rough, 0.2, 0.9)


def paint_brow(m, p, k, c, rough, dark):
    """Short hairs, up at the inner end and outwards from there."""
    q, z = p * (k, 1, 1), p[:, 2] - m.level
    i = np.flatnonzero((q[:, 0] > 0.004) & (q[:, 1] > 0.09) & (np.abs(z - 0.018 * m.scale) < 0.022 * m.scale))
    if len(i):
        u = np.c_[q[i, 0], z[i]]
        where, off, d = along(m.brow[:, :2], u)
        half = np.interp(where, np.linspace(0, 1, len(m.brow)), m.brow[:, 2])
        lean = np.radians(np.interp(where, [0, 0.25, 0.6, 1], [70, 42, 16, -18]))
        a, b = u[:, 0] * np.cos(lean) + u[:, 1] * np.sin(lean), -u[:, 0] * np.sin(lean) + u[:, 1] * np.cos(lean)
        hair = 0.5 + 0.5 * noise(np.c_[a / 9, b, b * 0], 0.00042, 7) + 0.25 * noise(np.c_[a / 5, b, b * 0], 0.0009, 8)
        man = m.who == 'nam'
        full = (1 - smoothstep(0.45, 1.25, d / half)) * smoothstep(0, 0.10, where + 0.02) * (1 - 0.35 * smoothstep(0.75, 1, where))
        if not man:
            full = full * (0.35 + 0.65 * smoothstep(0.0, 0.30, where))
        c[i] = mix(c[i], rgb(TONE[m.who]['brow']), np.clip(full * (0.50 + 0.75 * hair if man else 0.70 + 0.45 * hair), 0, 1) * dark)
        rough[i] += full * 0.15
    return c, rough


def make_up(m, p, area, c, rough):
    """Hers: smooth skin with blush, large eyes with shadow, liner and lashes, glossy lips. Sizes grow with her eyes (m.scale) and mouth (m.mouth_wide)."""
    t = TONE[m.who]
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2] - m.level
    face = smoothstep(0.050, 0.080, y)
    # Blush high on the cheeks and a breath of it over the nose; light on the bridge, the tip, the chin and above the lips.
    blush = 0.30 * np.exp(-(((x - 0.043) / 0.019) ** 2 + ((z + 0.034 - 0.25 * (x - 0.043)) / 0.013) ** 2)) + 0.12 * np.exp(-((x / 0.024) ** 2 + ((z + 0.030) / 0.010) ** 2))
    c = mix(c, rgb(0xfb9a9c), blush * face)
    lit = 0.22 * np.exp(-(x / 0.0045) ** 2) * smoothstep(0.004, -0.008, z) * smoothstep(-0.046, -0.034, z) + 0.55 * np.exp(-((x / 0.0042) ** 2 + ((p[:, 2] - m.tip[2] - 0.003) / 0.0040) ** 2)) * (y > m.tip[1] - 0.008)
    lit += 0.30 * np.exp(-(((x - 0.050) / 0.015) ** 2 + ((z + 0.019) / 0.006) ** 2)) + 0.25 * np.exp(-((x / 0.010) ** 2 + ((z + 0.105) / 0.007) ** 2))
    c = mix(c, rgb(0xfff0e2), lit * face * 0.55)
    # Nostrils: two soft spots.
    c = mix(c, rgb(0x94503f), 0.80 * np.exp(-(((x - 0.0043) / 0.0021) ** 2 + ((p[:, 2] - m.tip[2] + 0.0072) / 0.0013) ** 2) ** 1.5) * (y > m.tip[1] - 0.020))

    # Lips: a clean edge, deeper towards the middle, wet.
    wide = m.mouth_wide / 0.0245
    u = x / wide
    back, high = m.crease(p[:, 0])
    under, off = high - p[:, 2], np.abs(p[:, 2] - high)
    near = (1 - smoothstep(0.0180, 0.0215, u)) * (y > back - 0.03)
    lips = np.zeros(len(p))
    for k, edge in ((0, 0.52), (1, 0.50)):
        lim = edge - (edge - 0.14) * smoothstep(0.010, 0.024 if k == 0 else 0.020, u)
        lips = np.maximum(lips, smoothstep(lim - 0.07, lim + 0.07, area[:, k]))
    tall = np.interp(u, [0, 0.012, 0.022], [1, 0.8, 0.25]) * np.where(under > 0, 1.5, 1)
    lips = np.maximum(lips, (1 - smoothstep(0.0030 * tall, 0.0052 * tall, off)) * near)
    tone = rgb(t['lip']) * np.where(under > 0, 0.95, 1.06)[:, None]
    tone = mix(tone, rgb(0x8f1f35), np.exp(-(off / 0.0032) ** 2) * 0.55)
    tone = mix(tone, rgb(0xee8f92), smoothstep(0.0045, 0.0085, under) * 0.40)
    c = mix(c, tone * (1 + 0.04 * noise(p * (1, 1, 0.2), 0.0010, 6))[:, None], lips * 0.92)
    rough = rough + (0.24 - rough) * lips
    wet = np.exp(-(((u - 0.0052) / 0.0040) ** 2 + ((under - 0.0058) / 0.0011) ** 2)) + 0.55 * np.exp(-(((u - 0.0050) / 0.0022) ** 2 + ((under + 0.0062) / 0.0010) ** 2))
    c = mix(c, rgb(0xffe4e2), wet * lips * 0.62)
    # Closed: a fine line where they touch, a little shade below.
    c = mix(c, rgb(0x4a1420), near * (1 - 0.9 * smoothstep(0.010, 0.0185, u)) * np.exp(-(off / 0.0006) ** 2) * 0.66)
    c = mix(c, c * (0.88, 0.76, 0.72), np.exp(-((u / 0.012) ** 2 + ((under - 0.0165) / 0.0035) ** 2)) * face * 0.5)

    for k, e in m.eye.items():
        i = np.flatnonzero(np.linalg.norm(p - e['c'], axis=1) < 0.036 * m.scale)
        if len(i):
            # In millimetres of an eye of ordinary size, x outwards.
            local = lambda q: (q - e['c']) * (k, 1, 1) * 1000 / m.scale
            a = local(p[i])
            upper, lower = (drawn_line((lambda q: q[np.argsort(q[:, 0])])(local(e[w]))) for w in ('upper', 'lower'))
            # On to the inner corner, where no lashes grow.
            upper = np.r_[drawn_line(np.array([(-13.2, 13.0, -2.5), (-11.6, 12.4, 0.4), upper[0]]), 12)[:-1], upper]
            corner = upper[-1]
            (at, _, up), (_, _, down) = along(upper, a), along(lower, a)
            # What is above the eye, past its corner above the line that is drawn out from there.
            rise = lambda q: 0.3 + 5.6 * np.clip((q - corner[0] + 5) / 14.5, 0, 1) ** 1.4
            split = np.interp(a[:, 0], [-14, *upper[::6, 0]], [-2.7, *((upper[::6, 2] + np.interp(upper[::6, 0], [-13.2, *lower[:, 0]], [-2.7, *lower[:, 2]])) / 2)])
            split = np.where(a[:, 0] > corner[0], corner[2] + rise(a[:, 0]) - 0.8, split)
            top = smoothstep(-0.7, 0.7, a[:, 2] - split)
            out, span = smoothstep(-12, 14, a[:, 0]), (1 - smoothstep(14, 22, a[:, 0] - 1)) * smoothstep(-17, -7, a[:, 0])
            # Shadow: rose, brown towards the lashes, dark outside, a gleam on the middle of the lid; the fold above as a line.
            c[i] = mix(c[i], rgb(0xb0685f), (1 - smoothstep(3.0, 11, up)) * span * (0.42 + 0.28 * out) * top)
            c[i] = mix(c[i], rgb(0x5a2b2a), (1 - smoothstep(0.8, 5.0, up)) * span * (0.18 + 0.46 * out ** 2) * top)
            c[i] = mix(c[i], rgb(0xffdcc6), np.exp(-(((a[:, 0] + 1) / 4.0) ** 2 + ((up - 2.2) / 0.9) ** 2)) * 0.50 * top)
            c[i] = mix(c[i], rgb(0x6b3a30), np.exp(-((up - 3.9) / 0.42) ** 2) * smoothstep(-12, -6, a[:, 0]) * (1 - smoothstep(8, 13, a[:, 0])) * 0.72 * top)
            # Below: a soft bright roll and its shadow, lashes drawn one by one.
            c[i] = mix(c[i], rgb(0xffeadf), np.exp(-((down - 2.8) / 1.3) ** 2) * (1 - smoothstep(9, 14, np.abs(a[:, 0]))) * 0.36 * (1 - top))
            c[i] = mix(c[i], c[i] * (0.90, 0.78, 0.74), np.exp(-((down - 5.6) / 1.1) ** 2) * (1 - smoothstep(6, 12, np.abs(a[:, 0]))) * 0.40 * (1 - top))
            c[i] = mix(c[i], rgb(0xa8655a), np.exp(-((down - 0.4) / 1.0) ** 2) * (0.15 + 0.45 * out) * (1 - top))
            stroke = np.cos(2 * np.pi * (a[:, 0] - 0.35 * down) / 1.45)
            c[i] = mix(c[i], rgb(0x1c1210), smoothstep(0.45, 0.95, stroke) * (1 - smoothstep(1.2, 2.6, down)) * smoothstep(-5, 3, a[:, 0]) * (a[:, 0] < corner[0]) * 0.75 * (1 - top))
            c[i] = mix(c[i], rgb(0x170e0d), np.exp(-(up / np.interp(at, [0, 0.12, 0.4, 1], [0.5, 1.0, 2.1, 2.3])) ** 2) * np.interp(at, [0, 0.15], [0.5, 0.97]))
            c[i] = mix(c[i], rgb(0x2a1714), np.exp(-(down / 0.70) ** 2) * (0.20 + 0.45 * out))
            # The liner drawn out and up past the corner.
            t_ = np.clip((a[:, 0] - corner[0] + 5) / 14.5, 0, 1)
            wing = np.abs(a[:, 2] - corner[2] - rise(a[:, 0]))
            c[i] = mix(c[i], rgb(0x170e0d), (1 - smoothstep(0.65, 1.0, wing / (1.45 * (1 - 0.92 * t_)))) * (a[:, 0] > corner[0] - 5) * (a[:, 0] < corner[0] + 9.0) * 0.95)
            tear = e['c'] + np.array([-k * 0.0134, 0.0128, -0.0027]) * m.scale
            c[i] = mix(c[i], rgb(0xf2b3a6), np.exp(-(np.linalg.norm(p[i] - tear, axis=1) / 0.0030) ** 2) * 0.7)
        c, rough = paint_brow(m, p, k, c, rough, 0.96)
    return np.clip(c, 0, 1), np.clip(rough, 0.2, 0.9)


def paint_eye(m, side, p):
    """Colour and roughness of the eyeball on one side (1 is +x) at rest positions p."""
    e = m.eye[side]
    t = TONE[m.who]
    man = m.who == 'nam'
    big = 0.0066 if man else e['r'] * 0.575
    look = np.array([-side * 0.045, 1.0, -0.015])
    look /= np.linalg.norm(look)
    d = (p - e['c']) / np.linalg.norm(p - e['c'], axis=1, keepdims=True)
    off = d - (d @ look)[:, None] * look
    r = np.linalg.norm(off, axis=1) * e['r'] / big
    front = d @ look > 0
    a = np.arctan2(off[:, 2], off[:, 0])
    white = np.tile(rgb(0xece6e0), (len(p), 1))
    white = mix(white, rgb(0xd9a59a), smoothstep(1.5, 2.6, r) * 0.55)
    ring = 0.5 + 0.5 * noise(np.c_[np.cos(a) * 3, np.sin(a) * 3, r * 0.4], 0.35, 9)
    iris = mix(np.tile(rgb(t['iris']) * 0.75, (len(p), 1)), rgb(0x8a5a34), np.clip(1 - np.abs(r - 0.55) / 0.35, 0, 1) * (0.25 + 0.45 * ring))
    if not man:
        # As if drawn: dark above, glowing below, rays, a wide pupil and a rim.
        up = off[:, 2] / np.maximum(np.linalg.norm(off, axis=1), 1e-9) * np.clip(r, 0, 1)
        fine = 0.5 + 0.5 * noise(np.c_[np.cos(a) * 9, np.sin(a) * 9, r * 0.7], 0.35, 10)
        iris = mix(np.tile(rgb(t['iris']), (len(p), 1)), rgb(0x2a150d), smoothstep(-0.25, 0.85, up) * 0.85)
        iris = mix(iris, rgb(0xb87440), smoothstep(0.05, -0.80, up) * (0.45 + 0.45 * fine))
        iris = mix(iris, rgb(0xe2ab6c), np.exp(-((r - 0.60) / 0.10) ** 2) * (0.10 + 0.35 * ring) * smoothstep(0.20, -0.5, up))
        white = mix(white, rgb(0xeba79c), smoothstep(1.12, 1.45, r) * smoothstep(0.55, 0.95, -side * off[:, 0] / np.maximum(np.linalg.norm(off, axis=1), 1e-9)) * 0.8)
        iris = iris * (0.86 + 0.28 * fine)[:, None]
    iris = mix(iris, rgb(0x120b08), smoothstep(0.72, 0.98, r) if man else smoothstep(0.80, 0.97, r) * 0.92)
    iris = mix(iris, rgb(0x060404), 1 - (smoothstep(0.32, 0.42, r) if man else smoothstep(0.38, 0.47, r)))
    c = mix(white, iris, (1 - smoothstep(0.92, 1.08, r) if man else 1 - smoothstep(0.95, 1.05, r)) * front)
    # The upper lid and its lashes throw a shadow.
    deep = p[:, 2] - e['c'][2]
    c = c * (1 - 0.45 * smoothstep(0.0015, 0.0075, deep) if man else 1 - 0.50 * smoothstep(0.0010, 0.0052, deep / m.scale))[:, None]
    return np.clip(c, 0, 1), np.full(len(p), 0.08)
