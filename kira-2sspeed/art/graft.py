"""What whole.py cuts and joins the models from ../glb with that came without a skeleton, and `light`, which makes of them what guests.py makes of the others."""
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


def calm(f, label, least, rounds=6):
    """No small patches: what hangs together in fewer triangles than `least` becomes what lies around it."""
    n, label = f.max() + 1, label.copy()
    for _ in range(rounds):
        used, own = np.unique(f.ravel() + n * np.repeat(label, 3), return_inverse=True)
        patch = np.unique(pieces_of(own.reshape(-1, 3)), return_inverse=True)[1]
        small = np.bincount(patch)[patch] < (least if np.isscalar(least) else least[label])
        if not small.any():
            break
        around = np.zeros((n, label.max() + 1))
        np.add.at(around, (f[~small].ravel(), np.repeat(label[~small], 3)), 1)
        votes = np.zeros((patch.max() + 1, label.max() + 1))
        np.add.at(votes, patch[small], around[f[small]].sum(1))
        found = small & (votes[patch].sum(1) > 0)
        label[found] = np.argmax(votes, 1)[patch[found]]
    return label


# The ways a picture is taken of somebody who stands upright; the first is how much a triangle likes to be on it: seams lie on no face.
VIEWS = ((0.30, (0, 1, 0)), (0, (0, -1, 0)), (0, (1, 0, 0)), (0, (-1, 0, 0)), (-0.15, (0, 0, 1)), (-0.15, (0, 0, -1)))


def views(v, f, shell):
    """A layout of few large pieces, as seen from the front, from behind, from both sides, from above and from below: places in metres."""
    used, own = np.unique(f.ravel() + len(v) * np.repeat(shell, 3), return_inverse=True)
    own = own.reshape(-1, 3)
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    round_ = np.zeros((len(used), 3))
    for i in range(3):
        np.add.at(round_, own[:, i], n)
    round_ /= np.linalg.norm(round_, axis=1, keepdims=True) + 1e-12
    n = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
    way = np.array([d for _, d in VIEWS], float)
    like = (round_[own].mean(1) * 0.6 + n * 0.4) @ way.T + [b for b, _ in VIEWS]
    label = calm(own, voted(own, np.argmax(like, 1), 3), 24)
    # What would lie on its back in the picture goes elsewhere.
    turned = (n * way[label]).sum(1) < 0.05
    label[turned] = np.argmax(n[turned] @ way.T, 1)
    across = np.array([np.cross((0, 0, 1.0), d) if abs(d[2]) < 0.5 else (d[2], 0, 0) for d in way])
    up = np.array([(0, 0, 1.0) if abs(d[2]) < 0.5 else (0, 1.0, 0) for d in way])
    p = v[f]
    uv = np.stack([(p * across[label][:, None]).sum(2), (p * up[label][:, None]).sum(2)], 2)
    # No two pieces touch before they are packed.
    where = pieces_of(np.unique(own.ravel() + len(used) * np.repeat(label, 3), return_inverse=True)[1].reshape(-1, 3))
    where = np.unique(where, return_inverse=True)[1]
    return uv + np.stack([where % 40, where // 40], 1)[:, None] * 2.5


def cast(v, f, ways):
    """Which triangles somebody sees who stands far away in one of these directions."""
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh
    scene = rtcs.EmbreeScene()
    TriangleMesh(scene, v[f].astype(np.float32))
    c, n = v[f].mean(1), unit(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]))
    free = np.zeros(len(f), bool)
    for d in ways:
        i = np.flatnonzero(~free & (n @ d > 0.05))
        if len(i):
            free[i] = scene.run((c[i] + n[i] * 0.001).astype(np.float32), np.tile(d, (len(i), 1)).astype(np.float32), query='OCCLUDED') != 0
    return free


def thinned(m, label, shell, names, want):
    """A whole model in about `want` triangles, without what lies inside of it: corners, triangles, which part each is, the limb and the way every
    corner looks. m['lining']: corners, triangles and part of what is put behind gaps that open when borders get coarse."""
    from figures import thinner
    # Every part has its own corners, also where it meets another: a border then stays a line, with fewer corners in it.
    key, f = np.unique(np.c_[m['v'][m['f']].reshape(-1, 3), np.repeat(shell, 3), np.repeat(label, 3)], axis=0, return_inverse=True)
    v, of, kind, f = key[:, :3].astype(float), key[:, 3].astype(int), key[:, 4].astype(int), f.reshape(-1, 3)

    def ways(v, f, of):
        one, at = np.unique(np.c_[v, of], axis=0, return_inverse=True)
        return normals(one[:, :3], at.ravel()[f])[at.ravel()]

    def less(v, f, of, kind, want, how):
        kept, f = thinner(v, f, ways(v, f, of) * (1 + how * (kind == names.index('head')))[:, None], want, np.zeros((len(v), 1)))
        return v[kept], f, of[kept], kind[kept]
    v, f, of, kind = less(v, f, of, kind, 60000, 1)
    # Nobody looks up a skirt: rays come from the sides and from above.
    d = unit(np.random.default_rng(3).normal(size=(160, 3)))
    d = d[d[:, 2] > -0.2]
    met = cast(v + APART[of], f, d)
    # Of an eye behind its lids only a few triangles are seen, and they count.
    z, face = v[f][:, :, 2].mean(1), kind[f[:, 0]] == names.index('head')
    free = (calm(f, met.astype(int), 80) > 0) | met & face & (z > z[face].min() * .6 + z[face].max() * .4)
    used, f = np.unique(f[free], return_inverse=True)
    v, f, of, kind = v[used], f.reshape(-1, 3), of[used], kind[used]
    v, f, of, kind = less(v, f, of, kind, want, 2)
    for q, t, k in m.get('lining', ()):
        v, f, of, kind = np.r_[v, q], np.r_[f, t + len(v)], np.r_[of, np.zeros(len(q), int)], np.r_[kind, np.full(len(q), names.index(k))]
    out = kind[f[:, 0]]
    print('  ', {k: int((out == i).sum()) for i, k in enumerate(names)}, 'of', len(f))
    return v, f, out, of, ways(v, f, of)


def light(name, quick=False):
    """What guests.light makes of a model, for one put together here."""
    import pickle

    import guests
    import whole
    from figures import KIND
    g = guests.GUESTS[name]
    parts = g['parts']
    m, found, which = whole.RECIPES[name]()
    found = {k: np.asarray(q, float) for k, q in found.items()}
    for s in 'LR':
        found.setdefault(f'toe2-1.{s}', found[f'foot.{s}'] * (1, 1, 0.4) + (0, 0.12, 0))
    h = guests.skeleton(found)
    names = [p.name for p in parts]
    shell = m['shell'].copy() if 'shell' in m else np.zeros(len(m['f']), int)
    label = voted(m['f'], which(middles(m), colours(m), shell), int(np.clip(len(shell) / 60000, 5, 24)))
    limbs = m['f'] + len(m['v']) * shell[:, None]
    label = calm(np.unique(limbs, return_inverse=True)[1].reshape(-1, 3), label, len(label) * np.array([0.002 if k in ('neck', 'chest', 'shoes', 'legs') else 0.008 for k in names]))
    # One skin from head to foot, without the shadows of the picture it was made from.
    c, bare = colours(m), np.isin(label, [names.index(k) for k in ('neck', 'chest', 'arms', 'legs') if k in names])
    # What of the head lies under the chin is as light as the neck.
    bare |= (label == names.index('head')) & (middles(m)[:, 2] < (found['eye.L'][2] + found['eye.R'][2]) / 2 - 0.115)
    face = c[(label == names.index('head')) & (c[:, 0] > c[:, 2] * 1.1)]
    tone = np.median(face[face.max(1) > np.median(face.max(1))], 0)
    gain = np.ones((len(label), 3), np.float32)
    gain[bare] = whole.gains(m, bare, tone, 0.65).mean(1)
    for k in ('top', 'trousers'):
        mine = label == names.index(k)
        gain[mine] = whole.gains(m, mine, np.quantile(c[mine], 0.6, axis=0), 0.4).mean(1)
    print('   skin', tone.round(2))
    legs, mid = np.isin(label, [names.index(k) for k in ('legs', 'shoes') if k in names]), middles(m)
    hip = min(found['upperleg01.L'][2], found['upperleg01.R'][2])
    far = [along(mid, *(found[f'{k}.{s}'] for k in ('upperleg01', 'lowerleg01', 'foot', 'toe2-1')))[1] for s in 'LR']
    legs &= (shell == TRUNK) & (mid[:, 2] < hip - 0.06)
    shell[legs] = np.where(far[0] < far[1], LEG['L'], LEG['R'])[legs]
    high_label, high_shell, high_bad = label, shell, getattr(which, 'bad', np.zeros(len(label), bool))
    v, f, label, of, turned = thinned(m, label, shell, names, 0.93 * sum(p.want for p in parts))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    used, t = np.unique(m['f'].ravel() + len(m['v']) * np.repeat(high_shell, 3), return_inverse=True)
    high = thing({**m, 'v': m['v'][used % len(m['v'])] + APART[used // len(m['v'])], 'f': t.reshape(-1, 3)}, 'high')
    me = bpy.data.meshes.new('low')
    # What the arms and legs hide now shows as soon as they move: they are apart for this look, and in the light of the picture.
    me.from_pydata((v + APART[of]).tolist(), [], f.tolist())
    low = bpy.data.objects.new('low', me)
    bpy.context.scene.collection.objects.link(low)
    order = np.argsort(label, kind='stable')
    f, label = f[order], label[order]
    W = hung(m, h, v, of)
    me = bpy.data.meshes.new('lower')
    me.from_pydata((v + APART[of]).tolist(), [], f.tolist())
    me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    me.uv_layers.new(name='uv')
    low.data = me
    guests.select(low)
    # A sliver has a wide angle and says nothing: how large a triangle is decides which way its corners look.
    me.normals_split_custom_set_from_vertices(turned.tolist())
    uv = views(v, f, of[f[:, 0]])
    me.uv_layers[0].data.foreach_set('uv', uv.ravel())
    # An island that lies on two parts keeps one size: that of the greater.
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
    colour, bumps, open_ = guests.baked([guests.Part('all', '', 'skin', 9000)], {'all': high}, {'all': low}, pixels, True)
    # guests.corners sorts its corners, not its triangles.
    co, tri, no, uv = guests.corners(low, turned)
    of_ = of[f[:, 0]]
    side = np.zeros(len(co), int)
    side[tri.ravel()] = np.repeat(of_, 3)
    co = co - APART[side]
    patched(colour, co, tri, uv, label, of_, m, high_shell, high_label, high_bad, [names.index(k) for k in ('head', 'hair')], gain)
    right_ = across(co, tri, no, uv)
    bumps = folds(bumps, co, tri, no, right_, uv)
    open_ = opened(co, tri, no, of_, uv, pixels)
    # Nor is any fold as steep as what such a ray says.
    bumps[bumps[..., 2] < 0.62, :3] = 0.5, 0.5, 1
    pieces = []
    for i, p in enumerate(parts):
        t = tri[label == i]
        used, t, first = (lambda u, i, inv: (u, inv, i))(*np.unique(t, return_index=True, return_inverse=True))
        q = guests.Piece()
        q.name, q.kind, q.mat, q.dye = p.name, KIND[p.kind], p.mat, p.dye
        q.v, q.f, q.n, q.uv = co[used], t.reshape(-1, 3), no[used], uv[used]
        q.t = right_[used]
        q.w = W[f[label == i].ravel()[first]]
        q.lid = np.zeros(len(q.v))
        if len(q.f):
            pieces.append(q)
    out = dict(h=h, pieces=pieces, colour=guests.srgb(colour[..., :3]), bumps=bumps[..., :3], open=open_[..., 0], found=found)
    (CACHE / f'guest-{name}{"-quick" if quick else ""}.pkl').write_bytes(pickle.dumps(out))
    print(name, {q.name: len(q.f) for q in pieces}, 'total', sum(len(q.f) for q in pieces), flush=True)
    return out


def hung(m, h, v, of):
    """Shares of all bones of a model that came with its own, see rig.py: every corner is one of its corners."""
    from scipy.spatial import cKDTree

    import guests
    import rig
    # One place may belong to a limb and to the trunk.
    i = cKDTree(np.c_[m['v'], m['of'] * 0.01]).query(np.c_[v, of * 0.01], workers=4)[1]
    rows = [{} for _ in v]
    for k, w in zip(rig.NAMES, m['W'][i].T):
        for row, q in zip(rows, w.tolist()):
            if q > 0.002:
                bone = 'spine' if k in rig.TRUNK_ else k
                row[bone] = row.get(bone, 0) + q
    return guests.tied(h, v, rows)


def patched(colour, co, tri, uv, label, limb, m, shell, high, bad, fine, gain):
    """Paints what was never seen, or was stained by what lay on it, like its surroundings. A ray may have met something else, but in the parts
    that are `fine` colours change from hair to hair. gain: how much lighter every triangle of the model becomes."""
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
            wrong = np.abs(colour[on[mine, 0], on[mine, 1], :3] ** (1 / 2.2) - c[all_[at]] ** (1 / 2.2)).max(1) > 0.16
            lost = mine[(far > max(wide, 0.006)) | bad[all_[at]] | wrong & (i not in fine) & (len(shell) > 500000)]
            if len(lost):
                near = cKDTree(v[good]).query(p[lost], k=48, workers=4)
                w = 1 / (near[0] + 0.004)
                colour[on[lost, 0], on[lost, 1], :3] = (c[good][near[1]] * w[..., None]).sum(1) / w.sum(1)[:, None]
                many += len(lost)
            near = cKDTree(v[good]).query(p[mine], k=6, workers=4)
            w = 1 / (near[0] + 0.002) ** 2
            colour[on[mine, 0], on[mine, 1], :3] *= (gain[good][near[1]] * w[..., None]).sum(1) / w.sum(1)[:, None]
    print('   painted anew', many, 'of', len(on))


def across(co, tri, no, uv):
    """For every corner the way to the right in the picture, on the skin."""
    e1, e2 = co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]]
    u1, u2 = uv[tri[:, 1]] - uv[tri[:, 0]], uv[tri[:, 2]] - uv[tri[:, 0]]
    det = u1[:, 0] * u2[:, 1] - u2[:, 0] * u1[:, 1]
    # Its length would tell nothing: large triangles count more.
    way = unit((e1 * u2[:, 1:] - e2 * u1[:, 1:]) * np.sign(det)[:, None]) * np.linalg.norm(np.cross(e1, e2), axis=1)[:, None]
    out = np.zeros_like(co)
    for i in range(3):
        np.add.at(out, tri[:, i], way)
    out -= no * (out * no).sum(1)[:, None]
    lost = np.linalg.norm(out, axis=1) < 1e-12
    out[lost] = np.cross(no[lost], np.where(np.abs(no[lost, :1]) < 0.7, (1.0, 0, 0), (0, 1.0, 0)))
    return unit(out)


def turns(n, t):
    """The way t as an angle about the normal, 1 to 255, from an axis that the game makes from the normal alone."""
    n = np.round(unit(n) * 127)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    x, y, z = n.T
    s = np.where(z >= 0, 1.0, -1.0)
    a = -1 / (s + z)
    b = x * y * a
    e1, e2 = np.c_[1 + s * x * x * a, s * b, -s * x], np.c_[b, s + y * y * a, -y]
    turn = np.arctan2((t * e2).sum(1), (t * e1).sum(1)) % (2 * np.pi)
    return np.round(turn / (2 * np.pi) * 254).astype(int) + 1


def folds(way, co, tri, no, along, uv):
    """What the game has to be told for every spot so that it looks the `way` that was found, in the frame of its corners; see personMaterial."""
    from walkers import cover
    size = len(way)
    t, share = cover(np.c_[uv[:, 0], 1 - uv[:, 1]] * size, tri, size)
    on = t >= 0
    k, share = tri[t[on]], share[on][..., None]
    n = unit((no[k] * share).sum(1))
    a = (along[k] * share).sum(1)
    a = unit(a - n * (a * n).sum(1)[:, None])
    d = unit(way[on][:, :3] * 2 - 1)
    q = np.c_[(d * a).sum(1), (d * np.cross(n, a)).sum(1), (d * n).sum(1)]
    q[q[:, 2] < 0.2] = 0, 0, 1
    out = np.tile(np.float32((0.5, 0.5, 1)), (size, size, 1))
    out[on] = q * 0.5 + 0.5
    return out


def opened(co, tri, no, limb, uv, size, far=0.35, rays=40):
    """How open to light every spot of the picture is, 0 to 1; arms and legs stand apart, as nobody knows how they will move. Asked at every
    spot of the light model itself: of layers of cloth that lie on each other only the outer one is there to see."""
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh
    from scipy.ndimage import gaussian_filter
    from walkers import cover
    scene = rtcs.EmbreeScene()
    place = co[tri] + APART[limb][:, None]
    TriangleMesh(scene, place.astype(np.float32))
    t, share = cover(np.c_[uv[:, 0], 1 - uv[:, 1]] * size, tri, size)
    on = t >= 0
    k, w = t[on], share[on][..., None]
    p, n = (place[k] * w).sum(1), unit((no[tri[k]] * w).sum(1))
    rng, free, long = np.random.default_rng(5), np.zeros(len(p), np.float32), np.full(len(p), far, np.float32)
    for _ in range(rays):
        d = unit(n + unit(rng.normal(size=n.shape)) * 0.999)
        free += scene.run((p + n * 0.004).astype(np.float32), d.astype(np.float32), dists=long, query='OCCLUDED') != 0
    out, many = np.zeros((size, size), np.float32), on.astype(np.float32)
    out[on] = free / rays
    soft = gaussian_filter(out, size / 700) / np.maximum(gaussian_filter(many, size / 700), 1e-3)
    return np.where(on, soft, 1)[..., None].astype(np.float32)


def islands(f, uv):
    """Which triangles lie together in the picture."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    key = np.unique(np.c_[f.reshape(-1), np.round(uv.reshape(-1, 2) * 1e5)], axis=0, return_inverse=True)[1].ravel()
    n = len(f)
    A = coo_matrix((np.ones(3 * n), (np.repeat(np.arange(n), 3), key)), (n, key.max() + 1)).tocsr()
    return connected_components(A @ A.T)[1]


# --- the seven ----------------------------------------------------------------------------------------------------------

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
        s.J, s.shell = J, np.zeros(len(p), int) if shell is None else shell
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


def head_of_red():
    """Head, hair and neck of somebody who squats and leans forward, upright and looking ahead, her eyes at a height of 1.515; and what is what."""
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
    return m, kind

