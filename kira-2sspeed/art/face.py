"""Heads and hands at full detail: the CC0 body shaped into two faces of our own, refined, and its skin painted.
Colours are worked out from where a spot lies (lips, brows, lids, cheeks ...), so they can be read at any resolution."""
import numpy as np
from scipy import sparse

from people import AXES
from tools import BODY

# How far each shape of the free body is pulled; `*` stands for both sides. The faces are invented.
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
        'head/head-oval': 0.50, 'head/head-scale-horiz-decr': 0.50, 'ears/*-ear-scale-decr': 0.60, 'head/head-fat-decr': 0.10, 'chin/chin-width-decr': 0.45, 'chin/chin-triangle': 0.25, 'chin/chin-height-decr': 0.25, 'chin/chin-bones-decr': 0.35,
        'chin/chin-prominent-incr': 0.20, 'cheek/*-cheek-volume-incr': 0.15, 'cheek/*-cheek-bones-incr': 0.10,
        'nose/nose-width1-decr': 0.35, 'nose/nose-width2-decr': 0.50, 'nose/nose-width3-decr': 0.60, 'nose/nose-scale-horiz-decr': 0.35, 'nose/nose-scale-vert-decr': 0.25,
        'nose/nose-point-up': 0.35, 'nose/nose-volume-decr': 0.30, 'nose/nose-nostrils-width-decr': 0.35, 'nose/nose-greek-incr': 0.15,
        'eyes/*-eye-scale-incr': 0.95, 'eyes/*-eye-height2-incr': 0.60, 'eyes/*-eye-corner2-up': 0.30, 'eyes/*-eye-bag-decr': 0.5, 'eyes/*-eye-eyefold-up': 0.20,
        'mouth/mouth-scale-horiz-decr': 0.10, 'mouth/mouth-angles-up': 0.55, 'mouth/mouth-upperlip-volume-incr': 0.15, 'mouth/mouth-lowerlip-volume-incr': 0.20, 'mouth/mouth-cupidsbow-incr': 0.25,
        'mouth/mouth-trans-up': 0.20, 'forehead/forehead-scale-vert-decr': 0.10, 'neck/neck-scale-horiz-decr': 0.35,
        'expression/units/asian/mouth-corner-puller': 0.30, 'expression/units/asian/mouth-compression': 0.10,
    },
}


def moves(path):
    """What a shape file does: vertex numbers and how far they go, in our axes."""
    rows = [line.split() for line in open(BODY / f'targets/{path}.target') if line[0] not in '#\n ']
    return np.array([int(r[0]) for r in rows]), np.array([[float(q) for q in r[1:4]] for r in rows]) @ AXES.T


def shape_face(h, who):
    """Bends the head of a Human into one of FACES."""
    for name, k in FACES[who].items():
        for side in ('lr' if '*' in name else ' '):
            i, d = moves(name.replace('*', side))
            h.v[i] += d * k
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
    'nu': dict(skin=0xe8bfa2, red=0xe08470, lip=0xd0626a, brow=0x4d362c, shade=0xb98d80, iris=0x4a2a1a),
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
        # Brows: x and height over the pupils, millimetres; half width at each point.
        s.brow = np.array([(12, 15.0, 3.2), (19, 17.0, 4.0), (28, 19.0, 4.0), (37, 20.0, 3.3), (45, 18.0, 2.4), (53, 13.5, 0.9)] if man else
                          [(14, 16.5, 2.4), (21, 18.0, 3.0), (30, 19.8, 2.9), (38, 20.5, 2.4), (46, 18.5, 1.6), (53, 14.5, 0.6)]) / 1000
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

    def lips(s, x):
        return np.polyval(s._lips, np.abs(x))

    def meet(s, x):
        return np.polyval(s._meet, np.abs(x))


def paint_skin(m, p, area):
    """Colour (sRGB, 0 to 1) and roughness of skin at rest positions p with the areas of Marks."""
    t = TONE[m.who]
    man = m.who == 'nam'
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2] - m.level
    c = np.tile(rgb(t['skin']), (len(p), 1))
    # Blood under the skin: cheeks, nose, ears, chin; paler and yellower on the forehead.
    red = 0.34 * area[:, 2] ** 1.5 + 0.30 * area[:, 3] + 0.55 * np.clip(area[:, 4], 0, 1)
    red += 0.18 * np.exp(-((x / 0.022) ** 2 + ((z + 0.112) / 0.016) ** 2)) * (y > 0.1)
    red = red * (0.75 if man else 0.9)
    c = mix(c, c * 0.35 + rgb(t['red']) * 0.65, red)
    c = mix(c, c * (1.02, 1.0, 0.93), smoothstep(0.02, 0.05, z) * 0.7)
    # Tired corner of the eye, a hint of beard.
    under = np.exp(-(((x - 0.030) / 0.017) ** 2 + ((z + 0.017) / 0.0075) ** 2)) * (y > 0.11)
    c = mix(c, rgb(t['shade']), under * (0.20 if man else 0.10))
    if man:
        beard = smoothstep(-0.045, -0.062, z) * smoothstep(0.075, 0.105, y) * smoothstep(-0.150, -0.130, z)
        c = mix(c, c * (0.86, 0.89, 0.93), beard * (0.42 + 0.10 * noise(p, 0.0012, 5)))
    # No two spots are quite the same.
    c = c * (1 + 0.022 * noise(p, 0.014, 1) + 0.020 * noise(p, 0.0045, 2) + 0.018 * noise(p, 0.0016, 3))[:, None]
    c = c * (1 + 0.020 * noise(p, 0.007, 4)[:, None] * (0.3, -0.5, -0.8))
    rough = np.full(len(p), 0.52 if man else 0.50)
    rough -= 0.10 * np.exp(-(x / 0.013) ** 2) * (y > 0.12) * (z > -0.06)              # forehead, bridge of the nose

    # Lips.
    for k, edge in ((0, 0.52), (1, 0.50)):
        a = area[:, k]
        lim = edge - (edge - 0.14) * smoothstep(0.010, 0.024 if k == 0 else 0.020, x)
        lip = smoothstep(lim - 0.10, lim + 0.10, a)
        tone = rgb(t['lip']) * (0.90 if k == 0 else 1.0)
        tone = np.tile(tone, (len(p), 1)) * (1 + 0.05 * noise(p * (1, 1, 0.25), 0.0011, 6))[:, None]
        c = mix(c, tone, lip * (0.50 if man else 0.78))
        rough = rough + (0.38 - rough) * lip * (0.4 if man else 0.8)

    # Between the lips.
    deep, off = m.lips(p[:, 0]) - y, np.abs(p[:, 2] - m.meet(p[:, 0]))
    near = (1 - smoothstep(0.026, 0.030, x)) * (y > 0.10)
    c = mix(c, rgb(t['lip']) * 0.74, smoothstep(0.0004, 0.0022, deep) * (1 - smoothstep(0.0038, 0.0065, off)) * near * (0.75 if man else 0.92))
    c = mix(c, rgb(0x4a201f), smoothstep(0.0020, 0.0050, deep) * np.clip(2.2 - off / 0.0028, 0, 1) * near)

    for k, e in m.eye.items():
        q = p * (k, 1, 1)
        # Lids: shade towards the lashes; a dark line where they grow, longer at the outer corner.
        near = np.linalg.norm(p - e['c'], axis=1) < 0.034
        i = np.flatnonzero(near)
        if len(i):
            for line, wide, dark in ((e['upper'], 0.0016 if man else 0.0022, 0.75 if man else 0.95), (e['lower'], 0.0011, 0.32 if man else 0.42)):
                _, off, d = along(line, p[i])
                c[i] = mix(c[i], rgb(0x1c1210), np.exp(-(d / wide) ** 2) * dark)
            d = np.linalg.norm(p[i] - e['c'], axis=1) - e['r']
            above = smoothstep(-0.002, 0.006, p[i, 2] - e['c'][2]) * np.exp(-((d - 0.002) / 0.0055) ** 2)
            c[i] = mix(c[i], c[i] * (0.80, 0.68, 0.64), above * (0.35 if man else 0.55))
            tear = e['c'] + np.array([-k * 0.0132, 0.012, -0.0015])
            c[i] = mix(c[i], rgb(0xc77a70), np.exp(-(np.linalg.norm(p[i] - tear, axis=1) / 0.0026) ** 2) * 0.7)
        # Brows: short hairs, up at the inner end and outwards from there.
        i = np.flatnonzero((q[:, 0] > 0.004) & (q[:, 1] > 0.09) & (np.abs(z - 0.018) < 0.022))
        if len(i):
            u = np.c_[q[i, 0], z[i]]
            where, off, d = along(m.brow[:, :2], u)
            half = np.interp(where, np.linspace(0, 1, len(m.brow)), m.brow[:, 2])
            lean = np.radians(np.interp(where, [0, 0.25, 0.6, 1], [70, 42, 16, -18]))
            a, b = u[:, 0] * np.cos(lean) + u[:, 1] * np.sin(lean), -u[:, 0] * np.sin(lean) + u[:, 1] * np.cos(lean)
            hair = 0.5 + 0.5 * noise(np.c_[a / 9, b, b * 0], 0.00042, 7) + 0.25 * noise(np.c_[a / 5, b, b * 0], 0.0009, 8)
            full = (1 - smoothstep(0.45, 1.25, d / half)) * smoothstep(0, 0.10, where + 0.02) * (1 - 0.35 * smoothstep(0.75, 1, where))
            c[i] = mix(c[i], rgb(t['brow']), np.clip(full * (0.50 + 0.75 * hair), 0, 1) * (0.92 if man else 0.80))
            rough[i] += full * 0.15
    return np.clip(c, 0, 1), np.clip(rough, 0.2, 0.9)


def paint_eye(m, side, p):
    """Colour and roughness of the eyeball on one side (1 is +x) at rest positions p."""
    e = m.eye[side]
    t = TONE[m.who]
    big = 0.0066 if m.who == 'nam' else 0.0071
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
    iris = mix(iris, rgb(0x120b08), smoothstep(0.72, 0.98, r))
    iris = mix(iris, rgb(0x060404), 1 - smoothstep(0.32, 0.42, r))
    c = mix(white, iris, (1 - smoothstep(0.92, 1.08, r)) * front)
    # The upper lid and its lashes throw a shadow.
    c = c * (1 - 0.45 * smoothstep(0.0015, 0.0075, p[:, 2] - e['c'][2]))[:, None]
    return np.clip(c, 0, 1), np.full(len(p), 0.08)
