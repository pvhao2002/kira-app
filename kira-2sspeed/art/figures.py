"""The two people of the waiting room. Bodies, hair and clothes are made in full detail (face.py, hair.py, outfit.py); then bake.py takes
pictures of them for light models of about ten thousand triangles each. dancers.py gives them a skeleton and writes the files."""
import pickle

import cv2
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

import hair
import outfit
from bake import Light, Surface, charts, picture, place
from face import Marks, finer, mix, noise, paint_eye, paint_skin, rgb, shape_face, smoothstep
from people import Human, pose, shoe, skin, take, tris, unit
from shape import Piece, merge
from tools import BODY, CACHE

SIZE = 1024
# What the shader does with a corner; src/view/person.ts has the same list.
KINDS = ['skin', 'cloth', 'jacket', 'hair', 'eye', 'leather', 'metal', 'trousers']
KIND = {k: i for i, k in enumerate(KINDS)}


# --- how things are painted ------------------------------------------------------------------------------------------------
# Each takes places on the pattern, in metres, and gives colours and small heights.

def line(d, wide):
    """1 on a line, 0 a little beside it."""
    return np.exp(-(d / wide) ** 2)


def segment(p, a, b):
    a, b = np.array(a, float), np.array(b, float)
    t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * (b - a), axis=1), t


def seams(c, high, d, deep=0.0011, dark=0.34, stitch=None):
    """A seam at distance d, the cloth drawn in beside it, and stitches along it."""
    c = c * (1 - dark * line(d, 0.0019))[:, None] * (1 - 0.10 * line(d, 0.009))[:, None]
    high = high - deep * line(d, 0.0022) + deep * 0.4 * line(d - 0.005, 0.003)
    if stitch is not None:
        c = mix(c, rgb(stitch), 0.75 * line(d - 0.0050, 0.0011))
    return c, high


def paint_jacket(b):
    male = b.male

    def paint(r):
        x, y, z = np.abs(r[:, 0]), r[:, 1], r[:, 2]
        t = b.sleeve(r)
        arm = outfit.is_arm(b, r)
        c = np.full((len(r), 3), 0.80) * (1 + 0.035 * noise(r, 0.05, 1) + 0.025 * noise(r, 0.012, 2))[:, None]
        high = 0.00035 * noise(r, 0.011, 3)
        front = y > b.mid
        # Armhole, side, shoulder, down the back of the sleeve.
        c, high = seams(c, high, np.where(z > b.arm[2] - 0.13, np.abs(x - (0.19 if male else 0.165)), 1), 0.0016, 0.40)
        c, high = seams(c, high, np.where(arm, 1, np.abs(y - b.mid + 0.004)))
        c, high = seams(c, high, np.where(arm & (y < b.mid), np.abs(z - (b.arm[2] + (b.wrist - b.arm)[2] * np.clip(t, 0, 1))), 1), 0.0009, 0.25)
        # A yoke across the back.
        c, high = seams(c, high, np.where(arm | front, 1, np.abs(z - b.neck + 0.130 - 0.25 * x)), 0.0010, 0.28)
        # The zip along the open front, and its flap.
        gap = outfit.opening(b, z)
        e = np.where(front & ~arm, x - gap, 1)
        c = mix(c, np.tile((0.15, 0.15, 0.16), (len(r), 1)), 1 - smoothstep(0.0085, 0.0100, e))
        c = mix(c, np.tile((0.62, 0.62, 0.63), (len(r), 1)), (1 - smoothstep(0.0030, 0.0042, e)) * (0.55 + 0.45 * np.sign(np.sin(z * 2 * np.pi / 0.0052))))
        c, high = seams(c, high, np.abs(e - 0.024), 0.0008, 0.22)
        # Slanted pockets with a welt.
        p = np.c_[x, z]
        low = b.waist - (0.065 if male else -0.020)
        d, k = segment(p, (gap.mean() + (0.072 if male else 0.052), low + 0.128), (gap.mean() + (0.112 if male else 0.082), low))
        d = np.where(front & ~arm, d, 1)
        welt = 1 - smoothstep(0.0070, 0.0085, d)
        c = c * (1 - 0.16 * welt)[:, None]
        high = high + 0.0016 * welt
        c, high = seams(c, high, np.abs(d - 0.0078), 0.0008, 0.35)
        c = c * (1 - 0.60 * line(d, 0.0016))[:, None]
        return np.clip(c, 0, 1), high
    return paint


def paint_ribs(r):
    """r: metres along the band, share across."""
    w = 0.5 + 0.5 * np.cos(r[:, 0] * 2 * np.pi / 0.0078)
    c = np.full((len(r), 3), 0.60) * (0.70 + 0.30 * w)[:, None] * (1 + 0.03 * noise(r * (1, 0.04, 1), 0.01, 4))[:, None]
    return np.clip(c, 0, 1), 0.0011 * w


def paint_shirt(b):
    def paint(r):
        x, y, z = np.abs(r[:, 0]), r[:, 1], r[:, 2]
        top = b.neck - (0.022 if b.male else 0.034) - 0.030 * np.clip((y - b.mid) / 0.06, 0, 1) * np.clip(1 - x / 0.09, 0, 1)
        c = np.tile(rgb(0xf1efe9 if b.male else 0xf5ece4), (len(r), 1)) * (1 + 0.012 * noise(r, 0.02, 5) + 0.010 * noise(r, 0.004, 6))[:, None]
        d = np.where(outfit.is_arm(b, r), 1, top - z)
        rib = d < 0.019
        w = np.cos(np.arctan2(r[:, 0], y - b.mid) * 90)
        high = 0.0003 * noise(r, 0.007, 7) + rib * (0.0007 + 0.00025 * w)
        return seams(c * np.where(rib, 0.97 + 0.02 * w, 1)[:, None], high, np.abs(d - 0.019), 0.0006, 0.22)
    return paint


def paint_trousers(b):
    male = b.male
    hip, knee, foot = (b.h.head(f'{k}.R') for k in ('upperleg01', 'lowerleg01', 'foot'))
    dark, pale = (rgb(0x2c3a52), rgb(0x6c82a2)) if male else (rgb(0x3b4d69), rgb(0x8198b5))

    def paint(r):
        x, y, z = np.abs(r[:, 0]), r[:, 1], r[:, 2]
        # The middle of the leg at this height.
        cx = np.interp(z, [foot[2], knee[2], hip[2]], [foot[0], knee[0], hip[0]])
        cy = np.interp(z, [foot[2], knee[2], hip[2]], [foot[1], knee[1], hip[1]])
        turn = np.arctan2(x - cx, y - cy)                                                        # 0 to the front, pi/2 outwards
        k = np.sin(np.clip((z - knee[2] + 0.08) / (hip[2] - knee[2] + 0.10), 0, 1) * np.pi) ** 0.8
        fade = 0.62 * k * np.exp(-((turn - 0.05) / 0.62) ** 2) + 0.35 * np.exp(-((z - knee[2]) / 0.05) ** 2 - (turn / 0.7) ** 2)
        fade = fade + 0.30 * np.exp(-((np.abs(turn) - np.pi) / 0.6) ** 2) * k + 0.10 * noise(r, 0.05, 8)
        # Whiskers run from the crotch outwards.
        a = (z - hip[2] + 0.015) + 0.35 * (x - 0.02)
        fade = fade + 0.20 * np.exp(-((z - hip[2] + 0.02) / 0.05) ** 2) * (y > cy) * np.clip(np.cos(a * 2 * np.pi / 0.026), -0.4, 1)
        weave = 0.09 * noise(r * (1, 1, 0.10), 0.0016, 9) + 0.06 * noise(r * (1, 1, 0.3), 0.005, 10)
        c = mix(np.tile(dark, (len(r), 1)), np.tile(pale, (len(r), 1)), np.clip(fade, 0, 1) * 0.75 + 0.05) * (1 + weave)[:, None]
        high = 0.0004 * noise(r, 0.008, 11)
        rust = 0xa9824f
        leg = z < hip[2] + 0.06
        c, high = seams(c, high, np.where(turn > 0, np.abs(turn - np.pi / 2) * 0.075, 1), 0.0014, 0.40, None)
        c, high = seams(c, high, np.where(leg & (turn < 0), np.abs(turn + np.pi / 2) * 0.070, 1), 0.0014, 0.40, rust)
        c, high = seams(c, high, np.where(~leg, x, 1), 0.0014, 0.45, rust)
        # Fly, front pockets, back pockets.
        d = np.where((y > b.mid) & (z > hip[2] + 0.010), np.abs(r[:, 0] - 0.028 + 0.030 * np.clip((hip[2] + 0.045 - z) / 0.035, 0, 1) ** 2), 1)
        c, high = seams(c, high, d, 0.0005, 0.12, rust)
        d = np.abs(np.hypot((x - 0.158) / 1.0, (z - b.waist + 0.004) / 1.15) - 0.070)
        d = np.where((y > b.mid) & (z < b.waist - 0.006) & (x > 0.07), d, 1)
        c, high = seams(c, high, d, 0.0015, 0.42, rust)
        qx, qz = np.abs(x - 0.083), z - (b.waist - 0.118)
        box = np.maximum(qx - 0.053, np.maximum(qz - 0.052, -0.058 - qz + 0.25 * qx))
        d = np.where(y < b.mid - 0.02, np.abs(box), 1)
        c, high = seams(c, high + 0.0012 * (box < 0) * (y < b.mid - 0.02), d, 0.0008, 0.30, rust)
        # Turned up at the ankle.
        d = np.abs(z - b.ankle - 0.028)
        c, high = seams(c, high, d, 0.0008, 0.22, rust)
        return np.clip(c, 0, 1), high
    return paint


def paint_belt(r):
    c = np.tile(rgb(0x2b1d15), (len(r), 1)) * (1 + 0.10 * noise(r * (1, 0.04, 1), 0.012, 12))[:, None]
    d = np.minimum(r[:, 1], 1 - r[:, 1]) * 0.036
    return seams(c * 1.1, 0 * d, np.where(r[:, 1] < 1, np.abs(d - 0.004), 1), 0.0005, 0.3)


def paint_shoe(h, male):
    """A plain trainer: our own lines, nobody's logo."""
    a, t = h.head('foot.R'), h.head('toe2-1.R')
    x0, y0, z0 = (a[0] + t[0]) / 2, a[1] - 0.062, h.floor
    white, second = rgb(0xeeece6), rgb(0x2f3742 if male else 0xc98f86)

    def paint(r):
        x, y, z = r[:, 0] - x0, r[:, 1] - y0, r[:, 2] - z0
        c = np.tile(white, (len(r), 1)) * (1 + 0.02 * noise(r, 0.01, 13))[:, None]
        high = 0 * x
        sole = z < 0.021
        c[sole] = c[sole] * (0.93, 0.92, 0.88)
        c = c * (1 - 0.45 * line(z - 0.021, 0.0016) - 0.18 * line(z - 0.010, 0.0014) - 0.55 * (z < 0.004))[:, None]
        # Tongue and laces.
        w = np.interp(y, [0.085, 0.175], [0.020, 0.014])
        on = (np.abs(x) < w) & (y > 0.080) & (y < 0.180) & ~sole & (z > 0.040)
        lace = 0.5 + 0.5 * np.cos((y - 0.35 * np.abs(x)) * 2 * np.pi / 0.0135)
        c = np.where(on[:, None], mix(np.tile(white * 0.55, (len(r), 1)), np.tile(white, (len(r), 1)), smoothstep(0.35, 0.6, lace)), c)
        high = high + on * 0.0016 * smoothstep(0.35, 0.6, lace)
        c, high = seams(c, high, np.where((z > 0.030) & ~sole, np.abs(np.abs(x) - w - 0.003) + 1 * ((y < 0.075) | (y > 0.185)), 1), 0.0010, 0.35)
        # Toe cap, heel, two slanting stripes.
        c, high = seams(c, high, np.where(sole, 1, np.abs(y - 0.196 + 9 * x * x)), 0.0009, 0.30)
        heel = (y < 0.036 - 0.25 * (z - 0.05)) & ~sole
        c[heel] = second
        s = y + 0.55 * z
        stripe = (np.abs(s - 0.118) < 0.0055) | (np.abs(s - 0.138) < 0.0055)
        c[stripe & ~sole & ~on & (np.abs(x) > w + 0.006)] = second
        return np.clip(c, 0, 1), high
    return paint


# --- light models -------------------------------------------------------------------------------------------------------------

def thinner(v, f, n, want, uv=None, keep=None, weight=0.02):
    """Fewer triangles; corners stay where some of the old ones were. Returns which, and the triangles."""
    from shape import _simplify
    if len(f) <= want:
        used, g = np.unique(f, return_inverse=True)
        return used, g.reshape(-1, 3)
    a = np.c_[unit(n), uv] if uv is not None else unit(n)
    a = np.ascontiguousarray(a, np.float32)
    w = np.array([weight] * 3 + ([weight * 4] * 2 if uv is not None else []), np.float32)
    v32, f32, out = np.ascontiguousarray(v, np.float32), np.ascontiguousarray(f, np.uint32), np.empty(f.size, np.uint32)
    lock = None if keep is None else np.ascontiguousarray(keep, np.uint8)
    k = _simplify(out.ctypes.data, f32.ctypes.data, f32.size, v32.ctypes.data, len(v32), 12, a.ctypes.data, a.shape[1] * 4, w.ctypes.data, len(w), None if lock is None else lock.ctypes.data, int(want) * 3, 1.0, 0, None)
    used, g = np.unique(out[:k], return_inverse=True)
    return used, g.reshape(-1, 3)


def unfold(v, f, n, times=8):
    """Irons out triangles that lie on their face: what is left of a deep crease would show its dark inside."""
    e = np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]
    key, count = np.unique(np.sort(e, axis=1), axis=0, return_counts=True)
    rim = np.zeros(len(v), bool)
    rim[key[count == 1]] = True
    e = np.r_[e, e[:, ::-1]]
    near = np.maximum(np.bincount(e[:, 0], minlength=len(v)), 1)[:, None]
    v, n = v.copy(), n.copy()
    for _ in range(times):
        g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        bad = ((unit(g)[:, None] * n[f]).sum(-1) < 0.30).any(1)
        i = np.zeros(len(v), bool)
        i[f[bad]] = True
        if not i.any():
            break
        s, own = np.zeros_like(v), np.zeros_like(v)
        np.add.at(s, e[:, 0], v[e[:, 1]])
        m = i & ~rim
        v[m] += (s / near - v)[m] * 0.6
        g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        np.add.at(own, f.ravel(), np.repeat(g, 3, 0))
        n[i] = unit(own)[i]
    return v, n


def clip(f, value, *lists):
    """The part of a mesh where value is positive, cut cleanly through its triangles: the lists for its corners, and the triangles."""
    on = value > 0
    count = on[f].sum(1)

    def first(t, m):
        i = m[t].argmax(1)
        return np.stack([t[np.arange(len(t)), (i + k) % 3] for k in range(3)], 1)
    one, two = first(f[count == 1], on), first(f[count == 2], ~on)
    edge, at = np.unique(np.r_[one[:, [0, 1]], one[:, [0, 2]], two[:, [1, 0]], two[:, [2, 0]]], axis=0, return_inverse=True)
    a, b, c, d = np.split(at.ravel() + len(value), np.cumsum([len(one), len(one), len(two)]))
    g = np.r_[f[count == 3], np.c_[one[:, 0], a, b], np.c_[c, two[:, 1], two[:, 2]], np.c_[c, two[:, 2], d]]
    k = (value[edge[:, 0]] / (value[edge[:, 0]] - value[edge[:, 1]]))[:, None]
    used, g = np.unique(g, return_inverse=True)
    return [np.r_[q, q[edge[:, 0]] * (1 - k) + q[edge[:, 1]] * k][used] for q in lists] + [g.reshape(-1, 3)]


def base_uv(name):
    """Quads of a group of the body, as corners of the body and as corners of its flat layout, and that layout."""
    on, vt, vtq, vq = None, [], [], []
    for row in open(BODY / '3dobjs/base.obj'):
        if row.startswith('vt '):
            vt.append([float(q) for q in row.split()[1:3]])
        elif row.startswith('g '):
            on = row.split()[1] == name
        elif row.startswith('f ') and on:
            p = [q.split('/') for q in row.split()[1:]]
            vq.append([int(q[0]) - 1 for q in p])
            vtq.append([int(q[1]) - 1 for q in p])
    return np.array(vq), np.array(vtq), np.array(vt)


def hidden(v, f, blockers, rays=160):
    """How far each corner is from the nearest triangle that can be seen from outside past the other surfaces."""
    p = v[f].mean(1)
    n = Piece(v, f).n[f].mean(1)
    i = np.arange(rays) + 0.5
    z, a = 1 - 2 * i / rays, i * np.pi * (3 - 5 ** 0.5)
    ways = np.c_[np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z]
    open_ = np.zeros(len(f), int)
    for d in ways:
        m = (n @ d > 0.05) & (abs(d[2]) < 0.75)
        free = m.copy()
        for s in blockers:
            h = s.scene.run((p + n * 0.002).astype(np.float32), np.tile(d, (len(p), 1)).astype(np.float32), query='OCCLUDED')
            free &= h != 0
        open_ += free
    return cKDTree(p[open_ > 0]).query(v)[0]


def mirror(L, name):
    """The same on the other side of the body."""
    m = Light(name, L.v * (-1, 1, 1), L.f[:, ::-1], L.kind, L.of, L.reach, L.uv, L.n * (-1, 1, 1), like=L.name, mat=L.mat, part=L.part)
    return m


def surface(name, cloth, paint):
    return Surface(name, cloth.v, tris(cloth.q), cloth.r, paint)


def figure(male, neutral, again=False):
    """Everything about one of them: the light mesh with uv, its pieces for the skeleton, and the pictures."""
    who = 'nam' if male else 'nu'
    h = shape_face(Human(male, 0.45 if male else 0.40, 0.75 if male else 0.60, 0.45 if male else 0.50), who)
    M = pose(h, **neutral)
    b = outfit.Body(h, M, male)
    CACHE.mkdir(parents=True, exist_ok=True)
    kept = CACHE / f'outfit-{who}.pkl'
    if again or not kept.exists():
        kept.write_bytes(pickle.dumps({k: (c.v, c.q, c.r, c.name) for k, c in outfit.dress(b).items()}))
    worn = {k: outfit.Cloth(*c) for k, c in pickle.loads(kept.read_bytes()).items()}
    worn['trousers'].v = b.clear(worn['trousers'].v)
    extra, buckle = outfit.trim(b, worn)
    m = Marks(h, who)
    posed = skin(h, M)

    # --- in full detail
    quads, flat, vt = base_uv('body')
    rest = h.v[quads].mean(1)
    data = np.c_[h.v, m.area]
    eyes = (m.eye[1]['c'] + m.eye[-1]['c']) / 2 + (0, 0.012, 0)
    ear = (m.ear[0][1] - eyes[1]) * 1000, (m.ear[1][1] - eyes[1]) * 1000, (m.ear[1][2] - eyes[2]) * 1000
    joints = np.array([h.head(f'finger{q}-{j}.R') for q in range(1, 6) for j in (1, 2, 3)] + [h.tail(f'finger{q}-3.R') for q in range(1, 6)])

    def paint_head(d):
        c, _ = paint_skin(m, d[:, :3], d[:, 3:])
        inside = hair.grown((d[:, :3] - eyes) * 1000, ear) + 2.0 * noise(d[:, :3], 0.004, 21) + 1.2 * noise(d[:, :3], 0.0012, 22)
        k = smoothstep(-1, 26, inside) * 0.45 + smoothstep(-2, 5, inside) * 0.50 if male else smoothstep(-2, 4, inside) * 0.95
        k = np.clip(k * (1 + (0.35 if male else 0.1) * noise(d[:, :3], 0.0011, 23)), 0, 0.97) * (1 - smoothstep(0.02, 0.10, d[:, 7]))
        # How much of it is skin goes into alpha: the shader knows the colour of the hair.
        return np.c_[c, 1 - k], None

    def paint_hand(d):
        c, _ = paint_skin(m, d[:, :3], d[:, 3:] * 0)
        near = cKDTree(joints).query(d[:, :3] * (1, 1, 1))[0]
        red = rgb(0xc4705a if male else 0xe08470)
        return mix(c, c * 0.4 + red * 0.6, 0.38 * np.exp(-(near / 0.010) ** 2)), None
    top = b.neck - (0.022 if male else 0.034) - 0.030
    face = (rest[:, 2] > top - 0.040) & (np.abs(rest[:, 0]) < 0.15)
    main = (vt[flat].mean(1)[:, 0] > 0.63) & (vt[flat].mean(1)[:, 1] > 0.135)
    used, q = np.unique(quads[face], return_inverse=True)
    q, d = finer(q.reshape(-1, 4), np.c_[posed[used], data[used]], 3)
    high = [Surface('head', d[:, :3], tris(q), d[:, 3:], paint_head)]
    limit = posed.copy()
    limit[used] = d[:len(used), :3]
    # The hand is a piece of its own in the flat layout; it goes on up the sleeve.
    a, c = flat[:, [0, 1, 2]].ravel(), flat[:, [1, 2, 3]].ravel()
    isle = connected_components(coo_matrix((np.ones(len(a)), (a, c)), (len(vt), len(vt))), False)[1][flat[:, 0]]
    hand = isle == isle[np.argmax(rest[:, 0])]
    wrist = (b.sleeve(rest) > 0.84) & (rest[:, 0] > 0) & ~hand
    used, q = np.unique(quads[hand | wrist], return_inverse=True)
    q, d = finer(q.reshape(-1, 4), np.c_[posed[used], data[used]], 2)
    high.append(Surface('hand', d[:, :3], tris(q), d[:, 3:], paint_hand))
    limit[used] = d[:len(used), :3]
    for k, paint in (('jacket', paint_jacket(b)), ('shirt', paint_shirt(b)), ('trousers', paint_trousers(b))):
        high.append(surface(k, worn[k], paint))
    for k, c in extra.items():
        high.append(surface(k, c, paint_belt if k == 'belt' else paint_ribs))
    K = M[h.names.index('foot.R')]
    foot = shoe([np.eye(4)] * len(h.names), h, 'R')
    fv, ff, fn, *_ = merge(foot)
    turn = lambda v: v @ K[:3, :3].T + K[:3, 3]
    high.append(Surface('shoe', turn(fv), ff, fv, paint_shoe(h, male), fn @ K[:3, :3].T))
    metal = lambda r: (np.full((len(r), 3), 0.78), None)
    bv, bf, bn, *_ = merge(buckle)
    high.append(Surface('buckle', bv, bf, bv, metal, bn))

    # --- the eyes
    ball = h.groups['helper-r-eye']
    used, q = np.unique(ball, return_inverse=True)
    H = M[h.names.index('head')]
    q, r = finer(q.reshape(-1, 4), h.v[used], 2)
    high.append(Surface('eye', r @ H[:3, :3].T + H[:3, 3], tris(q), r, lambda d: (paint_eye(m, 1, d)[0], None)))

    # --- light
    low = []
    f0 = tris(np.arange(len(quads) * 4).reshape(-1, 4)).reshape(-1, 3)
    corner, corner_uv = quads.ravel(), flat.ravel()
    side = np.r_[np.arange(len(quads)), np.arange(len(quads))]

    def from_base(which, want, layout, keep=None, weight=0.02):
        """A piece of the body's own mesh, with its own layout."""
        t = f0[which[side]]
        pair, g = np.unique(corner[t] * (len(vt) + 1) + corner_uv[t], return_inverse=True)
        at, uv = pair // (len(vt) + 1), layout(vt[pair % (len(vt) + 1)])
        v = limit[at]
        # Shaded as the detailed surface is.
        s = high[0] if want > 600 and keep is not None else high[1]
        n = s.n[cKDTree(s.v).query(v)[1]]
        used, g = thinner(v, g.reshape(-1, 3), n, want, uv, None if keep is None else keep(h.v[at]), weight)
        return v[used], g, n[used], uv[used], h.v[at][used]

    def face_layout(uv):
        """The head, with more room for the face than for the back of it."""
        d = (uv - (0.862, 0.485)) / (0.50, 0.50)
        r = np.linalg.norm(d, axis=1, keepdims=True)
        return d / (0.30 + r)
    lids = np.concatenate([e[k] for e in m.eye.values() for k in ('upper', 'lower')])
    lip = np.array([(x, m.lips(x), m.seam) for x in np.linspace(-0.026, 0.026, 25)])

    def fine_spots(p):
        return (cKDTree(lids).query(p)[0] < 0.0042) | ((cKDTree(lip).query(p)[0] < 0.0045) & (np.abs(p[:, 2] - m.seam) < 0.005))
    v, f, n, uv, r = from_base(face & main, 2350 if male else 2300, face_layout, fine_spots)
    lo = uv.min(0)
    uv = (uv - lo) / np.ptp(uv, axis=0).max() * 500 + 6
    low.append(Light('head', v, f, KIND['skin'], ('head',), 0.0035, uv, n, mat='skin', part=6))
    v, f, n, uv, r = from_base(hand, 620, lambda uv: uv)
    uv = (uv - uv.min(0)) / np.ptp(uv, axis=0).max() * 236 + (774, 6)
    low.append(Light('hand.R', v, f, KIND['skin'], ('hand',), 0.004, uv, n, mat='skin'))
    low.append(mirror(low[-1], 'hand.L'))
    # Front half of an eyeball.
    a, k = np.meshgrid(np.linspace(0, 2 * np.pi, 13)[:-1], (0.0, 0.40, 0.75, 1.15))
    e = m.eye[1]
    d = np.stack([np.sin(k) * np.cos(a), np.cos(k), np.sin(k) * np.sin(a)], -1)[:, :, :]
    d = np.r_[d[:1, 0], d[1:].reshape(-1, 3)]
    f = [(0, 1 + (i + 1) % 12, 1 + i) for i in range(12)]
    for j in range(2):
        f += [t for i in range(12) for t in ((1 + j * 12 + i, 1 + j * 12 + (i + 1) % 12, 13 + j * 12 + (i + 1) % 12), (1 + j * 12 + i, 13 + j * 12 + (i + 1) % 12, 13 + j * 12 + i))]
    f = np.array(f)
    v = e['c'] + d * e['r']
    if (np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]]) @ d[0]) < 0:
        f = f[:, ::-1]
    uv = (774 + 44, 300 + 44) + d[:, [0, 2]] * (1, -1) / np.sin(1.15) * 40
    low.append(Light('eye.R', v @ H[:3, :3].T + H[:3, 3], f, KIND['eye'], ('eye',), 0.002, uv, d @ H[:3, :3].T, mat='eye', part=6))
    low.append(mirror(low[-1], 'eye.L'))

    # Clothes, shoes and the chest: cut open anew.
    by = {s.name: s for s in high}
    pieces = []

    def add(name, v, f, n, kind, want, of, reach=0.012, weight=1.0, mat='jacket', rel=0.02, keep=None):
        used, g = thinner(v, f, n, want, None, keep, rel)
        lv, ln = unfold(v[used], g, n[used]) if name in ('jacket', 'trousers', 'shirt') else (v[used], n[used])
        if name == 'trousers':
            lv = b.clear(lv)
        assert np.isfinite(lv).all() and np.isfinite(ln).all(), name
        pieces.append((name, lv, g, ln, kind, of, reach, weight, mat))

    def add_skin(name, s, own, beside, want, weight):
        """More of the body, next to a piece that has a layout already. It goes on a little way under that one: once both are simplified,
        their edges are no longer the same line."""
        more = beside[cKDTree(limit[np.intersect1d(own, beside)]).query(limit[beside].mean(1))[0] < 0.016]
        cv, cf, ci = take(limit, np.r_[own, more])
        cn = s.n[cKDTree(s.v).query(cv)[1]]
        add(name, cv - cn * (0.0014 * np.isin(ci, more))[:, None], cf, cn, KIND['skin'], want, (s.name,), 0.005, weight, 'skin')
    s = by['jacket']
    add('jacket', s.v, s.f, s.n, KIND['jacket'], 1900 if male else 1800, ('jacket',), 0.016, 1.0, 'jacket', 0.012)
    s = by['trousers']
    ring = outfit.Ring(by['belt'].v)
    cv, cn, cf = clip(s.f, -0.016 - ring.above(s.v), s.v, s.n)
    add('trousers', cv, cf, unit(cn), KIND['trousers'], 1300, ('trousers',), 0.014, 0.82, 'jeans', 0.012)
    s = by['shirt']
    deep = hidden(s.v, s.f, [by[k] for k in ('jacket', 'collar', 'trousers', 'belt', 'head')])
    x, y, z = np.abs(s.data[:, 0]), s.data[:, 1], s.data[:, 2]
    # Only the front, as wide as the jacket can swing open: more of it would come through the jacket when an arm goes up.
    wide = outfit.opening(b, z) + np.interp(b.neck - z, [0.04, 0.12, 0.20, 0.36], [0.022, 0.034, 0.080, 0.200])
    cv, cn, d, cf = clip(s.f, np.minimum.reduce([wide - x, y - b.mid + 0.004, 0.050 - deep, ring.above(s.v) + 0.018]),
                         s.v - s.n * (0.012 * smoothstep(0.003, 0.022, deep))[:, None], s.n, s.data)
    # Its neckline stays round.
    edge = d[:, 2] - (b.neck - (0.022 if male else 0.034) - 0.030 * np.clip((d[:, 1] - b.mid) / 0.06, 0, 1) * np.clip(1 - np.abs(d[:, 0]) / 0.09, 0, 1))
    add('shirt', cv, cf, unit(cn), KIND['cloth'], 480, ('shirt',), 0.022, 0.95, 'jacket', 0.02, (edge > -0.0015) & (d[:, 1] > b.mid))
    for k, want, w in (('collar', 230, 1.0), ('hem', 190, 0.8), ('cuff.R', 130, 0.8), ('belt', 170, 0.7)):
        s = by[k]
        add(k, s.v, s.f, s.n, KIND['leather' if k == 'belt' else 'jacket'], want, (k,), 0.006, w)
    s = by['shoe']
    add('shoe.R', s.v, s.f, s.n, KIND['leather'], 330, ('shoe',), 0.008, 1.0, 'shoe')
    s = by['buckle']
    add('buckle', s.v, s.f, s.n, KIND['metal'], 60, ('buckle',), 0.004, 0.8)
    add_skin('wrist.R', by['hand'], corner[f0[wrist[side]]], corner[f0[hand[side]]], 70, 0.6)
    t = f0[(face & ~main)[side]]
    add_skin('chest', by['head'], corner[t[np.abs(vt[corner_uv[t]].mean(1)[:, 1] - 0.9) < 0.08]], corner[f0[(face & main)[side]]], 290, 0.9)
    flats, where = [], []
    done = []
    for name, v, f, n, kind, of, reach, weight, mat in pieces:
        keep, g, uv, part = charts(v, f, n)
        assert np.isfinite(uv).all(), name
        L = Light(name, v[keep], g, kind, of, reach, np.zeros((len(keep), 2)), n[keep], mat=mat)
        done.append(L)
        for c in range(part.max() + 1):
            i = np.flatnonzero(part == c)
            new = np.full(len(keep), -1)
            new[i] = np.arange(len(i))
            flats.append((uv[i], new[g[part[g[:, 0]] == c]], weight))
            where.append((L, i))
    free = np.ones((SIZE // 4, SIZE // 4), bool)
    free[:129, :193] = False                       # the head, and the strands of hair beside it
    free[:98, 192:] = False                        # hand, eye
    placed, scale = place(flats, free)
    for (L, i), uv in zip(where, placed):
        L.uv[i] = uv
    low += done + [mirror(next(L for L in done if L.name == n), n.replace('.R', '.L')) for n in ('cuff.R', 'shoe.R', 'wrist.R')]

    # --- hair, combed over the head and what is worn on the shoulders
    sk = hair.Skull(posed, quads[rest[:, 2] > b.neck], m.area[:, 4],
                    Piece(np.concatenate([by[k].v for k in ('jacket', 'collar', 'shirt')]), np.concatenate([by['jacket'].f, by['collar'].f + len(by['jacket'].v), by['shirt'].f + len(by['jacket'].v) + len(by['collar'].v)])))
    g = (hair.short_cut if male else hair.long_cut)(sk, H[:3, :3] @ eyes + H[:3, 3], ear)
    uv = np.c_[516 + g['uv'][:, 0] * 248, 4 + (1 - g['uv'][:, 1]) * 504]
    low.append(Light('hair', g['v'], g['f'], KIND['hair'], (), 0, uv, g['n'], mat='hair', part=6))

    # --- the pictures
    strips = Surface('hair', g['v'], g['f'], g['v'], None, g['n'])
    strips.thin = 0.45                              # light finds its way through hair
    rgba, relief, ao, use = picture(low, high, [strips], SIZE)
    s = cv2.resize(hair.strands().astype(np.float32), (256, 512), interpolation=cv2.INTER_AREA)
    rgba[0:512, 512:768] = s
    relief[0:512, 512:768] = 0
    ao[0:512, 512:768] = 1
    # How open every strand is: its own picture has no room for that, so corners keep it.
    r = np.random.default_rng(5)
    openness = np.zeros(len(g['v']))
    for _ in range(80):
        d = unit(r.normal(size=(len(g['v']), 3)) + g['n'] * 1.2)
        free_ = np.ones(len(d))
        for q in [*high, strips]:
            hit = q.scene.run((g['v'] + g['n'] * 0.004).astype(np.float32), d.astype(np.float32), dists=np.full(len(d), 0.4, np.float32), query='OCCLUDED')
            free_ = np.where(hit == 0, free_ * (0.55 if q is strips else 0.0), free_)
        openness += free_
    low[-1].open = np.clip(openness / 80 * 1.25, 0, 1)
    print(who, {L.name: len(L.f) for L in low}, 'total', sum(len(L.f) for L in low), f'{scale:.0f} pixels per metre of cloth, {use.mean():.0%} of the picture used', flush=True)
    return h, M, low, rgba, relief, ao
