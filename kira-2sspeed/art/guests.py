"""People who come as finished 3D models from ../glb instead of from the free body: made light, given one picture, tied to the joints of
dancers.py, so that they stand, dance and sit on the vehicles like everybody else.
Writes src/art/people/<who>.bin, .webp and .relief.webp. Who made which model is in ../README.md: their licence asks for the name.
Usage: python guests.py [who ...] [--quick]     (--quick: small pictures, for a look at the shape)"""
import pickle
import re
import sys
import zipfile
from functools import lru_cache, partial
from types import SimpleNamespace

import bpy
import bmesh      # only there once bpy is
import cv2
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image
from scipy.interpolate import RegularGridInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree

import dancers
from dancers import JOINTS, SIDE, carried, hand, in_front, scaled
from figures import KIND
from pack import pack, planes, to_game
from people import pose, put
from shape import solid
from tools import CACHE, HERE, OUT

MODELS = HERE.parent / 'glb'
FINGERS = ('Thumb', 'Index', 'Mid', 'Ring', 'Pinky')

# Which of our bones a bone of theirs is, by its name without side and number: two families of skeletons.
ROLES = (
    (r'Hand', 'wrist'), (r'ForeArm|Forearm|Elbow', 'lowerarm01'), (r'Shoulder|Clavicle', 'spine'), (r'Upperarm|Arm', 'upperarm01'),
    (r'UpLeg|Thigh', 'upperleg01'), (r'Toe', 'foot'), (r'Foot', 'foot'), (r'Knee|Calf|Leg', 'lowerleg01'), (r'Neck', 'neck02'), (r'Head|Eye|Face|Facial|Jaw|Teeth|Tongue|HAIR|Final', 'head'),
    (r'Hip|Pelvis|Waist|Spine|Root|root|Breast|Rib|Abdomen', 'spine'),
)


def role(name):
    """Our bone for theirs."""
    s = 'L' if re.search(r'^Left|_L_|\bL_', name) else 'R' if re.search(r'^Right|_R_|\bR_', name) else ''
    m = re.search(r'(Thumb|Index|Mid|Ring|Pinky)(?:dle)?(\d)', name)
    if s and m and 'Toe' not in name:
        return f'finger{FINGERS.index(m[1]) + 1}-{min(3, int(m[2]))}.{s}'
    for pattern, ours in ROLES:
        if re.search(pattern, name):
            return ours if ours in ('spine', 'neck02', 'head') else f'{ours}.{s}'
    return None


class Part:
    """What is made light together. on: which of their meshes; want: triangles left; uv: 'keep' or 'new', and how much more of the picture
    than others it gets; dye: takes the colour of the jacket; shell: made anew around what is there, for hair of a thousand cards;
    wrap: the same for armour of many loose plates, which is drawn tight again afterwards. Both are the size of a step in metres.
    tone: times its colours; near: metres around the neck beyond which there is only cloth over it, where it would show through."""

    def __init__(s, name, on, kind, want=None, room=1.0, uv='keep', mat='own', dye=False, shell=0.0, wrap=0.0, tone=1.0, near=None):
        s.name, s.on, s.kind, s.want, s.room, s.uv, s.mat, s.dye, s.shell, s.wrap, s.tone, s.near = name, on, kind, want, room, uv, mat, dye, shell, wrap, tone, near


READY = [Part('head', r'Wolf3D_Head', 'skin', 3700, 2.4, mat='skin'), Part('eyes', r'^Eye', 'eye', None, 1.2, mat='skin'), Part('hair', r'Wolf3D_Hair', 'lock', None, 1.0, mat='hair'),
         Part('hands', r'Wolf3D_Body', 'skin', None, 0.9, mat='skin'), Part('top', r'Outfit_Top', 'jacket', 2900, 1.2, mat='jacket', dye=True),
         Part('trousers', r'Outfit_Bottom', 'trousers', 2000, 0.9, mat='jeans'), Part('shoes', r'Outfit_Footwear', 'leather', 900, 0.9, mat='shoe')]



def made(head=2600, gloves=0, neck=300, hair=1900, chest=500, arms=2400, top=2200, trousers=1300, legs=1400, soles=1200, dye=True, lower='gear', shoes='leather'):
    """The parts of somebody whom graft.py puts together, each with its triangles."""
    parts = [Part('head', '', 'skin', head, 2.6, mat='skin'), Part('neck', '', 'skin', neck, mat='skin'), Part('hair', '', 'lock', hair, mat='hair'), Part('chest', '', 'skin', chest, 0.9, mat='skin'),
            Part('arms', '', 'skin', arms, 0.9, mat='skin'), Part('gloves', '', 'leather', gloves, 0.9, mat='shoe'), Part('top', '', 'jacket' if dye else 'cloth', top, 1.1, mat='jacket', dye=dye), Part('trousers', '', lower, trousers, mat='jacket', dye=lower == 'jacket'),
            Part('legs', '', 'skin', legs, 0.8, mat='skin'), Part('shoes', '', shoes, soles, 0.9, mat='shoe')]
    return [p for p in parts if p.want]


GUESTS = {
    'nam': dict(file='3d-character-young-boy.zip', like='nam', tall=1.80, shut='eyesClosed', parts=[*READY, Part('glasses', r'Glasses', 'leather', None, 0.7, mat='black')]),
    'nu': dict(file='girl_cartoon_cyber_by_oscar_creativo.glb', like='nu', tall=1.72, up='y', size=1536, shut='target_16', skip=r'^Object_14|material$', plain=('Image_82', 'Image_85'), parts=[
        Part('head', r'Std_Skin_Head', 'skin', 2500, 2.6, mat='skin'), Part('eyes', r'Ga_Eye', 'eye', None, 1.6, mat='skin'),
        Part('hair', r'(?:_|\b)(?:Scalp|A_|B_|C_|Rubber)', 'lock', 2600, 1.0, mat='hair', shell=0.0045, tone=0.6),
        Part('top', r'material_5[3-7]', 'jacket', 3000, 1.5, 'new', mat='jacket', dye=True, wrap=0.004), Part('suit', r'material_1[6-9]', 'gear', 2100, 0.9, 'new', mat='jeans'),
        Part('gloves', r'material_2[1-5]', 'gear', 1700, 0.8, 'new', mat='black'), Part('boots', r'material_(?:20|2[6-9]|3[0-5])', 'leather', 2800, 0.9, 'new', mat='shoe', wrap=0.004)]),
    'akari': dict(file='samurai_girl.glb', like='nu', tall=1.70, size=1536,
        # As it stands in its file: height, middle, and how far it is turned there.
        straight=((0, 0.09, -0.03, 21), (0.46, 0.056, 0.008, 21), (0.9, 0.005, 0.0, 23), (1.2, 0.03, 0.0, 21), (1.42, 0.05, 0.04, 21), (1.5, 0.06, 0.04, 20), (1.59, 0.0, 0.02, 0), (1.8, 0.0, 0.0, 0)),
        joints={'upperarm01.R': (-0.10, 0.095, 1.42), 'upperarm01.L': (0.20, -0.015, 1.42), 'lowerarm01.R': (-0.171, 0.132, 1.15), 'lowerarm01.L': (0.236, -0.02, 1.14),
                'wrist.R': (-0.273, 0.072, 0.95), 'wrist.L': (0.238, -0.097, 0.95), 'upperleg01.R': (-0.075, 0.04, 0.90), 'upperleg01.L': (0.085, -0.04, 0.90),
                'lowerleg01.R': (-0.046, 0.057, 0.47), 'lowerleg01.L': (0.157, -0.04, 0.47), 'foot.R': (-0.036, 0.058, 0.085), 'foot.L': (0.230, -0.047, 0.085),
                'neck02': (0.06, 0.04, 1.50), 'head': (0.0, 0.02, 1.59), 'eye.R': (-0.033, -0.062, 1.657), 'eye.L': (0.032, -0.062, 1.657)}, parts=[
        Part('head', r' (Face|Ears|Lips)$', 'skin', 2400, 2.6, mat='skin'), Part('neck', r' Torso$', 'skin', 400, 0.9, mat='skin', near=0.115), Part('arms', r' (Arms|Fingernails)$', 'skin', 1700, 0.8, mat='skin'),
        Part('band', r' ClothStrip', 'gear', 500, 1.0, 'new', mat='black'), Part('hair', r' (Back|BackUnder|Bangs\d|Front\d|Side\d|material)$', 'lock', 2600, 0.8, mat='hair', shell=0.0045),
        Part('top', r'Haori', 'jacket', 3000, 1.2, 'new', mat='jacket', dye=True), Part('straps', r'Harness', 'gear', 700, 0.9, 'new', mat='black'),
        Part('trousers', r'Hakama', 'gear', 1900, 0.9, 'new', mat='jeans'), Part('legs', r' 06_Tabi_Socks$', 'gear', 700, 0.6, 'new', mat='jeans'),
        Part('shoes', r'Waraji', 'leather', 900, 0.8, 'new', mat='shoe')]),
    'khoa': dict(file='boy-sherry-arian.zip', like='nam', tall=1.77, shut='eyesClosed', wash=(('Image_8', 0.434, 0.627, 0.045), ('Image_8', 0.80, 0.70, 0.105)), parts=READY),
    # These come without a skeleton and not whole: graft.py puts them together.
    **{who: dict(like='nu', size=1536, parts=made(**k)) for who, k in {
        'nem': dict(chest=500, lower='jacket', shoes='leather'), 'singer': dict(chest=400), 'bather': dict(chest=700, soles=0, dye='print'), 'model': dict(chest=400, head=2400, shoes='leather'),
        'chair': dict(chest=700, neck=200), 'red': dict(chest=500, hair=2600, arms=900, gloves=1500, trousers=1000, lower='jacket', shoes='leather'), 'japan': dict(chest=500, lower='jacket', shoes='leather')}.items()},
}


class Guest:
    """The skeleton of a model with the names of the free body, which is all that people.pose asks for."""

    def __init__(s, heads, tails, parents):
        s.names = list(heads)
        s.bones = {k: (heads[k], tails.get(k, heads[k]), parents.get(k)) for k in s.names}
        s.floor = 0.0

    def head(s, k):
        return s.bones[k][0]

    def tail(s, k):
        return s.bones[k][1]


def skeleton(found):
    """found: where our bones begin, as far as the model has them. The back and the neck are divided as in the free body."""
    heads, parents, tails = {}, {}, {}
    hips, neck, head = (found['upperleg01.L'] + found['upperleg01.R']) / 2, found['neck02'], found['head']
    mid = lambda a, b, q: a + (b - a) * q
    chain = [('root', None, hips), *((f'spine0{5 - i}', f'spine0{6 - i}' if i else 'root', mid(hips, neck, q)) for i, q in enumerate((0.02, 0.17, 0.29, 0.42, 0.66))),
             ('neck01', 'spine01', mid(hips, neck, 0.97)), ('neck02', 'neck01', neck), ('neck03', 'neck02', mid(neck, head, 0.5)), ('head', 'neck03', head)]
    for k, parent, at in chain:
        heads[k], parents[k] = at * (0, 1, 1), parent
    for s in 'LR':
        for k, parent in (('upperarm01', 'spine01'), ('lowerarm01', 'upperarm01'), ('wrist', 'lowerarm01'), ('upperleg01', 'root'), ('lowerleg01', 'upperleg01'), ('foot', 'lowerleg01'), ('toe2-1', 'foot')):
            at = found[f'{k}.{s}'].copy()
            if k == 'lowerarm01':
                # An arm that is all but straight does not tell which way it bends.
                a, w = found[f'upperarm01.{s}'], found[f'wrist.{s}']
                line = a + (w - a) * ((at - a) @ (w - a) / ((w - a) @ (w - a)))
                if np.linalg.norm(at - line) < 0.02 or at[1] > line[1]:
                    at = line + (0, -0.012, 0)
            heads[f'{k}.{s}'], parents[f'{k}.{s}'] = at, f'{parent}.{s}' if parent[-1] in '1t' and parent != 'spine01' and parent != 'root' else parent
        for q in range(1, 6):
            for j in range(1, 4):
                k = f'finger{q}-{j}.{s}'
                heads[k] = found[k] if k in found else found[f'wrist.{s}'] + unit(found[f'wrist.{s}'] - found[f'lowerarm01.{s}']) * (0.065 + 0.025 * j) + (0, 0.02 * (3 - q), 0)
                parents[k] = f'finger{q}-{j - 1}.{s}' if j > 1 else f'wrist.{s}'
            for j in range(1, 4):
                a = heads[f'finger{q}-{j}.{s}']
                tails[f'finger{q}-{j}.{s}'] = heads[f'finger{q}-{j + 1}.{s}'] if j < 3 else a + (a - heads[f'finger{q}-2.{s}'])
    return Guest(heads, tails, parents)


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def mesh_of(o):
    """Corners, triangles and shares of our bones ('spine' still as one) of an object."""
    me = o.data
    me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', v)
    f = np.empty(len(me.loop_triangles) * 3, int)
    me.loop_triangles.foreach_get('vertices', f)
    return v.reshape(-1, 3), f.reshape(-1, 3)


def opened(name):
    """A fresh scene with the model in it; its file, if need be out of its archive."""
    path = MODELS / GUESTS[name]['file']
    if path.suffix == '.zip':
        with zipfile.ZipFile(path) as z:
            inner = next(n for n in z.namelist() if n.endswith('.glb'))
            path = CACHE / f'guest-{name}.glb'
            path.write_bytes(z.read(inner))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))


def washed(g):
    """No badges of real makers and no comic heroes: painted over with what is around them. wash: picture, middle and radius of a spot, in
    shares of its width from the upper left; plain: pictures of pink and dark blue where nothing else belongs."""
    for name in {w[0] for w in g.get('wash', ())} | set(g.get('plain', ())):
        im = bpy.data.images[name]
        w, h = im.size
        a = np.empty(w * h * 4, np.float32)
        im.pixels.foreach_get(a)
        a = a.reshape(h, w, 4)[::-1]
        rgb = np.ascontiguousarray(np.clip(a[..., :3] * 255, 0, 255).astype(np.uint8))
        spot = np.zeros((h, w), np.uint8)
        for k, x, y, r in g.get('wash', ()):
            if k == name:
                cv2.circle(spot, (int(x * w), int(y * h)), int(r * w), 1, -1)
        if name in g.get('plain', ()):
            c = rgb.astype(int)
            odd = (c[..., 1] > 70) | ((c.max(2) < 45)) | (c[..., 2] < c[..., 0] * 0.55)
            odd = cv2.morphologyEx(odd.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
            spot |= cv2.dilate(cv2.morphologyEx(odd, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)), np.ones((7, 7), np.uint8))
        small = cv2.inpaint(cv2.resize(rgb, (512, 512), interpolation=cv2.INTER_AREA), cv2.resize(spot, (512, 512), interpolation=cv2.INTER_NEAREST), 5, cv2.INPAINT_TELEA)
        a = a.copy()
        a[..., :3] = np.where(spot[..., None] > 0, cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC) / 255, a[..., :3])
        im.pixels.foreach_set(np.ascontiguousarray(a[::-1]).ravel())
        im.update()


def scattered(o, n):
    """n places all over the surface of an object, and how much surface there is."""
    v, f = mesh_of(o)
    size = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1)
    r = np.random.default_rng(4)
    i = r.choice(len(f), n, p=size / size.sum())
    a, b = r.random((2, n, 1))
    a, b = np.where(a + b > 1, 1 - a, a), np.where(a + b > 1, 1 - b, b)
    return v[f[i, 0]] * (1 - a - b) + v[f[i, 1]] * a + v[f[i, 2]] * b, size.sum() / 2


def wrapped(o, step):
    """A tight skin around loose plates: everything nearer than a step and a half, then drawn back onto the plates. Legs one by one."""
    all_of, _ = scattered(o, 900000)
    apart = (np.abs(all_of[:, 0]) < 0.004).mean() < 0.002
    v, f, near = [], [], []
    for p in ([all_of[all_of[:, 0] < 0], all_of[all_of[:, 0] > 0]] if apart else [all_of]):
        lo = p.min(0) - 4 * step
        n = np.ceil((p.max(0) + 4 * step - lo) / step).astype(int)
        grid = lo + (np.indices(n).reshape(3, -1).T + 0.5) * step
        tree = cKDTree(p)
        away = tree.query(grid, distance_upper_bound=4 * step, workers=4)[0].reshape(n)
        a, b = marched(1.5 * step - gaussian_filter(np.minimum(away, 4 * step), 0.7), lo + step / 2, step)
        near.append(p[tree.query(a, k=6)[1]].mean(1))
        f.append(b + sum(map(len, v)))
        v.append(a)
    v, f, near = map(np.concatenate, (v, f, near))
    remade(o, (v, f))
    # The inside would lie on the outside once it is drawn tight.
    f = f[seen([o], 10)[0]]
    used, f = np.unique(f, return_inverse=True)
    remade(o, (near[used], f.reshape(-1, 3)))
    m = o.modifiers.new('even', 'SMOOTH')
    m.factor, m.iterations = 0.5, 3
    select(o)
    bpy.ops.object.modifier_apply(modifier='even')


def remade(o, made):
    me = bpy.data.meshes.new('made')
    me.from_pydata(made[0].tolist(), [], made[1].tolist())
    me.update()
    o.data = me


def hull(o, step, least=0.42):
    """A closed shape around a thousand cards of hair, where enough of them are: least, of what one alone comes to."""
    p, size = scattered(o, 600000)
    lo = p.min(0) - 6 * step
    n = np.ceil((p.max(0) + 6 * step - lo) / step).astype(int)
    thick, _ = np.histogramdd(p, bins=n, range=[(l, l + k * step) for l, k in zip(lo, n)])
    thick = gaussian_filter(np.minimum(thick * size / len(p) / step ** 2, 3.0), 1.1)
    remade(o, marched(thick - least, lo + step / 2, step))


def marched(d, lo, step):
    """The surface where d, numbers on a grid, is 0."""
    at = RegularGridInterpolator([l + np.arange(k) * step for l, k in zip(lo, d.shape)], d, bounds_error=False, fill_value=-1)
    s = solid(lambda x, y, z: -at(np.stack([x, y, z], -1)), lo, lo + (np.array(d.shape) - 1) * step, step)
    return s.v, s.f


def select(*objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def falling(o, g, ours, found):
    """How far, in radians, every corner of a face turns about the middle of its eye when that closes."""
    keys = o.data.shape_keys
    out = np.zeros(len(o.data.vertices))
    if not keys or g.get('shut', '') not in keys.key_blocks:
        return out
    a, b = (ours([o.matrix_world @ q.co for q in keys.key_blocks[k].data]) for k in (keys.key_blocks[0].name, g['shut']))
    for s in 'LR':
        e = found[f'eye.{s}']
        near = (np.linalg.norm(a - e, axis=1) < 0.045) & (np.linalg.norm(b - a, axis=1) > 2e-4)
        turn = lambda q: np.arctan2(q[near, 2] - e[2], q[near, 1] - e[1])
        out[near] = np.maximum(0, turn(a) - turn(b))
    return out


def gathered(name):
    """{part: one object with all of its meshes in our axes}, {bone: where it begins}, and per part the shares of our bones."""
    g = GUESTS[name]
    label = lambda o: f'{o.name} {" ".join(m.name for m in o.data.materials if m)}'
    objects = [o for o in bpy.context.scene.objects if o.type == 'MESH' and not re.search(g.get('skip', '^$') + '|^Icosphere', label(o))]
    chosen = {p.name: [o for o in objects if re.search(p.on, label(o))] for p in g['parts']}
    used = {o for os in chosen.values() for o in os}
    points = np.concatenate([np.array([o.matrix_world @ v.co for v in o.data.vertices]) for o in used])
    # Some lie on their back in their file: `up` is the axis that is height there.
    height = 1 if g.get('up') == 'y' else 2
    low, high = points[:, height].min(), points[:, height].max()
    size = g['tall'] / (high - low)
    axes = np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]] if height == 1 else [[-1, 0, 0], [0, -1, 0], [0, 0, 1]], float)
    def ours(p):
        p = np.asarray(p, float)
        if 'straight' in g:
            z, x, y, turned = np.array(g['straight']).T
            a = np.radians(np.interp(p[..., 2], z, turned))
            dx, dy = p[..., 0] - np.interp(p[..., 2], z, x), p[..., 1] - np.interp(p[..., 2], z, y)
            p = np.stack([np.cos(a) * dx - np.sin(a) * dy, np.sin(a) * dx + np.cos(a) * dy, p[..., 2]], -1)
        return (p @ axes.T - (0, 0, low)) * size

    # In its file the left arm is where x is positive; the turn of `axes` keeps left left.
    found = {k: ours(q) for k, q in g.get('joints', {}).items()}
    for a in (o for o in bpy.context.scene.objects if o.type == 'ARMATURE'):
        # Where nothing hangs on a bone nobody wrote down where it begins; the first one that twists with it begins there too.
        known = [b for b in a.data.bones if (a.matrix_world @ b.head_local).length > 1e-3]
        for b in known:
            k = role(b.name)
            if k and (k not in found) and not re.search('(?<!Neck)Twist|Share|Clavicle|Shoulder|Eye|Facial|Toe.*[1-9]$', b.name):
                found[k] = ours(a.matrix_world @ b.head_local)
            if re.search(r'^(Left|Right)Eye$|_Eye_', b.name):
                found[f"eye.{'L' if re.search('^Left|_L_', b.name) else 'R'}"] = ours(a.matrix_world @ b.head_local)
            if re.search(r'Toe(Base)?(_\d+)?$', b.name) and 'Share' not in b.name:
                found[f'toe2-1.{k[-1]}'] = ours(a.matrix_world @ b.head_local)
        for b in known:
            if re.search('Twist0?1(_|$)', b.name) and role(b.name):
                found.setdefault(role(b.name), ours(a.matrix_world @ b.head_local))
    for s in 'LR':
        found.setdefault(f'toe2-1.{s}', found[f'foot.{s}'] * (1, 1, 0.4) + (0, 0.12, 0))
    out, shares = {}, {}
    for p in g['parts']:
        os = chosen[p.name]
        assert os, f'{name}: nothing is called {p.on}'
        w, lids = [], []
        for o in os:
            names = [role(v.name) for v in o.vertex_groups]
            rows = [{} for _ in o.data.vertices]
            for v, row in zip(o.data.vertices, rows):
                for q in v.groups:
                    if names[q.group]:
                        row[names[q.group]] = row.get(names[q.group], 0) + q.weight
            w += rows
            M = o.matrix_world.copy()
            for m in list(o.modifiers):
                o.modifiers.remove(m)
            lids.append(falling(o, g, ours, found) if p.name == 'head' else np.zeros(len(o.data.vertices)))
            # Smiles and the like would put every corner back where it was.
            o.shape_key_clear()
            o.parent = None
            o.matrix_world = M
        select(*os)
        bpy.ops.object.make_single_user(object=True, obdata=True)
        bpy.ops.object.transform_apply()
        if len(os) > 1:
            bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        v = np.empty(len(o.data.vertices) * 3)
        o.data.vertices.foreach_get('co', v)
        o.data.vertices.foreach_set('co', ours(v.reshape(-1, 3)).ravel())
        o.data.update()
        o.name = p.name
        # One layout for all that was joined.
        while len(o.data.uv_layers) > 1:
            o.data.uv_layers.remove(o.data.uv_layers[-1])
        out[p.name], shares[p.name] = o, w if any(w) else guessed(p.name, mesh_of(o)[0], found)
        if p.name == 'head':
            found['lids'] = np.concatenate(lids)
    for o in [o for o in bpy.context.scene.objects if o not in set(out.values())]:
        bpy.data.objects.remove(o)
    return out, found, shares


THICK = {'spine': 0.13, 'neck02': 0.06, 'head': 0.10, 'upperarm01': 0.055, 'lowerarm01': 0.045, 'wrist': 0.05, 'upperleg01': 0.095, 'lowerleg01': 0.065, 'foot': 0.055}
# What can move the parts of a model that comes without a skeleton.
MOVES = {'head': 'head', 'band': 'head', 'hair': 'head', 'neck': 'spine neck02 head', 'arms': 'spine upperarm01 lowerarm01 wrist', 'chest': 'spine neck02 upperarm01 upperleg01', 'top': 'spine upperarm01 lowerarm01 upperleg01', 'straps': 'spine',
         'trousers': 'spine upperleg01 lowerleg01', 'legs': 'spine upperleg01 lowerleg01 foot', 'shoes': 'foot'}


def guessed(part, v, found):
    """Shares of our bones for corners that nobody tied to anything: by how near the bones are, each as thick as a limb."""
    hips = (found['upperleg01.L'] + found['upperleg01.R']) / 2
    ends = {'spine': (hips, found['neck02']), 'neck02': (found['neck02'], found['head']), 'head': (found['head'], found['head'] + (0, 0.02, 0.2))}
    for s in 'LR':
        a = found[f'wrist.{s}']
        chain = [found[f'{k}.{s}'] for k in ('upperarm01', 'lowerarm01', 'wrist')] + [a + unit(a - found[f'lowerarm01.{s}']) * 0.12]
        ends |= {f'{k}.{s}': (chain[i], chain[i + 1]) for i, k in enumerate(('upperarm01', 'lowerarm01', 'wrist'))}
        chain = [found[f'{k}.{s}'] for k in ('upperleg01', 'lowerleg01', 'foot', 'toe2-1')]
        ends |= {f'{k}.{s}': (chain[i], chain[i + 1]) for i, k in enumerate(('upperleg01', 'lowerleg01', 'foot'))}
    names = [k for k in ends if k.split('.')[0] in MOVES[part].split()]
    near = []
    for k in names:
        a, b = ends[k]
        q = np.clip((v - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)[:, None]
        near.append((np.linalg.norm(v - a - q * (b - a), axis=1) / THICK[k.split('.')[0]] + 0.35) ** -8.0)
    w = np.array(near).T
    if part in ('top', 'trousers', 'legs'):
        # Below the hips the thighs lead cloth and skin alike, or one would come through the other when somebody sits down.
        t = np.clip((v[:, 2] - hips[2] + 0.13) / 0.16, 0, 1)
        w[:, names.index('spine')] *= t * t * (3 - 2 * t)
    if part in ('top', 'arms'):
        # And a sleeve goes with its arm.
        for s in 'LR':
            a, b = ends[f'upperarm01.{s}']
            c = ends[f'lowerarm01.{s}'][1]
            t = np.clip((v - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
            u = np.clip((v - b) @ (c - b) / ((c - b) @ (c - b)), 0, 1)
            off = np.minimum(np.linalg.norm(v - a - t[:, None] * (b - a), axis=1), np.linalg.norm(v - b - u[:, None] * (c - b), axis=1))
            k = np.clip((t - 0.10) / 0.30, 0, 1) * np.clip((0.078 - off) / 0.015, 0, 1)
            for j, q in enumerate(names):
                if q == 'spine' or q.startswith('upperleg'):
                    w[:, j] *= 1 - k
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    return [{k: float(q) for k, q in zip(names, row) if q > 0.01} for row in w]


def tied(h, v, rows):
    """Shares of all bones per corner: the back is divided anew by height."""
    W = np.zeros((len(v), len(h.names)), np.float32)
    at = {k: i for i, k in enumerate(h.names)}
    back = np.zeros(len(v))
    for i, row in enumerate(rows):
        for k, w in row.items():
            if k == 'spine':
                back[i] += w
            else:
                W[i, at[k]] += w
    chain = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck02']
    z = np.array([h.head(k)[2] for k in chain])
    # Every bone of the back holds the middle of its own stretch.
    mid = np.r_[z[0] - 0.02, (z[1:-1] + z[2:]) / 2]
    q = np.clip(np.interp(v[:, 2], mid, np.arange(len(mid))), 0, len(mid) - 1)
    i = np.minimum(q.astype(int), len(mid) - 2)
    for k, w in ((i, 1 - (q - i)), (i + 1, q - i)):
        W[np.arange(len(v)), [at[chain[c]] for c in k]] += back * w
    bare = W.sum(1) < 1e-5
    W[bare, at['spine02']] = 1
    return W / W.sum(1, keepdims=True)


def seen(objects, rays=40):
    """Per object which triangles somebody outside can see."""
    vs, fs, n = [], [], 0
    for o in objects:
        v, f = mesh_of(o)
        vs.append(v)
        fs.append(f + n)
        n += len(v)
    v, f = np.concatenate(vs), np.concatenate(fs)
    tree = BVHTree.FromPolygons(v.tolist(), f.tolist())
    r = np.random.default_rng(2)
    d = unit(r.normal(size=(rays, 3)))
    c, normal = v[f].mean(1), unit(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]))
    free = np.zeros(len(f), bool)
    for q in d:
        for i in np.flatnonzero(~free):
            side = 1 if normal[i] @ q > 0 else -1
            if tree.ray_cast(Vector(c[i] + normal[i] * side * 0.0015 + q * 0.0005), Vector(q))[0] is None:
                free[i] = True
    return np.split(free, np.cumsum([len(q) for q in fs])[:-1])


def lighter(parts, high, neck):
    """The light objects, one per part, with a layout of their own in one common picture."""
    low = {}
    for p in parts:
        o = high[p.name].copy()
        o.data = high[p.name].data.copy()
        o.name = f'low.{p.name}'
        bpy.context.scene.collection.objects.link(o)
        low[p.name] = o
        select(o)
        if p.near:
            b = bmesh.new()
            b.from_mesh(o.data)
            bmesh.ops.delete(b, geom=[v for v in b.verts if (v.co - Vector(neck)).length > p.near], context='VERTS')
            b.to_mesh(o.data)
            b.free()
        if p.shell:
            hull(o, p.shell)
        elif p.wrap:
            wrapped(o, p.wrap)
        elif p.want:
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.mesh.remove_doubles(threshold=0.00002)
            bpy.ops.object.mode_set(mode='OBJECT')
    # What nobody ever sees is not worth a triangle.
    for p, free in zip(parts, seen(list(low.values()))):
        o = low[p.name]
        if p.name == 'eyes':
            continue
        select(o)
        t = o.data.loop_triangles
        face = np.empty(len(t), int)
        t.foreach_get('polygon_index', face)
        keep = np.zeros(len(o.data.polygons), bool)
        np.logical_or.at(keep, face, free)
        o.data.polygons.foreach_set('select', ~keep)
        o.data.vertices.foreach_set('select', np.zeros(len(o.data.vertices), bool))
        o.data.edges.foreach_set('select', np.zeros(len(o.data.edges), bool))
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.context.tool_settings.mesh_select_mode = (False, False, True)
        bpy.ops.object.mode_set(mode='OBJECT')
        o.data.polygons.foreach_set('select', ~keep)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.delete(type='FACE')
        bpy.ops.object.mode_set(mode='OBJECT')
        o.data.calc_loop_triangles()
        have = len(o.data.loop_triangles)
        if p.want and have > p.want:
            m = o.modifiers.new('less', 'DECIMATE')
            m.ratio, m.use_collapse_triangulate = p.want / have, True
            bpy.ops.object.modifier_apply(modifier='less')
        bpy.ops.object.shade_smooth()
        if p.uv == 'new' or p.shell or p.wrap or not o.data.uv_layers:
            if not o.data.uv_layers:
                o.data.uv_layers.new(name='uv')
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.smart_project(angle_limit=np.radians(62), island_margin=0.0)
            bpy.ops.object.mode_set(mode='OBJECT')
    objects = list(low.values())
    for o in objects:
        o.data.uv_layers[0].name = 'uv'
    select(*objects)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    for p in parts:
        u = low[p.name].data.uv_layers[0].data
        q = np.empty(len(u) * 2)
        u.foreach_get('uv', q)
        u.foreach_set('uv', q * p.room)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='ADD', margin=0.0018)
    bpy.ops.object.mode_set(mode='OBJECT')
    return low


def flat(material, how):
    """Turns a material into a lamp that shows its colour as it is, or one number."""
    t = material.node_tree
    old = next((n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL')
    lamp = t.nodes.get('lamp') or t.nodes.new('ShaderNodeEmission')
    lamp.name = 'lamp'
    for link in list(lamp.inputs['Color'].links):
        t.links.remove(link)
    source = old and old.inputs['Base Color']
    if source and source.is_linked:
        t.links.new(source.links[0].from_socket, lamp.inputs['Color'])
    elif source:
        lamp.inputs['Color'].default_value = source.default_value
    glow = old and old.inputs['Emission Color']
    if how and glow and glow.is_linked:
        both = t.nodes.get('both') or t.nodes.new('ShaderNodeMixRGB')
        both.name, both.blend_type, both.use_clamp = 'both', 'ADD', True
        both.inputs[0].default_value, both.inputs[1].default_value = 1, lamp.inputs['Color'].default_value
        if source.is_linked:
            t.links.new(source.links[0].from_socket, both.inputs[1])
        t.links.new(glow.links[0].from_socket, both.inputs[2])
        t.links.new(both.outputs[0], lamp.inputs['Color'])
    t.links.new((lamp if how else old).outputs[0], out.inputs['Surface'])


def baked(parts, high, low, size, plain=False):
    """Colours, bumps and how open every spot is to light, each size x size, top row first. plain: bumps as directions
    in the room and not as the picture wants them."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device, sc.cycles.use_denoising = 'CPU', False
    sc.world = sc.world or bpy.data.worlds.new('w')
    sc.world.light_settings.distance = 0.35
    images = {}
    for k in ('colour', 'bumps', 'open'):
        im = images[k] = bpy.data.images.new(k, size, size, float_buffer=True)
        im.colorspace_settings.name = 'Non-Color'
        im.pixels.foreach_set(np.tile(np.array((0.5, 0.5, 1, 1) if k == 'bumps' else (0, 0, 0, 0), np.float32), size * size))
    m = bpy.data.materials.new('target')
    m.use_nodes = True
    node = m.node_tree.nodes.new('ShaderNodeTexImage')
    m.node_tree.nodes.active = node
    for o in low.values():
        o.data.materials.clear()
        o.data.materials.append(m)
        o.data.polygons.foreach_set('material_index', np.zeros(len(o.data.polygons), int))
    bake = sc.render.bake
    # The edge around one island would lie on another that was baked before it: they get theirs at the end, all at once.
    bake.use_clear, bake.margin = False, 0
    sc.view_settings.view_transform = 'Standard'
    for o in high.values():
        for k in o.data.materials:
            k and flat(k, True)
    for p in parts:
        select(low[p.name], high[p.name])
        for k, kind in (('colour', 'EMIT'), ('bumps', 'NORMAL')):
            node.image = images[k]
            sc.cycles.samples = 4 if k == 'colour' else 4
            for q in high[p.name].data.materials:
                q and flat(q, k == 'colour')
            bake.use_selected_to_active, bake.cage_extrusion, bake.max_ray_distance = True, 0.012 if p.want or p.shell else 0.002, 0.03 if p.want or p.shell else 0.006
            bpy.ops.object.bake(type=kind, normal_space='OBJECT' if plain else 'TANGENT')
    for o in high.values():
        o.hide_render = True
    node.image = images['open']
    sc.cycles.samples = 48
    bake.use_selected_to_active = False
    for o in low.values():
        select(o)
        bpy.ops.object.bake(type='AO')
    out = {}
    covered = np.zeros((size, size), np.uint8)
    for o in low.values():
        _, f, _, uv = corners(o)
        q = uv[f]
        # Only spots whose middle lies inside: half covered ones hold half a colour.
        for tri in np.round((q * (size, -size) + (0, size) - 0.5) * 16).astype(np.int32):
            cv2.fillConvexPoly(covered, tri, 1, cv2.LINE_8, 4)
    covered = cv2.erode(covered, np.ones((3, 3), np.uint8)) > 0 if size > 1000 else covered > 0
    for k, im in images.items():      # the colour first: where it is missing no ray found the model
        a = np.empty(size * size * 4, np.float32)
        im.pixels.foreach_get(a)
        a = a.reshape(size, size, 4)[::-1]
        if k == 'colour':
            covered &= a[..., 3] > 0.5
        out[k] = a[tuple(distance_transform_edt(~covered, return_distances=False, return_indices=True))]
    return out['colour'], out['bumps'], out['open']


def srgb(c):
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - 0.055)


def corners(o, turned=None):
    """A light object as the game wants it: one corner per place and spot in the picture. Corners, triangles, normals, uv.
    turned: the normals, if not Blender's."""
    me = o.data
    me.calc_loop_triangles()
    t = me.loop_triangles
    loops, vert = np.empty(len(t) * 3, int), np.empty(len(me.loops), int)
    t.foreach_get('loops', loops)
    me.loops.foreach_get('vertex_index', vert)
    co, uv, n = np.empty(len(me.vertices) * 3), np.empty(len(me.loops) * 2), np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    me.uv_layers[0].data.foreach_get('uv', uv)
    me.vertices.foreach_get('normal', n)
    if turned is not None:
        n = turned
    # Halves that were cut open for a picture still share their light.
    co, n = co.reshape(-1, 3), n.reshape(-1, 3)
    same = np.unique(np.round(co / 2e-5), axis=0, return_inverse=True)[1].ravel()
    total = np.zeros((same.max() + 1, 3))
    np.add.at(total, same, n)
    n = unit(total[same])
    key = np.c_[vert[loops], np.round(uv.reshape(-1, 2)[loops] * 1e5)]
    _, first, f = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return co[vert[loops[first]]], f.reshape(-1, 3), n[vert[loops[first]]], uv.reshape(-1, 2)[loops[first]]


class Piece:
    """What dancers.in_front looks at."""


def light(name, quick=False):
    """Everything about a guest that does not depend on a pose; kept in the cache."""
    g = GUESTS[name]
    if 'file' not in g:
        import graft
        return graft.light(name, quick)
    opened(name)
    washed(g)
    high, found, rows = gathered(name)
    h = skeleton(found)
    trees = {k: (cKDTree(mesh_of(o)[0]), tied(h, mesh_of(o)[0], rows[k])) for k, o in high.items()}
    low = lighter(g['parts'], high, found['neck02'])
    size = 512 if quick else 2048
    colour, bumps, free = baked(g['parts'], high, low, size)
    pieces = []
    for p in g['parts']:
        L = Piece()
        L.name, L.kind, L.mat, L.dye = p.name, KIND[p.kind], p.mat, p.dye
        L.v, L.f, L.n, L.uv = corners(low[p.name])
        tree, W = trees[p.name]
        d, i = tree.query(L.v, k=4)
        k = 1 / (d + 0.0015) ** 2
        L.w = (W[i] * (k / k.sum(1, keepdims=True))[..., None]).sum(1)
        L.lid = found['lids'][i[:, 0]] if p.name == 'head' else np.zeros(len(L.v))
        pieces.append(L)
    kept = dict(h=h, pieces=pieces, colour=srgb(colour[..., :3]), bumps=bumps[..., :3], open=free[..., 0], found=found)
    (CACHE / f'guest-{name}{"-quick" if quick else ""}.pkl').write_bytes(pickle.dumps(kept))
    print(name, {L.name: len(L.f) for L in pieces}, 'total', sum(len(L.f) for L in pieces), flush=True)
    return kept


def posed(h, L, M):
    """Corners and normals of a light piece in a pose."""
    A = np.einsum('nb,bij->nij', L.w, M)
    return np.einsum('nij,nj->ni', A, np.c_[L.v, np.ones(len(L.v))])[:, :3], unit(np.einsum('nij,nj->ni', A[:, :3, :3], L.n))


def joints_of(h, w):
    """Three joints of dancers.py and their shares for every corner."""
    group = []
    for k in h.names:
        while k not in JOINTS:
            k = {'neck01': 'neck02', 'neck03': 'neck02'}.get(k) or h.bones[k][2] or 'root'
        group.append(JOINTS.index(k))
    W = np.zeros((len(w), len(JOINTS)))
    np.add.at(W.T, group, w.T)
    top = np.argsort(-W, axis=1)[:, :3]
    s = np.take_along_axis(W, top, 1)
    b = np.floor(s / s.sum(1, keepdims=True) * 255).astype(int)
    b[:, 0] += 255 - b.sum(1)
    return top, b


def stand(h):
    """How high hips and ankles are when they stand, and how far their arms reach: see STAND in dancers.py."""
    arm = sum(np.linalg.norm(h.head(f'{a}.R') - h.head(f'{b}.R')) for a, b in (('upperarm01', 'lowerarm01'), ('lowerarm01', 'wrist')))
    return h.head('upperleg01.R')[2] - 0.008, h.head('foot.R')[2], 0.90 + (arm - 0.466) * 0.56


def pictures(kept, tones):
    """The colours with their alpha, see personMaterial in the game, folds with openness, and the colour that the jacket is dyed by nature."""
    colour, own = kept['colour'].copy(), None
    size = len(colour)
    alpha = np.ones((size, size))
    free = kept['open'].copy()
    # Which piece every spot belongs to; one between them goes with the nearest.
    whose = np.zeros((size, size), np.uint8)
    for i, L in enumerate(kept['pieces'], 1):
        for tri in np.round(L.uv[L.f] * (size, -size) * 16 + (0, size * 16) - 8).astype(np.int32):
            cv2.fillConvexPoly(whose, tri, i, cv2.LINE_8, 4)
    whose = whose[tuple(distance_transform_edt(whose == 0, return_distances=False, return_indices=True))]
    for i, L in enumerate(kept['pieces'], 1):
        mask = whose == i
        # Soft shade on a face, not black holes.
        k = 0.60 if L.name == 'head' else 0.80
        free[mask] = 1 - (1 - kept['open'][mask]) * k
        colour[mask] *= tones[L.name]
        if L.dye:
            linear = np.where(colour[mask] <= 0.04045, colour[mask] / 12.92, ((colour[mask] + 0.055) / 1.055) ** 2.4)
            own = np.median(linear, 0)
            # Room for folds that are lighter than the rest, but white has to stay white.
            k = max(0.62, own.max() / 0.95)
            tell = np.array((0.2126, 0.7152, 0.0722))
            plain = srgb(np.clip((linear @ tell) / (own @ tell) / 1.65 * k, 0, 1))[:, None]
            if L.dye == 'print':
                # What is printed on the cloth keeps its own colours.
                off = np.linalg.norm(linear / (linear.sum(1, keepdims=True) + 0.03) - own / (own.sum() + 0.03), axis=1)
                takes = 1 - np.clip((off - 0.05) / 0.07, 0, 1)
                alpha[mask] = takes
                plain = colour[mask] + (plain - colour[mask]) * takes[:, None]
            colour[mask] = plain
            own = own / k
    return np.dstack([colour, alpha]), np.dstack([kept['bumps'][..., 0], 1 - kept['bumps'][..., 1], free]), own


# --- on a vehicle -------------------------------------------------------------------------------------------------------

OWNS = 8            # colours a rider brings along, see `own1` ... in palette.py
# Triangles next to the camera, by what it is.
SHARE = {'head': 420, 'eyes': 60, 'band': 120, 'hair': 420, 'neck': 120, 'hands': 1000, 'chest': 300, 'arms': 900, 'gloves': 1100, 'top': 1500, 'straps': 260, 'suit': 1100, 'trousers': 1000, 'legs': 300, 'shoes': 380,
         'boots': 1300, 'glasses': 160}


@lru_cache
def ridden(who):
    """What `hero` needs of somebody: the light pieces, a colour for every corner, and the few colours that stand for all of them."""
    kept = pickle.loads((CACHE / f'guest-{who}.pkl').read_bytes())
    size, tones = len(kept['colour']), {p.name: p.tone for p in GUESTS[who]['parts']}
    soft = cv2.blur(kept['colour'].astype(np.float32), (size // 128,) * 2)
    shade = cv2.blur(kept['open'].astype(np.float32), (size // 128,) * 2)
    every = []
    for L in kept['pieces']:
        x, y = np.clip((L.uv * (size, -size) + (0, size)).astype(int), 0, size - 1).T
        L.colour = soft[y, x] * tones[L.name]
        if L.name not in ('head', 'eyes'):
            L.colour *= 0.75 + 0.25 * shade[y, x][:, None]
        every.append(L.colour)
    points = np.concatenate(every).astype(np.float32)
    cv2.setRNGSeed(3)
    _, _, middles = cv2.kmeans(points, OWNS, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 60, 1e-4), 4, cv2.KMEANS_PP_CENTERS)
    middles = middles[np.argsort(middles.sum(1))]
    for L in kept['pieces']:
        L.slot = np.array([f'own{i + 1}' for i in cKDTree(middles).query(L.colour)[1]], object)
        if L.dye:
            # What is much darker than the rest of a jacket stays as it is.
            bright = L.colour.max(1)
            L.slot[bright > np.median(bright) * 0.5] = 'jacket'
    return kept, [int(''.join(f'{int(q):02x}' for q in np.clip(np.round(m * 255), 0, 255)), 16) for m in middles]


def hero(who, hip, lean, chest, head, hands, feet, **k):
    """Somebody on a vehicle, in what they wear on foot and a helmet: part 5 is the body, 6 the head."""
    import people
    from shape import Piece as Shape, tidy
    kept, _ = ridden(who)
    h = kept['h']
    # Feet are given for ankles 92 mm above what they stand on.
    up = h.head('foot.R')[2] - 0.092
    ground = min(at[2] for at, *_ in feet.values()) - 0.110
    feet = {sd: ((x, y, z + up), *way) for sd, ((x, y, z), *way) in feet.items()}
    # Arms of some people are shorter: they lean forward until they reach, elbows a little bent.
    arm = sum(np.linalg.norm(h.head(f'{a}.R') - h.head(f'{b}.R')) for a, b in (('upperarm01', 'lowerarm01'), ('lowerarm01', 'wrist')))
    for more in np.arange(0, 24, 1.0):
        bent = (lean[0] + 0.3 * more, lean[1] + 0.4 * more, lean[2] + 0.3 * more)
        M = pose(h, hip, bent, chest, head)
        far = max(np.linalg.norm(put(M[h.names.index('spine01')], h.head(f'upperarm01.{sd}')) - hands[sd][0]) for sd in 'LR')
        if far < arm * 0.95 + 0.02:
            break
    M = pose(h, hip, bent, chest, head - 0.6 * more, hands, feet, **k)
    H = M[h.names.index('head')]
    middle = (kept['found']['eye.L'] + kept['found']['eye.R']) / 2 * (0, 1, 1) + (0, -0.075, 0.028)
    face = next(L for L in kept['pieces'] if L.name == 'head')
    crown = face.v[face.v[:, 2] > middle[2] - 0.05] - middle - (0, -0.006, 0.012)
    large = max(1.0, float(np.quantile(np.linalg.norm(crown / (0.123, 0.150, 0.140), axis=1), 0.99)) * 1.03)
    out = []
    for L in kept['pieces']:
        f = L.f
        if L.name == 'hair':
            # What is under the helmet, and what would stick out of it.
            f = f[(L.v[f][:, :, 2] < middle[2] - 0.080 * large).all(1)]
            if len(f) < 20:
                continue
        v, _ = posed(h, L, M)
        # A long robe lies on what the feet stand on.
        v[:, 2] = np.maximum(v[:, 2], ground)
        # Folds and layers of cloth that touch do not get lighter before they are one.
        for near in (1e-4, 0.004, 0.008, 0.014):
            keep, g = people.welded(v, f, near)
            p = Shape(v[keep], g, None, 'black', 6 if L.name in ('head', 'eyes', 'band', 'hair', 'glasses') else 5)
            q = people.thin(p, SHARE[L.name])
            if len(q.f) < 1.25 * SHARE[L.name] * people.DETAIL_OF():
                break
        q.mat = L.slot[keep][cKDTree(p.v).query(q.v)[1]]
        out.append(q)
    return tidy(out + people.helmet(put(H, middle), H[:3, :3] * large))


def build(name, quick=False):
    g = GUESTS[name]
    kept = pickle.loads((CACHE / f'guest-{name}{"-quick" if quick else ""}.pkl').read_bytes())
    h, low = kept['h'], kept['pieces']
    H, foot, reach = stand(h)
    M0 = pose(h, **scaled(dancers.neutral(H, foot), H, reach))
    turned = None
    if hasattr(low[0], 't'):
        import graft
        across = [posed(h, SimpleNamespace(v=L.v, n=L.t, w=L.w), M0)[1] for L in low]
        turned = np.concatenate(across)
    for L in low:
        L.v, L.n = posed(h, L, M0)
    j, w = joints_of(h, np.concatenate([L.w for L in low]))
    at = np.cumsum([0] + [len(L.v) for L in low])
    each = lambda make: np.concatenate([np.asarray(make(L)) for L in low])
    lid = max(1e-6, *(L.lid.max() for L in low))
    m = dict(v=to_game(each(lambda L: L.v)), n=to_game(each(lambda L: L.n)), f=np.concatenate([L.f + k for L, k in zip(low, at)]), uv=each(lambda L: L.uv),
             data=np.c_[each(lambda L: np.full(len(L.v), L.kind)), each(lambda L: np.round(L.lid / lid * 255) if L.kind == KIND['skin'] else np.full(len(L.v), 255)), j, w].astype(np.uint8))
    if turned is not None:
        m['data'] = np.c_[m['data'], graft.turns(m['n'], to_game(turned))]
    game = np.zeros((4, 4))
    game[:3, :3], game[3, 3] = to_game(np.eye(3)).T, 1
    clips, head = {}, []
    for k, make in dancers.CLIPS[g['like']].items():
        c = dancers.clip(h, M0, make, H, foot, reach, game, k == 'dance' and partial(in_front, h, M0, low, j, w))
        head.append([k, len(c)])
        q = np.concatenate([np.round(c[..., :4] * 32767), np.round(c[..., 4:] * 8192)], -1).reshape(len(c), -1)
        clips[k] = np.frombuffer(planes(q, 16), np.uint8)
    ball = next((L.v for L in low if L.name == 'eyes'), None)
    eye = to_game(ball[ball[:, 0] < 0].mean(0)[None])[0] if ball is not None else to_game((put(M0[h.names.index('head')], h.head('head')) + (-0.032, 0.09, 0.07))[None])[0]
    data = pack({'body': m}, tables=clips, joints=len(JOINTS), fps=dancers.FPS, bpm=dancers.BPM, clips=head, eye=[round(float(q), 5) for q in eye], lid=round(float(lid), 5))
    (OUT / f'people/{name}.bin').write_bytes(data)
    colour, relief, own = pictures(kept, {p.name: p.tone for p in g['parts']})
    byte = lambda q: np.clip(q * 255 + 0.5, 0, 255).astype(np.uint8)
    size = g.get('size', len(colour))
    colour, relief = (cv2.resize(q, (min(size, len(q)),) * 2, interpolation=cv2.INTER_AREA) for q in (colour, relief))
    Image.fromarray(byte(colour), 'RGBA').save(OUT / f'people/{name}.webp', quality=84, method=6, alpha_quality=50, exact=True)
    Image.fromarray(byte(relief), 'RGB').save(OUT / f'people/{name}.relief.webp', quality=72, method=6)
    print(name, *(f'{p.name} {p.stat().st_size / 1024:.0f} KB' for p in sorted((OUT / 'people').glob(f'{name}.*'))), len(m['v']), 'corners', len(m['f']), 'triangles', head,
          'jacket', own is not None and '0x' + ''.join(f'{int(q):02x}' for q in np.round(srgb(own) * 255)), flush=True)


def main(args):
    quick = '--quick' in args
    for q in [a for a in args if a in GUESTS] or list(GUESTS):
        if '--again' in args or not (CACHE / f'guest-{q}{"-quick" if quick else ""}.pkl').exists():
            light(q, quick)
        build(q, quick)


if __name__ == '__main__':
    # Under its own name, or what is kept in the cache could not be read by others.
    import guests
    guests.main(sys.argv[1:])
