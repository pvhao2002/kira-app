"""Those who stay what their model is from head to foot: their own body, clothes and shoes, stood up straight by rig.py. What they held in their
hands is taken away, and limbs that had grown into a skirt, into hair or into each other are cut loose. graft.py makes them light."""
from functools import lru_cache

import numpy as np
from scipy.spatial import cKDTree

import rig
from graft import Seen, arm, colours, ease, joints, keep, middles, pieces_of, raw, told, voted, without
from rig import ARM, LEG

# How far from its bones an arm reaches, by how far down (1 elbow, 2 wrist).
THICK = ((0, 0.09), (1, 0.060), (2, 0.050), (2.3, 0.080), (3.5, 0.080))


def cut(m, J, arms, leg, free=0.42, apart=None):
    """Which limb every triangle belongs to, and which corners hold two of them together. arms: what `arm` needs for each side, leg(p, c): what
    belongs to a leg; free: how far down an arm it hangs on the shoulder; apart: triangles that
    no leg hangs on."""
    J = rig.spots(J)
    p, v = middles(m), m['v'].astype(float)
    limb, held = np.zeros(len(p), int), np.ones(len(v), bool)
    for s, k in arms.items():
        limb[arm(m, J, s, **k)] = ARM[s]
        t, far = rig.down(v, J, 'arm', s)
        held &= ~((far < 0.13) & (t > free))
    far = {s: rig.down(p, J, 'leg', s)[1] for s in 'LR'}
    k = leg(p, colours(m)) & (limb == 0)
    limb[k] = np.where(far['L'] < far['R'], LEG['L'], LEG['R'])[k]
    # An even cut, whatever colour a single triangle has.
    limb = voted(m['f'], limb, int(np.clip(len(p) / 60000, 2, 24)))
    k = limb >= LEG['L']
    inside, outside = np.zeros((2, len(v)), bool)
    inside[m['f'][k].ravel()], outside[m['f'][~k].ravel()] = True, True
    loose = np.zeros(len(v), bool)
    if apart is not None:
        loose[m['f'][apart & ~k].ravel()] = True
    # What closes a trunk where legs come out of it would lie right behind a skirt.
    m = rig.parted(m, limb, held & ~(inside & (~outside | loose)), J['hip'][2] + 0.07)
    # Shreds of what was cut hang in the air.
    c = pieces_of(m['f'])
    m = keep(m, np.bincount(c)[c] > len(c) * 0.004)
    of = np.zeros(len(m['v']), int)
    of[m['f'].ravel()] = np.repeat(m['shell'], 3)
    return {**m, 'of': of}


def standing(name, m, J, kind, hair=None, first=None, later=None, tall=None, mended=None, names=(), W=None, **how):
    """What graft.light needs: the model upright with its shares of rig.NAMES, its joints, and what its parts are (`kind`, see Seen). hair(p, c): which
    triangles are hair; first(m, J, W), later(m, J, W): other shares for standing up and for walking;
    mended(m, J): what is done to it in the end; names: what every triangle is, where the model says so itself;
    W: the shares, where Blender cannot find them."""
    lock = None
    if hair is not None:
        lock = np.zeros(len(m['v']), bool)
        lock[m['f'][hair(middles(m), colours(m)) & (m['shell'] == 0)].ravel()] = True
    if W is None:
        W = rig.tied(name, m, J, no=rig.own(rig.spots(J)) if 'of' in m else None, hair=lock)
    m, J = rig.stood(m, J, W if first is None else first(m, J, W), **how)
    if tall:
        k = tall / m['v'][:, 2].max()
        m, J = {**m, 'v': (m['v'] * k).astype(np.float32)}, {q: at * k for q, at in J.items()}
    if later is not None:
        W = later(m, J, W).astype(np.float32)
    m = {**m, 'W': W}
    if mended is not None:
        m = mended(m, J)
    return m, J, told(name, J, kind, names)


def kept(m, those):
    """graft.keep for a model that stands."""
    used = np.unique(m['f'][those])
    return {**keep(m, those), 'of': m['of'][used], 'W': m['W'][used]}


def more(m, v, f, c, shell, W):
    """With these corners and triangles; c: light at every corner of a triangle."""
    n, k = len(m['v']), len(f)
    return {**m, 'v': np.r_[m['v'], v.astype(np.float32)], 'f': np.r_[m['f'], f + n], 'uv': np.r_[m['uv'], np.zeros((k, 3, 2), np.float32)], 'which': np.r_[m['which'], np.zeros(k, int)],
            'c': np.r_[m.get('c', np.full((n and len(m['f']), 3, 3), np.nan, np.float32)), c.astype(np.float32)], 'shell': np.r_[m['shell'], np.full(k, shell)], 'of': np.r_[m['of'], np.full(len(v), shell)], 'W': np.r_[m['W'], W.astype(np.float32)]}


def lined(m, a, b, shell, step=0.005, around=96, deep=0.03, rough=(9, 15), only=None, off=None):
    """Closes the holes where something had lain on a body or a limb: a smooth skin right under the old one, from place a to place b, only where the
    old one is missing. Its colour comes from around the hole. deep: what lies that much further in is no surface but the far side of a hole;
    only(p): which places may be closed; off: what stands off further than that is a shred and goes."""
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh
    from scipy.ndimage import distance_transform_edt, median_filter
    a, b = np.array(a, float), np.array(b, float)
    down = rig.unit(b - a)
    e1 = rig.unit(np.cross(down, (1.0, 0, 0)))
    e2 = np.cross(down, e1)
    mine = np.flatnonzero(m['shell'] == shell)
    f = m['f'][mine]
    rows = int(np.linalg.norm(b - a) / step) + 1
    angle, t = np.arange(around) / around * 2 * np.pi, np.linspace(0, 1, rows)
    out = np.cos(angle)[:, None] * e1 + np.sin(angle)[:, None] * e2
    mid = a + (b - a) * t[:, None]
    o = (mid[:, None] + out[None] * 0.5).reshape(-1, 3)
    d = np.tile(-out, (rows, 1))
    scene = rtcs.EmbreeScene()
    TriangleMesh(scene, m['v'][f].astype(np.float32))
    hit = scene.run(o.astype(np.float32), d.astype(np.float32))
    v = m['v'].astype(float)[f[hit]]
    n = np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0])
    far = ((v[:, 0] - o) * n).sum(1) / np.where(np.abs((d * n).sum(1)) < 1e-15, 1e-15, (d * n).sum(1))
    r = (0.5 - far).reshape(rows, around)
    good = ((hit >= 0) & ((d * n).sum(1) < 0)).reshape(rows, around) & (r > 0.02)
    tone = (colours(m, mine[hit]) ** 2.2).reshape(rows, around, 3)

    def filled(q, good):
        """What is missing comes from the nearest, then evens out."""
        wide = np.tile(good, (1, 3))
        i, j = distance_transform_edt(~wide, return_distances=False, return_indices=True)
        q = np.tile(q, (1, 3) + (1,) * (q.ndim - 2))[i, j][:, around:2 * around]
        for _ in range(600):
            up, low = np.concatenate((q[:1], q[:-1])), np.concatenate((q[1:], q[-1:]))
            even = (up + low + np.roll(q, 1, 1) + np.roll(q, -1, 1)) / 4
            q = np.where(good.reshape(good.shape + (1,) * (q.ndim - 2)), q, even)
        return q
    for _ in range(2):
        level = median_filter(np.tile(filled(r, good), (1, 3)), rough, mode='nearest')[:, around:2 * around]
        good &= (r - level > -deep) & (r - level < (deep if off is None else off))
    if off is not None:
        q = middles(m)[mine] - a
        t_ = q @ down
        x, y = np.arctan2(q @ e2, q @ e1) / (2 * np.pi) * around, t_ / step
        i, j = np.clip(np.round(y).astype(int), 0, rows - 1), np.round(x).astype(int) % around
        shred = (y >= 0) & (y <= rows - 1) & (np.linalg.norm(q - t_[:, None] * down, axis=1) > level[i, j] + off)
        if only is not None:
            shred &= only(q + a)
        there = np.ones(len(m['f']), bool)
        there[mine[shred]] = False
        print('   shreds', int(shred.sum()), flush=True)
        m = kept(m, there)
    lost = ~good
    if only is not None:
        lost &= only((mid[:, None] + out[None] * level[..., None]).reshape(-1, 3)).reshape(rows, around)
    r = filled(r, good)
    near = distance_transform_edt(np.tile(~lost, (1, 3)))[:, around:2 * around], distance_transform_edt(~np.tile(lost, (1, 3)))[:, around:2 * around]
    tone = filled(tone, good & (near[1] > 2))
    r = r - 0.0035 * np.clip(near[1] / 2, 0, 1)
    p = (mid[:, None] + out[None] * r[..., None]).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(rows - 1), np.arange(around), indexing='ij')
    q = np.stack([i * around + j, i * around + (j + 1) % around, (i + 1) * around + (j + 1) % around, (i + 1) * around + j], 2)
    q = q[(near[1][:-1] < 3.5) | (near[1][1:] < 3.5)]
    g = np.r_[q[:, [0, 1, 2]], q[:, [0, 2, 3]]]
    if not len(g):
        return m
    if (np.cross(p[g[0, 1]] - p[g[0, 0]], p[g[0, 2]] - p[g[0, 0]]) * d[g[0, 0]]).sum() > 0:
        g = g[:, ::-1]
    used, g = np.unique(g, return_inverse=True)
    own_ = np.flatnonzero(m['of'] == shell)
    far, at = cKDTree(m['v'][own_]).query(p[used], k=12)
    w = 1 / (far + 0.004)
    W = (m['W'][own_[at]] * w[..., None]).sum(1) / w.sum(1)[:, None]
    print('   lined', len(g) // 3, 'triangles for', int(lost.sum()), 'spots of', lost.size, flush=True)
    return more(m, p[used], g.reshape(-1, 3), tone.reshape(-1, 3)[used][g.reshape(-1, 3)], shell, W)


@lru_cache
def free_hands():
    """Hands of the free body, hanging by themselves."""
    import folk
    from graft import own

    def wear(b):
        folk.shoes(b, 'leather', 0xe9ded0, 0xc9b9a6)
        folk.shirt(b, 0xe9b9b9, sleeve=0.34)
        folk.skirt(b, 0xe9b9b9, b.knee + 0.10)
    m, J, what = own(dict(body=dict(tall=0.21, slim=0.42)), wear, 0xe6bfa4, 1.68)
    return keep(m, what == 'skin'), rig.spots(J)


def tinted(m, bad, good, many=40):
    """Triangles bad have the colour of the good ones around them."""
    good, bad = np.flatnonzero(good & ~bad), np.flatnonzero(bad)
    if not len(bad):
        return m
    p, c = middles(m), colours(m)
    near = cKDTree(p[good]).query(p[bad], k=many)[1]
    tone = m.get('c', np.full((len(p), 3, 3), np.nan, np.float32)).copy()
    tone[bad] = np.median(c[good][near], 1)[:, None] ** 2.2
    return {**m, 'c': tone}


def shaved(m, J, s, a, b, wide=1.18):
    """What stands off an arm between a and b (how far down it) goes: a strap that had slipped down; the arm is closed under it."""
    t, far = rig.down(middles(m), J, 'arm', s)
    mine = m['shell'] == ARM[s]
    at = np.arange(a - .15, b + .15, .05)
    usual = [np.median(far[mine & (np.abs(t - q) < .05)]) for q in at]
    # A strap goes all around: how wide an arm is there shows above and below it.
    smooth = np.polyval(np.polyfit(at, usual, 2, w=1 / np.maximum(usual, .01) ** 2), t)
    m = kept(m, ~(mine & (t > a) & (t < b) & (far > smooth * wide)))
    joint = J[f'lowerarm01.{s}']
    m = lined(m, J[f'upperarm01.{s}'] * (1 - a) + joint * a, joint, ARM[s], deep=.012) if a < 1 else m
    return lined(m, joint, J[f'wrist.{s}'] * (b - 1) + joint * (2 - b), ARM[s], deep=.012) if b > 1.1 else m


def apart(m, J, s):
    """What of the trunk stands out of the arm goes."""
    t, far = rig.down(middles(m), J, 'arm', s)
    return kept(m, ~((m['shell'] == 0) & (t > .24) & (t < 1) & (far < .075)))


def sleek(m, J, s, a, b, turns=40, step=.03, more_=0.0, only=None):
    """An arm between a and b (how far down it) as one smooth skin: as wide in every direction as what is there and more_ metres, in the colour of what is there."""
    way = np.array([J[f'upperarm01.{s}'], J[f'lowerarm01.{s}'], J[f'wrist.{s}']])
    axis = lambda t: np.stack([np.interp(t, (0, 1, 2), way[:, k]) for k in range(3)], -1)
    ahead = lambda t: (lambda d: d / np.linalg.norm(d, axis=-1, keepdims=True))(axis(np.minimum(t + .25, 2)) - axis(np.maximum(t - .25, 0)))

    def across(t):
        d = ahead(t)
        u = np.array([0, 1.0, 0]) - d * d[..., 1:2]
        u /= np.linalg.norm(u, axis=-1, keepdims=True)
        return u, np.cross(d, u)
    p, c = middles(m), colours(m) ** 2.2
    mine = m['shell'] == ARM[s]
    t = rig.down(p, J, 'arm', s)[0]
    near = mine & (t > a - .15) & (t < b + .15)
    u, w = across(t[near])
    o = p[near] - axis(t[near])
    x, y = (o * u).sum(1), (o * w).sum(1)
    far, turn = np.hypot(x, y), (np.arctan2(y, x) / (2 * np.pi) % 1) * turns
    # It begins a little earlier than the old skin ends: no gaps between the two.
    rows = np.linspace(a - .08, b, int(round((b - a + .08) / step)) + 1)
    r = np.full((len(rows), turns), np.nan)
    for i, q in enumerate(rows):
        k = np.abs(t[near] - q) < .06
        for j in range(turns):
            z = k & (np.abs((turn - j + turns / 2) % turns - turns / 2) < 2)
            if z.sum() > 3:
                r[i, j] = np.median(far[z])
        have = np.flatnonzero(~np.isnan(r[i]))
        r[i] = np.interp(np.arange(turns), have, r[i, have], period=turns) if len(have) > turns / 5 else np.nan
    have = np.flatnonzero(~np.isnan(r[:, 0]))
    r = np.stack([np.interp(np.arange(len(rows)), have, r[have, j]) for j in range(turns)], 1)
    for _ in range(10):
        r = (np.roll(r, 1, 1) + 2 * r + np.roll(r, -1, 1)) / 4
        r[1:-1] = (r[:-2] + 2 * r[1:-1] + r[2:]) / 4
    there = mine & (t > a + .02) & (t < b - .02) & (True if only is None else only(colours(m)))
    r, c, p, m = r + more_, c[there], p[there], kept(m, ~(mine & (t > a) & (t < b)))
    u, w = across(rows)
    n = np.arange(turns) / turns * 2 * np.pi
    v = (axis(rows)[:, None] + r[..., None] * (np.cos(n)[:, None] * u[:, None] + np.sin(n)[:, None] * w[:, None])).reshape(-1, 3)
    i, j = (g.ravel() for g in np.meshgrid(np.arange(len(rows) - 1), np.arange(turns), indexing='ij'))
    q = np.array([i * turns + j, i * turns + (j + 1) % turns, (i + 1) * turns + (j + 1) % turns, (i + 1) * turns + j]).T
    f = np.r_[q[:, [0, 2, 1]], q[:, [0, 3, 2]]]
    mid = v[f].mean(1)
    if (np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]) * (mid - axis(rows)[f[:, 0] // turns])).sum() < 0:
        f = f[:, ::-1]
    tone = np.median(c[cKDTree(p).query(mid, k=60)[1]], 1)
    held = np.flatnonzero(m['of'] == ARM[s])
    W = m['W'][held][cKDTree(m['v'][held]).query(v, k=20)[1]].mean(1)
    return more(m, v, f, np.repeat(tone[:, None], 3, 1), ARM[s], W)


def mirrored(m, J, s, too=lambda p: np.zeros(len(p), bool), no=lambda c: np.zeros(len(c), bool), less=(.045, 0, .06)):
    """The arm s on the other side as well, and what of the trunk is `too`, over what is there; no: not triangles of these colours; less: by how
    much of the trunk less goes than comes."""
    o = 'LR'['RL'.index(s)]
    arm = np.flatnonzero((m['shell'] == ARM[s]) | (m['shell'] == 0) & too(middles(m)) & ~no(colours(m)))
    used, f = np.unique(m['f'][arm], return_inverse=True)
    over = np.array((J['upperarm01.L'][0] + J['upperarm01.R'][0], 0, 0))
    v = m['v'][used] * (-1, 1, 1) + over
    J.update({k[:-1] + o: J[k] * (-1, 1, 1) + over for k in list(J) if k[-2:] == '.' + s and k[:-2] in ('upperarm01', 'lowerarm01', 'wrist', 'finger3-1')})
    swap = [rig.NAMES.index(n[:-1] + 'LR'['RL'.index(n[-1])] if n[-2:] in ('.L', '.R') else n) for n in rig.NAMES]
    W, same = m['W'][used][:, swap], {k: m[k][arm] if k == 'which' else m[k][arm][:, ::-1] for k in ('uv', 'which', 'c')}
    shell = np.where(m['shell'][arm] == ARM[s], ARM[o], 0)
    m = kept(m, (m['shell'] != ARM[o]) & ~((m['shell'] == 0) & too(middles(m) * (-1, 1, 1) + over - less) & ~no(colours(m))))
    old = len(m['f'])
    m = more(m, v, f.reshape(-1, 3)[:, ::-1], same['c'], ARM[o], W)
    m['shell'][old:], m['of'][-len(v):] = shell, np.where(np.isin(np.arange(len(v)), f.reshape(-1, 3)[shell > 0]), ARM[o], 0)
    for k in ('uv', 'which'):
        m[k][old:] = same[k]
    return m


def ringed(m, k, at, half=.012, turns=128, share=75):
    """How wide triangles k are around height at, in every direction: the middle, the radii."""
    p = middles(m)
    k = k & ring(p, at, half)
    mid = np.percentile(p[k][:, :2], (2, 98), 0).mean(0)
    turn = (np.arctan2(p[k, 1] - mid[1], p[k, 0] - mid[0]) / (2 * np.pi) + 0.5) * turns
    r = np.hypot(p[k, 0] - mid[0], p[k, 1] - mid[1])
    far = [np.abs((turn - i + turns / 2) % turns - turns / 2) < 3 for i in range(turns)]
    out = np.array([np.percentile(r[q], share) if q.any() else np.nan for q in far])
    there = np.flatnonzero(~np.isnan(out))
    out = np.interp(np.arange(turns), there, out[there], period=turns)
    for _ in range(4):
        out = (np.roll(out, 1) + 2 * out + np.roll(out, -1)) / 4
    return mid, out


def banded(m, mid, r, z, tone=None):
    """A tube of cloth around the trunk through the heights z; r: how wide it is there, for every height and every direction. tone: one colour, or
    one for every direction."""
    turns = r.shape[1]
    a = (np.arange(turns) / turns - 0.5) * 2 * np.pi
    v = np.stack([mid[0] + r * np.cos(a), mid[1] + r * np.sin(a), np.repeat(z[:, None], turns, 1)], -1).reshape(-1, 3)
    i, j = (g.ravel() for g in np.meshgrid(np.arange(len(z) - 1), np.arange(turns), indexing='ij'))
    f = np.array([i * turns + j, i * turns + (j + 1) % turns, (i + 1) * turns + (j + 1) % turns, (i + 1) * turns + j]).T
    f = np.r_[f[:, [0, 2, 1]], f[:, [0, 3, 2]]]
    held = np.flatnonzero(~np.isin(m['of'], tuple(ARM.values())))
    W = m['W'][held][cKDTree(m['v'][held]).query(v, k=30)[1]].mean(1)
    tone = np.broadcast_to(tone, (turns, 3))[f[:, 0] % turns]
    return more(m, v, f, np.repeat(tone[:, None], 3, 1), 0, W)


def skirted(m, top, end, turns=128, rows=16):
    """The torn end of a skirt anew: from height top on it goes straight down to height end, as wide as it is up there."""
    p, c = middles(m), colours(m)
    low = m['v'][m['f']][:, :, 2]
    trunk = ~np.isin(m['shell'], tuple(ARM.values()))
    mid, r = ringed(m, trunk, top + .012, turns=turns)
    torn = trunk & (low.max(1) < top) & (low.min(1) > end - .004)
    over = trunk & (low.max(1) >= top) & (low.min(1) > end - .004)
    # Its colour goes on, too: what is above, without the shadow of single folds and without the skin inside.
    near = trunk & ring(p, top + .05, .035) & (c.max(1) - c.min(1) < c.max(1) * .22)
    turn = (np.arctan2(p[near, 1] - mid[1], p[near, 0] - mid[0]) / (2 * np.pi) + 0.5) * turns
    tone = np.array([np.median(c[near][np.abs((turn - i + turns / 2) % turns - turns / 2) < 8], 0) for i in range(turns)]) ** 2.2
    for _ in range(30):
        tone = (np.roll(tone, 1, 0) + 2 * tone + np.roll(tone, -1, 0)) / 4
    m = hemmed(kept(m, ~torn), over[~torn], top)
    return banded(m, mid, np.repeat(r[None], rows, 0), np.linspace(top + .006, end, rows), tone)


def limber(m, J, sides='LR', times=300):
    """Elbows that were bent are smooth when the arm hangs down."""
    v = m['v']
    for s in sides:
        t = rig.down(v, J, 'arm', s)[0]
        v = rig.eased(v, m['f'], (m['of'] == ARM[s]) * (1 - ease(.10, .30, np.abs(t - 1))), times)
    return {**m, 'v': v}


def handed(m, J, sides='LR', start=1.94, tone=None):
    """Whole hands instead of those that held something, as wide and as light as the wrists they come to."""
    theirs, K = free_hands()
    for s in sides:
        p, q = middles(m), middles(theirs)
        t, far = rig.down(p, J, 'arm', s)
        u, wide = rig.down(q, K, 'arm', s)
        mine = m['shell'] == ARM[s]
        ring, thin = mine & (t > start - 0.12) & (t < start - 0.01), (wide < 0.06) & (u > start - 0.12) & (u < start - 0.01)
        c = np.median(colours(m)[ring], 0) if tone is None else np.array(tone)
        c = c ** 2.2 / (np.median(colours(theirs)[thin], 0) ** 2.2)
        size = np.median(far[ring]) / np.median(wide[thin])
        a, b = rig.unit(K[f'wrist.{s}'] - K[f'lowerarm01.{s}']), rig.unit(J[f'wrist.{s}'] - J[f'lowerarm01.{s}'])
        x, z = np.cross(a, b), a @ b
        X = np.array([[0, -x[2], x[1]], [x[2], 0, -x[0]], [-x[1], x[0], 0]])
        turn = np.eye(3) + X + X @ X / (1 + z)
        hand = np.flatnonzero((u > start - 0.05) & (wide < 0.15))
        used, g = np.unique(theirs['f'][hand], return_inverse=True)
        v = theirs['v'][used].astype(float)
        u = rig.down(v, K, 'arm', s)[0]
        # Around the bone as wide as the arm it comes to; the fingers keep their size.
        o, k = q[thin].mean(0), 1 + (size * 0.98 - 1) * (1 - ease(start, 2.35, u))
        r = v - o
        along_ = (r @ a)[:, None] * a
        v = (along_ + (r - along_) * k[:, None]) @ turn.T + p[ring].mean(0) + b * ((J[f'wrist.{s}'] - p[ring].mean(0)) @ b - (K[f'wrist.{s}'] - o) @ a)
        W = np.zeros((len(v), m['W'].shape[1]))
        share = ease(1.86, 2.10, u)
        W[:, rig.NAMES.index(f'wrist.{s}')], W[:, rig.NAMES.index(f'lowerarm01.{s}')] = share, 1 - share
        print('   hand', s, len(hand), 'triangles, wrist', round(float(size), 2), 'colour', c.round(2), flush=True)
        # The old hand, and what of it stood off before the wrist.
        m = kept(m, ~(mine & ((t > start) | ((t > 1.6) & (far > 1.5 * np.median(far[ring])) | (t > 1.8) & (far > 1.25 * np.median(far[ring]))))))
        m = more(m, v, g.reshape(-1, 3), np.clip(theirs['c'][hand] * c, 0, 0.95), ARM[s], W)
    return m


def ironed(m, spots, wide, broad=None):
    """Around these places on the front cloth lies smooth, as a stiffer one would: colour goes on from what lies `wide` around them, shape from
    what lies `broad` around."""
    broad = broad or wide
    from scipy.interpolate import RBFInterpolator
    v, f = m['v'].astype(float), m['f']
    c = m.get('c', np.full((len(f), 3, 3), np.nan, np.float32)).copy()
    p = middles(m)
    n = rig.unit(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]))
    for x, z in spots:
        all_ = np.flatnonzero(np.hypot(p[:, 0] - x, p[:, 2] - z) < broad * 1.6)
        t = all_[n[all_, 1] > 0.05]
        # The front of her alone, not what hangs before or behind it.
        tone = colours(m, t)
        t = t[np.abs(tone - np.median(tone, 0)).max(1) < 0.16]
        part = pieces_of(f[t])
        t = t[part == np.bincount(part).argmax()]
        used = np.unique(f[t])
        far = np.hypot(v[used, 0] - x, v[used, 2] - z)
        ring = used[far > broad]
        ring = ring[::max(1, len(ring) // 500)]
        level = RBFInterpolator(v[ring][:, ::2], v[ring, 1], smoothing=1e-6)
        # Whatever lies near the new front goes with it, be it dark or turned away.
        free = np.unique(f[all_])
        far = np.hypot(v[free, 0] - x, v[free, 2] - z)
        off = level(v[free][:, ::2]) - v[free, 1]
        k = (far < broad * 1.2) & (np.abs(off) < 0.05)
        v[free[k], 1] += off[k] * (1 - ease(broad * .85, broad * 1.2, far[k]))
        far = np.hypot(p[t, 0] - x, p[t, 2] - z)
        ring = t[far > wide]
        ring = ring[::max(1, len(ring) // 500)]
        tint = RBFInterpolator(p[ring][:, ::2], colours(m, ring) ** 2.2, smoothing=1e-3)
        k = all_[np.abs(level(p[all_][:, ::2]) - p[all_, 1]) < 0.015]
        far = np.hypot(p[k, 0] - x, p[k, 2] - z)
        k, far = k[far < wide * 1.4], far[far < wide * 1.4]
        tone = colours(m, k) ** 2.2
        c[k] = (tone + (np.clip(tint(p[k][:, ::2]), 0, 1) - tone) * (1 - ease(wide, wide * 1.4, far))[:, None])[:, None]
        print('   ironed', len(k), 'triangles', flush=True)
    return {**m, 'v': v.astype(np.float32), 'c': c}


def gains(m, k, tone, share, rounds=150):
    """How much lighter the corners of triangles k have to be without the shadows that were painted into them: what is wide and dark goes towards
    `tone` as far as share says, what is small stays."""
    v, f = m['v'], m['f'][k]
    c, A = colours(m)[k] ** 2.2, rig.evened(f, len(v))
    low, many = np.zeros((len(v), 3), np.float32), np.zeros(len(v), np.float32)
    np.add.at(low, f.ravel(), np.repeat(c, 3, 0))
    np.add.at(many, f.ravel(), 1)
    low /= np.maximum(many, 1)[:, None]
    for _ in range(int(min(rounds, len(m['f']) / 5000))):
        low = low * 0.3 + (A @ low) * 0.7
    # Next to nothing is left of what lay in the dark: more of it is made anew.
    tell = np.clip((low @ (0.3, 0.6, 0.1)) / (np.float32(tone) ** 2.2 @ (0.3, 0.6, 0.1)), 0, 1)
    share = share + (0.95 - share) * np.clip(1 - tell / 0.45, 0, 1)
    return np.minimum(np.float32(tone) ** 2.2 / np.maximum(low, 0.004), 40)[f] ** share[f][..., None]


def lit(m, k, tone, share):
    out = m.get('c', np.full((len(m['f']), 3, 3), np.nan, np.float32)).copy()
    out[k] = np.minimum(colours(m)[k][:, None] ** 2.2 * gains(m, k, tone, share), 0.95)
    return {**m, 'c': out}


def nem():
    m = raw('nem', '36__yu_i_nem_wse.glb', 1.70)
    J = joints(neck=(.03, 0, 1.43), head=(.032, .03, 1.505), waist=(.03, .02, 1.08), chest=(.03, 0, 1.22), eye_R=(.062, .115, 1.555), eye_L=(-.002, .115, 1.555),
               upperarm_R=(.17, -.01, 1.385), lowerarm_R=(.195, -.03, 1.125), wrist_R=(.23, .02, .905), hand_R=(.225, .05, .80), upperarm_L=(-.115, -.005, 1.385), lowerarm_L=(-.135, .045, 1.125), wrist_L=(-.22, .135, .935), hand_L=(-.225, .155, .85),
               upperleg_R=(.10, .01, .89), lowerleg_R=(.065, .09, .575), foot_R=(.025, .115, .13), toe_R=(.01, .19, .025), upperleg_L=(-.045, -.015, .89), lowerleg_L=(-.03, -.03, .575), foot_L=(-.02, -.14, .15), toe_L=(-.01, -.11, .02))
    p, c = middles(m), colours(m)
    # Her bag.
    m = without(m, (p[:, 0] < -.15) & (p[:, 2] < .955) & (p[:, 2] > .8) & ((c.max(1) < .2) & (p[:, 1] < .18) | (p[:, 0] > -.206) & (p[:, 1] < .2)))
    p, c = middles(m), colours(m)
    look = Seen(p, c)
    dress = (look.hue < 0.235) & (look.sat < 0.24) & (look.v > 0.5) & (p[:, 2] < 1.20)
    arms = dict(L=dict(at=(-.105, 0, 1.38), way=(-1, 0, -.15), thick=((0, .09), (.35, .054), (.7, .046), (1, .050), (2, .045), (2.3, .075), (3.5, .075)), no=dress),
                R=dict(at=(.16, 0, 1.38), way=(1, 0, -.15), thick=((0, .09), (.35, .062), (.7, .050), (1, .045), (2, .036), (2.3, .050), (3.5, .050)), no=dress))
    hand = np.linalg.norm(p - J['hand.R'], axis=1) < .11
    m['c'] = np.full((len(p), 3, 3), np.nan, np.float32)
    for k, near in ((hand & (p[:, 2] > .815), dress), (hand & (p[:, 2] <= .815), (p[:, 2] < .78) & (p[:, 2] > .70) & (p[:, 0] > .09))):
        off = rig.down(p, rig.spots(J), 'arm', 'R')[1] > .036
        m['c'][k & off & (look.sat > .40)] = np.median(c[near], 0) ** 2.2
    m = ironed(m, ((.146, 1.254), (-.073, 1.250)), 0.034, 0.052)
    m = cut(m, J, arms, lambda p, c: (p[:, 2] < .80) & (c[:, 1] > c[:, 2]))

    def kind(s):
        cloth, dark = s.hue < 0.235, s.v < 0.36
        s.is_('hair', dark & ((s.z > 1.475) | (s.z > 1.31) & (s.y < 0.06) & (s.x < 0) | (s.z > 1.23) & (np.abs(s.x + 0.10) < 0.065)) | (s.z > 1.62) & ((s.y < 0.05) | (s.v < 0.55)) | (s.z > 1.50) & (s.y < 0.0))
        s.is_('head', s.z > 1.462)
        s.is_('neck', (s.z > 1.395) & (np.abs(s.x) < 0.075))
        # The seam of her sleeves, whatever colour lies there: between two rows of `sleek`, or it has teeth.
        s.is_('top', s.limb & (s.down < np.where(s.shell == ARM['L'], 0.535, 0.615)))
        s.is_('arms', s.limb)
        s.is_('shoes', (s.z < 0.20) & ((s.hue > 0.39) | (s.z < 0.05)))
        s.is_('legs', (s.shell >= LEG['L']) & (s.z < 0.80) | (s.z < 0.6))
        s.is_('trousers', s.z < 1.05)
        s.is_('top', cloth | (s.z < 1.18) | (s.y > 0) & (s.z < 1.275) | (s.y > -.03) & (np.abs(s.x) > .085) & (s.z < 1.33))
        s.is_('chest', True)

    def mended(m, J):
        # Where her hand and her bag lay on hip and thigh.
        m = lined(m, (0, 0, .835), (0, -.01, 1.33), 0, only=lambda p: (p[:, 0] > .09) & (p[:, 2] < 1.17), off=.010, rough=(15, 25))
        m = lined(m, J['upperleg01.R'] - (0, 0, .03), J['lowerleg01.R'], LEG['R'], only=lambda p: p[:, 2] > .70, deep=.012, rough=(17, 31))
        # Her hem was torn where her hand lay on it.
        m = skirted(m, .852, .788)
        # Her sleeves were torn, too, and her dress stood out of them.
        for s in 'LR':
            m = apart(m, J, s)
        for s, end in (('L', .52), ('R', .60)):
            m = sleek(sleek(m, J, s, end, 1.45), J, s, .20, end + .02, more_=.003, only=lambda c: (c.max(1) - c.min(1) < c.max(1) * .22) & (c.max(1) > .6))
        return handed(m, J)
    return standing('nem', m, J, kind, mended=mended, hair=lambda p, c: (c.max(1) < 0.36) & (p[:, 2] > 1.31) & ((p[:, 2] > 1.475) | (p[:, 1] < 0.09) & (p[:, 0] < 0.01)))


def singer():
    m = raw('singer', '38__singing_wse_girl.glb', 1.70)
    J = joints(neck=(.045, -.115, 1.455), head=(.055, -.095, 1.525), waist=(.06, -.08, 1.12), chest=(.03, -.09, 1.25), eye_R=(.099, -.025, 1.572), eye_L=(.035, -.025, 1.572),
               upperarm_R=(.165, -.10, 1.385), lowerarm_R=(.345, -.015, 1.195), wrist_R=(.345, .09, 1.385), hand_R=(.33, .12, 1.48), upperarm_L=(-.125, -.15, 1.405), lowerarm_L=(-.25, -.235, 1.215), wrist_L=(-.41, -.12, 1.35), hand_L=(-.44, -.08, 1.42),
               upperleg_R=(.20, -.09, .92), lowerleg_R=(.225, -.045, .59), foot_R=(.305, -.105, .195), toe_R=(.32, .01, .125), upperleg_L=(.03, -.10, .885), lowerleg_L=(-.175, -.09, .605), foot_L=(-.20, -.155, .195), toe_L=(-.235, -.04, .125))
    # The microphone, but for what her fist hides.
    p = middles(m)
    a, b, fist = np.array((.250, 0, 1.505)), np.array((.462, .285, 1.38)), np.array((.335, .10, 1.455))
    way = rig.unit(b - a)
    t = (p - a) @ way
    m = without(m, (np.linalg.norm(p - a - t[:, None] * way, axis=1) < .05) & (np.abs(t - (fist - a) @ way) > .05) & (t > -.06))
    p, c = middles(m), colours(m)
    t = (p - a) @ way
    white = (np.linalg.norm(p - a - t[:, None] * way, axis=1) < .035) & (c.max(1) - c.min(1) < .10) & (np.linalg.norm(p - fist, axis=1) < .09)
    m['c'] = m.get('c', np.full((len(p), 3, 3), np.nan, np.float32))
    m['c'][white] = np.float32((0.86, 0.66, 0.65)) ** 2.2
    hair = (c[:, 1] < c[:, 0] * .5) & (p[:, 2] > 1.2)
    arms = dict(L=dict(at=(-.12, -.15, 1.40), way=(-1, 0, -.5), thick=THICK, no=hair), R=dict(at=(.165, -.1, 1.385), way=(1, .3, -.4), thick=THICK, no=hair))
    m = cut(m, J, arms, lambda p, c: p[:, 2] < .62)

    def kind(s):
        s.is_('hair', (s.z > 1.20) & (s.g < s.r * 0.45) & (s.y < 0.03) & (s.z + s.y * 0.5 > 1.2) | (s.z > 1.655) & ((s.y < 0.02) | (s.v < 0.55)) | (s.z > 1.50) & (s.y < -0.01) & (np.abs(s.x) < 0.10))
        s.is_('head', (s.z > 1.505) & (np.abs(s.x) < np.interp(s.z, (1.53, 1.56), (0.055, 0.09))))
        s.is_('arms', s.limb)
        s.is_('neck', (s.z > 1.40) & (np.abs(s.x) < 0.075))
        s.is_('shoes', (s.z < 0.42) & ((s.g > s.r * 0.915) | (s.z < 0.15)))
        pale = (s.g < s.r * 0.90) & (s.v > 0.62)
        s.is_('legs', (s.z < 0.86) & pale | (s.z < 0.5))
        # Her tie goes with the skirt: a white top would bleach it.
        s.is_('trousers', (np.abs(s.x + 0.025) < np.interp(s.z, (1.12, 1.30, 1.37), (0.026, 0.019, 0.017))) & (s.y > 0.02) & (s.z > 1.06) & (s.z < 1.37))
        s.is_('chest', pale & (s.sat > 0.10) & (s.b < s.r))
        s.is_('trousers', (s.z < 1.02) | (s.z < 1.18) & ((s.sat > 0.12) | (s.v < 0.55)))
        s.is_('top', True)
    return standing('singer', m, J, kind, mended=lambda m, J: handed(limber(m, J), J), hair=lambda p, c: (c[:, 1] < c[:, 0] * .5) & (p[:, 2] > 1.2), face=((0, .98, -.03), (0, .03, 1)))


def model():
    m = raw('model', 'character_people_girl_001.glb', 1.70)
    J = joints(neck=(-.03, -.055, 1.44), head=(-.02, -.02, 1.50), waist=(-.03, -.02, 1.08), chest=(-.05, -.04, 1.22), eye_R=(.045, .035, 1.565), eye_L=(-.003, .073, 1.565),
               upperarm_R=(.10, -.06, 1.385), lowerarm_R=(.145, -.06, 1.13), wrist_R=(.215, .015, .87), hand_R=(.225, .03, .76), upperarm_L=(-.205, -.05, 1.40), lowerarm_L=(-.175, .155, 1.235), wrist_L=(-.115, .07, 1.46), hand_L=(-.115, .06, 1.545),
               upperleg_R=(.08, -.02, .90), lowerleg_R=(.075, .045, .52), foot_R=(.055, .11, .11), toe_R=(.055, .215, .03), upperleg_L=(-.085, -.02, .90), lowerleg_L=(-.08, -.06, .52), foot_L=(-.11, -.21, .11), toe_L=(-.11, -.105, .03))
    p, c = middles(m), colours(m)
    maroon = (c[:, 1] < c[:, 0] * .66) & (c[:, 2] > c[:, 0] * .42) & (c[:, 0] < .62)
    m = without(m, (p[:, 0] < -.12) & (p[:, 2] > .66) & (p[:, 1] < .09) & ((p[:, 2] < 1.27) & (maroon | (p[:, 0] < -.176)) | (p[:, 2] < 1.36) & maroon))
    lock = lambda p, c: (c[:, 2] < c[:, 0] * .56) & (c.max(1) < .86) & (p[:, 2] > 1.12)
    p, c = middles(m), colours(m)
    hair = lock(p, c)
    arms = dict(L=dict(at=(-.19, -.05, 1.39), way=(-1, 0, -.2), thick=((0, .085), (1, .060), (2, .042), (2.3, .055), (3.5, .055)), no=hair | (c[:, 0] < c[:, 1])), R=dict(at=(.10, -.06, 1.38), way=(1, 0, -.2), thick=((0, .085), (1, .055), (2, .040), (2.3, .065), (3.5, .065)), no=hair | (p[:, 2] < 1.05) & (p[:, 0] < .15)))
    m = cut(m, J, arms, lambda p, c: p[:, 2] < .70)

    def kind(s):
        orange = (s.warm < 0.56) & (s.v < 0.86)
        s.is_('hair', (s.z > 1.12) & orange & ~((np.abs(s.x) < 0.07) & (s.y > 0.04) & (s.z > 1.45)) & ~s.limb | (s.z > 1.66) | (s.z > 1.60) & (s.warm < .64) | (s.x > .07) & (s.y > 0) & (s.z > 1.13) & (s.z < 1.36) & (s.warm < .66) & ~s.limb | (s.z > 1.48) & (s.y < -0.04))
        s.is_('head', s.z > 1.47)
        s.is_('arms', s.limb)
        s.is_('neck', (s.z > 1.39) & (np.abs(s.x) < 0.075))
        s.is_('shoes', s.z < 0.385)
        s.is_('legs', s.z < 0.815)
        teal = s.r < s.g * 0.92
        s.is_('trousers', (s.z < 1.00) | (s.z < 1.09) & ~teal & (s.v > 0.3))
        s.is_('top', (s.z < 1.22) | teal)
        s.is_('chest', True)

    def mended(m, J):
        m = lined(m, (0, 0, .86), (0, -.01, 1.36), 0)
        m = shaved(m, J, 'R', .35, 1.2)
        s = Seen(middles(m), colours(m), J, m['shell'])
        # Colours of her bag, her straps and her hair on her skin.
        skin = (s.r > s.g * 1.12) & (s.warm > .60) & (s.v > .5) & (s.g > s.r * .6)
        arm = m['shell'] > 0
        arm &= m['shell'] < LEG['L']
        m = tinted(m, arm & ~skin, arm & skin)
        pit = (m['shell'] == 0) & (np.abs(s.x) > .105) & (s.z > 1.24) & (s.z < 1.375) & (s.r > s.g * .95) & (s.y > -.04)
        strap = (m['shell'] == 0) & (s.x < -.06) & (s.z > 1.30) & (s.z < 1.46) & (s.r > s.g * 1.5) & (s.warm > .56)
        slip = (m['shell'] == 0) & (s.x > .075) & (s.z > 1.36) & (s.r < s.g * 1.05)
        m = tinted(m, (pit | strap | slip) & ~skin | strap, skin & (s.z > 1.2) & (s.z < 1.46))
        m, side = apart(apart(m, J, 'L'), J, 'R'), J['upperarm01.L']
        # Shreds of her top under her arm lie against her.
        v = m['v'] = m['v'].copy()
        loose = (m['of'] == 0) & (v[:, 0] < side[0] + .025) & (v[:, 2] < side[2] - .03) & (v[:, 2] > side[2] - .28)
        v[loose, 0] = side[0] + .025
        return handed(sleek(limber(sleek(m, J, 'R', .20, 1.75), J, 'L'), J, 'L', .20, 1.62), J, 'L')
    return standing('model', m, J, kind, mended=mended, hair=lock, face=((.66, .75, 0), (0, 0, 1)))


def bather():
    m = raw('bather', '35__pantai_girl_party_wse.glb', 1.64)
    J = joints(neck=(-.03, 0, 1.33), head=(-.03, .02, 1.42), waist=(-.03, 0, 1.0), chest=(-.03, -.02, 1.15), eye_R=(.000, .080, 1.497), eye_L=(-.062, .080, 1.497),
               upperarm_R=(.10, -.06, 1.30), lowerarm_R=(.144, -.084, 1.04), wrist_R=(.211, -.015, .81), hand_R=(.245, .01, .70), upperarm_L=(-.18, -.04, 1.30), lowerarm_L=(-.345, .09, 1.30), wrist_L=(-.225, -.02, 1.45), hand_L=(-.15, -.09, 1.47),
               upperleg_R=(.06, 0, .86), lowerleg_R=(.03, -.02, .48), foot_R=(0, -.07, .09), toe_R=(-.01, .04, .02), upperleg_L=(-.10, .01, .86), lowerleg_L=(-.055, .14, .52), foot_L=(-.10, -.12, .16), toe_L=(-.11, -.11, .03))
    p, c = middles(m), colours(m)
    # Her hat.
    m = without(m, (p[:, 0] > .19) & (p[:, 2] < .79) & ((c[:, 1] > c[:, 0] * .655) & (c[:, 2] < c[:, 0] * .46) | (p[:, 2] < .685)))
    skin = lambda p, c: (c[:, 1] - c[:, 2] > .2 * (c[:, 0] - c[:, 2])) & (c[:, 0] > c[:, 2] * 1.13) & (c[:, 0] > .35)
    p, c = middles(m), colours(m)
    tone = np.full((len(p), 3, 3), np.nan, np.float32)
    # What the robe kept in the dark is skin.
    leg = np.min([rig.down(p, rig.spots(J), 'leg', s)[1] for s in 'LR'], 0)
    tone[(c.max(1) < .42) & (leg < .115) & (p[:, 1] > -.05) & (p[:, 2] > .55) & (p[:, 2] < 1.0)] = np.float32((.86, .70, .63)) ** 2.2
    m['c'] = tone
    c = colours(m)
    # Her swimsuit in one piece, in the print of the robe.
    side = np.abs(p[:, 0] + .03)
    belly = skin(p, c) & (p[:, 2] < 1.165) & (p[:, 2] > .80 + 1.15 * side) & (side < .16) & (p[:, 1] > -.09)
    belly |= (c.max(1) < .40) & (p[:, 2] < 1.19) & (p[:, 2] > 1.0) & (p[:, 0] < -.01) & (p[:, 0] > -.15) & (p[:, 1] > .0)
    n = np.cross(m['v'][m['f'][:, 1]] - m['v'][m['f'][:, 0]], m['v'][m['f'][:, 2]] - m['v'][m['f'][:, 0]])
    back = np.flatnonzero((p[:, 1] < -.10) & (p[:, 2] < 1.20) & (p[:, 2] > .4) & (rig.unit(n)[:, 1] < -.3) & (c.max(1) > .42))
    tone[belly] = c[back[cKDTree(p[back][:, ::2]).query(p[belly][:, ::2] - (0, .35))[1]]][:, None] ** 2.2
    shade, c = ~np.isnan(tone[:, 0, 0]) & ~belly, colours(m)
    # A flower is no skin: what most around it are.
    dark, robe = c.max(1) < .28, voted(m['f'], (~skin(p, c)).astype(int), 30) == 1
    robe &= ~shade
    t, far = rig.down(p, rig.spots(J), 'arm', 'R')
    below = (t > 1.36) & (far < .046) & (p[:, 2] < .955)
    arms = dict(L=dict(at=(-.17, -.04, 1.29), way=(-1, 0, -.1), thick=((0, .12), (1, .13), (1.2, .10), (1.5, .050), (2, .045), (2.3, .070), (3.5, .070)), no=dark),
                R=dict(at=(.13, -.06, 1.27), way=(1, 0, -.1), thick=((0, .10), (.6, .10), (1, .090), (1.32, .085), (1.42, .075), (2, .060), (2.3, .070), (3.5, .065)), no=~below & (dark | robe & ((p[:, 2] < .95) | (p[:, 0] < .135) & (p[:, 2] < 1.15)) | (p[:, 2] < 1) & (p[:, 0] < np.interp(p[:, 2], (.82, .88, .96, 1), (.172, .150, .142, .130))))))

    def leg(p, c):
        far = np.min([rig.down(p, rig.spots(J), 'leg', s)[1] for s in 'LR'], 0)
        return (~robe | (far < .088) & (p[:, 1] > -.06) | (p[:, 1] > -.01) & (p[:, 0] > -.187) & (p[:, 0] < .140)) & (p[:, 2] < np.minimum(.80 + 1.15 * np.abs(p[:, 0] + .03), .90)) & (far < .17) | (p[:, 2] < .27)
    m = cut(m, J, arms, leg, apart=robe & ((p[:, 0] < -.192) | (p[:, 0] > .150) | (p[:, 1] < -.10) | (p[:, 2] < .76)))
    p = middles(m)
    far = np.min([rig.down(p, rig.spots(J), 'leg', s)[1] for s in 'LR'], 0)
    hip = (m['shell'] == 0) & ((far < .088) & (p[:, 1] > -.06) | (p[:, 1] > -.01) & (p[:, 0] > -.187) & (p[:, 0] < .140)) & (p[:, 2] < .965) & (p[:, 2] < .80 + 1.15 * np.abs(p[:, 0] + .03) + .02) & (p[:, 2] > .76)
    m = lit(m, (m['shell'] >= LEG['L']) | hip & (p[:, 2] > .80 + 1.15 * np.abs(p[:, 0] + .03)), (.84, .67, .59), .85)
    hips, thighs = rig.NAMES.index('hips'), [rig.NAMES.index(f'upperleg01.{s}') for s in 'LR']

    def hung(low, high, legs):
        """The robe falls from the hips; legs: how much of it goes along with them."""
        def how(m, J, W):
            loose, p, mid = np.zeros(len(W), bool), middles(m), (J['upperleg01.L'] + J['upperleg01.R']) / 2
            robe = (m['shell'] == 0) & ((p[:, 2] < .79) | (voted(m['f'], (~skin(p, colours(m))).astype(int), 24) == 1))
            loose[m['f'][robe & ((np.abs(p[:, 0] - mid[0]) > .172) | (p[:, 1] < mid[1] - .11) | (p[:, 2] < .79))].ravel()] = True
            loose[m['f'][m['shell'] >= LEG['L']].ravel()] = False
            z, x = m['v'][:, 2], m['v'][:, 0] - mid[0]
            # Cloth has two sides: what lies at the same height goes the same way.
            top, b = J['chest'][2] + .03, np.linspace(z.min(), J['chest'][2] + .05, 60)
            back = loose & (z < b[-1])
            back[m['f'][(colours(m).max(1) < .30) & (p[:, 2] > 1.0)].ravel()] = False
            n = np.digitize(z[back], b)
            level = np.stack([np.interp(z[back], *(np.array([(z[back][n == i].mean(), W[back][n == i, k].mean()) for i in np.unique(n)]).T)) for k in range(W.shape[1])], 1)
            share = (1 - ease(top - .16, top, z[back]))[:, None]
            W = W.copy()
            W[back] = level * share + W[back] * (1 - share)
            t = (loose & (z < high)) * (1 - ease(low, high, z))
            W = W * (1 - t[:, None])
            for k, s in zip(thighs, (1 - ease(-.10, .10, x), ease(-.10, .10, x))):
                W[:, k] += t * legs * s
            W[:, hips] += t * (1 - legs)
            return W
        return how

    def kind(s):
        eye = s.J['eye.R'][2]
        # Skin is one colour far and wide, and her print is not.
        flesh, cell = (s.r > s.b * 1.08) & (s.r > s.g * 1.05) & (s.v > .35), np.unique(np.floor(np.c_[s.x, s.y, s.z] / .008).astype(int), axis=0, return_inverse=True)[1].ravel()
        flesh = (np.bincount(cell, flesh) / np.bincount(cell))[cell] > .6
        flesh &= ~((s.z < eye - .33) & ~s.limb)
        s.is_('legs', s.shell >= LEG['L'])
        s.is_('arms', s.limb & (flesh | (s.down > 1.5)))
        s.is_('top', s.limb)
        s.is_('hair', (s.z > eye - .50) & (s.v < .30) | (s.z > eye - .02) & ((s.y < .0) | (np.abs(s.x) > .072)))
        s.is_('head', s.z > eye - .10)
        s.is_('neck', (s.z > eye - .20) & (np.abs(s.x) < .065))
        s.is_('trousers', s.z < s.J['upperleg01.L'][2] + .02)
        s.is_('chest', flesh)
        s.is_('top', True)

    def mended(m, J):
        # One arm was up at her hair, and its sleeve in folds: the other one twice.
        bare, at = lambda c: skin(None, c), J['upperarm01.R']
        shoulder = lambda p: (p[:, 0] > at[0] - .035) & (p[:, 2] > at[2] - .13) & (p[:, 2] < at[2] + .09)
        # What her sleeve left in the air.
        p, side = middles(m), J['upperarm01.L']
        m = kept(m, ~((m['shell'] == 0) & (p[:, 0] < side[0] - .085) & (p[:, 2] > side[2] - .27)))
        return handed(mirrored(sleek(m, J, 'R', 1.42, 1.95, only=bare), J, 'R', shoulder, lambda c: c.max(1) < .30), J)
    return standing('bather', m, J, kind, mended=mended, hair=lambda p, c: (c.max(1) < .30) & (p[:, 2] > 1.0), first=hung(.74, 1.02, 0), later=hung(.74, 1.00, .5), tall=1.66, toes=.62)


def ring(p, at, half=0.012):
    return np.abs(p[:, 2] - at) < half


def lent(m, theirs, those, end, begin, mine, wide=1.0, tint=None, of=None, top=None):
    """Triangles `those` of somebody else who stands, for a model that ends at height `end`: moved and widened to what `mine` is there, less and less
    down to `begin`. tint(place, light): their light; of: the model as it was, for `mine`;
    top: from which height on they are taken, and drawn out up to the end."""
    if top:
        high = lambda z: np.where(z > begin, begin + (z - begin) * (end - begin) / (top - begin), z)
        those = those & (middles(theirs)[:, 2] < top + 0.012)
        theirs = {**theirs, 'v': np.c_[theirs['v'][:, :2], high(theirs['v'][:, 2])]}
    p, q = middles(of or m), middles(theirs)
    a, b = p[mine & ring(p, end)][:, :2], q[those & ring(q, end)][:, :2]
    t = np.flatnonzero(those & (q[:, 2] < end + 0.012))
    used, g = np.unique(theirs['f'][t], return_inverse=True)
    v = theirs['v'][used].astype(float)
    share = ease(begin, end, v[:, 2])[:, None]
    mid, to = (np.percentile(q_, (3, 97), 0).mean(0) for q_ in (b, a))

    def round_(c, mid):
        """How far out it is in every direction."""
        c = c - mid
        turn, r = np.arctan2(c[:, 1], c[:, 0]), np.hypot(*c.T)
        k = np.floor((turn / (2 * np.pi) + 0.5) * 48).astype(int) % 48
        there = [i for i in range(48) if (k == i).any()]
        out = np.interp(np.arange(48), there, [np.percentile(r[k == i], 85) for i in there], period=48)
        for _ in range(10):
            out = (np.roll(out, 1) + 2 * out + np.roll(out, -1)) / 4
        return lambda c: np.interp(((np.arctan2(c[:, 1] - mid[1], c[:, 0] - mid[0]) / (2 * np.pi) + 0.5) * 48 - 0.5) % 48, np.arange(48), out, period=48)
    size = round_(a, to)(v[:, :2] - mid + to) / round_(b, mid)(v[:, :2]) * wide
    v[:, :2] = v[:, :2] * (1 - share) + ((v[:, :2] - mid) * size[:, None] + to) * share
    light = tint(q[t], colours(theirs, t) ** 2.2)
    print('   lent', len(t), 'from', round(float(end), 3), 'wider by', np.percentile(size, (5, 50, 95)).round(2), flush=True)
    return more(m, v, g.reshape(-1, 3), np.repeat(np.clip(light, 0, 0.95)[:, None], 3, 1), int(np.bincount(theirs['shell'][t]).argmax()), theirs['W'][used])


def hemmed(m, k, z):
    """Triangles k end in a straight line at height z."""
    top = m['v'][m['f']][:, :, 2].max(1)
    left = ~k | (top > z)
    k, m = k[left], kept(m, left)
    at = np.unique(m['f'][k])
    m['v'] = m['v'].copy()
    m['v'][at, 2] = np.maximum(m['v'][at, 2], z)
    return m


def raised(m, J, up, size=1.0):
    return {**m, 'v': m['v'] * np.float32(size) + np.float32((0, 0, up))}, {k: q * size + (0, 0, up) for k, q in J.items()}


HEM = 0.785
LEGS = [f'{k}.{s}' for k in ('lowerleg01', 'foot', 'toe2-1') for s in 'LR']


def japan():
    m = raw('japan', 'japan-women-in-swimwear.zip', 1.00)
    J = joints(neck=(0, -.025, .70), head=(-.005, .0, .775), waist=(.02, .03, .42), chest=(.01, .015, .57), eye_R=(.030, .075, .854), eye_L=(-.049, .070, .854),
               upperarm_R=(.125, -.09, .67), lowerarm_R=(.133, -.110, .45), wrist_R=(.185, -.095, .215), hand_R=(.195, -.075, .125), upperarm_L=(-.145, .03, .68), lowerarm_L=(-.145, .037, .45), wrist_L=(-.190, .090, .21), hand_L=(-.200, .095, .12),
               upperleg_R=(.085, .0, .20), lowerleg_R=(.085, .02, -.20), foot_R=(.085, .0, -.58), toe_R=(.085, .12, -.66), upperleg_L=(-.070, .055, .20), lowerleg_L=(-.070, .075, -.20), foot_L=(-.070, .055, -.58), toe_L=(-.070, .175, -.66))
    p, c = middles(m), colours(m)
    grey = c[:, 2] > c[:, 0] * 0.98
    thick = ((0, .080), (1, .072), (1.5, .060), (2, .050), (2.3, .070), (3.5, .070))
    arms = dict(L=dict(at=(-.13, .03, .68), way=(-1, 0, -.2), thick=thick, no=grey), R=dict(at=(.115, -.09, .67), way=(1, 0, -.2), thick=thick, no=grey))
    m = cut(m, J, arms, lambda p, c: p[:, 2] < .10)
    theirs, K, _ = nem()

    def kind(s):
        eye = s.J['eye.R'][2]
        cloth, skin = s.b > s.r * 0.98, (s.sat < 0.35) & (s.v > 0.45)
        s.is_('shoes', (s.shell >= LEG['L']) & (s.z < 0.20) & (s.b > s.r))
        s.is_('trousers', (s.shell >= LEG['L']) & (s.z > HEM))
        s.is_('legs', s.shell >= LEG['L'])
        s.is_('arms', s.limb)
        s.is_('hair', (s.z > eye - 0.10) & (np.abs(s.x) > 0.072))
        s.is_('hair', (s.z > eye - 0.115) & (~skin | (s.sat > 0.38)) & ~((np.abs(s.x) < 0.055) & (s.y > 0.05) & (s.z < eye + 0.063)) | (s.z > eye + 0.098) | (s.z > eye - 0.097) & (s.y < -0.01))
        s.is_('head', (s.z > eye - 0.112) & (np.abs(s.x) < 0.08))
        s.is_('neck', (s.z > eye - 0.165) & (np.abs(s.x) < 0.06))
        s.is_('trousers', s.z < s.J['waist'][2] - 0.02)
        s.is_('top', cloth | (s.z < s.J['waist'][2] + 0.10))
        s.is_('chest', True)
    m, J, _ = standing('japan', m, J, kind, hair=lambda p, c: p[:, 2] > .745, face=((-.12, .99, 0), (0, 0, 1)))
    # She ends at her thighs, and there her hands lay: her shorts end in a straight line, and in them begin the legs of somebody else.
    m, J = raised(m, J, (K['upperleg01.L'] + K['upperleg01.R'] - J['upperleg01.L'] - J['upperleg01.R'])[2] / 2)
    hem, q = 0.838, middles(theirs)
    p, c = middles(m), colours(m) ** 2.2
    skin = (m['shell'] >= LEG['L']) & (c[:, 2] < c[:, 0] * .8) & (p[:, 2] < hem - 0.02)
    tone = np.median(c[skin], 0) / np.median(colours(theirs, np.flatnonzero((theirs['shell'] >= LEG['L']) & (np.abs(q[:, 2] - .70) < .04))) ** 2.2, 0)
    cloth = np.median(c[(p[:, 2] > hem) & (p[:, 2] < hem + .10) & (c[:, 2] > c[:, 0])], 0)
    shoe = lambda q, c: (q[:, 2] < 0.20) & (((c ** (1 / 2.2)) @ (0, 1, -1) > 0.39 * np.maximum((c ** (1 / 2.2)) @ (1, 0, -1), 0.02)) | (q[:, 2] < 0.05))
    ends = [(m['shell'] == LEG[s]) | (m['shell'] == 0) & ((p[:, 0] > 0) == (s == 'R')) for s in 'LR']
    whole_ = m
    m['c'] = m.get('c', np.full((len(p), 3, 3), np.nan, np.float32)).copy()
    m['c'][(p[:, 2] < hem + .06) & (c[:, 2] < c[:, 0] * .97) & (m['shell'] % 3 == 0) | (m['shell'] >= LEG['L']) & (c[:, 2] < c[:, 0] * .97)] = cloth
    m = hemmed(m, np.isin(m['shell'], (0, *LEG.values())), hem)
    for s, mine in zip('LR', ends):
        m = lent(m, theirs, theirs['shell'] == LEG[s], hem + .008, K[f'lowerleg01.{s}'][2], mine, wide=0.985, of=whole_, top=.765,
                 tint=lambda q, c: np.where((q[:, 2] > HEM)[:, None], cloth, np.where(shoe(q, c)[:, None], c * (0.20, 0.16, 0.42), c * tone)))
    J.update({k: K[k] for k in LEGS})
    for s in 'LR':
        # Where her arms lay on her sides.
        m = sleek(apart(m, J, s), J, s, .16, 1.75, only=lambda c: (c[:, 0] > .55) & (c[:, 2] < c[:, 0] * .93))
        k = m['shell'] == ARM[s]
        c = colours(m)
        dark = k & ((c[:, 0] < .52) | (c[:, 2] > c[:, 0] * .93))
        good = np.flatnonzero(k & ~dark)
        p = middles(m)
        near = cKDTree(p[good]).query(p[dark], k=40)[1]
        m['c'] = m.get('c', np.full((len(p), 3, 3), np.nan, np.float32)).copy()
        m['c'][dark] = np.median(c[good][near], 1)[:, None] ** 2.2
    return m, J, told('japan', J, kind)


def chair():
    """She sat in an armchair: skin, clothes and shoes are meshes of their own."""
    import guests
    from graft import joined, wig
    m = raw('chair', 'beautiful_girl_sitting_on_a_chair.glb', 1.30)
    J = joints(neck=(0, -.02, 1.04), head=(0, .005, 1.12), waist=(0, -.085, .71), chest=(0, -.06, .87), eye_R=(.020, .070, 1.197), eye_L=(-.043, .070, 1.178),
               upperarm_R=(.125, -.06, .96), lowerarm_R=(.12, -.20, .765), wrist_R=(.345, -.165, .635), hand_R=(.38, -.155, .55), upperarm_L=(-.15, -.07, 1.0), lowerarm_L=(-.265, -.24, .89), wrist_L=(-.315, -.155, .69), hand_L=(-.365, -.125, .64),
               upperleg_R=(.08, -.07, .60), lowerleg_R=(.0, .28, .69), foot_R=(-.225, .385, .40), toe_R=(-.32, .48, .275), upperleg_L=(-.10, -.07, .57), lowerleg_L=(.02, .26, .53), foot_L=(.15, .215, .185), toe_L=(.185, .28, .045))
    w, p = m['which'], middles(m)
    limb = np.where(w == 5, np.where(p[:, 0] < 0, ARM['L'], ARM['R']), 0)
    axis = np.hypot(p[:, 0] - np.interp(p[:, 2], (1.03, 1.2), (0.004, -0.012)), p[:, 1])
    kind = np.full(len(w), '', object)
    for k, q in dict(chest=(0,), head=(1, 2, 3, 6, 7, 9, 11, 12), arms=(5,), top=(15,)).items():
        kind[np.isin(w, q)] = k
    # Of her lap nothing can be made to stand: from the waist down she is somebody else.
    kind[(w == 0) & (p[:, 2] < 0.64)] = ''
    kind[(w == 0) & (p[:, 2] > 1.03) & (axis < 0.07)] = 'neck'
    kind[(w == 0) & (p[:, 2] > 1.10) & (axis < 0.2)] = 'head'
    lock = wig(keep(m, np.isin(w, (23, 24, 25, 26))))
    groups, names, shell = [], [], []
    for q in range(3):
        k = (kind != '') & (limb == q)
        groups.append(keep(m, k))
        names.append(kind[k])
        shell.append(np.full(k.sum(), q))
    m = joined(*groups, lock)
    names = np.concatenate([*names, np.full(len(lock['f']), 'hair', object)])
    m['shell'] = np.concatenate([*shell, np.zeros(len(lock['f']), int)])
    of = np.zeros(len(m['v']), int)
    of[m['f'].ravel()] = np.repeat(m['shell'], 3)
    m['of'] = of
    held = lambda *k: np.isin(np.arange(len(m['v'])), m['f'][np.isin(names.astype(str), k)])
    # Her arms are pieces of their own that end near the edge of her shoulders: on it.
    edge = rig.brink(m, held('chest'))
    for q in ARM.values():
        arm = rig.brink(m, m['of'] == q)
        far, i = cKDTree(m['v'][arm]).query(m['v'][edge])
        m['v'][edge[far < .016]] = m['v'][arm[i[far < .016]]]
    W = rig.chained(m, J)
    # Her hair falls down her back, her face is of one piece.
    z, long, face = m['v'][:, 2], held('hair'), held('head')
    t = np.where(long, ease(J['neck02'][2] - .06, J['neck02'][2] + .06, z), ease(1.07, 1.12, z))
    k = long | face
    W[k] = 0
    W[k, rig.NAMES.index('head')], W[k, rig.NAMES.index('chest')] = t[k], 1 - t[k]
    m, J, _ = standing('chair', m, J, lambda s: None, names=names, W=W, face=((0, 1, 0), (-.287, 0, .958)))
    m, J = raised(m, J, 0, 1.06)
    theirs, K, which = japan()
    end = K['waist'][2] - 0.02
    m, J = raised(m, J, end - J['waist'][2] + 0.01)
    p, c = middles(m), colours(m) ** 2.2
    k = (m['shell'] > 0) | (m['v'][m['f']][:, :, 2].max(1) > end - 0.02) | (names == 'hair')
    m, names = kept(m, k), names[k]
    p, c, q = middles(m), colours(m) ** 2.2, middles(theirs)
    mine = names == 'chest'
    at = np.unique(m['f'][mine])
    m['v'] = m['v'].copy()
    m['v'][at, 2] = np.maximum(m['v'][at, 2], end - 0.02)
    label = which(q, colours(theirs), theirs['shell'])
    order = [part.name for part in guests.GUESTS['japan']['parts']]
    label = np.array(order)[label]
    legs = label == 'legs'
    tone = np.median(c[mine & ring(p, end, .05)], 0) / np.median(colours(theirs, np.flatnonzero(legs)) ** 2.2, 0)
    for shell in (0, LEG['L'], LEG['R']):
        t = theirs['shell'] == shell
        if shell == 0:
            t &= q[:, 2] < end
            m = lent(m, theirs, t, end, end - 0.16, mine, wide=1.07, tint=lambda q, c: c.mean(1)[:, None] * (0.16, 0.16, 0.18))
            names = np.r_[names, np.full(len(m['f']) - len(names), 'trousers', object)]
            continue
        old, skin = len(m['f']), np.flatnonzero(t)
        v = theirs['v']
        used, g = np.unique(theirs['f'][t], return_inverse=True)
        what = label[t].astype(object)
        light = colours(theirs, skin) ** 2.2
        light = np.where((what == 'legs')[:, None], light * tone, light.mean(1)[:, None] * (0.16, 0.16, 0.18))
        m = more(m, v[used], g.reshape(-1, 3), np.repeat(np.clip(light, 0, 0.95)[:, None], 3, 1), shell, theirs['W'][used])
        names = np.r_[names, what]
    # Two bands hide how her top and her shorts end: one hem of the wool, one waistband.
    # What hangs out of the wool below its hem goes.
    k = (names != 'top') | (middles(m)[:, 2] > 1.160)
    m, names = kept(m, k), names[k]
    trunk, dark = m['shell'] == 0, colours(m) ** 2.2
    wool = np.median(dark[names == 'top'], 0)
    old = len(m['f'])
    mid, r = ringed(m, trunk & np.isin(names, ('chest', 'top')), 1.160, share=80)
    m = banded(m, mid, r[None] + np.array([.001, .009, .014, .010])[:, None], np.array([1.215, 1.205, 1.156, 1.152]), wool)
    names = np.r_[names, np.full(len(m['f']) - old, 'top', object)]
    old = len(m['f'])
    mid, r = ringed(m, m['shell'] == 0, end, .02, share=92)
    # What is left of her own hips stays inside of it.
    low = np.unique(m['f'][(names == 'chest') & (middles(m)[:, 2] < end + .085)])
    low = low[m['v'][low, 2] < end + .075]
    d = m['v'][low, :2] - mid
    far = np.interp((np.arctan2(d[:, 1], d[:, 0]) / (2 * np.pi) + 0.5) * len(r), np.arange(len(r)), r, period=len(r))
    m['v'][low, :2] = mid + d * np.minimum(1, (far - .010) / np.linalg.norm(d, axis=1))[:, None]
    m = banded(m, mid, r[None] + np.array([-.004, .001, .005, .0])[:, None], np.array([end + .061, end + .052, end - .030, end - .036]), np.median(dark[names[:len(dark)] == 'trousers'], 0))
    names = np.r_[names, np.full(len(m['f']) - old, 'trousers', object)]
    # Her lips and her neck are not sewn to her face: skin behind the seams.
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh
    scene, eye = rtcs.EmbreeScene(), (J['eye.L'] + J['eye.R']) / 2
    TriangleMesh(scene, m['v'][m['f'][names == 'head']].astype(np.float32))
    x, z = (q.ravel() for q in np.meshgrid(eye[0] + np.linspace(-.026, .026, 9), eye[2] - np.linspace(.050, .080, 5)))
    far = scene.run(np.c_[x, np.ones(len(x)), z].astype(np.float32), np.tile(np.float32((0, -1, 0)), (len(x), 1)), query='DISTANCE')
    i, j = (q.ravel() for q in np.meshgrid(np.arange(4), np.arange(8), indexing='ij'))
    sheet = lambda i, j, wide, n: (lambda q: np.r_[q[:, :3], q[:, [0, 2, 3]]])(np.array([i * wide + j, i * wide + (j + 1) % n, (i + 1) * wide + (j + 1) % n, (i + 1) * wide + j]).T)
    neck = m['v'][np.unique(m['f'][names == 'neck'])]
    top = neck[:, 2].max()
    mid, r = np.median(neck[neck[:, 2] > top - .03], 0)[:2], .92 * np.median(np.linalg.norm(neck[neck[:, 2] > top - .03][:, :2] - np.median(neck[neck[:, 2] > top - .03], 0)[:2], axis=1))
    turn = np.arange(16) / 16 * 2 * np.pi
    ring_ = np.array([(mid[0] + r * np.cos(a), mid[1] + r * np.sin(a), h) for h in (top - .04, top + .045) for a in turn])
    m['lining'] = [(np.c_[x, 1 - far - .0025, z], sheet(i, j, 9, 9), 'head'), (ring_, sheet(np.zeros(16, int), np.arange(16), 16, 16), 'neck')]
    print('   lining', far.min().round(3), far.max().round(3), 'neck', mid.round(3), r.round(3), top.round(3))
    J.update({k: K[k] for k in (*LEGS, 'hip', 'upperleg01.L', 'upperleg01.R')})
    return m, J, told('chair', J, lambda s: None, names)


def red():
    """She squats, and all of her is one piece with the ground: her head, her hair and her colours on somebody who stands."""
    from graft import head_of_red
    m, J, which = nem()
    # Under the plait of the other one her dress was torn.
    at = J['upperarm01.R']
    m = mirrored(m, J, 'R', lambda p: (p[:, 0] > at[0] - .085) & (p[:, 2] > at[2] - .10) & (p[:, 2] < at[2] + .055), lambda c: c.max(1) < .36, (.003, 0, .003))
    p, c = middles(m), colours(m) ** 2.2
    import guests
    names = np.array([q.name for q in guests.GUESTS['nem']['parts']])[which(p, colours(m), m['shell'])].astype(object)
    # Her dress is closed at the back, and its edges are lines.
    names[(names == 'chest') & (p[:, 1] < J['chest'][1] + .01)] = 'top'
    own, what = np.unique(names.astype(str), return_inverse=True)
    names = own[voted(m['f'], what, 30)].astype(object)
    h, kind = head_of_red()
    d = colours(h) ** 2.2
    face = np.median(d[(kind == 'head') & (d.max(1) > np.median(d[kind == 'head'].max(1)))], 0)
    ours = np.median(c[(names == 'legs') | (names == 'arms')], 0)
    light = lambda c, tone: tone * np.clip(c.mean(1) / np.median(c.mean(1)), .75, 1.35)[:, None]
    sleeve = np.where(m['shell'] == ARM['L'], rig.down(p, rig.spots(J), 'arm', 'L')[0], rig.down(p, rig.spots(J), 'arm', 'R')[0])
    names[np.isin(m['shell'], (1, 2)) & (sleeve < .615)] = 'top'
    names[np.isin(m['shell'], (1, 2)) & (sleeve > .731)] = 'gloves'
    tint = np.full_like(c, np.nan)
    for q, tone in dict(gloves=(.115, .006, .012), shoes=(.13, .006, .010), top=(.42, .012, .020), trousers=(.42, .012, .020)).items():
        k = names == q
        tint[k] = light(c[k], tone)
    k = np.isin(names, ('neck', 'chest', 'arms', 'legs'))
    tint[k] = np.clip(c[k] * face / ours, 0, .95)
    m['c'] = np.repeat(np.where(np.isnan(tint), c, tint)[:, None], 3, 1).astype(np.float32)
    eyes = (J['eye.L'] + J['eye.R']) / 2
    chin = eyes[2] - .105
    k = ~np.isin(names, ('head', 'hair')) & ~((names == 'neck') & (p[:, 2] > chin - .03))
    m, names = kept(m, k), names[k]
    # Her hair was painted in the light of a fire: one auburn, a little lighter here and darker there.
    g = colours(h)
    lock = (kind == 'hair') | (kind == 'head') & (g[:, 2] < g[:, 1] * .6) & (g[:, 0] > g[:, 1] * 1.45)
    q = middles(h) - (0, .085, 1.515)
    lock |= (kind == 'head') & (g[:, 2] < g[:, 0] * .66) & ((q[:, 0] > .035) & (q[:, 2] > -.045) | (q[:, 2] > .078))
    d[kind == 'neck'] = face * np.clip(g[kind == 'neck'].mean(1) / g[kind == 'neck'].mean(1).max(), .8, 1)[:, None]
    bright = d[lock].mean(1)
    d[lock] = np.float32((.30, .062, .030)) * np.clip((bright / np.median(bright)) ** .45, .35, 1.6)[:, None]
    v = (h['v'] - (0, .085, 1.515)) * HEAD + eyes
    z = v[:, 2]
    t = ease(chin - .10, chin + .02, z)[:, None]
    W = np.zeros((len(v), len(rig.NAMES)))
    W[:, [rig.NAMES.index('head')]], W[:, [rig.NAMES.index('chest')]] = t, 1 - t
    m = more(m, v, h['f'], np.repeat(d[:, None], 3, 1), 0, W)
    # The nape of her neck, which her hair hid.
    a, t = np.arange(48) / 48 * 2 * np.pi, np.linspace(-.15, .05, 40)
    mid = np.median(v[np.unique(h['f'][kind == 'neck'])], 0) - (0, .018, 0)
    r_ = .043 + .030 * ease(-.09, -.15, t)
    q = np.stack([mid[0] + r_[:, None] * np.cos(a), mid[1] + r_[:, None] * np.sin(a) - .2 * np.clip(-t[:, None] - .05, 0, 1), np.repeat(chin + t[:, None], 48, 1)], -1).reshape(-1, 3)
    i, j = (g.ravel() for g in np.meshgrid(np.arange(39), np.arange(48), indexing='ij'))
    f = np.array([i * 48 + j, i * 48 + (j + 1) % 48, (i + 1) * 48 + (j + 1) % 48, (i + 1) * 48 + j]).T
    f = np.r_[f[:, :3], f[:, [0, 2, 3]]]
    t = ease(chin - .10, chin + .02, q[:, 2])
    W = np.zeros((len(q), len(rig.NAMES)))
    W[:, rig.NAMES.index('head')], W[:, rig.NAMES.index('chest')] = t, 1 - t
    m = more(m, q, f, np.broadcast_to(face * .85, (len(f), 3, 3)), 0, W)
    return m, J, told('red', J, lambda s: None, np.r_[names, kind, np.full(len(f), 'neck', object)])


HEAD = 1.0
RECIPES = dict(red=red, nem=nem, singer=singer, model=model, bather=bather, japan=japan, chair=chair)
