"""Models from ../glb that nobody could drive as they are: without a skeleton, in one pose, some of them torn. Their head, hair and neck go
onto the free body (people.py), which wears clothes cut after theirs. `RECIPES` makes them, `light` in the end what guests.py makes of others."""
import re
import zipfile

import bpy
import numpy as np

from tools import CACHE, HERE

MODELS = HERE.parent / 'glb'


def raw(name, file, tall, turn=0.0, up=1.0):
    """The model as plain lists, facing +y, feet on the ground in the middle: corners, triangles, three spots in the picture per triangle,
    which picture, colours of those without one. Every surface once: some have each triangle twice, back to back."""
    path = CACHE / f'raw-{name}.npz'
    if path.exists():
        return dict(np.load(path))
    source = MODELS / file
    if source.suffix == '.zip':
        with zipfile.ZipFile(source) as z:
            source = CACHE / f'raw-{name}.glb'
            source.write_bytes(z.read(next(n for n in z.namelist() if n.endswith('.glb'))))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    vs, fs, uvs, which, at, names = [], [], [], [], 0, []
    pictures, flat = {}, []
    for o in bpy.context.scene.objects:
        if o.type != 'MESH' or o.name.startswith('Icosphere') or not len(o.data.polygons):
            continue
        me = o.data
        me.calc_loop_triangles()
        t = me.loop_triangles
        v, f, l = np.empty(len(me.vertices) * 3), np.empty(len(t) * 3, int), np.empty(len(t) * 3, int)
        me.vertices.foreach_get('co', v)
        t.foreach_get('vertices', f)
        t.foreach_get('loops', l)
        uv = np.zeros(len(me.loops) * 2)
        if me.uv_layers:
            me.uv_layers[0].data.foreach_get('uv', uv)
        M = np.array(o.matrix_world)
        vs.append(v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3])
        fs.append(f.reshape(-1, 3) + at)
        uvs.append(uv.reshape(-1, 2)[l].reshape(-1, 3, 2))
        at += len(vs[-1])
        slot = np.empty(len(t), int)
        t.foreach_get('material_index', slot)
        ids = []
        for m in o.data.materials or [None]:
            key = m.name if m else ''
            if key not in names:
                names.append(key)
                image, colour = base(m)
                flat.append(colour)
                if image is not None:
                    pictures[f'picture{len(names) - 1}'] = image
            ids.append(names.index(key))
        which.append(np.array(ids)[slot])
    v, f, uv, which = map(np.concatenate, (vs, fs, uvs, which))
    a = np.radians(turn + 180)
    v = v @ np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]]).T
    lo, hi = v.min(0), v.max(0)
    size = tall / (hi[2] - lo[2])
    v = (v - ((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2])) * size
    _, first, same = np.unique(np.round(v / 0.0002), axis=0, return_index=True, return_inverse=True)
    v, f = v[first], same.ravel()[f]
    good = np.flatnonzero((f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 2] != f[:, 0]))
    good = good[np.sort(np.unique(np.sort(f[good], 1), axis=0, return_index=True)[1])]
    out = dict(v=v.astype(np.float32), f=f[good].astype(np.int32), uv=uv[good].astype(np.float32), which=which[good].astype(np.int16), names=np.array(names), flat=np.array(flat, np.float32), **pictures)
    np.savez(path, **out)
    return out


def base(m):
    """The picture of a material's colour, top row first, and its plain colour."""
    if m is None or not m.node_tree:
        return None, (0.8, 0.8, 0.8)
    node = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if node is None:
        return None, (0.8, 0.8, 0.8)
    socket = node.inputs['Base Color']
    seek = [l.from_node for l in socket.links]
    while seek:
        n = seek.pop()
        if n.type == 'TEX_IMAGE' and n.image:
            w, h = n.image.size
            a = np.empty(w * h * 4, np.float32)
            n.image.pixels.foreach_get(a)
            return (np.clip(a.reshape(h, w, 4)[::-1, :, :3], 0, 1) * 255 + 0.5).astype(np.uint8), (1, 1, 1)
        seek += [l.from_node for i in n.inputs for l in i.links]
    return None, tuple(socket.default_value)[:3]


def colours(m, f=None):
    """The colour in the middle of every triangle, 0 to 1 as on the screen."""
    f = np.arange(len(m['f'])) if f is None else f
    out = m['flat'][m['which'][f]].copy()
    for i in range(len(m['names'])):
        k = m['which'][f] == i
        if f'picture{i}' in m and k.any():
            im = m[f'picture{i}']
            uv = m['uv'][f[k]].mean(1) % 1
            out[k] = im[np.minimum(((1 - uv[:, 1]) * len(im)).astype(int), len(im) - 1), np.minimum((uv[:, 0] * im.shape[1]).astype(int), im.shape[1] - 1)] / 255
    if 'c' in m:
        c = m['c'][f].mean(1)
        out = np.where(np.isnan(c), out, c ** (1 / 2.2))
    return out


# --- cutting and joining ------------------------------------------------------------------------------------------------

unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
ease = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
L, R = -1, 1        # a person's right is where x is positive


def middles(m):
    return m['v'][m['f']].mean(1)


def keep(m, those):
    """The triangles for which `those` is true, with no corners left over."""
    f = m['f'][those]
    used, g = np.unique(f, return_inverse=True)
    out = {**m, 'v': m['v'][used], 'f': g.reshape(-1, 3), 'uv': m['uv'][those], 'which': m['which'][those]}
    for k in ('c', 'shell'):
        if k in m:
            out[k] = m[k][those]
    return out


APART = np.array(((0, 0, 0), (-1.0, 0, 0), (1.0, 0, 0), (-0.35, 0, -1.2), (0.35, 0, -1.2)))
TRUNK, ARM, LEG = 0, {'L': 1, 'R': 2}, {'L': 3, 'R': 4}


def mirrored(m, x=0.0):
    """Its other side: x is where the mirror stands."""
    return {**m, 'v': m['v'] * np.float32((-1, 1, 1)) + np.float32((2 * x, 0, 0)), 'f': m['f'][:, ::-1], 'uv': m['uv'][:, ::-1], **({'shell': np.array((0, 2, 1, 4, 3))[m['shell']]} if 'shell' in m else {}), **({'c': m['c'][:, ::-1]} if 'c' in m else {})}


def joined(*all_):
    """Several models as one. Their pictures stay apart."""
    out = dict(v=[], f=[], uv=[], which=[], c=[], shell=[])
    names, flat, pictures, at = [], [], {}, 0
    for m in all_:
        n = len(names)
        out['v'].append(m['v'])
        out['f'].append(m['f'] + at)
        out['uv'].append(m['uv'])
        out['which'].append(m['which'] + n)
        out['c'].append(m['c'] if 'c' in m else np.full((len(m['f']), 3, 3), np.nan, np.float32))
        out['shell'].append(m['shell'] if 'shell' in m else np.zeros(len(m['f']), int))
        at += len(m['v'])
        for i, k in enumerate(m['names']):
            names.append(f'{n}.{k}')
            flat.append(m['flat'][i])
            if f'picture{i}' in m:
                pictures[f'picture{n + i}'] = m[f'picture{i}']
    return {**{k: np.concatenate(q) for k, q in out.items()}, 'names': np.array(names), 'flat': np.array(flat), **pictures}


def neighbours(m):
    """Every corner's neighbours as a matrix that takes their mean."""
    from scipy.sparse import coo_matrix, diags
    f, n = m['f'], len(m['v'])
    i, j = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]).T
    A = coo_matrix((np.ones(2 * len(i)), (np.r_[i, j], np.r_[j, i])), (n, n)).tocsr()
    A.data[:] = 1
    return diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A


def mirrored_joints(J):
    """The left arm is where the right one is."""
    return {**J, **{k[:-1] + 'L': J[k] * (-1, 1, 1) for k in J if re.match('(upperarm|lowerarm|wrist|finger|hand).*R$', k)}}


def halved(m, low, too, face, wide, arm_=None, once=False):
    """Above `low` and with the triangles `too` its left side becomes the mirror of the right one. Above `face` only what is further left than `wide`, which may be a table by height. `once`: triangles that have no mirror."""
    p, x = middles(m), m['v'][m['f']][..., 0].max(1)
    if not np.isscalar(wide):
        wide = np.interp(p[:, 2], *np.array(wide).T)
    arm_ = too if arm_ is None else arm_
    high = (p[:, 2] > low) | too
    m = {**m, 'shell': np.where(arm_, ARM['R'], TRUNK)}
    a = keep(m, high & (x > 0) & ((p[:, 2] < face + 0.02) | (p[:, 0] > wide)) & ~np.asarray(once))
    v = a['v'].copy()
    v[:, 0] = np.maximum(v[:, 0], 0)
    a['v'] = v
    return joined(keep({**m, 'v': np.where((m['v'][:, 2:] < face) & (m['v'][:, 2:] > low), np.maximum(m['v'], (0, -9, -9)), m['v']).astype(np.float32)}, high & np.where(p[:, 2] > face, p[:, 0] > -wide - 0.012, x > 0)), mirrored(a), keep(m, ~high))


def spun(axis, degrees):
    from people import rot
    return rot(axis, degrees)


def turned(m, at, R_, share):
    """Turns part of a model round `at`: share(v) says how far each corner goes along, 0 to 1."""
    v = m['v'].astype(float)
    s = share(v)
    rv = angle_of(R_)
    # By as much of the angle, not of the way, or a neck would grow thin.
    out = v.copy()
    k = s > 1e-4
    out[k] = np.einsum('nij,nj->ni', about(rv[None] * s[k, None]), v[k] - at) + at
    return {**m, 'v': out.astype(np.float32)}


def angle_of(M):
    from mathutils import Matrix
    q = Matrix(np.asarray(M).tolist()).to_quaternion()
    axis, a = q.to_axis_angle()
    return np.array(axis) * a


def about(rv):
    """Matrices for turns given as axis times angle."""
    a = np.linalg.norm(rv, axis=1)
    k = rv / (a[:, None] + 1e-12)
    K = np.zeros((len(rv), 3, 3))
    K[:, 0, 1], K[:, 0, 2], K[:, 1, 0], K[:, 1, 2], K[:, 2, 0], K[:, 2, 1] = -k[:, 2], k[:, 1], k[:, 2], -k[:, 0], -k[:, 1], k[:, 0]
    return np.eye(3) + np.sin(a)[:, None, None] * K + (1 - np.cos(a))[:, None, None] * (K @ K)


def along(p, *path):
    """How far down a chain of joints spots are (0 to 1 for the first stretch, 1 to 2 for the second …) and how far from it."""
    best, at = np.full(len(p), np.inf), np.zeros(len(p))
    path = [np.asarray(q, float) for q in path]
    for i, (a, b) in enumerate(zip(path, path[1:])):
        t = (p - a) @ (b - a) / ((b - a) @ (b - a))
        q = np.clip(t, 0, 1)
        d = np.linalg.norm(p - a - q[:, None] * (b - a), axis=1)
        k = d < best
        best[k], at[k] = d[k], i + (t if i == 0 else np.maximum(t, 0))[k]
    return at, best


# --- made light ---------------------------------------------------------------------------------------------------------

def normals(v, f):
    e = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, f[:, k], e)
    return unit(n)


def thing(m, name):
    """The model as an object of Blender's, with materials that show its colours."""
    me = bpy.data.meshes.new(name)
    me.from_pydata(m['v'].tolist(), [], m['f'].tolist())
    me.uv_layers.new(name='uv').data.foreach_set('uv', m['uv'].astype(np.float32).ravel())
    c = m.get('c')
    if c is not None:
        a = me.color_attributes.new('tone', 'FLOAT_COLOR', 'CORNER')
        a.data.foreach_set('color', np.concatenate([np.nan_to_num(c, nan=0.5), np.ones((len(c), 3, 1))], 2).astype(np.float32).ravel())
    which = m['which'].copy()
    n = len(m['names'])
    by_corner = np.zeros(len(which), bool) if c is None else ~np.isnan(c[:, 0, 0])
    which[by_corner] = n
    for i in range(n + bool(by_corner.any())):
        mat = bpy.data.materials.new(f'{name}{i}')
        mat.use_nodes = True
        t = mat.node_tree
        p = next(q for q in t.nodes if q.type == 'BSDF_PRINCIPLED')
        if i == n:
            node = t.nodes.new('ShaderNodeVertexColor')
            node.layer_name = 'tone'
            t.links.new(node.outputs['Color'], p.inputs['Base Color'])
        elif f'picture{i}' in m:
            a = m[f'picture{i}']
            im = bpy.data.images.new(f'{name}{i}', a.shape[1], a.shape[0])
            im.pixels.foreach_set(np.dstack([a[::-1].astype(np.float32) / 255, np.ones(a.shape[:2], np.float32)]).ravel())
            im.update()
            node = t.nodes.new('ShaderNodeTexImage')
            node.image = im
            t.links.new(node.outputs['Color'], p.inputs['Base Color'])
        else:
            p.inputs['Base Color'].default_value = (*map(float, m['flat'][i]), 1)
        me.materials.append(mat)
    me.polygons.foreach_set('material_index', which.astype(int))
    me.polygons.foreach_set('use_smooth', np.ones(len(which), bool))
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def voted(f, label, times=8):
    """No lonely triangles: each takes what most of those around it are."""
    from scipy.sparse import coo_matrix
    n, k = f.max() + 1, label.max() + 1
    at = coo_matrix((np.ones(f.size), (np.repeat(np.arange(len(f)), 3), f.ravel())), (len(f), n)).tocsr()
    for _ in range(times):
        one = np.eye(k)[label]
        label = np.argmax(at @ (at.T @ one) + one * 2, 1)
    return label


def light(name, quick=False):
    """What guests.light makes of a model, for one put together here."""
    import pickle

    import guests
    from figures import KIND, thinner
    from walkers import lighter
    g = guests.GUESTS[name]
    parts = g['parts']
    m, found, which = RECIPES[name]()
    found = {k: np.asarray(q, float) for k, q in found.items()}
    for s in 'LR':
        found.setdefault(f'toe2-1.{s}', found[f'foot.{s}'] * (1, 1, 0.4) + (0, 0.12, 0))
    h = guests.skeleton(found)
    names = [p.name for p in parts]
    shell = m['shell'].copy() if 'shell' in m else np.zeros(len(m['f']), int)
    label = voted(m['f'], which(middles(m), colours(m), shell), 5)
    legs, mid = np.isin(label, [names.index(k) for k in ('legs', 'shoes')]), middles(m)
    hip = min(found['upperleg01.L'][2], found['upperleg01.R'][2])
    far = [along(mid, *(found[f'{k}.{s}'] for k in ('upperleg01', 'lowerleg01', 'foot', 'toe2-1')))[1] for s in 'LR']
    legs &= (shell == TRUNK) & (mid[:, 2] < hip - 0.06)
    shell[legs] = np.where(far[0] < far[1], LEG['L'], LEG['R'])[legs]
    # Fewer triangles in two steps: all of it first, then every part as many as it is worth.
    from scipy.spatial import cKDTree
    high_v, place = np.unique(m['v'].astype(float), axis=0, return_inverse=True)
    high_f = place.ravel()[m['f']]
    who = np.zeros((len(high_v), 5), bool)
    who[high_f, shell[:, None]] = True
    kept, f = lighter(high_v, high_f, normals(high_v, high_f), 70000, who @ (1 << np.arange(5)))
    v = high_v[kept]
    # Every corner is one of the old ones and knows to which limbs it belonged.
    limb = np.argmax(who[kept][f].sum(1) + np.array((0.5, 0, 0, 0, 0)), 1)
    was = np.zeros(len(f), int)
    # A name goes by the corners first: cloth lies too close to skin to tell the two apart by place.
    share = np.zeros((len(high_v), len(parts)))
    np.add.at(share, (high_f.ravel(), np.repeat(label, 3)), 1)
    share = (share / np.maximum(share.sum(1, keepdims=True), 1))[kept][f].sum(1)
    for q in np.unique(limb):
        mine, theirs = limb == q, np.flatnonzero(shell == q)
        share[mine, label[theirs][cKDTree(mid[theirs]).query(v[f[mine]].mean(1))[1]]] += 0.4
        was[mine] = np.argmax(share[mine], 1)
        was[mine] = voted(f[mine], was[mine])
    high_label, high_shell, high_bad = label, shell, getattr(which, 'bad', np.zeros(len(label), bool))
    label, shell = was, limb
    # Two limbs do not share a corner, though both have one in the same place.
    used, f = np.unique(f.ravel() + len(v) * np.repeat(shell, 3), return_inverse=True)
    v, f = v[used % len(v)], f.reshape(-1, 3)
    border = np.zeros(len(v), bool)
    edge = np.zeros(len(v), int) - 1
    for i in range(len(parts)):
        c = np.unique(f[label == i])
        border[c[edge[c] >= 0]] = True
        edge[c] = i
    # Where a limb was cut from the trunk both sides keep their corners.
    of = np.zeros(len(v), int)
    of[f.ravel()] = np.repeat(shell, 3)
    place = np.unique(np.round(v / 1e-5), axis=0, return_inverse=True)[1].ravel()
    who = np.zeros((place.max() + 1, 5), bool)
    who[place, of] = True
    border |= who.sum(1)[place] > 1
    n = normals(v, f)
    lows, labels, shells = [], [], []
    for i, p in enumerate(parts):
        k = label == i
        assert k.any(), f'{name}: nothing is {p.name}'
        used, t = np.unique(f[k], return_inverse=True)
        q, t = thinner(v[used], t.reshape(-1, 3), n[used], p.want, keep=border[used])
        lows.append(used[q][t])
        labels.append(np.full(len(t), i))
    f, label = np.concatenate(lows), np.concatenate(labels)
    used, f = np.unique(f, return_inverse=True)
    v, f, of = v[used], f.reshape(-1, 3), of[used]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    used, t = np.unique(m['f'].ravel() + len(m['v']) * np.repeat(high_shell, 3), return_inverse=True)
    high = thing({**m, 'v': m['v'][used % len(m['v'])] + APART[used // len(m['v'])], 'f': t.reshape(-1, 3)}, 'high')
    me = bpy.data.meshes.new('low')
    # What the arms and legs hide now shows as soon as they move: they are apart for this look, and in the light of the picture.
    me.from_pydata((v + APART[of]).tolist(), [], f.tolist())
    low = bpy.data.objects.new('low', me)
    bpy.context.scene.collection.objects.link(low)
    # Of clothes everything stays: a hem lies so close to the skin that it would lose teeth.
    free = guests.seen([low], 24)[0] | np.isin(label, [i for i, p in enumerate(parts) if p.name in ('top', 'trousers', 'shoes')])
    f, label = f[free], label[free]
    order = np.argsort(label, kind='stable')
    f, label = f[order], label[order]
    W = shared(h, v, f, label, names, found, of)
    me = bpy.data.meshes.new('lower')
    me.from_pydata((v + APART[of]).tolist(), [], f.tolist())
    me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    me.uv_layers.new(name='uv')
    low.data = me
    guests.select(low)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=np.radians(66), island_margin=0.0)
    bpy.ops.object.mode_set(mode='OBJECT')
    u = np.empty(len(f) * 6)
    me.uv_layers[0].data.foreach_get('uv', u)
    # An island that lies on two parts keeps one size: that of the greater.
    uv = u.reshape(-1, 3, 2)
    room = np.array([p.room for p in parts])
    isle = islands(f, uv)
    size = np.zeros((isle.max() + 1, len(parts)))
    np.add.at(size, (isle, label), 1)
    uv = uv * room[np.argmax(size, 1)][isle][:, None, None]
    me.uv_layers[0].data.foreach_set('uv', uv.ravel())
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='ADD', margin=0.0018)
    bpy.ops.object.mode_set(mode='OBJECT')
    pixels = 512 if quick else 2048
    colour, bumps, open_ = guests.baked([guests.Part('all', '', 'skin', 9000)], {'all': high}, {'all': low}, pixels)
    # guests.corners sorts its corners, not its triangles.
    co, tri, no, uv = guests.corners(low)
    of_ = of[f[:, 0]]
    side = np.zeros(len(co), int)
    side[tri.ravel()] = np.repeat(of_, 3)
    co = co - APART[side]
    patched(colour, co, tri, uv, label, of_, m, high_shell, high_label, high_bad)
    pieces = []
    for i, p in enumerate(parts):
        t = tri[label == i]
        used, t, first = (lambda u, i, inv: (u, inv, i))(*np.unique(t, return_index=True, return_inverse=True))
        q = guests.Piece()
        q.name, q.kind, q.mat, q.dye = p.name, KIND[p.kind], p.mat, p.dye
        q.v, q.f, q.n, q.uv = co[used], t.reshape(-1, 3), no[used], uv[used]
        q.w = W[f[label == i].ravel()[first]]
        q.lid = np.zeros(len(q.v))
        pieces.append(q)
    out = dict(h=h, pieces=pieces, colour=guests.srgb(colour[..., :3]), bumps=bumps[..., :3], open=open_[..., 0], found=found)
    (CACHE / f'guest-{name}{"-quick" if quick else ""}.pkl').write_bytes(pickle.dumps(out))
    print(name, {q.name: len(q.f) for q in pieces}, 'total', sum(len(q.f) for q in pieces), flush=True)
    return out


def shared(h, v, f, label, names, found, of, soft=5):
    """Shares of all bones for every corner. Where two parts meet both have the same, or a gap would open there."""
    import guests
    W, many = np.zeros((len(v), len(h.names))), np.zeros(len(v))
    side_of = {1: 'L', 2: 'R'}
    down = {s: lambda at, s=s: along(at[None], *chain(found, s))[0][0] for s in 'LR'}
    off = {s: lambda at, s=s: along(at[None], *chain(found, s))[1][0] for s in 'LR'}
    for i, k in enumerate(names):
        c = np.unique(f[label == i])
        if len(c):
            rows = guests.guessed(k, v[c], found)
            for row, at, q in zip(rows, v[c], of[c]):
                for bone in list(row):
                    side = bone[-1]
                    arm_ = bone.split('.')[0] in ('upperarm01', 'lowerarm01', 'wrist')
                    # A limb follows its own bones, the trunk no arm but at the shoulder.
                    if len(row) > 1 and (q in (1, 3) and side == 'R' or q in (2, 4) and side == 'L' or q in (1, 2) and bone == 'spine' and down[side_of[q]](at) > 0.3
                                         or q == TRUNK and arm_ and k != 'arms' and np.linalg.norm(at - found[f'upperarm01.{side}']) > 0.13 and off[side](at) > 0.072):
                        del row[bone]
            W[c] += guests.tied(h, v[c], rows)
            many[c] += 1
    W /= np.maximum(many, 1)[:, None]
    # Corners in one place that belong to two shells count as one.
    apart = of.copy()
    hip = min(found['upperleg01.L'][2], found['upperleg01.R'][2])
    for s in 'LR':
        apart[(of == ARM[s]) & (along(v, *chain(found, s))[0] < 0.35) | (of == LEG[s]) & (v[:, 2] > hip - 0.14)] = TRUNK
    same = np.unique(np.c_[np.round(v / 1e-4), apart], axis=0, return_inverse=True)[1].ravel()
    g = dict(v=np.zeros((same.max() + 1, 3)), f=same[f])
    one = np.zeros((same.max() + 1, W.shape[1]))
    np.add.at(one, same, W)
    one /= np.bincount(same)[:, None]
    A = neighbours(g)
    for _ in range(soft):
        one = one * 0.5 + (A @ one) * 0.5
    one /= one.sum(1, keepdims=True) + 1e-12
    return one[same].astype(np.float32)


def patched(colour, co, tri, uv, label, limb, m, shell, high, bad):
    """Paints what was never seen, or was stained by what lay on it, like its surroundings."""
    from scipy.spatial import cKDTree
    from walkers import cover
    n = len(colour)
    t, share = cover(np.c_[uv[:, 0], 1 - uv[:, 1]] * n, tri, n)
    on = np.argwhere(t >= 0)
    k = t[on[:, 0], on[:, 1]]
    p = (co[tri[k]] * share[on[:, 0], on[:, 1]][..., None]).sum(1)
    # The picture holds light, not what a screen is told.
    v, c = middles(m), colours(m) ** 2.2
    wide = 3 * np.sqrt(np.median(np.linalg.norm(np.cross(m['v'][m['f'][:, 1]] - m['v'][m['f'][:, 0]], m['v'][m['f'][:, 2]] - m['v'][m['f'][:, 0]]), axis=1)))
    many = 0
    for i in np.unique(label):
        for q in np.unique(limb[label == i]):
            mine = np.flatnonzero((label[k] == i) & (limb[k] == q))
            all_ = np.flatnonzero(shell == q)
            good = np.flatnonzero((shell == q) & (high == i) & ~bad)
            if len(good) < 50 or not len(mine):
                continue
            far, at = cKDTree(v[all_]).query(p[mine], workers=4)
            lost = mine[(far > max(wide, 0.006)) | bad[all_[at]]]
            if len(lost):
                near = cKDTree(v[good]).query(p[lost], k=48, workers=4)
                w = 1 / (near[0] + 0.004)
                colour[on[lost, 0], on[lost, 1], :3] = (c[good][near[1]] * w[..., None]).sum(1) / w.sum(1)[:, None]
                many += len(lost)
    print('   painted anew', many, 'of', len(on))


def islands(f, uv):
    """Which triangles lie together in the picture."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    key = np.unique(np.c_[f.reshape(-1), np.round(uv.reshape(-1, 2) * 1e5)], axis=0, return_inverse=True)[1].ravel()
    n = len(f)
    A = coo_matrix((np.ones(3 * n), (np.repeat(np.arange(n), 3), key)), (n, key.max() + 1)).tocsr()
    return connected_components(A @ A.T)[1]


# --- the seven ----------------------------------------------------------------------------------------------------------

def shifted(m, table):
    """table: height, and how far everything there moves to the right, ahead, and turns left (degrees) about the middle."""
    z, x, y, a = np.array(table, float).T
    v = m['v'].astype(float)
    a = np.radians(np.interp(v[:, 2], z, a))
    dx, dy = v[:, 0] + np.interp(v[:, 2], z, x), v[:, 1] + np.interp(v[:, 2], z, y)
    return {**m, 'v': np.c_[np.cos(a) * dx - np.sin(a) * dy, np.sin(a) * dx + np.cos(a) * dy, v[:, 2]].astype(np.float32)}


def with_joints(m, J, how, *a):
    """Does the same to a model and its joints."""
    q = how({**m, 'v': np.r_[m['v'], np.array(list(J.values()), np.float32)]}, *a)
    n = len(m['v'])
    return {**q, 'v': q['v'][:n]}, dict(zip(J, q['v'][n:].astype(float)))


def pieces_of(f):
    """Which triangles hang together by their corners."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    n = f.max() + 1
    i, j = np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]]
    return connected_components(coo_matrix((np.ones(len(i)), (i, j)), (n, n)), directed=False)[1][f[:, 0]]


def chain(J, s):
    """An arm from the shoulder over elbow and wrist to the finger tips."""
    a, b, c = (J[f'{k}.{s}'] for k in ('upperarm01', 'lowerarm01', 'wrist'))
    return a, b, c, J[f'hand.{s}'] if f'hand.{s}' in J else c + unit(c - b) * 0.17


def arm(m, J, s, at, way, thick, no=None):
    """The triangles of an arm, and what hangs on it alone: the shoulder is cut through at `at` across `way`, and nothing belongs to it that
    is further from its bones than thick (how far down, metres) says or for which `no` is true: a hand may have grown into a skirt."""
    p = middles(m)
    d = (p - at) @ unit(np.array(way, float))
    t, far = along(p, *chain(J, s))
    near = (far < np.interp(t, *np.array(thick).T)) & ((d > 0) | (t > 0.5))
    if no is not None:
        near &= ~no
    rest = np.flatnonzero(near)
    c = pieces_of(m['f'][rest])
    hand = (t[rest] > 1.3) & (far[rest] < 0.05)
    k = np.zeros(len(p), int) - 1
    k[rest] = c
    most = np.bincount(c[hand]).argmax()
    print('   arm', s, (k == most).sum(), 'of', len(p), 'reaches', p[k == most].min(0).round(2), p[k == most].max(0).round(2), flush=True)
    return k == most


def without(m, lost):
    """Without these triangles and all that hung on them alone."""
    m = keep(m, ~lost)
    c = pieces_of(m['f'])
    many = np.bincount(c)
    out = keep(m, many[c] > many.max() * 0.02)
    print('   crumbs', len(m['f']) - len(out['f']), flush=True)
    return out


class Seen:
    """What the parts are told apart by: place and colour of every triangle."""

    def __init__(s, p, c, J=None, shell=None):
        s.x, s.y, s.z = p.T
        s.r, s.g, s.b = c.T
        s.v, s.low = c.max(1), c.min(1)
        s.sat = (s.v - s.low) / (s.v + 1e-6)
        s.warm = s.b / (s.r + 1e-6)
        s.name = np.full(len(p), '', object)
        s.bad = np.zeros(len(p), bool)
        # Skin is between red and yellow where pink cloth is red.
        s.hue = (s.g - s.b) / np.maximum(s.r - s.b, 0.02)
        if J is None:
            return
        s.down, s.off = np.where((a := along(p, *chain(J, 'L')))[1] < (b := along(p, *chain(J, 'R')))[1], a, b)
        s.limb, s.near = np.zeros(len(p), bool), s.off
        if shell is not None and np.isin(shell, (1, 2)).any():
            # The arms are shells of their own: nothing else is one.
            s.limb = np.isin(shell, (1, 2))
            s.off = np.where(s.limb, s.off, 9)

    def is_(s, name, where):
        s.name[(s.name == '') & where] = name


def told(name, J, how, rest=()):
    """`how` names the triangles of a Seen, the first name that fits counts. rest: names of the last ones, where they are known."""
    import guests
    names = [p.name for p in guests.GUESTS[name]['parts']]

    def which(p, c, shell):
        n = len(p) - len(rest)
        s = Seen(p[:n], c[:n], J, shell[:n])
        how(s)
        which.bad = np.r_[s.bad, np.zeros(len(rest), bool)]
        s.name[s.limb & ~np.isin(s.name.astype(str), ('arms', 'top', 'chest'))] = 'arms'
        assert set(s.name) <= set(names), set(s.name) - set(names)
        return np.array([names.index(k) for k in (*s.name, *rest)])
    return which


def joints(**k):
    """upperarm_R=(x, y, z) and so on."""
    long = dict(upperarm='upperarm01', lowerarm='lowerarm01', wrist='wrist', upperleg='upperleg01', lowerleg='lowerleg01', foot='foot', toe='toe2-1', eye='eye', hand='hand')
    out = {}
    for q, at in k.items():
        a, _, s = q.partition('_')
        out[f'{long[a]}.{s}' if s else {'neck': 'neck02'}.get(a, a)] = np.array(at, float)
    return out


def nem():
    import folk

    def wear(b):
        folk.shoes(b, 'leather', 0xe9ded0, 0xc9b9a6)
        folk.shirt(b, 0xe9b9b9, low=0.09, sleeve=0.34, loose=0.003, room=0.010, neck=NECK, grow=0.05, dye=1.0)
        folk.skirt(b, 0xe9b9b9, b.knee + 0.10, flare=0.012, top=0.02, grow=0.05, folds=0.005, dye=1.0)
    m = raw('nem', '36__yu_i_nem_wse.glb', 1.70)

    def kind(s):
        dark, x = s.v < 0.36, s.x - 0.032
        s.is_('neck', (s.z > 1.405) & (s.z < 1.488) & (np.abs(x) < 0.06) & (s.y > -0.03) & (dark | (s.y < 0.13) & (s.z > 1.43)))
        s.is_('hair', (s.z > 1.31) & dark & ((s.z > 1.45) | (s.y < 0.06)) | (s.z > 1.62) | (s.z > 1.50) & (s.y < 0.0))
        s.is_('head', s.z > 1.455)
    return crowned('nem', m, (0.030, 0.115, 1.555), kind, wear, dict(tall=0.24, slim=0.42), 1.68, 0.56, belt=(0.94, (0.80, 0.58, 0.58)))


def singer():
    import folk

    def white(b, r):
        down = b.neck - r[:, 2]
        tie = (np.abs(r[:, 0]) < np.interp(down, (0.02, 0.05, 0.30, 0.34), (0.020, 0.013, 0.026, 0.003))) & (r[:, 1] > 0) & (down > 0.02) & (down < 0.34)
        return np.where(tie[:, None], folk.rgb(0x1d1b26), folk.rgb(0xf0eff2))

    def plaid(r):
        a, z = np.arctan2(r[:, 1], r[:, 0]) * 9 / np.pi * 2, r[:, 2] / 0.075
        line = lambda t, wide: (np.abs(t - np.round(t)) < wide).astype(float)
        light = 0.42 * line(a, 0.05) + 0.42 * line(z, 0.05) + 0.22 * line(a + 0.5, 0.16) + 0.22 * line(z + 0.5, 0.16)
        return np.array(folk.rgb(0x3b3558)) * (1 - light[:, None]) + np.array(folk.rgb(0xb9aed0)) * light[:, None]

    def wear(b):
        folk.shoes(b, 'sneaker', 0xf0eff2, 0xffffff, 0xd8d5de)
        folk.shirt(b, lambda r: white(b, r), low=0.09, sleeve=0.40, loose=0.006, room=0.010, neck=NECK, grow=0.05, dye=1.0)
        folk.skirt(b, plaid, b.knee + 0.16, flare=0.07, top=0.02, grow=0.05, folds=0.020, dye=1.0)
    m = raw('singer', '38__singing_wse_girl.glb', 1.70)

    def kind(s):
        x = s.x - 0.067
        s.is_('hair', (s.z > 1.20) & (s.g < s.r * 0.42) & (s.warm < 0.95) & (s.y < 0.05) & (np.abs(x) < 0.16) | (s.z > 1.645) & (np.abs(x) < 0.14) | (s.z > 1.50) & (s.y < -0.10) & (np.abs(x) < 0.13))
        s.is_('head', (s.z > 1.485) & (np.abs(x) < 0.09) & (s.y < 0.03))
        s.is_('neck', (s.z > 1.405) & (np.abs(x) < 0.062) & (s.y < 0.03))
        # The collar of her own shirt stood up to her jaw.
        s.name[np.isin(s.name, ('head', 'neck')) & (s.z < 1.535) & (s.sat < 0.13) & (s.v < 0.97)] = ''
    return crowned('singer', m, (0.067, -0.025, 1.572), kind, wear, dict(tall=0.24, slim=0.42), 1.68, 0.64, socks=(0.38, 0xf0eff2))


def bather():
    import folk

    def wear(b):
        folk.shoes(b, 'sandal', 0xc79a62, 0xe6d3ad)
        folk.shirt(b, folk.printed(b, 0xeef0ea, (0xd8505f, 0x3f86b4, 0x6fae9b, 0xe58a5a), 0.050, 0.62), low=0.16, sleeve=0.50, loose=0.016, room=0.018, neck=(0.0, 0.05, 0.09), grow=0.09, dye=1.0, open_=0.075)
    m = raw('bather', '35__pantai_girl_party_wse.glb', 1.64)
    J = joints(upperarm_R=(0.085, -0.065, 1.305), lowerarm_R=(0.155, -0.065, 1.06), wrist_R=(0.225, -0.015, 0.82), hand_R=(0.25, 0.0, 0.68), upperarm_L=(-0.18, -0.065, 1.305), lowerarm_L=(-0.355, 0.0, 1.275), wrist_L=(-0.255, 0.005, 1.46),
               hand_L=(-0.16, -0.05, 1.50), upperleg_R=(0.06, 0.01, 0.84), lowerleg_R=(0.018, -0.012, 0.48), foot_R=(-0.018, -0.045, 0.075), toe_R=(-0.02, 0.06, 0.015), upperleg_L=(-0.105, 0.02, 0.84),
               lowerleg_L=(-0.052, 0.105, 0.49), foot_L=(-0.093, -0.115, 0.175), toe_L=(-0.10, -0.09, 0.045), neck=(-0.045, -0.035, 1.385), head=(-0.045, -0.015, 1.455), eye_R=(-0.015, 0.045, 1.497), eye_L=(-0.077, 0.045, 1.497))
    m, J = with_joints(m, J, shifted, [(0, 0.075, 0, 0), (0.3, 0.060, 0, 0), (0.6, 0.045, 0, 0), (0.9, 0.028, 0, 0), (1.3, 0.045, 0, 0), (2, 0.045, 0, 0)])
    # The hat goes, and of the robe what would end in a wheel.
    p, c = middles(m), colours(m)
    straw = (p[:, 0] > 0.19) & (p[:, 2] < 0.79) & ((c[:, 1] > c[:, 0] * 0.655) & (c[:, 2] < c[:, 0] * 0.46) | (p[:, 2] < 0.685))
    legs = np.min([along(p, *(J[f'{k}.{s}'] for k in ('upperleg01', 'lowerleg01', 'foot', 'toe2-1')))[1] for s in 'LR'], 0)
    skin = (c[:, 1] - c[:, 2] > 0.2 * (c[:, 0] - c[:, 2])) & (c[:, 0] > c[:, 2] * 1.13)
    robe = (p[:, 2] < 0.60 + 0.006 * np.sin(p[:, 0] * 30)) & (p[:, 1] < -0.012) & (p[:, 2] > 0.25) & ((legs > 0.075) | (legs > 0.05) & ~skin)
    m = without(m, straw | robe)
    p, c = middles(m), colours(m)
    dark, cloth = c.max(1) < 0.25, (c[:, 1] - c[:, 2] < 0.2 * (c[:, 0] - c[:, 2])) | (c[:, 0] < c[:, 2] * 1.13)
    mine = arm(m, J, 'R', np.array((0.150, -0.065, 1.27)), (1, 0, 0.12), ((0, 0.13), (0.8, 0.11), (1, 0.09), (1.12, 0.055), (1.6, 0.045), (2, 0.06), (3, 0.075)), dark | (p[:, 0] < 0.134) & (p[:, 2] < 1.21) | cloth & (p[:, 2] < 0.975) & ~((p[:, 2] < 0.85) & (p[:, 0] > 0.185)))
    # One arm was up and had her robe with it: that side becomes the mirror of the other, but for face and legs.
    legs = np.min([along(p, *(J[f'{k}.{s}'] for k in ('upperleg01', 'lowerleg01', 'foot', 'toe2-1')))[1] for s in 'LR'], 0)
    robe = (p[:, 2] < 0.90) & (p[:, 2] > 0.58) & (p[:, 1] < 0.02) & (legs > 0.085) & ~mine
    left = robe & (p[:, 0] < 0)
    one, two = (along(p, *(J[f'{k}.{s}'] for k in ('upperleg01', 'lowerleg01', 'foot', 'toe2-1')))[1] for s in 'LR')
    left |= (p[:, 2] < 0.79) & (one < two) & (p[:, 0] > -0.02)
    # The fingers that were in her hair.
    left |= (p[:, 2] > 1.40) & (p[:, 1] < 0.01) & (p[:, 0] < -0.05) & ~dark & ~((c[:, 0] > 0.6) & (p[:, 1] > -0.02))
    # The leg she stands on twice: the other foot has grown into it.
    m = halved(keep(m, ~left), -1, (mine | robe)[~left], 0.93, ((1.20, 0.10), (1.27, 0.128)), mine[~left], (dark & (p[:, 2] > 1.0))[~left])

    def kind(s):
        s.is_('hair', (s.z > 1.08) & (s.v < 0.30) | (s.z > 1.56) | (s.z > 1.42) & ((s.y < -0.03) | (np.abs(s.x) > 0.085)))
        s.is_('head', s.z > 1.405)
        s.is_('neck', (s.z > 1.335) & (np.abs(s.x) < 0.065))
    return crowned('bather', m, (J['eye.R'] + J['eye.L']) / 2, kind, wear, dict(tall=0.20, slim=0.40), 1.66, 2.0, suit=0x1f5f8f)


def model():
    import crowd
    import folk
    # Hers were pink, which from behind on a scooter looked like skin.
    leather, stripes = 0x8f5c2e, np.array([folk.rgb(q) for q in (0x2c3c66, 0xdfe5ee, 0x2c3c66, 0x5d7bb0, 0x2c3c66, 0x9db4d6)])

    def teal(r):
        low = ease(1.32, 1.02, r[:, 2])[:, None]
        thread = 1 + 0.07 * np.sin(np.arctan2(r[:, 1], r[:, 0]) * 70)
        return (np.array(folk.rgb(0x15959a)) * (1 - low) + np.array(folk.rgb(0x0f4d5c)) * low) * thread[:, None]

    def wear(b):
        folk.shoes(b, 'leather', leather, 0x3a2415)
        crowd.shorts(b, lambda r: stripes[(r[:, 2] / 0.012).astype(int) % len(stripes)], 0.20, slack=0.008, flare=0.004)
        folk.shirt(b, teal, low=0.05, sleeve=0.18, loose=0.004, room=0.008, neck=NECK, grow=0.05, dye=1.0)
    m = raw('model', 'character_people_girl_001.glb', 1.70)
    J = joints(upperarm_R=(0.100, -0.07, 1.375), lowerarm_R=(0.150, -0.055, 1.09), wrist_R=(0.212, 0.0, 0.865), hand_R=(0.215, 0.04, 0.71), upperarm_L=(-0.19, -0.05, 1.39), lowerarm_L=(-0.205, 0.185, 1.225), wrist_L=(-0.12, 0.09, 1.43),
               hand_L=(-0.12, 0.06, 1.57), upperleg_R=(0.085, 0.0, 0.88), lowerleg_R=(0.078, 0.04, 0.49), foot_R=(0.065, 0.10, 0.115), toe_R=(0.06, 0.20, 0.03), upperleg_L=(-0.095, -0.02, 0.88), lowerleg_L=(-0.082, -0.055, 0.49),
               foot_L=(-0.105, -0.22, 0.125), toe_L=(-0.10, -0.14, 0.03), neck=(-0.045, -0.035, 1.435), head=(-0.045, -0.015, 1.51), eye_R=(0.033, 0.037, 1.565), eye_L=(-0.015, 0.075, 1.565))
    p, c = middles(m), colours(m)
    maroon = (c[:, 1] < c[:, 0] * 0.66) & (c[:, 2] > c[:, 0] * 0.42) & (c[:, 0] < 0.62)
    bag = (p[:, 0] < -0.12) & (p[:, 2] < 1.27) & (p[:, 2] > 0.66) & (maroon | (p[:, 0] < -0.176))
    m = without(m, bag)
    m, J = with_joints(m, J, shifted, [(0, 0.008, 0, 0), (0.9, 0.008, 0, 0), (1.3, 0.043, 0, 0), (2, 0.045, 0, 0)])
    m, J = with_joints(m, J, turned, np.array((0, -0.015, 1.5)), spun((0, 1, 0), 4) @ spun((0, 0, 1), 48), lambda v: ease(1.39, 1.50, v[:, 2]) * (1 - ease(0.13, 0.17, np.linalg.norm(v[:, :2] - (0, -0.02), axis=1))))
    # The raised hand has grown into hair and face: her other side stands for that one.
    p = middles(m)
    t, far = along(p, *chain(J, 'R'))
    finger = (p[:, 0] < 0.02) & (p[:, 1] > 0.040) & (p[:, 2] > 1.38) & (p[:, 2] < 1.463)
    m = keep(m, ~finger)
    p = middles(m)
    t, far = along(p, *chain(J, 'R'))
    m = halved(m, 1.045, (far < 0.06) & (t > 0.5) & (p[:, 0] > np.interp(p[:, 2], (0.7, 0.85, 0.95, 1.05), (0.175, 0.178, 0.168, 0.14))), 1.42, 0.056)
    J = mirrored_joints(J)
    J['eye.L'] = J['eye.R'] * (-1, 1, 1)

    def kind(s):
        orange = (s.warm < 0.56) & (s.v < 0.86)
        s.is_('hair', (s.z > 1.18) & orange & ~((np.abs(s.x) < 0.06) & (s.y > 0.045) & (s.z > 1.45)) | (s.z > 1.64) | (s.z > 1.48) & (s.y < -0.05))
        s.is_('head', s.z > 1.465)
        s.is_('neck', (s.z > 1.40) & (np.abs(s.x) < 0.07))
    return crowned('model', m, (J['eye.R'] + J['eye.L']) / 2, kind, wear, dict(tall=0.24, slim=0.42), 1.67, 0.70, socks=(0.36, leather))


def own(who, wear, skin, tall):
    """A free body dressed by `wear`, as a model of its own: what is missing of somebody. Arms away from the sides, feet side by side, no head.
    Gives the model, its joints, and what every triangle is ('skin' or the name of the cloth)."""
    import folk
    folk.ARMS['apart'] = ((0.66, 0.0, -0.80), (0.42, 0.10, -0.9), (-0.9, 0.0, -0.42), (0.5, -1, -0.1), (22, 28, 20))
    who = dict(male=False, face={}, hair=None, skin=skin, wear=wear, name='own', **who)
    h = folk.body(who)
    M = folk.stance(h, 0.020, R='apart', L='apart', nod=0, step=0.0, toes=(0.10, 0.10), bend=0.0, apart=0.105, lean=(0, 0, 0))
    parts = [q for q in folk.dressed(who, h, M).parts if q.name not in ('head', 'teeth', 'eye')]
    parts = [q for q in parts if not (q.name == '' and q.v[:, 2].min() > folk.put(M[h.names.index('neck02')], h.head('neck02'))[2])]
    J = {}
    for k in ('upperarm01', 'lowerarm01', 'wrist', 'upperleg01', 'lowerleg01', 'foot', 'toe2-1', *(f'finger{q}-{j}' for q in range(1, 6) for j in range(1, 4))):
        for s in 'LR':
            J[f'{k}.{s}'] = folk.put(M[h.names.index(f'{k}.{s}')], h.head(f'{k}.{s}'))
    for k in ('neck02', 'head'):
        J[k] = folk.put(M[h.names.index(k)], h.head(k))
    J['eye.L'], J['eye.R'] = (folk.put(M[h.names.index('head')], h.v[np.unique(h.groups[f'helper-{s}-eye'])].mean(0)) for s in 'lr')
    if J['eye.L'][0] > 0:
        J['eye.L'], J['eye.R'] = J['eye.R'], J['eye.L']
    low = min(q.v[:, 2].min() for q in parts)
    # A little narrower than the free body, to go with the heads.
    size, thin = tall / (J['head'][2] + 0.17 - low), np.array((0.92, 0.94, 1))
    v, f, c, what, at = [], [], [], [], 0
    for q in parts:
        v.append((q.v - (0, 0, low)) * size * thin)
        f.append(q.f + at)
        at += len(q.v)
        c.append(q.c[q.f])
        what += [q.name or 'shoes'] * len(q.f)
    f, what = np.concatenate(f), np.array(what)
    m = dict(v=np.concatenate(v).astype(np.float32), f=f, uv=np.zeros((len(f), 3, 2), np.float32), which=np.zeros(len(f), int), names=np.array(['own']), flat=np.array([[0.8, 0.7, 0.6]]),
             c=(np.clip(np.concatenate(c), 0, 1) ** 2.2).astype(np.float32), shell=np.zeros(len(f), int))
    print('   own body', len(f), {k: int((what == k).sum()) for k in np.unique(what)}, 'chin', J['head'].round(3), 'size', round(size, 3), flush=True)
    return m, {k: (q - (0, 0, low)) * size * thin for k, q in J.items()}, what


def wig(lock, step=0.0035, long=0.2, k=10, least=0.42):
    """Hair of thousands of cards or strands as one shape around them. long: how much less a way down counts than one across when its colours
    are looked up, so that they run along the strands; k: from how many places; least: see guests.hull."""
    from scipy.spatial import cKDTree

    import guests
    bpy.ops.wm.read_factory_settings(use_empty=True)
    o = thing(lock, 'lock')
    guests.hull(o, step, least)
    v, f = guests.mesh_of(o)
    far = np.array((1, 1, long))
    c = colours(lock)[cKDTree(middles(lock) * far).query(v[f].mean(1) * far, k=k, workers=4)[1]].mean(1) ** 2.2
    return dict(v=v.astype(np.float32), f=f, uv=np.zeros((len(f), 3, 2), np.float32), which=np.zeros(len(f), int), names=np.array(['lock']), flat=np.array([[0.1, 0.1, 0.1]]), c=np.repeat(c[:, None], 3, 1).astype(np.float32),
                shell=np.zeros(len(f), int))


def bodied(name, head, own_, eyes, skin, collar, hem, gloves=None, belt=None, socks=None, suit=None):
    """A head with its hair on a free body. head: the model, where its eyes are already in place; skin: which of its triangles are skin of the
    neck; collar: how high the neck of the dress reaches; hem: where the legs go into the cloth; gloves: their colour; belt: its height and colour; socks: how high they reach and their colour; suit: the colour of a swimsuit."""
    m, J, what = own_
    bare = what == 'skin'
    # An even edge where the body ends.
    of = np.unique(m['f'][bare])
    m['v'][of[np.abs(m['v'][of, 2] - collar) < 0.012], 2] = collar
    p, c = middles(m), colours(m)
    # One skin from head to foot.
    ours, theirs = np.median(c[bare & (p[:, 2] > 1.0)], 0), np.percentile(colours(head)[skin], 68, 0)
    by = (theirs / ours) ** 2.2
    print('   skin', theirs.round(2), 'for', ours.round(2), flush=True)
    corner = m['c'].copy()
    corner[bare] *= by
    a, b = (along(p, *chain(J, s)) for s in 'LR')
    t, far = np.where(a[1] < b[1], a[0], b[0]), np.minimum(a[1], b[1])
    arms = (far < 0.09) & (t > -0.2) & (p[:, 2] > 0.6) & (np.abs(p[:, 0]) > 0.1)
    if gloves is not None:
        tone = c[bare].mean(1) / c[bare].mean()
        corner[bare] = np.where(((t > 0.62) & arms)[bare][:, None, None], (np.array(gloves) * tone[:, None]).clip(0, 1)[:, None] ** 2.2, corner[bare])
    m = {**m, 'c': corner.astype(np.float32)}
    rest = np.where(bare, np.where(arms, 'arms', np.where(p[:, 2] < 1.0, 'legs', 'neck')), '').astype(object)
    for k, part in (('shirt', 'top'), ('skirt', 'trousers'), ('trousers', 'trousers'), ('shoes', 'shoes')):
        rest[what == k] = part
    import folk
    if suit is not None:
        line = lambda q: 0.80 + 0.75 * np.maximum(np.abs(q[..., 0]) - 0.05, 0)
        v = m['v'] = m['v'].copy()
        of = np.unique(m['f'][bare & ~arms])
        of = of[np.abs(v[of, 2] - line(v[of])) < 0.010]
        v[of, 2] = line(v[of])
        p = middles(m)
        on = bare & ~arms & (p[:, 2] > line(p))
        inside = np.repeat(on[:, None], 3, 1)
        m['c'][inside] = np.array(folk.rgb(suit)) ** 2.2
        rest[on] = np.where(p[on, 2] < 1.0, 'trousers', 'top')
    if socks is not None:
        top, tone = socks
        v = m['v'].copy()
        of = np.unique(m['f'][bare & ~arms])
        v[of[np.abs(v[of, 2] - top) < 0.012], 2] = top
        m['v'] = v
        low, z = bare & ~arms & (middles(m)[:, 2] < top), v[m['f']]
        rib = 1 + 0.05 * np.sin(np.arctan2(z[..., 1], np.abs(z[..., 0]) - 0.1) * 24) - 0.18 * (middles(m)[:, 2, None] > top - 0.03)
        m['c'][low] = (np.array(folk.rgb(tone)) * rib[low][..., None]).clip(0, 1) ** 2.2
    if belt is not None:
        # In the cloth, for a belt of its own would come off when she sits down.
        z = m['v'][m['f']][..., 2]
        corner = np.where(((np.abs(z - belt[0]) < 0.013) & np.isin(what, ('shirt', 'skirt'))[:, None])[..., None], np.array(belt[1]) ** 2.2, m['c'])
        m['c'] = np.where(((np.abs(z - belt[0]) < 0.017) & (np.abs(m['v'][m['f']][..., 0]) < 0.022) & (p[:, None, 1] > 0) & np.isin(what, ('shirt', 'skirt'))[:, None])[..., None], np.array((0.80, 0.62, 0.28) if belt[1][0] < 0.5 else belt[1]) ** 2.2, corner).astype(np.float32)
    # What cloth hides would come through it where she bends.
    keep_ = ~(bare & ((p[:, 2] > collar) | (p[:, 2] > hem + 0.035) & (rest != 'arms') & (p[:, 2] < 1.2)))
    J['eye.R'], J['eye.L'] = np.array(eyes) + (0.031, 0, 0), np.array(eyes) + (-0.031, 0, 0)
    return joined(head, keep(m, keep_)), J, rest[keep_]


# How high a collar stands behind and in front, and half as wide.
NECK = (-0.004, 0.0, 0.05)


def crowned(name, m, eyes, kind, wear, body, tall, hem, skin=0xe6bfa4, scale=1.0, **k):
    """Head, hair and neck of a model on a free body. eyes: the middle between them; kind: names these three in a Seen, all else goes; hem: see bodied."""
    s = Seen(middles(m), colours(m))
    kind(s)
    m, kinds = keep(m, s.name != ''), s.name[s.name != '']
    c = pieces_of(m['f'])
    good = np.bincount(c)[c] > len(c) * 0.004
    m, kinds = keep({**m, 'shell': np.zeros(len(c), int)}, good), kinds[good]
    body_ = own(dict(body=body), wear, skin, tall)
    high = body_[1]['head'][2]
    at = np.array((0, 0.080, high - 0.012))
    m['v'] = ((m['v'] - np.array(eyes)) * scale + at).astype(np.float32)
    p, c = middles(m), colours(m)
    # The cheeks say how light she is, not the shadow below the chin.
    face = (kinds == 'head') & (np.abs(p[:, 0]) < 0.045) & (p[:, 1] > 0.05) & (np.abs(p[:, 2] - at[2] + 0.047) < 0.022) & (c.max(1) > 0.5)
    m, J, rest = bodied(name, m, body_, at, face, high - 0.134, hem, **k)
    return m, J, told(name, J, lambda s: None, [*kinds, *rest])


def chair():
    import crowd
    import folk

    def wear(b):
        folk.shoes(b, 'sneaker', 0x26262a, 0xf0efe9, 0x8a8d92)
        crowd.shorts(b, 0x1a1a1d, 0.22, slack=0.008, flare=0.004)
        knit = lambda r: np.array(folk.rgb(0xa2a3a6)) * (1 + 0.10 * np.sin(np.arctan2(r[:, 1], r[:, 0]) * 46))[:, None]
        folk.shirt(b, knit, low=0.06, sleeve=0.18, loose=0.004, room=0.008, neck=NECK, grow=0.05, dye=1.0)
    m = raw('chair', 'beautiful_girl_sitting_on_a_chair.glb', 1.30)
    # Face, eyes without the panes over them, mouth, ears and neck, and the four layers of hair.
    p, w = middles(m), m['which']
    neck = (w == 0) & (p[:, 2] > 1.035) & (np.hypot(p[:, 0] - 0.008, p[:, 1] - np.interp(p[:, 2], (1.03, 1.09, 1.2), (-0.012, 0.0, 0.0))) < np.interp(p[:, 2], (1.03, 1.10, 1.11), (0.058, 0.060, 0.2)))
    lock = np.isin(w, (23, 24, 25, 26))
    there = neck | np.isin(w, (1, 2, 3, 6, 7, 9, 11, 12))
    head, lock = keep(m, there), keep(m, lock)
    lock = wig(lock)
    f = lock['f']
    n = len(head['f'])
    m = joined(head, lock)
    # She held it to one side.
    m = turned(m, np.array((0.005, 0.0, 1.10)), spun((0, 1, 0), 16.3), lambda v: ease(0.93, 1.10, v[:, 2]))
    w = np.r_[w[there], np.full(len(f), -1)]
    q = middles(m)[w == 12]
    eyes = (q.min(0) + q.max(0)) / 2
    at = np.array((0, 0.080, 1.515))
    m['v'] = ((m['v'] - eyes) * 1.08 + at).astype(np.float32)
    kind = np.r_[np.full(n, 'head'), np.full(len(f), 'hair')].astype(object)
    p = middles(m)
    skin = w == 0
    kind[skin & (p[:, 2] < 1.415)] = 'neck'
    m, J, rest = bodied('chair', m, own(dict(body=dict(tall=0.20, slim=0.45)), wear, 0xe6bfa4, 1.66), at, skin, 1.395, 0.70)
    return m, J, told('chair', J, lambda s: None, [*kind, *rest])


def red():
    import folk

    def wear(b):
        folk.shoes(b, 'leather', 0x8a1214, 0x3a0808)
        folk.shirt(b, 0xa01418, low=0.09, sleeve=0.18, loose=0.003, room=0.006, neck=NECK, grow=0.05, dye=1.0)
        folk.skirt(b, 0xa01418, b.knee + 0.06, flare=0.03, top=0.02, grow=0.05, folds=0.012, dye=1.0)
    m = raw('red', 'red-sexy-girl.zip', 1.10)
    p, c = middles(m), colours(m)
    r, g, b = c.T
    axis = np.hypot(p[:, 0] - 0.185, p[:, 1] - np.interp(p[:, 2], (0.74, 0.82), (0.135, 0.150)))
    tan = (b > g * 0.52) & (g > r * 0.42)
    neck = (p[:, 2] > 0.755) & (axis < 0.068) & (tan | (axis < 0.05))
    hair = ((g > r * 0.24) & (b < g * 0.62) | (r < 0.3)) & ~((axis < 0.075) & (p[:, 1] > 0.12)) & (p[:, 2] > 0.56)
    # What hangs behind the shoulder is hair, however bright.
    hair |= (p[:, 1] < 0.105) & (p[:, 2] > 0.70) & (g > r * 0.24)
    m = keep(m, (p[:, 2] > 0.815) | neck | hair)
    k = pieces_of(m['f'])
    m = keep(m, np.bincount(k)[k] > len(k) * 0.01)
    # Her face is turned to one side.
    at = np.array((0, 0.085, 1.515))
    pivot = np.array((0.185, 0.13, 0.85))
    R_ = spun((0, 0, 1), 20)
    eyes = R_ @ (np.array((0.200, 0.222, 0.953)) - pivot)
    m['v'] = (((m['v'] - pivot) @ R_.T - eyes) * 0.80 + at).astype(np.float32)
    # She leant forward: upright her hair hangs down her back.
    m = turned(m, np.array((0, -0.10, 1.48)), spun((1, 0, 0), 25), lambda v: (1 - ease(1.36, 1.50, v[:, 2])) * (1 - ease(-0.05, 0.03, v[:, 1])))
    p, c = middles(m), colours(m)
    r, g, b = c.T
    orange = (b < g * 0.60) & (r > g * 1.45) | (r < 0.28)
    face = (p[:, 1] > 0.02) & (p[:, 2] > 1.40) & (p[:, 2] < 1.60) & (np.abs(p[:, 0]) < 0.075)
    kind = np.where((p[:, 2] < 1.42) & (np.hypot(p[:, 0], p[:, 1] - 0.01) < 0.062) & ~orange, 'neck', np.where(face & (~orange | (np.abs(p[:, 0]) < 0.04) & (p[:, 1] > 0.07)), 'head', 'hair')).astype(object)
    # All of what is long hangs behind her: before the shoulders it would go through the sleeves.
    stays = (kind != 'hair') | (p[:, 1] < -0.05) & (np.abs(p[:, 0]) < 0.16) | (p[:, 2] > 1.445 + 0.02 * np.sin(p[:, 0] * 60)) & (np.abs(p[:, 0]) < 0.17)
    m, kind = keep(m, stays), kind[stays]
    # The strands she is made of are far too many: one shape around them.
    lock = wig(keep(m, kind == 'hair'), 0.0040, 0.35, 3, 0.16)
    m, kind = joined(keep(m, kind != 'hair'), lock), np.r_[kind[kind != 'hair'], np.full(len(lock['f']), 'hair', object)]
    p, c = middles(m), colours(m)
    r, g, b = c.T
    skin = (np.abs(p[:, 0]) < 0.05) & (p[:, 1] > 0.06) & (p[:, 2] < 1.50) & (p[:, 2] > 1.42) & (g > r * 0.42) & (b > g * 0.5)
    m, J, rest = bodied('red', m, own(dict(body=dict(tall=0.21, slim=0.40)), wear, 0xd9a685, 1.68), at, skin, 1.40, 0.53, gloves=(0.55, 0.06, 0.07), belt=(0.925, (0.17, 0.07, 0.06)))
    return m, J, told('red', J, lambda s: None, [*kind, *rest])


def japan():
    import crowd
    import folk
    grey = 0x5b5872

    def wear(b):
        folk.shoes(b, 'sneaker', 0xf0eef2, 0xffffff, 0x8a5fae)
        crowd.shorts(b, 0x2c2a38, 0.20, slack=0.008, flare=0.006)
        folk.shirt(b, grey, low=0.05, sleeve=0.93, loose=0.004, room=0.007, neck=NECK, grow=0.05, dye=1.0)
    m = raw('japan', 'japan-women-in-swimwear.zip', 1.00)
    m['v'] = m['v'] + np.float32((0, 0, 0.66))
    m = turned(m, np.array((0, -0.02, 1.36)), spun((0, 0, 1), 10), lambda v: 1 - ease(1.35, 1.41, v[:, 2]))
    p, c = middles(m), colours(m)
    # Head, hair and neck are hers.
    dark, sat = c.max(1) < 0.45, 1 - c.min(1) / np.maximum(c.max(1), 1e-3)
    skin = ~dark & (sat < 0.38) & (c[:, 0] > c[:, 2])
    neck = np.hypot(p[:, 0], p[:, 1] + 0.025) < 0.062
    there = (p[:, 2] > 1.425) | (p[:, 2] > 1.355) & (neck | ~skin & (p[:, 2] > 1.38))
    m = keep(m, there)
    k = pieces_of(m['f'])
    m = keep(m, np.bincount(k)[k] > len(k) * 0.02)
    at = np.array((0, 0.078, 1.507))
    m['v'] = (m['v'] - np.float32((0, 0.06, 1.512)) + np.float32(at)).astype(np.float32)
    p, c = middles(m), colours(m)
    skin = (np.abs(p[:, 0]) < 0.045) & (p[:, 1] > 0.06) & (p[:, 2] > 1.435) & (p[:, 2] < 1.48) & (c.max(1) > 0.6) & (c[:, 0] > c[:, 2])
    # A ribbon round her neck, torn where the rest was cut away.
    left = ~((p[:, 2] < 1.432) & (np.hypot(p[:, 0], p[:, 1] - 0.0) < 0.075) & ((c[:, 1] < c[:, 0] * 0.62) | (c.max(1) < 0.42)))
    m = keep(m, left)
    m, J, rest = bodied('japan', m, own(dict(body=dict(tall=0.20, slim=0.40)), wear, 0xe6bfa4, 1.67), at, skin[left], 1.41, 0.70, socks=(0.60, grey))

    def how(s):
        skin = (s.sat < 0.35) & (s.v > 0.45)
        s.is_('hair', (s.z > 1.38) & (~skin | (s.sat > 0.38)) & ~((np.abs(s.x) < 0.055) & (s.y > 0.05) & (s.z < 1.570)) | (s.z > 1.605) | (s.z > 1.41) & (s.y < -0.01))
        s.is_('head', s.z > 1.410)
        s.is_('neck', s.z > 0)
    return m, J, told('japan', J, how, rest)


RECIPES = dict(nem=nem, singer=singer, bather=bather, model=model, chair=chair, red=red, japan=japan)
