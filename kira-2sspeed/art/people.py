"""Riders and bystanders from the MakeHuman base mesh (CC0): shaped, posed by simple inverse kinematics, dressed."""
import json

from shape import *
from tools import BODY

AXES = np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]]) * 0.1      # their x left, y up, z front in decimetres -> ours


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


class Human:
    """The base mesh with its rig in rest pose. tall, slim, fit: how much taller, slighter and stronger than average, 0 to 1; west: how
    much of the second of the free body's faces is in it; shape: how much of each of its other shapes; age: -1 is a child of ten, 0 is
    young, 1 is very old; heavy: -1 lean to 1 stout."""
    _mesh = None

    def __init__(s, male, tall=0.0, slim=0.0, shape={}, fit=0.0, west=0.0, age=0.0, heavy=0.0):
        if Human._mesh is None:
            v, groups, g = [], {}, None
            for line in open(BODY / '3dobjs/base.obj'):
                if line.startswith('v '):
                    v.append([float(q) for q in line.split()[1:4]])
                elif line.startswith('g '):
                    g = groups.setdefault(line.split()[1], [])
                elif line.startswith('f '):
                    g.append([int(q.split('/')[0]) - 1 for q in line.split()[1:]])
            Human._mesh = np.array(v), {k: np.array(f) for k, f in groups.items()}
        base, s.groups = Human._mesh
        v = base.copy()
        sex = 'male' if male else 'female'
        want = [(f'../{k}', w) for k, w in shape.items()]
        for years, a in (('child', max(0, -age)), ('young', 1 - abs(age)), ('old', max(0, age))):
            want += [(f'asian-{sex}-{years}', a * (1 - west)), (f'caucasian-{sex}-{years}', a * west)]
            for weight, b in (('minweight', max(0, -heavy)), ('averageweight', 1 - abs(heavy)), ('maxweight', max(0, heavy))):
                want += [(f'universal-{sex}-{years}-{muscle}-{weight}', a * b * c) for muscle, c in (('minmuscle', slim), ('averagemuscle', 1 - slim - fit), ('maxmuscle', fit))]
                m = f'{sex}-{years}-averagemuscle-{weight}'
                want += [(f'height/{m}-{"max" if tall > 0 else "min"}height', a * b * abs(tall)), (f'proportions/{m}-idealproportions', a * b * 0.5)]
        for path, w in want:
            if not w:
                continue
            for line in open(BODY / f'targets/macrodetails/{path}.target'):
                if line[0] not in '#\n ':
                    i, *d = line.split()
                    v[int(i)] += np.array(d, float) * w
        s.v = v @ AXES.T
        rig = json.load(open(BODY / 'rigs/default.mhskel'))
        s.joint = {k: s.v[i].mean(0) for k, i in rig['joints'].items() if i}
        s.bones = {k: (s.joint[b['head']], s.joint[b['tail']], b['parent']) for k, b in rig['bones'].items()}
        raw = json.load(open(BODY / 'rigs/default_weights.mhw'))['weights']
        s.names = list(s.bones)
        s.w = np.zeros((len(v), len(s.names)), np.float32)
        for k, pairs in raw.items():
            if k in s.bones:
                for i, w in pairs:
                    s.w[int(i), s.names.index(k)] = w
        # The clothes helper has no weights of its own: it follows the nearest skin.
        from scipy.spatial import cKDTree
        bare = s.w.sum(1) < 1e-6
        body = np.unique(s.groups['body'])
        body = body[s.w[body].sum(1) > 0]
        d, j = cKDTree(s.v[body]).query(s.v[bare], k=4)
        q = 1 / (d + 1e-4)
        s.w[bare] = (s.w[body[j]] * (q / q.sum(1, keepdims=True))[..., None]).sum(1)
        s.w /= s.w.sum(1, keepdims=True)
        s.floor = s.v[body][:, 2].min()

    def head(s, k):
        return s.bones[k][0]

    def tail(s, k):
        return s.bones[k][1]


def rot(axis, deg):
    a = unit(np.array(axis, float))
    t = np.radians(deg)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


def about(R, p, t=(0, 0, 0)):
    M = np.eye(4)
    M[:3, :3], M[:3, 3] = R, p - R @ p + np.array(t, float)
    return M


def put(M, p):
    return M[:3, :3] @ p + M[:3, 3]


def frame(x, up):
    x = unit(np.array(x, float))
    z = unit(np.cross(x, up))
    return np.c_[x, np.cross(z, x), z]


def limb(root, target, l1, l2, pole):
    """Middle joint of a two-bone limb."""
    d = target - root
    r = min(np.linalg.norm(d), (l1 + l2) * 0.998)
    d = unit(d)
    a = (l1 * l1 - l2 * l2 + r * r) / (2 * r)
    h = np.sqrt(max(0, l1 * l1 - a * a))
    p = unit(pole - d * (pole @ d))
    return root + d * a + p * h, root + d * r


def pose(h, hip, lean=(0, 0, 0), chest=0, head=0, hands=None, feet=None, elbow=(0.6, -0.5, -0.8), knee=(0.05, 1, 0.5), curl=(50, 65, 45), look=0, hips=(0, 0), twist=(0, 0), tilt=0, thumb=0):
    """Matrix for every bone. hands / feet: {side: (wrist or ankle position, direction, normal)}; side 'L' is -x here.
    hips, twist: degrees the hips turn left and sink to the right, and what the back adds to that; tilt: the head's own.
    elbow: where elbows point, for both sides (x outwards) or per side; thumb: degrees it lies closer to the fingers."""
    M = {}
    mid = (h.head('upperleg01.L') + h.head('upperleg01.R')) / 2
    M['root'] = about(rot((0, 0, 1), hips[0]) @ rot((0, 1, 0), hips[1]) @ rot((1, 0, 0), -lean[0]), mid, np.array(hip, float) - mid)
    order = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'neck03', 'head']
    turn = dict(zip(order, [lean[1] / 3] * 3 + [lean[2] / 2] * 2 + [head / 3] * 3 + [head * 0.0 + chest]))
    parent = 'root'
    for k in order:
        R = rot((1, 0, 0), -turn[k])
        if k.startswith('spine') and any(twist):
            R = rot((0, 0, 1), twist[0] / 5) @ rot((0, 1, 0), twist[1] / 5) @ R
        if k == 'neck02':
            R = rot((0, 0, 1), look) @ rot((0, 1, 0), tilt) @ R
        M[k] = M[parent] @ about(R, h.head(k))
        parent = k
    for sd in 'LR':
        x = -1 if sd == 'L' else 1
        if hands:
            wrist, along, palm = (np.array(q, float) for q in hands[sd])
            sh = put(M['spine01'], h.head(f'upperarm01.{sd}'))
            l1 = np.linalg.norm(h.head(f'lowerarm01.{sd}') - h.head(f'upperarm01.{sd}'))
            l2 = np.linalg.norm(h.head(f'wrist.{sd}') - h.head(f'lowerarm01.{sd}'))
            # The shoulder gives a little towards the hand.
            reach = wrist - sh
            sh = sh + unit(reach) * np.clip(np.linalg.norm(reach) - (l1 + l2) * 0.93, 0, 0.05)
            bend_to = elbow[sd] if isinstance(elbow, dict) else elbow
            el, wr = limb(sh, wrist, l1, l2, np.array(bend_to, float) * (x, 1, 1))
            a0, e0, w0 = h.head(f'upperarm01.{sd}'), h.head(f'lowerarm01.{sd}'), h.head(f'wrist.{sd}')
            n0 = np.cross(e0 - a0, w0 - e0)
            n0 = n0 if np.linalg.norm(n0) > 1e-3 else np.cross(e0 - a0, (0, 1, 0))
            n1 = np.cross(el - sh, wr - el)
            for bones, p0, d0, p1, d1 in ((('upperarm01', 'upperarm02'), a0, e0 - a0, sh, el - sh), (('lowerarm01', 'lowerarm02'), e0, w0 - e0, el, wr - el)):
                R = frame(d1, n1) @ frame(d0, n0).T
                for b in bones:
                    M[f'{b}.{sd}'] = about(R, p0, p1 - p0)
            f0 = unit(h.head(f'finger3-1.{sd}') - w0)
            p0 = unit(np.cross(f0, h.head(f'finger2-1.{sd}') - h.head(f'finger5-1.{sd}'))) * (-x)
            R = frame(along, palm) @ frame(f0, p0).T
            H = about(R, w0, wr - w0)
            # Half of the hand's twist is taken by the lower forearm.
            for b in ('wrist', 'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4'):
                M[f'{b}.{sd}'] = H
            for q in range(1, 6):
                P = H
                for j in range(1, 4):
                    k = f'finger{q}-{j}.{sd}'
                    d = unit(h.tail(k) - h.head(k))
                    ang = curl[j - 1] if q > 1 else (12, 28, 30)[j - 1]
                    P = P @ about(rot(np.cross(d, p0), ang), h.head(k))
                    if thumb and q == j == 1:
                        P = P @ about(rot(np.cross(d, f0), thumb), h.head(k))
                    M[k] = P
        if feet:
            ankle, along, up = (np.array(q, float) for q in feet[sd])
            a0, k0, f0 = h.head(f'upperleg01.{sd}'), h.head(f'lowerleg01.{sd}'), h.head(f'foot.{sd}')
            a1 = put(M['root'], a0)
            kn, an = limb(a1, ankle, np.linalg.norm(k0 - a0), np.linalg.norm(f0 - k0), np.array(knee, float) * (x, 1, 1))
            n1 = np.cross(kn - a1, an - kn)
            n0 = np.array([1.0, 0, 0])
            n1 = n1 * (1 if n1[0] > 0 else -1)
            for bones, p0, d0, p1, d1 in ((('upperleg01', 'upperleg02'), a0, k0 - a0, a1, kn - a1), (('lowerleg01', 'lowerleg02'), k0, f0 - k0, kn, an - kn)):
                R = frame(d1, n1) @ frame(d0, n0).T
                for b in bones:
                    M[f'{b}.{sd}'] = about(R, p0, p1 - p0)
            t0 = h.head(f'toe2-1.{sd}') - f0
            R = frame(along, up) @ frame(t0 * (1, 1, 0) + (0, 0, 0), (0, 0, 1)).T
            M[f'foot.{sd}'] = about(R, f0, an - f0)
    out = []
    for k in h.names:
        q = k
        while q not in M:
            q = h.bones[q][2] or 'root'
        out.append(M[q])
    return np.array(out)


def skin(h, M, idx=None):
    v = h.v if idx is None else h.v[idx]
    w = h.w if idx is None else h.w[idx]
    p = np.einsum('vb,bij,vj->vi', w, M, np.c_[v, np.ones(len(v))])
    return p[:, :3]


def tris(q):
    return np.r_[q[:, [0, 1, 2]], q[:, [0, 2, 3]]] if q.shape[1] == 4 else q


def take(v, faces):
    """Vertices used by faces, renumbered."""
    used, inv = np.unique(faces, return_inverse=True)
    return v[used], inv.reshape(faces.shape), used


def drape(name, v, f, body, fixed, grow=0.07, frames=34, thick=0.004, stiff=0.6):
    """Lets a garment settle on the body in Blender: it has `grow` more cloth than room, so it folds."""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, frames

    def mesh(n, v, f):
        me = bpy.data.meshes.new(n)
        me.from_pydata(v.tolist(), [], f.tolist())
        me.update()
        o = bpy.data.objects.new(n, me)
        sc.collection.objects.link(o)
        return o
    b = mesh('body', *body)
    b.modifiers.new('hit', 'COLLISION')
    b.collision.thickness_outer = 0.003
    b.collision.cloth_friction = 12
    o = mesh(name, v, f)
    g = o.vertex_groups.new(name='pin')
    for i in np.flatnonzero(fixed > 0):
        g.add([int(i)], float(fixed[i]), 'REPLACE')
    s = o.modifiers.new('sub', 'SUBSURF')
    s.levels = s.render_levels = 1
    c = o.modifiers.new('cloth', 'CLOTH')
    c.settings.quality = 7
    c.settings.mass = 0.25
    c.settings.tension_stiffness = c.settings.compression_stiffness = 14
    c.settings.shear_stiffness = 6
    c.settings.bending_stiffness = stiff
    c.settings.air_damping = 3
    c.settings.shrink_min = -grow
    c.settings.vertex_group_mass = 'pin'
    c.settings.pin_stiffness = 0.8
    c.collision_settings.collision_quality = 3
    c.collision_settings.distance_min = thick
    c.collision_settings.use_self_collision = False
    c.point_cache.frame_start, c.point_cache.frame_end = 1, frames
    for k in range(1, frames + 1):
        sc.frame_set(k)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = e.to_mesh()
    out = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', out)
    me.calc_loop_triangles()
    t = np.empty(len(me.loop_triangles) * 3, np.int64)
    me.loop_triangles.foreach_get('vertices', t)
    return out.reshape(-1, 3), t.reshape(-1, 3)


def relax(v, f, n=1, k=0.5):
    """Laplacian smoothing."""
    e = np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]
    e = np.r_[e, e[:, ::-1]]
    c = np.bincount(e[:, 0], minlength=len(v))[:, None]
    for _ in range(n):
        s = np.zeros_like(v)
        np.add.at(s, e[:, 0], v[e[:, 1]])
        v = v + (s / np.maximum(1, c) - v) * k
    return v


def thin(p, want):
    """A triangle mesh without a formula, simplified; colours of neighbours stay apart because pieces do."""
    want = int(want * DETAIL_OF())
    if len(p.f) <= want:
        return p
    v, f = simplify(p.v, p.f, p.n, want, 0.012)
    return Piece(v, f, None, p.mat, p.part)


def DETAIL_OF():
    import shape
    return shape.DETAIL if shape.DETAIL >= 0.5 else shape.DETAIL * 0.7


def helmet(c, R, part=6, visor=True):
    """Open-face helmet with a smoked visor; c is the middle of the head, R turns it."""
    def dome(x, y, z):
        d = blob(x, y, z, (0, -0.006, 0.012), (0.123, 0.150, 0.140))
        return smax(d, -0.088 - z - 0.35 * np.clip(-y, -0.02, 0.1), 0.012)
    face = lambda x, y, z: np.maximum(np.maximum(z - 0.066 + 0.9 * x * x, 0.030 - y + 1.4 * np.maximum(0, np.abs(x) - 0.06) * 0), -0.10 - z * 1.0)
    p = solid(dome, (-0.17, -0.2, -0.16), (0.17, 0.2, 0.2), 0.0085, 'helmet', part, 1500, True)
    hole, p = cut(p, face, 'inside')
    out = [p]
    # Edge trim around the opening and a stripe over the crown.
    a = np.linspace(-0.112, 0.112, 25)
    top = [(x, surface_y_front(dome, x, 0.066 - 0.9 * x * x), 0.066 - 0.9 * x * x) for x in a]
    out.append(tube(np.array(top), 0.0045, 'black', part, 6))
    if visor:
        u, t = np.linspace(-1, 1, 17)[None], np.linspace(0, 1, 7)[:, None]
        q = u * np.radians(82)
        r1, r2 = 0.131, 0.160
        z = 0.066 - 0.120 * t - 0.012 * u ** 2
        g = np.dstack([r1 * np.sin(q) + 0 * t, -0.004 + r2 * np.cos(q) - 0.010 * t ** 2, z])
        out.append(sheet(g, 0.0022, 'visor', part))
        for sd in (1, -1):
            out.append(lathe([(0, 0.0005), (0, 0.017), (-0.012, 0.019)], 'black', part, 14, 'x', (0, 0, 0)).moved(np.diag([sd, 1, 1.0]), (sd * 0.134, 0.018, 0.030)))
    return [q.moved(R, c) for q in tidy(out)]


def surface_y_front(f, x, z):
    q = np.linspace(0.22, -0.05, 220)
    v = f(np.full(220, x), q, np.full(220, z)) < 0
    return q[np.argmax(v)] if v.any() else 0.0


def shoe(M, h, sd, mat='shoe'):
    """A sneaker around the foot, built in the foot's rest frame."""
    a, t = h.head(f'foot.{sd}'), h.head(f'toe2-1.{sd}')
    x0 = (a[0] + t[0]) / 2
    y0 = a[1] - 0.062
    z0 = h.floor
    w = curve((0.0, 0.034), (0.05, 0.038), (0.12, 0.036), (0.18, 0.047), (0.23, 0.042), (0.262, 0.016))
    top = curve((0.0, 0.082), (0.06, 0.092), (0.10, 0.086), (0.15, 0.064), (0.21, 0.048), (0.262, 0.032))
    f = lambda x, y, z: smax(smax(np.abs(x - x0) - w(y - y0), z - z0 - top(y - y0), 0.024), smax(z0 - 0.012 - z, np.abs(y - y0 - 0.131) - 0.134, 0.012), 0.012)
    p = solid(f, (x0 - 0.07, y0 - 0.02, z0 - 0.03), (x0 + 0.07, y0 + 0.29, z0 + 0.12), 0.0065, mat, 0, 560)
    sole, up = cut(p, lambda x, y, z: z - z0 - 0.014, 'jacket' if mat == 'x' else 'plate')
    k = h.names.index(f'foot.{sd}')
    return [q.moved(M[k][:3, :3], M[k][:3, 3]) for q in tidy([sole, up])]


def person(male, hip, lean, chest, head, hands, feet, look=0, helmet_on=True, mask=True, size=(2500, 1500), **k):
    """Dressed figure as pieces: part 5 is the body, 6 the head."""
    h = Human(male, 0.45 if male else 0.40)
    M = pose(h, hip, lean, chest, head, hands, feet, look=look, **k)
    bodyf = tris(h.groups['body'])
    v = skin(h, M)
    rest = h.v
    waist = h.head('spine05')[2] + 0.055
    q = h.groups['helper-tights']
    zc = rest[q][:, :, 2].mean(1)
    # In the rest pose the arms hang away from the body, further out the lower they get; hips must not count as arms.
    arm = np.abs(rest[q][:, :, 0].mean(1)) > (0.19 if male else 0.165) + 0.4 * np.clip(h.head('upperarm01.L')[2] - 0.12 - zc, 0, None)
    neck = h.head('neck01')[2] + 0.030
    top = q[((zc > waist - 0.115) | arm & (zc > waist - 0.2)) & (zc < neck)]
    low = q[(zc < waist) & ~(arm & (zc > waist - 0.2)) & (zc > h.head('foot.L')[2] + 0.012)]
    body = (v, bodyf)
    out = []

    def garment(name, quads, off, grow, pin, stiff):
        g, f, used = take(v, quads)
        n = smooth(Piece(g, tris(f), np.zeros_like(g), name))
        if (n * (g - g.mean(0))).sum() < 0:
            f, n = f[:, ::-1], -n
        r = rest[used]
        g = g + n * off(r)[:, None]
        gv, gt = drape(name, g, f, body, pin(r), grow, stiff=stiff)
        return relax(gv, gt, 1, 0.35), gt
    wristz = np.abs(rest[np.unique(top)][:, 0]).max()
    room = 0.026 if male else 0.020
    sleeve = lambda r: np.clip((np.abs(r[:, 0]) - 0.17) / 0.06, 0, 1)
    jv, jt = garment('jacket', top, lambda r: room - (room - 0.013) * sleeve(r) - 0.008 * np.clip((r[:, 2] - neck + 0.12) / 0.1, 0, 1), 0.10,
                     lambda r: np.clip((r[:, 2] - neck + 0.035) / 0.03, 0, 1) + np.clip((np.abs(r[:, 0]) - wristz + 0.025) / 0.02, 0, 1) * 0.9
                     + np.clip((waist - 0.085 - r[:, 2]) / 0.02, 0, 1) * (1 - sleeve(r)) * 0.55, 0.35)
    lv, lt = garment('jeans', low, lambda r: -0.004 + 0.014 * np.clip((waist - 0.16 - r[:, 2]) / 0.25, 0, 1), 0.055,
                     lambda r: np.clip((r[:, 2] - waist + 0.05) / 0.03, 0, 1), 1.5)
    J = Piece(jv, jt, None, 'jacket', 5)
    # Nothing of the trousers may show through the jacket.
    from scipy.spatial import cKDTree
    d, i = cKDTree(jv).query(lv)
    out_by = ((lv - jv[i]) * J.n[i]).sum(1)
    push = (d < 0.05) & (out_by > -0.008)
    lv[push] -= J.n[i][push] * (out_by[push] + 0.008)[:, None]
    L = Piece(lv, lt, None, 'jeans', 5)
    out += [thin(J, size[0]), thin(L, size[1])] + trimmings(J, M, h, neck)
    # Skin that shows: hands, neck, face.
    c = rest[bodyf].mean(1)
    hv, hf, _ = take(v, bodyf[np.abs(c[:, 0]) > wristz - 0.012])
    out.append(thin(Piece(hv, hf, None, 'skin', 5), 1100))
    H = M[h.names.index('head')]
    mid = put(H, (rest[h.groups['helper-l-eye']].reshape(-1, 3).mean(0) + rest[h.groups['helper-r-eye']].reshape(-1, 3).mean(0)) / 2 + (0, -0.075, 0.028))
    fv, ff, used = take(v, bodyf[(c[:, 2] > neck - 0.05) & (np.abs(c[:, 0]) < 0.13)])
    F = Piece(fv, ff, None, 'skin', 6)
    # Face mask, as most people wear on a scooter.
    r = rest[used]
    nose = rest[h.groups['helper-upper-teeth']].reshape(-1, 3).mean(0)
    fr = r[ff].mean(1)
    is_mask = (fr[:, 1] > nose[1] - 0.045) & (fr[:, 2] < nose[2] + 0.040 - 0.9 * np.clip(np.abs(fr[:, 0]) - 0.02, 0, 1)) & (fr[:, 2] > nose[2] - 0.062)
    mv, mf, _ = take(fv, ff[is_mask])
    m = Piece(mv, mf, None, 'mask', 6)
    if mask:
        m.v = relax(m.v + m.n * 0.007, m.f, 6, 0.5)
        out.append(thin(Piece(m.v, m.f, None, 'mask', 6), 260))
    if not helmet_on:
        ear = rest[h.groups['helper-l-eye']].reshape(-1, 3).mean(0)
        line = ear[2] + 0.052 - 0.62 * np.clip(ear[1] - 0.030 - fr[:, 1], 0, 0.075) - 0.55 * np.clip(ear[1] - 0.105 - fr[:, 1], 0, 0.2)
        sv, sf, _ = take(fv, ff[fr[:, 2] > line])
        s = Piece(sv, sf, None, 'hair', 6)
        s.v = relax(s.v + s.n * (0.013 + 0.004 * np.sin(s.v[:, :1] * 300) * np.sin(s.v[:, 1:2] * 260)), s.f, 1, 0.5)
        out.append(thin(Piece(s.v, s.f, None, 'hair', 6), 500))
    out.append(thin(F, 900))
    for sd in 'LR':
        out += [p.copy(part=5) for p in shoe(M, h, sd)]
    R = H[:3, :3]
    if helmet_on:
        out += helmet(mid, R)
    if not male:
        out += [p.copy(part=6) for p in long_hair(mid, R)]
    return tidy(out), h, M


def trimmings(J, M, h, neck):
    """Collar and zip: what makes it a jacket and not a jumper."""
    K = M[h.names.index('neck01')]
    c = h.head('neck01') + (0, 0.012, 0.024)
    a = np.linspace(0, 2 * np.pi, 26, endpoint=False)
    out = []
    for k, r in ((0, 1.0), (1, 0.97), (2, 0.93)):
        ring = np.c_[0.072 * r * np.sin(a), -0.006 * k + 0.066 * r * np.cos(a), 0.012 * k - 0.030 * np.cos(a)] + c
        out.append(tube((K[:3, :3] @ ring.T).T + K[:3, 3], 0.0105, 'jacket', 5, 6, True))
    S = M[h.names.index('spine01')]
    front = S[:3, :3] @ np.array([0, 1.0, 0])
    v, n = J.v, J.n
    s = np.flatnonzero((np.abs(v[:, 0]) < 0.016) & (n @ front > 0.35))
    if len(s) > 12:
        s = s[np.argsort(-v[s, 2])]
        pts = np.array([v[q].mean(0) for q in np.array_split(s, 14)])
        pts[:, 0] = 0
        out.append(tube(bend(*pts, n=26) + front * 0.003, 0.0042, 'zip', 5, 5))
    return out


def long_hair(c, R):
    """Hair below the helmet, down to the shoulder blades."""
    def f(x, y, z):
        t = np.clip((-0.05 - z) / 0.30, 0, 1)
        w, d = 0.086 - 0.030 * t, 0.034 - 0.012 * t
        yc = -0.092 - 0.030 * np.sin(t * 2.4)
        wave = 0.004 * np.sin(x * 260 + 3 * np.sin(z * 30)) + 0.004 * np.sin(x * 110 + z * 25)
        return smax(np.sqrt((x / w) ** 2 + ((y - yc) / d) ** 2) * d - d + wave, np.maximum(z + 0.03, -0.335 - z + 0.4 * np.abs(x)), 0.015)
    return [solid(f, (-0.13, -0.2, -0.37), (0.13, 0.0, 0.0), 0.0065, 'hair', 6, 900).moved(R, c)]


def tail(c, R, back):
    """Her ponytail, from under the helmet down her back, which `back`, the corners of what she wears there, keeps it out of. c, R: middle
    and turn of the head."""
    around, along = 24, 22
    t = np.linspace(0, 1, along)
    top = c + R @ np.array((0, -0.088, -0.050))
    z = top[2] - 0.44 * t
    wide = np.interp(t, [0, 0.09, 0.24, 0.50, 0.80, 1], [0.034, 0.028, 0.050, 0.062, 0.046, 0.010])
    deep = np.interp(t, [0, 0.09, 0.24, 0.50, 0.80, 1], [0.024, 0.022, 0.034, 0.038, 0.028, 0.006])
    y = np.full(along, top[1] - 0.012)
    for i in range(1, along):
        near = back[(np.abs(back[:, 0] - c[0]) < 0.07) & (np.abs(back[:, 2] - z[i]) < 0.030)]
        y[i] = min(y[i - 1] + 0.004, near[:, 1].min() - 0.8 * deep[i] if len(near) and t[i] > 0.12 else y[i])
    for _ in range(6):
        y[1:-1] = (y[:-2] + 2 * y[1:-1] + y[2:]) / 4
    a = np.linspace(0, 2 * np.pi, around, endpoint=False)[None]
    swing = np.sin(2 * np.pi * (1.7 * t + 0.1))[:, None] * np.clip(t * 2.2 - 0.25, 0, 1)[:, None]
    # Locks: grooves that wind along with the waves, and end one by one.
    lock = np.cos(6 * a + 2.2 * swing + 3 * t[:, None])
    r = 1 + 0.15 * lock * np.clip(t * 4, 0, 1)[:, None]
    x = c[0] + wide[:, None] * np.sin(a) * r + 0.022 * swing * (1 + 0.5 * np.sin(a))
    v = np.stack([x, y[:, None] + deep[:, None] * np.cos(a) * r, z[:, None] + (0.045 * lock - 0.020 * np.sin(a) ** 2) * (t[:, None] ** 4)], -1).reshape(-1, 3)
    i, k = (q.ravel() for q in np.meshgrid(np.arange(along - 1), np.arange(around), indexing='ij'))
    n = (k + 1) % around
    f = np.c_[i * around + k, i * around + n, (i + 1) * around + n, (i + 1) * around + k]
    end = np.c_[np.full(around - 2, (along - 1) * around), (along - 1) * around + np.arange(1, around - 1), (along - 1) * around + np.arange(2, around)]
    f = np.r_[tris(f), end]
    p = Piece(v, f, None, 'hair', 6)
    if ((p.n * (v - np.c_[0 * x.ravel() + c[0], np.repeat(y, around), v[:, 2]])).sum(1)).mean() < 0:
        p = Piece(v, f[:, ::-1], None, 'hair', 6)
    return p


# What people wear is made of on a vehicle, where there is no picture to look it up in. `jacket` takes the dye; on her suit only the panels
# do, and the rest of it is `jeans`.
WORN = {'jacket': 'jacket', 'collar': 'jacket', 'cuff': 'jacket', 'shirt': 'black', 'trousers': 'jeans', 'vest': 'matte', 'belt': 'black', 'buckle': 'alloy', 'wrist': 'black', 'pad': 'matte',
        'pouch': 'black', 'radio': 'black', 'pack': 'matte', 'bag': 'black', 'boot': 'black', 'shoe': 'black', 'arm': 'skin', 'throat': 'skin'}


def welded(v, f):
    """Corners that were doubled for the picture are one again, or the light would break there. Which ones stay, and the triangles."""
    _, first, same = np.unique(np.round(v / 1e-4), axis=0, return_index=True, return_inverse=True)
    f = same.ravel()[f]
    return first, f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 2] != f[:, 0])]


def parted(p, inside, mat):
    """A piece cut in two where `inside`, a number for each of its corners, changes its sign; what is above 0 becomes `mat`."""
    from figures import clip
    if not (inside > 0).any() or not (inside <= 0).any():
        return [p.copy(mat=mat if (inside > 0).any() else p.mat)]
    out = []
    for value, m in ((inside, mat), (-inside, p.mat)):
        v, n, f = clip(p.f, value, p.v, p.n)
        out.append(Piece(v, f, n, m, p.part).unit())
    return out


def hero(who, hip, lean, chest, head, hands, feet, mask=True, size=1.0, **k):
    """One of the two of dancers.py on a vehicle, in what they wear on foot and a helmet: part 5 is the body, 6 the head. size: share of the
    triangles of the clothes."""
    from scipy.spatial import cKDTree
    import dancers
    from face import LARGER
    from figures import SOLE
    from paint import bare
    h = dancers.body(who)
    # Feet are given for ankles 92 mm above what they stand on.
    up = h.head('foot.R')[2] - h.floor + SOLE[who] - 0.092
    feet = {sd: ((x, y, z + up), *way) for sd, ((x, y, z), *way) in feet.items()}
    # Arms of some people are shorter: they lean forward until they reach, elbows a little bent.
    arm = sum(np.linalg.norm(h.head(f'{a}.R') - h.head(f'{b}.R')) for a, b in (('upperarm01', 'lowerarm01'), ('lowerarm01', 'wrist')))
    for more in np.arange(0, 24, 1.0):
        bent = (lean[0] + 0.3 * more, lean[1] + 0.4 * more, lean[2] + 0.3 * more)
        M = pose(h, hip, bent, chest, head)
        far = max(np.linalg.norm(put(M[h.names.index('spine01')], h.head(f'upperarm01.{sd}')) - hands[sd][0]) for sd in 'LR')
        if far < arm * 0.95 + 0.02:
            break
    h, M, worn = dancers.worn(who, hip=hip, lean=bent, chest=chest, head=head - 0.6 * more, hands=hands, feet=feet, **k)
    out = []
    for name, (v, f, _, deep, panels) in worn.items():
        mat = WORN.get(name.split('.')[0])
        if mat is None:
            continue
        if panels and DETAIL_OF() == 1:
            # Near the camera her panels have their exact outlines.
            mix_, f, on = panels
            v = mix_ @ v
            n = Piece(v, f).n
            for m, side in (('jacket', on), ('jeans', ~on)):
                if side.any():
                    pv, pf, used = take(v, f[side])
                    out.append(Piece(pv, pf, n[used], m, 5))
            continue
        keep, f = welded(v, f)
        p = Piece(v[keep], f, None, 'jeans' if deep is not None else mat, 5)
        q = thin(p, len(f) * size)
        out += [q] if deep is None else parted(q, np.clip(deep[keep][cKDTree(p.v).query(q.v)[1]], -0.015, 0.015), 'jacket')
    v, f, rest = skin(h, M), tris(h.groups['body']), h.v
    c = rest[f].mean(1)
    for x in (-1, 1):
        # Hands in gloves that leave the fingers free.
        hv, hf, used = take(v, f[c[:, 0] * x > np.abs(h.head('wrist.R')[0]) - 0.004])
        p = thin(Piece(hv, hf, None, 'black', 5), 550)
        out += parted(p, bare(h, rest[used][cKDTree(hv).query(p.v)[1]] * (x, 1, 1)), 'skin')
    # The head: skin, mask, helmet, hair.
    H = M[h.names.index('head')]
    eyes = (rest[h.groups['helper-l-eye']].reshape(-1, 3).mean(0) + rest[h.groups['helper-r-eye']].reshape(-1, 3).mean(0)) / 2
    mid = put(H, eyes + (0, -0.075, 0.028))
    fv, ff, used = take(v, f[(c[:, 2] > h.head('neck01')[2] + 0.010) & (np.abs(c[:, 0]) < 0.13)])
    face = Piece(fv, ff, None, 'skin', 6)
    if mask:
        q, nose = rest[used][ff].mean(1), rest[h.groups['helper-upper-teeth']].reshape(-1, 3).mean(0)
        on = (q[:, 1] > nose[1] - 0.045) & (q[:, 2] < nose[2] + 0.040 - 0.9 * np.clip(np.abs(q[:, 0]) - 0.02, 0, 1)) & (q[:, 2] > nose[2] - 0.062)
        mv, mf, _ = take(fv, ff[on])
        m = Piece(mv, mf, None, 'mask', 6)
        out.append(thin(Piece(relax(m.v + m.n * 0.007, m.f, 6, 0.5), m.f, None, 'mask', 6), 260))
    out.append(thin(face, 900))
    out += helmet(mid, H[:3, :3] * (1 + 0.5 * LARGER[who]['head']))
    if who == 'nu':
        out.append(tail(mid, H[:3, :3], np.concatenate([p.v for p in out if p.part == 5])))
    return tidy(out)


# Where each vehicle holds its driver: hips, wrists, ankles.
SEATS = {
    'ha-long': dict(hip=(0, -0.300, 0.900), lean=(8, 6, 4), head=-14, chest=0, grip=(0.300, 0.300, 1.055), foot=(0.122, 0.150, 0.352)),
    'sen': dict(hip=(0, -0.270, 0.856), lean=(8, 7, 4), head=-14, chest=0, grip=(0.290, 0.262, 1.008), foot=(0.120, 0.120, 0.314)),
    'loc': dict(hip=(0, -0.275, 0.866), lean=(12, 8, 6), head=-20, chest=0, grip=(0.292, 0.275, 0.996), foot=(0.130, 0.135, 0.326)),
}


def rider(vehicle, male):
    s = SEATS[vehicle]
    gx, gy, gz = s['grip']
    fx, fy, fz = s['foot']
    hands = {sd: ((x * (gx + 0.012), gy - 0.082, gz + 0.030), (-x * 0.05, 1, -0.10), (0, -0.1, -1)) for sd, x in (('L', -1), ('R', 1))}
    feet = {sd: ((x * fx, fy, fz + 0.070), (x * 0.12, 1, 0), (0, 0, 1)) for sd, x in (('L', -1), ('R', 1))}
    return hero('nam' if male else 'nu', s['hip'], s['lean'], s['chest'], s['head'], hands, feet)

# In the cars: hands on the wheel, right foot on the pedal.
WHEELS = {
    'thang-long': dict(hip=(-0.37, -0.170, 0.475), wheel=(-0.37, 0.46, 0.850), r=0.185, tilt=24, pedal=(0.72, 0.33)),
    'cuu-long': dict(hip=(-0.38, -0.060, 0.620), wheel=(-0.38, 0.58, 1.000), r=0.185, tilt=24, pedal=(0.80, 0.46)),
    'bao': dict(hip=(-0.37, -0.150, 0.425), wheel=(-0.37, 0.40, 0.735), r=0.17, tilt=22, pedal=(0.72, 0.28)),
}


def driver(vehicle, male):
    s = WHEELS[vehicle]
    x0, y, z = s['wheel']
    t = np.radians(s['tilt'])
    hands, feet = {}, {}
    for sd, x in (('L', -1), ('R', 1)):
        a = np.radians(12)
        p = np.array([x * s['r'] * np.cos(a), -s['r'] * np.sin(a) * np.sin(t), s['r'] * np.sin(a) * np.cos(t)]) + s['wheel']
        hands[sd] = (p + (x * 0.030, -0.075, -0.005), (-x * 0.25, 1, 0.12), (-x * 1.0, 0.1, -0.25))
        feet[sd] = ((s['hip'][0] + x * 0.12, s['pedal'][0] - 0.05 - (0.10 if x < 0 else 0), s['pedal'][1]), (x * 0.1, 1, 0.35), (0, -0.35, 1))
    lean, bend = (-20 if vehicle == 'bao' else -15, 2, 4), dict(knee=(0.12, 1, 1.2), elbow=(0.7, -0.4, -1))
    return hero('nam' if male else 'nu', s['hip'], lean, 0, 10, hands, feet, mask=False, size=0.55, **bend)


def standing(male, helmet_on=True, mask=False, pose_=0):
    """Relaxed, weight on one leg; for the garage and, simplified, for the people behind the barriers."""
    h = 0.955 if male else 0.890
    side = {'L': -1, 'R': 1}
    hands = {
        0: {sd: ((x * 0.275, 0.050, h - 0.085), (x * 0.05, 0.12, -1), (-x, 0.1, 0)) for sd, x in side.items()},
        1: {'L': ((-0.185, 0.100, h + 0.060), (0.75, 0.35, -0.5), (0.4, -1, 0.2)), 'R': ((0.300, 0.035, h - 0.095), (0.05, 0.1, -1), (-1, 0.1, 0))},
        2: {sd: ((x * 0.14, 0.27, h + 0.50), (-x * 0.35, 0.3, 1), (-x, 0.2, 0)) for sd, x in side.items()},      # clapping, filming
        3: {'L': ((-0.36, 0.10, h + 0.93), (-0.15, 0, 1), (0, 1, 0)), 'R': ((0.280, 0.045, h - 0.090), (0.05, 0.1, -1), (-1, 0.1, 0))},   # waving
    }[pose_]
    feet = {'L': ((-0.105, -0.035, 0.080), (-0.25, 1, 0), (0, 0, 1)), 'R': ((0.120, 0.040, 0.080), (0.35, 1, 0), (0, 0, 1))}
    return person(male, (0.015, 0, h), (2, 0, 0), 0, 0, hands, feet, helmet_on=helmet_on, mask=mask, look=8 if male else -8,
                  curl=(22, 28, 20), knee=(0.1, 1, 0), elbow=(0.5, -1, -0.2))[0]
