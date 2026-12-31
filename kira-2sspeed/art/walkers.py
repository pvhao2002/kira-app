"""The people of crowd.py in full 3D, for whoever goes about on foot and meets them: bodies and clothes of folk.py made light, one picture
for all of them, tied to the joints of dancers.py, with the movements of gait.py.
Writes src/art/people/street.bin, street.webp (colours; alpha: what may be dyed) and street.relief.webp (folds and openness).
Usage: python walkers.py [name ...] [--again]     (names: only makes these ready in the cache, so that several can be made at a time)"""
import pickle
import sys

import cv2
import numpy as np
from PIL import Image

import crowd
import folk
import gait
from bake import Light, Surface, charts, cover, picture, place, spread, together
from dancers import JOINTS, neutral, scaled, weights
from figures import thinner
from folk import body, dressed, smoothstep
from pack import pack, to_game
from people import pose
from shape import Piece
from tools import CACHE, OUT

# Who, in the order of their squares in the picture. The game names them by number: append, never reorder.
WHO = ('phone', 'ao dai', 'office man', 'dress', 'uncle', 'vendor', 'rider', 'sun jacket', 'boy', 'girl', 'tourist', 'grandfather', 'denim skirt', 'student', 'student girl', 'office woman')
SIZE, ACROSS = 512, 4
# Triangles next to the camera, and from some way off.
NEAR, FAR = 2500, 1150
# How much more of the triangles and of the picture something gets than its size says.
SHARE = {'head': (0, 4.2), 'eye': (0, 4.0), 'teeth': (0, 1), 'hair': (0, 0.9), 'hat': (0, 0.9), 'skin': (1.7, 0.9), 'shoe': (1.5, 0.8), 'thing': (1, 0.8)}
# Triangles of what is looked at first, whatever its size.
FACE = {'head': 2600, 'eye': 90, 'teeth': 10, 'hair': 460, 'hat': 520}
HARD = ('hat', 'teeth', 'eye')


def named(b, who):
    """What every part is: clothes and skin know it, the rest is told by when it was put on."""
    # In front of the clothes come eyes and teeth, then a mask, hair and a hat; behind them whatever is held.
    neck = b.neck + 0.02
    for p in b.parts:
        if not p.name:
            low, mid = p.v[:, 2].min(), p.v[:, 2].mean()
            p.name = 'shoe' if p.v[:, 2].max() < b.ankle + 0.10 * b.k else 'top' if mid > neck else 'thing' if low > 0 else 'thing'
    tops = [p for p in b.parts if p.name == 'top']
    for i, p in enumerate(tops):
        p.name = 'hair' if who['hair'] and i < len(tops) - (1 if who.get('hat') else 0) else 'hat'
    return b.parts


def ready(name, again=False):
    path = CACHE / f'walker-{name}.pkl'
    if path.exists() and not again:
        return pickle.loads(path.read_bytes())
    who = next(p for p in crowd.PEOPLE if p['name'] == name)
    # From a metre away eyes have to be seen, and nobody shouts all the time.
    who = {**who, 'face': {**{k: v * (not k.endswith('mouth-open')) for k, v in who['face'].items()}, 'expression/units/asian/eye-left-opened-up': 0.75, 'expression/units/asian/eye-right-opened-up': 0.75}}
    h = body(who)
    sole = who.get('sole', 0.020)
    arm = sum(np.linalg.norm(h.head(f'{a}.R') - h.head(f'{b}.R')) for a, b in (('upperarm01', 'lowerarm01'), ('lowerarm01', 'wrist')))
    H, foot = h.head('upperleg01.R')[2] - h.floor + sole - 0.008, h.head('foot.R')[2] - h.floor + sole
    reach = 0.90 + (arm - 0.466) * 0.56 if arm > 0.42 else arm / 0.466 * 0.92
    small = min(1, (H - foot) / 0.80)
    way = scaled(neutral(H, foot), H, reach)
    way['feet'] = {s: ((x * small, y, z), *turn) for s, ((x, y, z), *turn) in way['feet'].items()}
    M0 = pose(h, **way)
    # They all have a phone in the right hand; the game shows it when they look at it.
    b = dressed(who, h, M0)
    parts = [p for p in named(b, who) if len(p.f)]
    held = len(b.parts)
    folk.phone(b, 'R')
    for p in b.parts[held:]:
        p.name = 'phone'
    parts += b.parts[held:]
    lights, surfaces, size = [], [], []
    for i, p in enumerate(parts):
        if p.rest is None and np.einsum('ij,ij->', p.v[p.f[:, 0]] - p.v.mean(0), np.cross(p.v[p.f[:, 1]] - p.v.mean(0), p.v[p.f[:, 2]] - p.v.mean(0))) < 0:
            p.f = p.f[:, ::-1]      # inside out, which a photograph does not mind
        n = Piece(p.v, p.f).n
        if p.name == 'mask':
            p.v = p.v + n * 0.007      # clear of the nose
        if p.rest is not None:
            data, paint = p.rest, (lambda r, p=p: (np.c_[p.tone(r), p.tint(r) if p.tint else np.zeros(len(r))], None))
        else:
            data, paint = np.c_[p.c, p.dye], lambda r: (r, None)
        surfaces.append(Surface(str(i), p.v, p.f, data, paint, n))
        size.append(Piece(p.v, p.f).f.shape[0] and np.linalg.norm(np.cross(p.v[p.f[:, 1]] - p.v[p.f[:, 0]], p.v[p.f[:, 2]] - p.v[p.f[:, 0]]), axis=1).sum() / 2)
    kind = lambda p: SHARE.get(p.name, (1, 1))
    much = np.array([a * kind(p)[0] for a, p in zip(size, parts)])
    many = sum(p.name == 'hair' for p in parts)
    whole = {k: sum(a for a, p in zip(size, parts) if p.name == k) for k in ('hair', 'hat')}
    want = [max(FACE[p.name] * (a / whole[p.name] if p.name in whole else 1), 180 if p.name == 'hair' and many < 9 else 14) if p.name in FACE else max(NEAR * m / much.sum(), 14) for p, m, a in zip(parts, much, size)]
    all_ = together(surfaces)
    flats = []
    long = {'skirt', 'trousers'} <= {p.name for p in parts}
    low = min((p.v[:, 2].min() for p in parts if p.name == 'skirt'), default=0)
    for i, (p, s) in enumerate(zip(parts, surfaces)):
        keep, f = lighter(p.v, p.f, s.n, int(want[i]))
        v, n = p.v[keep], s.n[keep]
        if p.name not in ('head', 'eye', 'hair', 'hat'):
            f = f[visible(v, f, all_)]
        if len(f) < 2:
            continue
        used, f = np.unique(f, return_inverse=True)
        v, n, f, keep = v[used], n[used], f.reshape(-1, 3), keep[used]
        k, f, uv, _ = charts(v, f, n)
        mat = {'skin': 'skin', 'head': 'skin', 'hair': 'hair', 'shirt': 'jacket', 'trousers': 'jeans', 'skirt': 'jeans', 'shoe': 'boot'}.get(p.name, 'gear')
        v = v[k]
        if long and p.name in ('skirt', 'trousers'):
            # Legs in motion must not come through a gown: a little more room between the two.
            v = v + n[k] * (np.full(len(v), 0.006) if p.name == 'skirt' else -0.010 * smoothstep(b.ankle + 0.10, b.ankle + 0.25, v[:, 2]))[:, None]
        L = Light(p.name, v, f, 0, (str(i),), 0.012, uv, n[k], mat=mat, part=6 if p.name in ('head', 'hair', 'mask', *HARD) else 5)
        L.rest, L.tone = (p.rest[keep][k], p.tone) if p.name == 'head' else (None, None)
        if p.name == 'skin' and low:
            # A knee that comes forward must not come through the skirt.
            L.v = L.v - L.n * (0.016 * smoothstep(low - 0.06, low + 0.02, L.v[:, 2]) * (np.abs(L.v[:, 0]) < 0.25) * (L.v[:, 2] < H + 0.05))[:, None]
        lights.append(L)
        flats.append((uv, f, kind(p)[1]))
    uvs, scale = place(flats, np.ones((SIZE // 4, SIZE // 4), bool))
    for L, uv in zip(lights, uvs):
        L.uv = uv
    colour, relief, light, _ = picture(lights, surfaces, size=SIZE, rays=48)
    for L in lights:
        if L.tone:
            painted(L, colour, relief, light)
    j, w = weights(h, M0, lights)
    at = np.cumsum([0] + [len(L.v) for L in lights])
    hips, wide = H, 0.055 * small
    for L, a, e in zip(lights, at, at[1:]):
        if L.name == 'skirt':
            # Between the legs cloth goes with both of them.
            q = np.clip((hips + 0.02 - L.v[:, 2]) / 0.25, 0, 1)
            right = smoothstep(-wide, wide, L.v[:, 0] / (1 + 1.5 * q))
            j[a:e] = [JOINTS.index(k) for k in ('root', 'upperleg01.L', 'upperleg01.R')]
            s = np.floor(np.c_[1 - q, q * (1 - right), q * right] * 255).astype(int)
            s[:, 0] += 255 - s.sum(1)
            w[a:e] = s
        elif L.name == 'phone':
            j[a:e], w[a:e] = (JOINTS.index('wrist.R'), 0, 0), (255, 0, 0)
    each = lambda make: np.concatenate([np.asarray(make(L)) for L in lights])
    m = dict(v=each(lambda L: L.v), n=each(lambda L: L.n), uv=each(lambda L: L.uv), f=np.concatenate([L.f + k for L, k in zip(lights, at)]),
             flag=each(lambda L: np.full(len(L.v), 1 if L.name == 'phone' else 0)), j=j, w=w)
    body_ = m['f'][m['flag'][m['f'][:, 0]] == 0]
    used, less = thinner(m['v'], body_, m['n'], FAR, m['uv'] / SIZE)
    lo = {k: m[k][used] for k in m if k != 'f'} | {'f': less}
    tables, head = gait.clips(h, M0, gait.STREET if who['male'] else gait.LADIES, H, foot, reach)
    kept = dict(near=m, far=lo, colour=colour, relief=relief, light=light, tables=tables, clips=head, tall=float(m['v'][:, 2].max()), dyes=list(crowd.DYES.get(name, ())), male=who['male'])
    path.write_bytes(pickle.dumps(kept))
    print(name, {f'{L.name}': len(L.f) for L in lights}, len(m['f']), len(m['v']), 'far', len(lo['f']), f'{scale / 4:.0f} px/m', flush=True)
    return kept


def lighter(v, f, n, want, apart=None):
    """Which corners stay, and the triangles, of a surface with about so many of them. No cell joins corners that `apart` numbers differently. Strands that no edge can be taken from are put into cells."""
    keep, g = thinner(v, f, n, want)
    size = 0.004
    while len(g) > want * 1.4:
        size *= 1.25
        cell = np.round(v / size)
        if apart is not None:
            cell = np.c_[cell, apart]
        _, first, same = np.unique(cell, axis=0, return_index=True, return_inverse=True)
        t = same.ravel()[f]
        t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 2] != t[:, 0])]
        t = t[np.unique(np.sort(t, 1), axis=0, return_index=True)[1]]
        q, g = thinner(v[first], t, n[first], want)
        keep = first[q]
    return keep, g


def painted(L, colour, relief, light):
    """A face, painted by where every spot is on it: rays for its colours would find the inside of the mouth beside the lips."""
    tri, share = cover(L.uv * 2, L.f, SIZE * 2)
    on = tri >= 0
    big = np.zeros((SIZE * 2, SIZE * 2, 3), np.float32)
    big[on] = L.tone((L.rest[L.f[tri[on]]] * share[on][..., None]).sum(1))
    big = spread(big, on, 8)
    mine = cv2.resize(on.astype(np.float32), (SIZE, SIZE), interpolation=cv2.INTER_AREA) > 0
    mine = cv2.dilate(mine.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    colour[mine, :3] = cv2.resize(big, (SIZE, SIZE), interpolation=cv2.INTER_AREA)[mine]
    relief[mine] = 0
    soft = cv2.medianBlur((np.clip(light, 0, 1) * 255).astype(np.uint8), 15) / 255
    light[mine] = np.maximum(soft, 0.5)[mine]


def visible(v, f, all_, rays=90):
    """Which triangles somebody outside can see past everything else."""
    c, n = v[f].mean(1), np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    d = np.random.default_rng(2).normal(size=(rays, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    free = np.zeros(len(f), bool)
    for q in d:
        # The middle of a light triangle lies below the round surface it stands for.
        for up in (0.004, 0.014):
            i = np.flatnonzero(~free & (n @ q > 0.05))
            if len(i):
                free[i] = all_.scene.run((c[i] + n[i] * up).astype(np.float32), np.tile(q, (len(i), 1)).astype(np.float32), query='OCCLUDED') != 0
    return free


def main(args):
    names = [a for a in args if a in WHO]
    for q in names or WHO:
        ready(q, '--again' in args)
    if names:
        return
    side = SIZE * ACROSS
    colour, relief = np.zeros((side, side, 4), np.float32), np.zeros((side, side, 3), np.float32)
    meshes, tables, people = {}, {}, []
    for i, q in enumerate(WHO):
        kept = ready(q)
        x, y = i % ACROSS * SIZE, i // ACROSS * SIZE
        box = np.s_[y:y + SIZE, x:x + SIZE]
        colour[box] = kept['colour']
        relief[box] = np.dstack([kept['relief'][..., 0] * 0.5 + 0.5, 0.5 - kept['relief'][..., 1] * 0.5, kept['light']])
        for k in ('near', 'far'):
            m = kept[k]
            meshes[f'{i}:{k}'] = dict(v=to_game(m['v']), n=to_game(m['n']), f=m['f'], uv=(m['uv'] + (x, y)) / side * (1, -1) + (0, 1), data=np.c_[m['flag'], m['j'], m['w']].astype(np.uint8))
        tables |= {f'{i}:{k}': t for k, t in kept['tables'].items()}
        people.append(dict(name=q, male=int(kept['male']), tall=round(kept['tall'], 3), dyes=kept['dyes'], clips=kept['clips']))
    (OUT / 'people/street.bin').write_bytes(pack(meshes, tables=tables, joints=len(JOINTS), people=people))
    byte = lambda q: np.clip(q * 255 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(byte(colour), 'RGBA').save(OUT / 'people/street.webp', quality=82, method=6, alpha_quality=40, exact=True)
    Image.fromarray(byte(relief), 'RGB').save(OUT / 'people/street.relief.webp', quality=72, method=6)
    print(*(f'{p.name} {p.stat().st_size / 1024:.0f} KB' for p in sorted((OUT / 'people').glob('street.*'))), flush=True)


if __name__ == '__main__':
    main(sys.argv[1:])
