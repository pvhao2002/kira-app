"""The two people of the game. Bodies, hair and clothes are made in full detail (face.py, hair.py, outfit.py); then bake.py takes
pictures of them for light models of about twelve thousand triangles each. dancers.py gives them a skeleton and writes the files."""
import pickle

import cv2
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

import hair
import outfit
import paint
from bake import Light, Surface, charts, picture, place, together, unroll
from face import Marks, body, finer, moves, noise, paint_eye, paint_skin, smoothstep
from people import pose, skin, take, tris, unit, welded
from shape import Piece
from tools import BODY, CACHE

SIZE = 1024
SOLE = {'nam': 0.008, 'nu': 0.003}                 # how much thicker the soles of their boots are than those of a trainer
# Where things are in the picture: half a face (the other half mirrors it), an eye (middle, radius), lashes; left, top, width, height.
FACE, EYE, LASH = (0, 6, 380, 770), (866, 342, 88), (772, 440, 244, 64)
LID = 1.3                                          # the turn of an eyelid that 255 stands for, in radians
# What the shader does with a corner; src/view/person.ts has the same list.
KINDS = ['skin', 'cloth', 'jacket', 'hair', 'eye', 'leather', 'metal', 'trousers', 'lash', 'gear', 'lock']
KIND = {k: i for i, k in enumerate(KINDS)}


def lashes(m):
    """Lashes on the upper lid of the right eye, longest outside: corners in three rows from the lid to the tips, faces, and how far along
    the lid and along the lash each corner is."""
    e = m.eye[1]
    p = outfit.resample(e['upper'], 12, False)
    t = np.linspace(0, 1, len(p))
    # The marks are on the inner rim of the lid; they grow on the outer one.
    p = p + np.outer(np.interp(t, [0, 0.55, 1], [0.0019, 0.0027, 0.0035]), (0, 1, 0)) * m.scale
    long = np.interp(t, [0, 0.3, 0.8, 1], [0.0014, 0.0024, 0.0044, 0.0052])[:, None] * m.scale
    out = unit((p - e['c']) * (1, 1, 0.3) + np.outer(t - 0.35, (0.010, 0, 0)))
    v = np.stack([p + out * long * a + (0, 0, 1) * long * b for a, b in ((0, 0), (0.50, 0.16), (0.82, 0.56))], 1).reshape(-1, 3)
    a = np.array([i * 3 + k for i in range(len(p) - 1) for k in (0, 1)])
    return v, np.r_[np.c_[a, a + 1, a + 4], np.c_[a, a + 4, a + 3]], np.repeat(out, 3, 0), np.c_[np.repeat(t, 3), np.tile((0, 0.5, 1), len(p))]


def lash_picture(w, h, edge=4):
    """Dark hairs side by side in little bunches, roots at the top; nothing within `edge` pixels of the other sides. Alpha is what counts."""
    r, k, many = np.random.default_rng(4), 8, 66
    a = np.zeros((h * k, w * k), np.float32)
    for i in range(many):
        t = np.linspace(0, r.uniform(0.70, 1), 12)
        x = (i + 0.5 + r.uniform(-0.3, 0.3)) / many
        # The tips of four or five lean together.
        x = x + ((np.floor(x * 15) + 0.5) / 15 - x) * 0.70 * t ** 1.5
        q = np.round(np.c_[(edge + x * (w - 2 * edge)) * k, t * (h - edge) * k] * 16).astype(np.int32)
        for j in range(11):
            cv2.line(a, q[j].tolist(), q[j + 1].tolist(), 1.0, max(3, round(19 - 1.6 * j)), cv2.LINE_AA, 4)
    # At the roots they stand so close that they make a line.
    a[:round(h * k * 0.15), edge * k:-edge * k] = 1
    a = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
    return np.dstack([0 * a, 0 * a, 0 * a, a])


# --- light models -------------------------------------------------------------------------------------------------------------

def thinner(v, f, n, want, uv=None, keep=None, weight=0.02):
    """Fewer triangles; corners stay where some of the old ones were. Returns which, and the triangles."""
    from shape import _simplify
    if len(f) <= want:
        used, g = np.unique(f, return_inverse=True)
        return used, g.reshape(-1, 3)
    a = np.c_[n, uv] if uv is not None else unit(n)
    a = np.ascontiguousarray(a, np.float32)
    w = np.array([weight] * 3 + ([weight * 4] * uv.shape[1] if uv is not None else []), np.float32)
    v32, f32, out = np.ascontiguousarray(v, np.float32), np.ascontiguousarray(f, np.uint32), np.empty(f.size, np.uint32)
    lock = None if keep is None else np.ascontiguousarray(keep, np.uint8)
    k = _simplify(out.ctypes.data, f32.ctypes.data, f32.size, v32.ctypes.data, len(v32), 12, a.ctypes.data, a.shape[1] * 4, w.ctypes.data, len(w), None if lock is None else lock.ctypes.data, int(want) * 3, 1.0, 0, None)
    used, g = np.unique(out[:k], return_inverse=True)
    return used, g.reshape(-1, 3)


def shut(v, f, r, m, H):
    """Brings the inner edges of the lips together where they touch: nothing is behind them. r: corners in the rest pose; H: the head's matrix."""
    key, count = np.unique(np.sort(np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]], 1), axis=0, return_counts=True)
    # The middle of the face is an edge too where only half of it is modelled.
    i = np.unique(key[(count == 1) & (np.abs(r[key][..., 0]).max(1) > 1e-4)])
    back, high = m.crease(r[i, 0])
    near = (np.abs(r[i, 0]) < 0.029) & (np.abs(r[i, 2] - high) < 0.010) & (np.abs(r[i, 1] - back) < 0.014)
    i, back, high = i[near], back[near], high[near]
    # Each goes a hair further than the middle; an edge belongs to the lip its triangles are on.
    z = np.zeros(len(v))
    np.add.at(z, f, np.repeat(r[f][..., 2].mean(1)[:, None], 3, 1))
    above = z[i] / np.bincount(f.ravel(), minlength=len(v))[i] > r[i, 2]
    p = np.c_[r[i, 0], back - 0.0004, high + np.where(above, -0.0003, 0.0003)]
    v = v.copy()
    v[i] = p @ H[:3, :3].T + H[:3, 3]
    return v


def lids(m, at, r, n):
    """How far corners turn about the eye when it closes, in radians; 0 for most. at: which of the body's n corners they are, r: where they rest."""
    out = np.zeros(len(at))
    for side in ('left', 'right'):
        i, d = moves(f'expression/units/asian/eye-{side}-closure')
        e = m.eye[1 if r[np.isin(at, i), 0].mean() > 0 else -1] if np.isin(at, i).any() else None
        if e is None:
            continue
        whole = np.zeros((n, 3))
        whole[i] = d * m.scale
        p = r - e['c']
        q = p + whole[at]
        turn = np.arctan2(p[:, 2], p[:, 1]) - np.arctan2(q[:, 2], q[:, 1])
        out = np.maximum(out, np.where((np.linalg.norm(p, axis=1) < 0.026 * m.scale) & (p[:, 1] > 0), turn, 0))
    return np.clip(out / LID, 0, 1)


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


def rounder(v, f, n, times=8):
    """Swaps the side two triangles share where that makes them less pointed: long thin ones turn over when a sleeve bends."""
    def shape(a, b, c):
        # 1: all sides the same; 0: a line.
        q = np.cross(b - a, c - a)
        return 2 * 3 ** 0.5 * np.linalg.norm(q) / ((b - a) @ (b - a) + (c - b) @ (c - b) + (a - c) @ (a - c) + 1e-15), q / (np.linalg.norm(q) + 1e-15)
    f = f.copy()
    for _ in range(times):
        side = {(int(t[i]), int(t[(i + 1) % 3])): k for k, t in enumerate(f) for i in range(3)}
        done, swapped = set(), 0
        good = [shape(*v[t])[0] for t in f]
        for (a, b), k in sorted(side.items(), key=lambda e: good[e[1]]):
            m = side.get((b, a))
            if m is None or k in done or m in done:
                continue
            c, d = (int(next(q for q in f[t] if q not in (a, b))) for t in (k, m))
            if (c, d) in side or (d, c) in side:
                continue
            (q1, n1), (q2, n2) = shape(v[a], v[b], v[c]), shape(v[b], v[a], v[d])
            (q3, n3), (q4, n4) = shape(v[c], v[a], v[d]), shape(v[d], v[b], v[c])
            if min(q3, q4) > min(q1, q2) * 1.15 and (n1 @ n2 > 0.80 or min(q1, q2) < 0.2) and min(n3 @ n[[c, a, d]].mean(0), n4 @ n[[d, b, c]].mean(0)) > 0.6:
                f[k], f[m] = (c, a, d), (d, b, c)
                done |= {k, m}
                swapped += 1
        if not swapped:
            break
    return f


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


def panelled(v, f, s):
    """The light model of a piece of her suit, cut along the panels that take the dye, for the vehicles, where no picture shows them. Returns
    how to mix the corners it needs from those it has (a matrix, good for every pose), the triangles, and which of them are on a panel."""
    from scipy.sparse import coo_matrix, eye, vstack
    tree, all_ = cKDTree(s.v), np.clip(s.suit(s.data).deep, -0.02, 0.02)

    def deep(p):
        d, i = tree.query(p, k=4)
        w = 1 / (d + 1e-4) ** 2
        return (all_[i] * w).sum(1) / w.sum(1)

    def split(mix_, f, edge, k):
        """New corners at the shares k on some edges; the triangles around them are divided."""
        new = {(int(a), int(b)): mix_.shape[0] + i for i, (a, b) in enumerate(edge)}
        rows = np.arange(len(edge))
        way = coo_matrix((np.r_[1 - k, k], (np.r_[rows, rows], np.r_[edge[:, 0], edge[:, 1]])), (len(edge), mix_.shape[0]))
        out = []
        for t in f.tolist():
            on = [new.get((min(t[i], t[i - 2]), max(t[i], t[i - 2]))) for i in range(3)]        # between corner i and the next one
            many = 3 - on.count(None)
            i = next((i for i in range(3) if (on[i] is not None and on[i - 1] is not None if many == 2 else on[i] is not None)), 0)
            (a, b, c), (m, n, o) = t[i:] + t[:i], on[i:] + on[:i]
            out += [t] if not many else [(a, m, c), (m, b, c)] if many == 1 else [(a, m, o), (m, b, c), (m, c, o)] if many == 2 else [(a, m, o), (m, b, n), (o, n, c), (m, n, o)]
        return vstack([mix_, way.tocsr() @ mix_]).tocsr(), np.array(out)

    def edges(f):
        return np.unique(np.sort(np.r_[f[:, :2], f[:, 1:], f[:, [2, 0]]], 1), axis=0)
    keep, f = welded(v, f)
    mix_, t = eye(len(v), format='csr')[keep], np.linspace(0, 1, 11)
    # First so fine that no edge crosses more than one line.
    for _ in range(3):
        p, e = mix_ @ v, edges(f)
        d = deep((p[e[:, :1]] * (1 - t[:, None]) + p[e[:, 1:]] * t[:, None]).reshape(-1, 3)).reshape(len(e), -1)
        many = (np.diff(d > 0, axis=1) != 0).sum(1) > 1
        if not many.any():
            break
        far = np.where((d > 0) != (d[:, :1] > 0), np.abs(d), 0)[:, 1:-1].argmax(1) + 1
        mix_, f = split(mix_, f, e[many], t[far[many]])
    # Then along the lines.
    p, e = mix_ @ v, edges(f)
    on = deep(p) > 0
    e = e[on[e[:, 0]] != on[e[:, 1]]]
    lo, hi = np.zeros(len(e)), np.ones(len(e))
    for _ in range(12):
        k = (lo + hi) / 2
        same = (deep(p[e[:, 0]] * (1 - k)[:, None] + p[e[:, 1]] * k[:, None]) > 0) == on[e[:, 0]]
        lo, hi = np.where(same, k, lo), np.where(same, hi, k)
    n = len(p)
    mix_, f = split(mix_, f, e, (lo + hi) / 2)
    # Corners on a line belong to both sides: the old ones say which side a triangle is on.
    return mix_, f, np.array([next(on[q] for q in t if q < n) for t in f.tolist()])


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
    for k in ('open', 'deep'):
        if hasattr(L, k):
            setattr(m, k, getattr(L, k))
    if hasattr(L, 'panels'):
        m.panels = L.panels[0], L.panels[1][:, ::-1], L.panels[2]
    return m


# What people wear: its kind (his, hers), triangles for him and her, how far the picture looks for detail, how large it gets in there, and
# what the skeleton takes it for (`gear` stays with the trunk; `stiff` moves as one).
PARTS = {
    'jacket': ('jacket', (1200, 1900), 0.016, 1.0, 'jacket'), 'collar': ('jacket', (150, 140), 0.006, 1.0, 'jacket'), 'cuff.R': ('jacket', (110, 0), 0.006, 0.8, 'sleeve'),
    'shirt': ('cloth', (30, 40), 0.010, 0.8, 'jacket'), 'trousers': (('trousers', 'jacket'), (1320, 1440), 0.014, 0.90, 'jeans'),
    'vest': ('gear', (820, 0), 0.012, 1.10, 'gear'), 'belt': ('gear', (140, 140), 0.006, 0.9, 'gear'), 'wrist.R': (('gear', 'jacket'), (48, 104), 0.005, 0.9, 'sleeve'),
    'pad.R': ('gear', (120, 0), 0.008, 1.0, 'stiff'), 'pouch': ('gear', (44, 0), 0.006, 1.1, 'stiff'), 'pouch.R': ('gear', (44, 0), 0.006, 1.1, 'stiff'),
    'radio': ('gear', (40, 0), 0.006, 1.1, 'stiff'), 'pack': ('gear', (60, 0), 0.008, 0.9, 'stiff'), 'bag.R': ('gear', (48, 0), 0.007, 1.0, 'stiff'),
    'boot.R': (('leather', 'jacket'), (190, 110), 0.010, 0.9, 'boot'), 'shoe.R': (('leather', 'jacket'), (280, 300), 0.008, 1.0, 'boot'), 'buckle': ('metal', (24, 24), 0.005, 1.0, 'stiff'),
}


def garments(h, M, who, again=False):
    """The clothes in full detail: measures of the body, and name -> Surface. What ends in `.R` is worn on the left as well."""
    b = outfit.Body(h, M, who == 'nam')
    CACHE.mkdir(parents=True, exist_ok=True)
    kept = CACHE / f'outfit-{who}.pkl'
    if again or not kept.exists():
        kept.write_bytes(pickle.dumps({k: (c.v, c.q, c.r, c.name) for k, c in outfit.dress(b).items()}))
    worn = {k: outfit.Cloth(*c) for k, c in pickle.loads(kept.read_bytes()).items()}
    worn['trousers'].v = b.clear(worn['trousers'].v)
    worn.update(outfit.gear(b, worn))
    paints, suit = {'shirt': paint.paint_shirt, 'belt': paint.paint_belt}, {}
    if b.male:
        paints |= {'jacket': paint.paint_top(b), 'collar': paint.paint_collar, 'cuff.R': paint.paint_cuff, 'trousers': paint.paint_trousers(b), 'vest': paint.paint_vest(b),
                   'wrist.R': paint.paint_wrist, 'pad.R': paint.paint_pad(b), 'boot.R': paint.paint_boots(b), 'shoe.R': paint.paint_foot(h)}
    else:
        suit = {'jacket': paint.suit_top(b), 'collar': paint.suit_collar, 'trousers': paint.suit_legs(b), 'wrist.R': paint.suit_cuff, 'boot.R': paint.suit_shaft(b), 'shoe.R': paint.suit_shoe(h)}
        paints |= {k: (lambda r, make=make: make(r).paint()) for k, make in suit.items()}
    out = {}
    for k, c in worn.items():
        if isinstance(c, outfit.Solid):
            out[k] = Surface(k, c.v, c.f, c.r, paint.paint_box(c.size) if k != 'buckle' else paint.paint_metal(c.size, None if b.male else 'buckle'))
        else:
            out[k] = Surface(k, c.v, tris(c.q), c.r, paints[k])
    K, foot = M[h.names.index('foot.R')], outfit.foot(b, SOLE[who])
    out['shoe.R'] = Surface('shoe.R', foot.v @ K[:3, :3].T + K[:3, 3], foot.f, foot.v, paints['shoe.R'], foot.n @ K[:3, :3].T)
    for k, make in suit.items():
        out[k].suit = make
    return b, out


def paint_head(m):
    """Skin and, in alpha, how much of a spot is skin and not short hair or the roots of long hair: the shader knows the colour of that."""
    male = m.who == 'nam'

    def on(d):
        c, _ = paint_skin(m, d[:, :3], d[:, 3:])
        inside = hair.grown(m.local(d[:, :3]), m.who) + 2.0 * noise(d[:, :3], 0.004, 21) + 1.2 * noise(d[:, :3], 0.0012, 22)
        k = smoothstep(-2, 14, inside) * 0.95 if male else smoothstep(-4, 12, inside) * 0.95
        # Hairs begin one by one: over the forehead they are combed back, at the sides down and back.
        x, y, z = d[:, :3].T
        front = smoothstep(62, 40, hair.bearing(m.local(d[:, :3])))
        one = front * noise(d[:, :3] * (1, 0.10, 0.10), 0.0009, 24) + (1 - front) * noise(np.c_[0.2 * x, 0.65 * y - 0.75 * z, 0.10 * (0.75 * y + 0.65 * z)], 0.0010, 23)
        k = np.clip(k * (1 + (0.55 * front + 0.30 * (1 - front)) * one), 0, 0.96) * (1 - smoothstep(0.02, 0.10, d[:, 7]))
        return np.c_[c, 1 - k], None
    return on


def figure(male, neutral, again=False):
    """Everything about one of them: the light mesh with uv, its pieces for the skeleton, and the pictures."""
    who = 'nam' if male else 'nu'
    h = body(who)
    M = pose(h, **neutral)
    b, by = garments(h, M, who, again)
    m = Marks(h, who)
    posed = skin(h, M)
    H = M[h.names.index('head')]

    # --- the body in full detail
    quads, flat, vt = base_uv('body')
    rest = h.v[quads].mean(1)
    data = np.c_[h.v, m.area]
    limit = posed.copy()

    def detail(name, on, times, colours):
        used, q = np.unique(quads[on], return_inverse=True)
        q, d = finer(q.reshape(-1, 4), np.c_[posed[used], data[used]], times)
        by[name] = Surface(name, d[:, :3], tris(q), d[:, 3:], colours)
        limit[used] = d[:len(used), :3]
    trunk = ~outfit.is_arm(b, rest)
    detail('head', (rest[:, 2] > b.neck - 0.110) & (np.abs(rest[:, 0]) < 0.15) & trunk, 3, paint_head(m))
    # The hand is a piece of its own in the flat layout; the arm goes on up into the sleeve.
    a, c = flat[:, [0, 1, 2]].ravel(), flat[:, [1, 2, 3]].ravel()
    isle = connected_components(coo_matrix((np.ones(len(a)), (a, c)), (len(vt), len(vt))), False)[1][flat[:, 0]]
    hand = isle == isle[np.argmax(rest[:, 0])]
    arm = (b.sleeve(rest) > b.roll - 0.055) & (rest[:, 0] > 0) & ~hand
    detail('hand', hand | arm, 2, paint.paint_hand(m, h))
    used, q = np.unique(h.groups['helper-r-eye'], return_inverse=True)
    q, r = finer(q.reshape(-1, 4), h.v[used], 2)
    by['eye'] = Surface('eye', r @ H[:3, :3].T + H[:3, 3], tris(q), r, lambda d: (paint_eye(m, 1, d)[0], None))

    # --- light
    low = []
    f0 = tris(np.arange(len(quads) * 4).reshape(-1, 4)).reshape(-1, 3)
    corner, corner_uv = quads.ravel(), flat.ravel()
    side = np.r_[np.arange(len(quads)), np.arange(len(quads))]

    def from_base(which, s, want, layout, keep=None):
        """A piece of the body's own mesh, with its own layout, shaded as the detailed surface `s` is."""
        t = f0[which[side]]
        pair, g = np.unique(corner[t] * (len(vt) + 1) + corner_uv[t], return_inverse=True)
        at, uv = pair // (len(vt) + 1), layout(vt[pair % (len(vt) + 1)])
        v = limit[at]
        n = s.n[cKDTree(s.v).query(v)[1]]
        used, g = thinner(v, g.reshape(-1, 3), n, want, uv, None if keep is None else keep(h.v[at]))
        return v[used], g, n[used], uv[used], at[used]

    def face_layout(uv):
        """The head, with more room for the face than for the back of it."""
        d = (uv - (0.862, 0.485)) / (0.50, 0.50)
        return d / (0.24 + np.linalg.norm(d, axis=1, keepdims=True))
    rims = np.concatenate([e[k] for e in m.eye.values() for k in ('upper', 'lower')])
    lip = np.array([(x, *m.crease(x)) for x in np.linspace(-0.026, 0.026, 25)])

    def fine_spots(p):
        # Lids, lips; the tip of a nose is small and has to stay round.
        return (cKDTree(rims).query(p)[0] < 0.0042 * m.scale) | (cKDTree(lip).query(p)[0] < 0.0052) | (np.linalg.norm(p - m.tip, axis=1) < 0.0085)
    main = (vt[flat].mean(1)[:, 0] > 0.63) & (vt[flat].mean(1)[:, 1] > 0.135) & (rest[:, 2] > b.neck - 0.015) & (np.abs(rest[:, 0]) < 0.15)
    v, f, n, uv, at = from_base(main & (rest[:, 0] > 0), by['head'], 1260 if male else 1210, face_layout, fine_spots)
    v = shut(v, f, h.v[at], m, H)
    # Upright, as large as fits. The two halves of the face meet on the very edge of the picture: there is nothing beside it that could
    # mix into its small versions and draw a line down the face.
    uv = (uv - uv.min(0))[:, ::-1]
    uv *= min(np.array(FACE[2:]) / np.ptp(uv, axis=0))
    middle = np.abs(h.v[at][:, 0]) <= 1e-4
    # Over the crown it runs on in a bow, under the hair.
    line = uv[middle & (uv[:, 0] > uv[:, 0].max() - 8)]
    line = line[np.argsort(line[:, 1])]
    uv = np.c_[np.interp(uv[:, 1], line[:, 1], line[:, 0]) - uv[:, 0], uv[:, 1]] + FACE[:2]
    n = unit(np.c_[np.where(middle, 0, n[:, 0]), n[:, 1:]])
    low.append(Light('head', v, f, KIND['skin'], ('head',), 0.0035, uv, n, mat='skin', part=6))
    low[-1].open = lids(m, at, h.v[at], len(h.v))
    low.append(mirror(low[-1], 'head.L'))
    v, f, n, uv, _ = from_base(hand, by['hand'], 560, lambda uv: uv)
    uv = (uv - uv.min(0)) / np.ptp(uv, axis=0).max() * 236 + (774, 6)
    low.append(Light('hand.R', v, f, KIND['skin'], ('hand',), 0.004, uv, n, mat='skin'))
    low.append(mirror(low[-1], 'hand.L'))
    # Front half of an eyeball.
    round_ = (0.0, 0.40, 0.75, 1.10, 1.50)
    a, k = np.meshgrid(np.linspace(0, 2 * np.pi, 13)[:-1], round_)
    e = m.eye[1]
    d = np.stack([np.sin(k) * np.cos(a), np.cos(k), np.sin(k) * np.sin(a)], -1)
    d = np.r_[d[:1, 0], d[1:].reshape(-1, 3)]
    f = [(0, 1 + (i + 1) % 12, 1 + i) for i in range(12)]
    for j in range(len(round_) - 2):
        f += [t for i in range(12) for t in ((1 + j * 12 + i, 1 + j * 12 + (i + 1) % 12, 13 + j * 12 + (i + 1) % 12), (1 + j * 12 + i, 13 + j * 12 + (i + 1) % 12, 13 + j * 12 + i))]
    f = np.array(f)
    v, n = e['c'] + d * e['r'], d.copy()
    # Pink, from the ball to the inner corner of the lids, which it does not reach by itself.
    ring = 1 + 12 * 2
    for i, w in ((5, 0.45), (6, 1.0), (7, 0.45)):
        for j, to in ((ring + i, (-0.0130, 0.0122, -0.0027)), (ring + 12 + i, (-0.0152, 0.0100, -0.0027))):
            v[j] += (e['c'] + np.array(to) * m.scale - v[j]) * w
            n[j] = unit(n[j] + np.array((0.3, 1.2, 0)) * w)
    if (np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]]) @ d[0]) < 0:
        f = f[:, ::-1]
    uv = EYE[:2] + d[:, [0, 2]] * (1, -1) / np.sin(round_[-1]) * (EYE[2] - 4)
    low.append(Light('eye.R', v @ H[:3, :3].T + H[:3, 3], f, KIND['eye'], ('eye',), 0.002, uv, n @ H[:3, :3].T, mat='eye', part=6))
    low.append(mirror(low[-1], 'eye.L'))
    if not male:
        v, f, n, uv = lashes(m)
        low.append(Light('lash.R', v @ H[:3, :3].T + H[:3, 3], f, KIND['lash'], (), 0, uv * (LASH[2] - 8, LASH[3] - 6) + (LASH[0] + 4, LASH[1] + 3), n @ H[:3, :3].T, mat='hair', part=6))
        # They go down with the edge of the lid.
        low[-1].open = np.repeat(np.array([low[0].open[cKDTree(low[0].v).query(q, k=6)[1]].max() for q in low[-1].v[::3]]), 3)
        low.append(mirror(low[-1], 'lash.L'))

    # Clothes, and the skin beside them: cut open anew.
    pieces = []

    def add(name, v, f, n, of=None, kind=None, want=None, reach=0.005, weight=0.8, mat='skin'):
        if of is None:
            of, (kind, want, reach, weight, mat) = name, PARTS[name]
            want, kind = want[not male], kind if isinstance(kind, str) else kind[not male]
        used, g = thinner(v, f, n, want, weight=0.012 if want > 600 or name == 'boot.R' else 0.02)
        lv, ln = unfold(v[used], g, n[used]) if name in ('jacket', 'trousers', 'vest') else (v[used], n[used])
        if name == 'trousers':
            lv = b.clear(lv)
        if name in ('jacket', 'trousers', 'boot.R'):
            g = rounder(lv, g, ln)
        assert np.isfinite(lv).all() and np.isfinite(ln).all(), name
        pieces.append((name, lv, g, ln, KIND[kind], (of,), reach, weight, mat))

    def add_skin(name, s, own, beside, want, weight):
        """More of the body, next to a piece that has a layout already. It goes on a little way under that one: once both are simplified,
        their edges are no longer the same line."""
        more = beside[cKDTree(limit[np.intersect1d(own, beside)]).query(limit[beside].mean(1))[0] < 0.016]
        cv, cf, ci = take(limit, np.r_[own, more])
        cn = s.n[cKDTree(s.v).query(cv)[1]]
        # Deeper still under the undershirt, which lies close to it.
        deep = 0.0014 * np.isin(ci, more) + 0.0050 * smoothstep(0.012, 0.003, cKDTree(by['shirt'].v).query(cv)[0])
        add(name, cv - cn * deep[:, None], cf, cn, s.name, 'skin', want, 0.007, weight)
    ring = outfit.Ring(by['belt'].v)
    for k in PARTS:
        if k not in by:
            continue
        s = by[k]
        v, f, n = s.v, s.f, s.n
        if k == 'trousers':
            v, n, f = clip(f, -0.018 - ring.above(v), v, n)
        elif k == 'jacket':
            # Nothing of it where the vest hides it for good, nor under the belt; under the roll of a sleeve only its beginning.
            deep = hidden(v, f, [by[q] for q in ('vest', 'collar', 'belt') if q in by])
            sleeve = (b.roll - b.sleeve(s.data)) * (np.linalg.norm(b.elbow - b.arm) + np.linalg.norm(b.wrist - b.elbow)) - 0.024 if male else 1
            v, n, f = clip(f, np.minimum(0.034 - deep, np.where(outfit.on_arm(b, s.data), sleeve, ring.above(v) + 0.018)), v, n)
        add(k, v, f, unit(n))
    base = lambda on: corner[f0[on[side]]]
    if male:
        add_skin('arm.R', by['hand'], base(arm), base(hand), 180, 0.75)
    # Of the trunk what can be seen past the clothes. (The inside of the mouth and of the lids is no part of the face either.)
    chest = np.flatnonzero((isle == np.bincount(isle).argmax()) & trunk & (rest[:, 2] > b.neck - 0.110) & (np.abs(rest[:, 0]) < 0.15))
    far = hidden(limit, tris(quads[chest]), [by[k] for k in ('jacket', 'collar', 'shirt', 'vest') if k in by])[quads[chest]].min(1)
    add_skin('throat', by['head'], base(np.isin(np.arange(len(quads)), chest[far < 0.012])), base(main), 80 if male else 120, 0.9)
    flats, where, done = [], [], []
    for name, v, f, n, kind, of, reach, weight, mat in pieces:
        keep, g, uv, part = (unroll if name == 'boot.R' else charts)(v, f, n)
        assert np.isfinite(uv).all(), name
        L = Light(name, v[keep], g, kind, of, reach, np.zeros((len(keep), 2)), n[keep], mat=mat)
        done.append(L)
        s = by[of[0]]
        if hasattr(s, 'suit'):
            L.deep = s.suit(s.data[cKDTree(s.v).query(L.v)[1]]).deep
            L.panels = panelled(L.v, L.f, s)
        for c in range(part.max() + 1):
            i = np.flatnonzero(part == c)
            new = np.full(len(keep), -1)
            new[i] = np.arange(len(i))
            flats.append((uv[i], new[g[part[g[:, 0]] == c]], weight))
            where.append((L, i))
    free = np.ones((SIZE // 4, SIZE // 4), bool)
    free[:(FACE[1] + FACE[3]) // 4 + 2, :(FACE[0] + FACE[2]) // 4 + 2] = False
    free[:129, 127:193] = False                    # the strands of hair
    free[:98 if male else 127, 192:] = False       # hand, eye, lashes
    placed, scale = place(flats, free)
    for (L, i), uv in zip(where, placed):
        L.uv[i] = uv
    low += done + [mirror(L, L.name.replace('.R', '.L')) for L in done if L.name.endswith('.R')]

    # --- hair, combed over the head and what is worn on the shoulders
    on = [by[k] for k in ('jacket', 'collar', 'vest') if k in by]
    at = np.cumsum([0] + [len(s.v) for s in on])
    sk = hair.Skull(posed, quads[rest[:, 2] > b.neck], m.area[:, 4], Piece(np.concatenate([s.v for s in on]), np.concatenate([s.f + k for s, k in zip(on, at)])))
    g = (hair.swept if male else hair.ponytail)(sk, H[:3, :3] @ m.eyes + H[:3, 3], m.size)
    uv = np.c_[516 + g['uv'][:, 0] * 248, 4 + (1 - g['uv'][:, 1]) * 504]
    low.append(Light('hair', g['v'], g['f'], KIND['hair'], (), 0, uv, g['n'], mat='hair', part=6))

    # --- the pictures
    strips = Surface('hair', g['v'], g['f'], g['v'], None, g['n'])
    strips.thin = 0.45                              # light finds its way through hair
    high = list(by.values())
    # What is worn on both sides shades both sides.
    left = [Surface(k, s.v * (-1, 1, 1), s.f[:, ::-1], None, None, s.n * (-1, 1, 1)) for k, s in by.items() if k.endswith('.R') or k == 'hand']
    rgba, relief, ao, use = picture(low, high, [strips, *left], SIZE)
    s = cv2.resize(hair.strands().astype(np.float32), (256, 512), interpolation=cv2.INTER_AREA)
    rgba[0:512, 512:768] = s
    relief[0:512, 512:768] = 0
    ao[0:512, 512:768] = 1
    if not male:
        x, y, w, t = LASH
        rgba[y:y + t, x:x + w], relief[y:y + t, x:x + w], ao[y:y + t, x:x + w] = lash_picture(w, t), 0, 1
    # Softer shadows on the face and in the eyes.
    *mid, r = EYE
    for x, y, w, t in (FACE, (mid[0] - r, mid[1] - r, 2 * r, 2 * r)):
        ao[y:y + t, x:x + w] = 1 - (1 - ao[y:y + t, x:x + w]) * (0.80 if male else 0.62)
    # How open every strand is: its own picture has no room for that, so corners keep it.
    r = np.random.default_rng(5)
    openness, solid = np.zeros(len(g['v'])), together([*high, *left])
    for _ in range(80):
        d = unit(r.normal(size=(len(g['v']), 3)) + g['n'] * 1.2)
        free_ = np.ones(len(d))
        for q in (solid, strips):
            hit = q.scene.run((g['v'] + g['n'] * 0.004).astype(np.float32), d.astype(np.float32), dists=np.full(len(d), 0.4, np.float32), query='OCCLUDED')
            free_ = np.where(hit == 0, free_ * (0.55 if q is strips else 0.0), free_)
        openness += free_
    # No light on the ends that stick in the scalp.
    low[-1].open = np.clip(openness / 80 * 1.25, 0, 1) * np.interp(g['deep'], [0, 0.03, 0.09], [0.30, 0.55, 1])
    print(who, {L.name: len(L.f) for L in low}, 'total', sum(len(L.f) for L in low), f'{scale:.0f} pixels per metre of cloth, {use.mean():.0%} of the picture used', flush=True)
    return h, M, low, rgba, relief, ao
