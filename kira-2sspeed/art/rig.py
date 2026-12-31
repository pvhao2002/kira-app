"""A skeleton for models that come as one skin in one pose: joints are given by hand, Blender finds what hangs on which bone, and the
model is stood up straight, in what it wears. graft.py cuts it into parts afterwards, guests.py makes it light."""
import bpy
import numpy as np

from tools import CACHE

unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
# From where to where a bone goes, and what it hangs on.
BONES = {'hips': ('hip', 'waist', None), 'belly': ('waist', 'chest', 'hips'), 'chest': ('chest', 'neck02', 'belly'), 'neck02': ('neck02', 'head', 'chest'), 'head': ('head', 'crown', 'neck02')}
for s in 'LR':
    BONES |= {f'upperarm01.{s}': (f'upperarm01.{s}', f'lowerarm01.{s}', 'chest'), f'lowerarm01.{s}': (f'lowerarm01.{s}', f'wrist.{s}', f'upperarm01.{s}'), f'wrist.{s}': (f'wrist.{s}', f'hand.{s}', f'lowerarm01.{s}'),
              f'upperleg01.{s}': (f'upperleg01.{s}', f'lowerleg01.{s}', 'hips'), f'lowerleg01.{s}': (f'lowerleg01.{s}', f'foot.{s}', f'upperleg01.{s}'), f'foot.{s}': (f'foot.{s}', f'toe2-1.{s}', f'lowerleg01.{s}')}
NAMES = list(BONES)
TRUNK_ = ('hips', 'belly', 'chest')


def spots(J):
    """Joints with those between them."""
    J = {k: np.array(q, float) for k, q in J.items()}
    J.setdefault('hip', (J['upperleg01.L'] + J['upperleg01.R']) / 2 + (0, 0, 0.02))
    J.setdefault('crown', J['head'] + (0, 0, 0.18))
    for s in 'LR':
        J.setdefault(f'hand.{s}', J[f'wrist.{s}'] + unit(J[f'wrist.{s}'] - J[f'lowerarm01.{s}']) * 0.12)
    return J


def fewer(v, f, want, of):
    """The same skin in few triangles, and to which limb each of its corners belongs."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new('low')
    me.from_pydata(v.tolist(), [], f.tolist())
    o = bpy.data.objects.new('low', me)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    for q in range(of.max() + 1):
        o.vertex_groups.new(name=str(q)).add(np.flatnonzero(of == q).tolist(), 1.0, 'REPLACE')
    m = o.modifiers.new('less', 'DECIMATE')
    m.ratio, m.use_collapse_triangulate = want / len(f), True
    bpy.ops.object.modifier_apply(modifier='less')
    share = np.zeros((len(o.data.vertices), of.max() + 1))
    for i, q in enumerate(o.data.vertices):
        for g in q.groups:
            share[i, g.group] = g.weight
    o.vertex_groups.clear()
    return o, share.argmax(1)


def lists(o):
    me = o.data
    me.calc_loop_triangles()
    v, f = np.empty(len(me.vertices) * 3), np.empty(len(me.loop_triangles) * 3, int)
    me.vertices.foreach_get('co', v)
    me.loop_triangles.foreach_get('vertices', f)
    return v.reshape(-1, 3), f.reshape(-1, 3)


def evened(f, n):
    """For every corner the mean of its neighbours."""
    from scipy.sparse import coo_matrix
    i, j = np.r_[f[:, 0], f[:, 1], f[:, 2]], np.r_[f[:, 1], f[:, 2], f[:, 0]]
    A = coo_matrix((np.ones(len(i) * 2, np.float32), (np.r_[i, j], np.r_[j, i])), (n, n)).tocsr()
    A.data[:] = 1
    return A.multiply(1 / np.maximum(A.sum(1), 1)).tocsr().astype(np.float32)


def brink(m, these):
    """Corners at the open edge of the piece that is made of these."""
    f = m['f'][these[m['f']].all(1)]
    _, same = np.unique(np.round(m['v'], 4), axis=0, return_inverse=True)
    same = same.ravel()
    e, many = np.unique(np.sort(same[np.r_[f[:, :2], f[:, 1:], f[:, ::2]]], 1), axis=0, return_counts=True)
    return np.flatnonzero(np.isin(same, e[many == 1]) & these)


def chained(m, J, soft=40):
    """Like `tied` for a model of hundreds of loose pieces, through which no heat goes: every corner hangs on the bones of its limb by how far
    down it lies."""
    from scipy.spatial import cKDTree
    J, v = spots(J), m['v'].astype(float)
    ease = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    W = np.zeros((len(v), len(NAMES)))

    def down_(p, *joints):
        """How far down a chain, going on before its first joint; and how far from it."""
        t, far = np.zeros(len(p)), np.full(len(p), 9.0)
        for i, (a, b) in enumerate(zip(joints, joints[1:])):
            u = ((p - a) @ (b - a)) / ((b - a) @ (b - a))
            u = np.clip(u, -9 if i == 0 else 0, 9 if i == len(joints) - 2 else 1)
            d = np.linalg.norm(p - a - np.clip(u, 0, 1)[:, None] * (b - a), axis=1)
            k = d < far
            t[k], far[k] = i + u[k], d[k]
        return t, far

    def hang(k, t, bones, wide):
        """The first bone holds what lies before the chain."""
        left = np.ones(len(t))
        for i, b in enumerate(bones[1:]):
            go = ease(i - wide[i], i + wide[i], t)
            W[k, NAMES.index(bones[i])] += left * (1 - go)
            left = left * go
        W[k, NAMES.index(bones[-1])] += left
    k = m['of'] == 0
    hang(k, down_(v[k], J['hip'], J['waist'], J['chest'], J['neck02'], J['head'])[0] - 1, ('hips', 'belly', 'chest', 'neck02', 'head'), (.35, .35, .30, .30))
    for s in 'LR':
        k = m['of'] == ARM[s]
        hang(k, down_(v[k], *(J[f'{q}.{s}'] for q in ('upperarm01', 'lowerarm01', 'wrist', 'hand')))[0], ('chest', f'upperarm01.{s}', f'lowerarm01.{s}', f'wrist.{s}'), (.20, .22, .15))
        k = m['of'] == LEG[s]
        hang(k, down_(v[k], *(J[f'{q}.{s}'] for q in ('upperleg01', 'lowerleg01', 'foot', 'toe2-1')))[0], ('hips', f'upperleg01.{s}', f'lowerleg01.{s}', f'foot.{s}'), (.25, .16, .10))
    # Round the shoulders the trunk goes the way the arm goes that begins there.
    k = np.flatnonzero(m['of'] == 0)
    for s in 'LR':
        t, far = down_(v[k], J[f'upperarm01.{s}'], J[f'lowerarm01.{s}'])
        out = (v[k, 0] - J[f'upperarm01.{s}'][0]) * (1 if s == 'R' else -1)
        share = ease(-.20, .20, t) * (1 - ease(.09, .13, far)) * ease(-.04, .01, out)
        W[k] *= (1 - share)[:, None]
        W[k, NAMES.index(f'upperarm01.{s}')] += share
    # Where pieces meet they have corners of their own in the same place.
    _, one, many = np.unique(np.round(v, 4), axis=0, return_inverse=True, return_counts=True)
    one = one.ravel()
    Q = np.zeros((len(many), len(NAMES)))
    np.add.at(Q, one, W)
    Q /= many[:, None]
    f = one[m['f']]
    A = evened(f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 2] != f[:, 0])], len(many))
    for _ in range(soft):
        Q = Q * 0.5 + (A @ Q) * 0.5
    W = (Q / np.maximum(Q.sum(1, keepdims=True), 1e-9))[one]
    # Where an arm begins the trunk goes along with it.
    for s in 'LR':
        rim = brink(m, m['of'] == ARM[s])
        rim = rim[down_(v[rim], J[f'upperarm01.{s}'], J[f'lowerarm01.{s}'])[0] < .8]
        k = np.flatnonzero(m['of'] == 0)
        far, i = cKDTree(v[rim]).query(v[k], k=3)
        near = 1 / (far + 1e-4) ** 2
        near /= near.sum(1, keepdims=True)
        share = (1 - ease(.012, .09, far[:, 0]))[:, None]
        W[k] = W[k] * (1 - share) + (W[rim][i] * near[:, :, None]).sum(1) * share
    return W.astype(np.float32)


def tied(name, m, J, no=None, hair=None, want=30000, soft=30):
    """How much of every corner hangs on every bone of NAMES. no(place, weights) may take bones away where they have no business. hair: which
    corners hang down from the head, over the back and no arm."""
    from scipy.spatial import cKDTree
    J = spots(J)
    path = CACHE / f'skin-{name}.npz'
    key = np.array([len(m['f']), len(m['v']), want, float(np.abs(m['v']).sum())])
    of = m.get('of', np.zeros(len(m['v']), int))
    if path.exists() and np.allclose((kept := np.load(path))['key'], key):
        v, f, low = kept['v'], kept['f'], kept['of']
        o, _ = fewer(v, f, len(f), low)
    else:
        o, low = fewer(m['v'], m['f'], want, of)
        v, f = lists(o)
        np.savez(path, v=v, f=f, key=key, of=low)
    bones = bpy.data.objects.new('bones', bpy.data.armatures.new('bones'))
    bpy.context.scene.collection.objects.link(bones)
    bpy.context.view_layer.objects.active = bones
    bpy.ops.object.mode_set(mode='EDIT')
    # Ten times as large: heat does not find its way through something this small.
    for k, (a, b, parent) in BONES.items():
        q = bones.data.edit_bones.new(k)
        q.head, q.tail = J[a] * 10, J[b] * 10
        q.parent = bones.data.edit_bones[parent] if parent else None
    bpy.ops.object.mode_set(mode='OBJECT')
    # Nor through triangles without a surface: closed cuts have some.
    o.data.vertices.foreach_set('co', ((v + np.random.default_rng(5).normal(0, 0.0004, v.shape)) * 10).ravel())
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bones.select_set(True)
    bpy.context.view_layer.objects.active = bones
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    at = [NAMES.index(g.name) for g in o.vertex_groups]
    W = np.zeros((len(v), len(NAMES)))
    for i, q in enumerate(o.data.vertices):
        for g in q.groups:
            W[i, at[g.group]] = g.weight
    bare = W.sum(1) < 1e-4
    print(f'   {name}: {len(f)} triangles, {bare.sum()} corners without a bone', flush=True)
    if bare.any():
        W[bare] = W[~bare][cKDTree(v[~bare]).query(v[bare])[1]]
    if no is not None:
        W = no(v, W, low)
    W /= W.sum(1, keepdims=True)
    A = evened(f, len(v))
    for _ in range(soft):
        W = W * 0.5 + (A @ W) * 0.5
    high, near = felt(m['v'].astype(float), m['f']), felt(v, f)
    out = np.zeros((len(high), len(NAMES)), np.float32)
    for q in np.unique(of):
        a, b = np.flatnonzero(of == q), np.flatnonzero(low == q)
        d, i = cKDTree(near[b]).query(high[a], k=min(8, len(b)), workers=4)
        k = np.exp(-(d / 0.009) ** 2) + 1e-9
        out[a] = (W[b][i] * (k / k.sum(1, keepdims=True))[..., None]).sum(1)
    W = out
    if hair is not None and hair.any():
        z = m['v'][hair, 2]
        t = np.clip((z - J['neck02'][2] + 0.03) / 0.10, 0, 1)
        W[hair] = 0
        W[hair, NAMES.index('head')], W[hair, NAMES.index('chest')] = t, 1 - t
    A = evened(m['f'], len(m['v']))
    for _ in range(int(min(60, len(m['f']) / 5000))):
        W = W * 0.5 + (A @ W) * 0.5
    return W


TRUNK, ARM, LEG = 0, {'L': 1, 'R': 2}, {'L': 3, 'R': 4}
KEYS = {'arm': ('upperarm01', 'lowerarm01', 'wrist', 'hand'), 'leg': ('upperleg01', 'lowerleg01', 'foot', 'toe2-1')}


def down(p, J, limb, s):
    """How far down a limb places lie (1 is the elbow or the knee, 2 the wrist or the ankle), and how far from its middle."""
    from graft import along
    return along(p, *(J[f'{k}.{s}'] for k in KEYS[limb]))


def parted(m, limb, held, open=0):
    """Limbs that grew into something else are cut loose: triangles of two limbs share no corner, but where `held` (a share for every corner)
    says that they belong together. Then every hole is closed, in the colours around it, but those of the trunk below `open`. The model has its limbs as 'shell' afterwards."""
    import bmesh
    from graft import colours, pieces_of
    v, f = m['v'], m['f']
    own = np.where(held[f], 0, limb[:, None])
    key, at = np.unique(np.c_[f.ravel(), own.ravel()], axis=0, return_inverse=True)
    v, f = v[key[:, 0]], at.ravel().reshape(-1, 3)
    of = np.zeros(len(v), int)
    of[f.ravel()] = np.repeat(limb, 3)
    # Edges with one side only.
    e = np.sort(np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]], 1)
    e, many = np.unique(e, axis=0, return_counts=True)
    rim = e[many == 1]
    held_ = held[key[:, 0]]
    new = []
    for q in np.unique(limb):
        # Where a limb was cut loose from an armpit downwards its rim and that of the body are one: each is closed for itself.
        mine = rim[((of[rim] == q) | held_[rim]).all(1) & (of[rim] == q).any(1)]
        if not len(mine):
            continue
        used, g = np.unique(mine, return_inverse=True)
        g = g.reshape(-1, 2)
        b = bmesh.new()
        vs = [b.verts.new(p) for p in v[used]]
        for i, j in g:
            b.edges.new((vs[i], vs[j]))
        ends = np.flatnonzero(np.bincount(g.ravel(), minlength=len(used)) == 1)
        hang = pieces_of(np.c_[g, g[:, 0]])
        whose = dict(zip(g.ravel(), np.repeat(hang, 2)))
        for c in {whose[i] for i in ends}:
            pair = [i for i in ends if whose[i] == c]
            for i, j in zip(pair[::2], pair[1::2]):
                if b.edges.get((vs[i], vs[j])) is None:
                    b.edges.new((vs[i], vs[j]))
        bmesh.ops.holes_fill(b, edges=b.edges[:], sides=0)
        bmesh.ops.triangulate(b, faces=b.faces[:])
        b.verts.index_update()
        t = np.array([[k.index for k in t.verts] for t in b.faces], int).reshape(-1, 3)
        b.free()
        new.append((used[t], np.full(len(t), q)))
    new = new or [(np.zeros((0, 3), int), np.zeros(0, int))]
    new, whose = np.concatenate([q[0] for q in new]), np.concatenate([q[1] for q in new])
    k = (whose > 0) | (v[new][:, :, 2].mean(1) > open)
    new, whose = new[k], whose[k]
    c = colours(m) ** 2.2
    around, count = np.zeros((len(v), 3)), np.zeros(len(v))
    np.add.at(around, f.ravel(), np.repeat(c, 3, 0))
    np.add.at(count, f.ravel(), 1)
    around /= np.maximum(count, 1)[:, None]
    print('   cut loose:', len(v) - len(m['v']), 'corners, closed with', len(new), 'triangles', flush=True)
    n = len(new)
    # A cut is ragged: its rim is drawn together.
    f_ = np.r_[f, new]
    rag = np.zeros(len(v), np.float32)
    rag[new.ravel()] = 1
    times = int(np.clip(len(f) / 6000, 10, 240))
    A = evened(f_, len(v))
    for i in range(times // 12 + 1):
        rag = np.maximum(rag, np.minimum(1, (A @ rag) * 3) * 0.93)
    v = eased(v, f_, np.where(rag > 0.05, rag, 0), times)
    old = m.get('c', np.full((len(f), 3, 3), np.nan))
    return {**m, 'v': v, 'f': f_.astype(np.int32), 'uv': np.r_[m['uv'], np.zeros((n, 3, 2), m['uv'].dtype)], 'which': np.r_[m['which'], np.zeros(n, m['which'].dtype)],
            'c': np.r_[old, around[new]].astype(np.float32), 'shell': np.r_[limb, whose], 'of': of}


def eased(v, f, share, times):
    """Corners go to the middle of those around them, as far as share (0 to 1 for each) says."""
    k = np.flatnonzero(share > 0)
    A, s = evened(f, len(v))[k], share[k, None].astype(np.float32) * 0.7
    v = v.astype(np.float32).copy()
    for _ in range(times):
        v[k] += (A @ v - v[k]) * s
    return v


def felt(v, f):
    """Places with the way their skin faces: two skins that touch lie far apart in this."""
    n = np.zeros((len(v), 3))
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3):
        np.add.at(n, f[:, i], c)
    return np.c_[v, unit(n) * 0.04]


def own(J):
    """For `tied`: arms and legs hang on no bones but their own and the trunk, and the trunk not on the lower half of an arm."""
    def no(v, W, q):
        W = W.copy()
        ease = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
        for s in 'LR':
            t, far = down(v, J, 'arm', s)
            mine = q == ARM[s]
            for i, k in enumerate(NAMES):
                if k in (*TRUNK_, 'neck02', 'head') or k.startswith(('upperleg', 'lowerleg', 'foot')):
                    W[mine, i] *= 1 - ease(0.15, 0.5, t[mine])
                elif k.endswith(s) and 'arm' in k or k == f'wrist.{s}':
                    # Under an arm that hangs down the ribs are as near to it as its own skin.
                    W[~mine, i] *= (1 - ease(0.05, 0.12, far[~mine])) * (1 - ease(0.40, 0.65, t[~mine]))
                    if k.startswith(('lower', 'wrist')):
                        W[~mine, i] = 0
                elif not k.endswith(s) and k[:5] in ('upper', 'lower', 'wrist'):
                    W[mine, i] = 0
            for i, k in enumerate(NAMES):
                if k.startswith(('upperleg', 'lowerleg', 'foot')):
                    if not k.endswith(s):
                        W[q == LEG[s], i] = 0
        bare = W.sum(1) < 1e-6
        W[bare, NAMES.index('chest')] = 1
        return W
    return no


def frame(way, side):
    """Three axes: along a bone, across it as near to `side` as possible, and the third."""
    a = unit(way)
    b = unit(side - a * (side @ a))
    return np.stack([a, b, np.cross(a, b)], 1)


def straight(J, arms=0.55, bend=0.16, legs=0.035, face=None, toes=None):
    """Turns that stand a skeleton up: per bone the turn and where it begins, then the joints where they are now. arms: how far they are spread, legs
    likewise, bend: of an elbow, all in radians; face: directions in which the face looks and its crown points; toes: how steeply feet go down
    from the ankle, where it is not to stay as it is."""
    J = spots(J)
    R, new = {}, {}
    side = J['upperleg01.R'] - J['upperleg01.L']
    X = np.array((1.0, 0, 0))
    R['hips'] = frame(np.array((0, 0, 1.0)), X) @ frame(J['waist'] - J['hip'], side).T
    # What is upright stands above the ankles.
    new['hip'] = np.array((0, 0, J['hip'][2]))
    go = lambda k, parent, at: new[at_of(parent)] + R[parent] @ (J[k] - J[at_of(parent)])
    at_of = lambda bone: BONES[bone][0]
    new['waist'] = go('waist', 'hips', 'waist')
    across = J['upperarm01.R'] - J['upperarm01.L']
    # The back keeps a little of its curve.
    lean = lambda y: np.array((0, y, 1.0))
    mid = unit(side) + unit(across)
    R['belly'] = frame(lean(-0.06), X) @ frame(J['chest'] - J['waist'], mid).T
    new['chest'] = go('chest', 'belly', 'chest')
    R['chest'] = frame(lean(-0.06), X) @ frame(J['neck02'] - J['chest'], across).T
    new['neck02'] = go('neck02', 'chest', 'neck02')
    look, up = (np.array(q, float) for q in face) if face else (np.array((0, 1.0, 0)), np.array((0, 0, 1.0)))
    R['head'] = frame(np.array((0, 0, 1.0)), np.array((0, 1.0, 0))) @ frame(up, look).T
    R['neck02'] = frame(lean(0.35), X) @ frame(J['head'] - J['neck02'], across + np.cross(look, up) * 0.35).T
    new['head'] = go('head', 'neck02', 'head')
    for k in [k for k in J if k == 'crown' or k.startswith('eye')]:
        new[k] = go(k, 'head', k)
    for s, sx in (('L', -1), ('R', 1)):
        a, b, c, d = (J[f'{k}.{s}'] for k in ('upperarm01', 'lowerarm01', 'wrist', 'hand'))
        new[f'upperarm01.{s}'] = go(f'upperarm01.{s}', 'chest', '')
        t1 = np.array((sx * np.sin(arms), -0.05, -np.cos(arms)))
        t2 = np.array((sx * np.sin(arms * 0.8), -0.05 + bend * 1.6, -np.cos(arms * 0.8)))
        # The hinge of an elbow lies across both halves of the arm.
        bent = np.linalg.norm(np.cross(unit(b - a), unit(c - b)))
        hinge = np.cross(b - a, c - b) if bent > 0.12 else R['chest'].T @ np.cross(t1, t2)
        R[f'upperarm01.{s}'] = frame(t1, np.cross(t1, t2)) @ frame(b - a, hinge).T
        R[f'lowerarm01.{s}'] = frame(t2, np.cross(t1, t2)) @ frame(c - b, hinge).T
        R[f'wrist.{s}'] = R[f'lowerarm01.{s}']
        for k, parent in (('lowerarm01', 'upperarm01'), ('wrist', 'lowerarm01'), ('hand', 'wrist')):
            new[f'{k}.{s}'] = go(f'{k}.{s}', f'{parent}.{s}', '')
        a, b, c, d = (J[f'{k}.{s}'] for k in ('upperleg01', 'lowerleg01', 'foot', 'toe2-1'))
        new[f'upperleg01.{s}'] = go(f'upperleg01.{s}', 'hips', '')
        t1, t2 = np.array((sx * legs, 0.03, -1.0)), np.array((sx * legs * 0.6, -0.05, -1.0))
        ahead = d - c
        # Of a foot that hangs straight down the knee says where in front is.
        front = b - (a + c) / 2
        hangs = np.linalg.norm(ahead[:2]) < -ahead[2] / 2 and np.linalg.norm(np.cross(front, unit(c - a))) > 0.03
        front = front if hangs else ahead
        out = np.array((sx * 0.12, 1.0, 0))
        R[f'upperleg01.{s}'] = frame(t1, out) @ frame(b - a, front).T
        R[f'lowerleg01.{s}'] = frame(t2, out) @ frame(c - b, front).T
        long, slope = np.linalg.norm(ahead), np.arctan2(-ahead[2], np.linalg.norm(ahead[:2])) if toes is None else toes
        flat = unit(out) * long * np.cos(slope) - np.array((0, 0, long * np.sin(slope)))
        R[f'foot.{s}'] = frame(flat, np.array((0, 0, 1.0))) @ frame(ahead, front if hangs else np.array((0, 0, 1.0))).T
        for k, parent in (('lowerleg01', 'upperleg01'), ('foot', 'lowerleg01'), ('toe2-1', 'foot')):
            new[f'{k}.{s}'] = go(f'{k}.{s}', f'{parent}.{s}', '')
    return R, new, J


def stood(m, J, W, **how):
    """The model and its joints, standing upright with both feet on the ground."""
    R, new, J = straight(J, **how)
    v, out = m['v'].astype(float), np.zeros((len(m['v']), 3))
    for i, k in enumerate(NAMES):
        a = BONES[k][0]
        out += W[:, i:i + 1] * ((v - J[a]) @ R[k].T + new[a])
    low = out[:, 2].min()
    # One leg may be a little longer than the other in its file.
    return {**m, 'v': (out - (0, 0, low)).astype(np.float32)}, {k: q - (0, 0, low) for k, q in new.items()}
