"""People in everyday clothes: how they stand, what they wear, their heads and what they hold. crowd.py says who there is and takes their
pictures. Everything is made of parts with a colour per corner; cloth falls in Blender once and is kept in the cache."""
import hashlib
from functools import partial

import numpy as np
from scipy.spatial import cKDTree

from face import finer, mix, moves, noise, region, rgb, smoothstep
from hair import grown
from outfit import Body, even, fall, is_arm, largest, rings
from people import Human, pose, put, relax, rot, skin, take, tris, unit
from shape import Piece, blob, box, curve, lathe, smax, smin, solid, tube
from tools import CACHE


# --- shapes with colours ---------------------------------------------------------------------------------------------------------

class Part:
    """Triangles with a colour per corner (sRGB, 0 to 1) and how far each may be dyed (0 or 1). name: what it is, where that matters;
    rest, tone, tint: for pictures finer than the corners, places on the pattern and what colour and dye are there."""

    def __init__(s, v, f, c, dye=0.0, name='', rest=None, tone=None, tint=None):
        s.name, s.rest, s.tone, s.tint = name, rest, tone, tint
        s.v, s.f = np.asarray(v, float), np.asarray(f, int)
        s.c = np.broadcast_to(np.asarray(c, float), s.v.shape).copy()
        s.dye = np.broadcast_to(np.asarray(dye, float), len(s.v)).copy()

    def named(s, name):
        s.name = name
        return s

    def moved(s, R, t=(0, 0, 0)):
        return Part(s.v @ np.asarray(R, float).T + np.asarray(t, float), s.f, s.c, s.dye)


def made(p, colour, dye=0.0, much=0.04):
    """A Piece of shape.py in one colour, not quite even."""
    c = np.array(rgb(colour)) if isinstance(colour, int) else np.asarray(colour, float)
    return Part(p.v, p.f, c * (1 + much * noise(p.v, 0.03, 4))[:, None], dye)


def cloth_tone(r, colour, seed, much=1.0):
    """Woven cloth: a little lighter here, a little darker there."""
    return np.array(rgb(colour)) * (1 + much * (0.016 * noise(r, 0.05, seed) + 0.014 * noise(r * (1, 1, 0.4), 0.009, seed + 1)))[:, None]


# --- how they stand ---------------------------------------------------------------------------------------------------------------

SIDE = {'L': -1, 'R': 1}
# Where a hand goes, in lengths of the arm from the middle between the shoulders: out to its own side, forward, up ('eye': from between the
# eyes); the way the hand points, the way its palm faces, the way the elbow points; how far the fingers are bent.
ARMS = {
    'down': ((0.52, 0.10, -0.955), (0.0, 0.22, -1), (-1, -0.10, 0), (0.5, -1, -0.1), (34, 42, 30)),
    'loose': ((0.55, 0.02, -0.93), (0.05, 0.16, -1), (-1, 0.15, 0), (0.5, -1, -0.1), (28, 36, 26)),
    'hip': ((0.47, 0.10, -0.56), (-0.66, 0.50, -0.55), (-0.55, -0.82, 0.05), (1, -0.55, 0), (30, 45, 30)),
    'clap in': ((0.12, 0.62, -0.24), (-0.16, 0.62, 0.80), (-1, 0.05, 0.05), (0.7, -0.3, -1), (4, 8, 6)),
    'clap out': ((0.36, 0.58, -0.28), (-0.02, 0.62, 0.80), (-1, 0.20, 0.05), (0.8, -0.3, -1), (4, 8, 6)),
    'film': ((0.13, 0.64, -0.24, 'eye'), (-0.12, 0.16, 1), (-0.45, -0.85, 0.05), (0.5, 0.1, -1), (38, 50, 30)),
    'film wide': ((0.23, 0.66, -0.17, 'eye'), (-0.42, 0.25, 0.85), (-0.75, -0.62, 0.1), (0.7, 0.1, -1), (38, 50, 30)),
    'hold arm': ((-0.02, 0.44, -0.40), (-0.92, 0.35, 0.18), (-0.1, -0.35, 1), (0.8, -0.5, -0.8), (40, 40, 30)),
    'wave out': ((0.74, 0.18, 0.44), (0.32, 0.06, 1), (-0.05, 1, 0.05), (1, -0.1, -0.6), (6, 8, 6)),
    'wave in': ((0.56, 0.20, 0.50), (-0.36, 0.06, 1), (0.05, 1, 0.05), (1, -0.1, -0.6), (6, 8, 6)),
    'high out': ((0.62, 0.12, 0.84), (0.30, 0.02, 1), (0, 1, 0), (1, 0, 0.1), (6, 8, 6)),
    'high in': ((0.42, 0.14, 0.88), (-0.30, 0.02, 1), (0, 1, 0), (1, 0, 0.1), (6, 8, 6)),
    'fist up': ((0.54, 0.16, 0.86), (0.04, 0.10, 1), (-0.45, 0.9, 0), (1, 0.1, 0), (78, 92, 60)),
    'fist half': ((0.70, 0.30, 0.30), (0.05, 0.25, 1), (-0.45, 0.9, 0), (1, -0.1, -0.8), (78, 92, 60)),
    'crossed over': ((-0.20, 0.44, -0.40), (-0.95, 0.02, 0.10), (0, -1, 0.1), (0.8, -0.1, -1), (14, 20, 14)),
    'crossed under': ((-0.10, 0.36, -0.50), (-0.95, -0.12, 0.05), (0, -1, 0.1), (0.8, -0.1, -1), (14, 20, 14)),
    'behind': ((0.06, -0.40, -0.72), (-0.95, -0.05, -0.25), (0.1, -1, 0), (1, -0.8, 0), (30, 40, 30)),
    'hold': ((0.44, 0.56, -0.26), (-0.18, 0.52, 0.72), (-0.85, -0.10, 0.2), (0.8, -0.4, -0.9), (60, 75, 45)),
    'hold high': ((0.44, 0.34, 0.66), (-0.12, 0.20, 1), (-0.75, 0.1, 0.1), (1, 0.2, -0.3), (60, 75, 45)),
    'flag left': ((0.60, 0.28, 0.42), (0.18, 0.30, 1), (-0.9, 0.25, 0.1), (1, -0.1, -0.7), (70, 88, 60)),
    'flag right': ((0.52, 0.30, 0.50), (-0.16, 0.26, 1), (-0.9, 0.25, 0.1), (1, -0.1, -0.7), (70, 88, 60)),
    'point': ((0.92, 0.72, 0.02), (0.62, 0.75, 0.10), (-0.6, 0.5, -0.4), (0.7, -0.4, -0.7), (70, 88, 60)),
    'strap': ((0.34, 0.24, -0.20), (-0.35, 0.10, 0.85), (-0.5, -0.8, 0), (0.7, -0.3, -1), (65, 80, 50)),
    'knee': ((0.30, 0.76, -0.62), (-0.30, 0.90, -0.30), (0.05, 0.1, -1), (1, -0.4, 0), (24, 34, 24)),
    'chin': ((0.10, 0.42, 0.02), (-0.25, 0.10, 0.95), (-0.3, -0.9, 0.1), (0.5, 0.3, -1), (50, 60, 40)),
    'mouth': ((0.20, 0.36, 0.16), (-0.35, 0.10, 0.92), (-0.6, -0.35, 0), (0.9, 0.2, -0.8), (16, 20, 14)),
    'strum': ((0.12, 0.46, -0.56), (-0.90, 0.20, -0.30), (0, -1, 0), (1, -0.2, -0.3), (30, 40, 26)),
    'fret': ((0.56, 0.50, -0.20), (0.10, 0.40, 0.90), (-0.6, -0.75, 0.1), (0.8, -0.3, -0.9), (52, 66, 40)),
    'phone low': ((0.10, 0.56, -0.34), (-0.25, 0.55, 0.78), (-0.35, -0.75, 0.5), (0.6, -0.3, -1), (38, 50, 30)),
}


def stance(h, sole, R='down', L='down', lean=(1, 0, -1), look=0, nod=2, tilt=0, sway=0.0, turn=0, apart=0.115, step=0.03, toes=(0.28, 0.36), up=0.0, bend=0.012, sit=None):
    """A pose of the whole body. sway: how far the hips are over the right foot; step: how far that foot is in front; up: how far they are
    off the ground; bend: how much shorter bent knees make them; sit: height of the seat. Gives the matrices, the hands and the eyes."""
    hip, knee, foot = (h.head(f'{k}.R') for k in ('upperleg01', 'lowerleg01', 'foot'))
    ankle = foot[2] - h.floor + sole
    legs = np.linalg.norm(hip - knee) + np.linalg.norm(knee - foot)
    k = legs / 0.78
    if sit is None:
        at = (sway * 0.9, 0, ankle + legs - bend * k + up)
        feet = {sd: ((x * apart * k, (step if x > 0 else -step) * k, ankle + up), (x * t, 1, 0.0 if not up else -0.9), (0, 0.0 if not up else 0.9, 1)) for (sd, x), t in zip(SIDE.items(), toes)}
    else:
        at = (0, -0.10, sit + 0.085)
        feet = {sd: ((x * apart * k, 0.28 * k + (step if x > 0 else -step), ankle), (x * t, 1, 0), (0, 0, 1)) for (sd, x), t in zip(SIDE.items(), toes)}
    way = dict(hip=at, lean=lean, chest=0, head=nod, feet=feet, look=look, tilt=tilt, hips=(turn, -45 * sway), twist=(-0.5 * turn, 62 * sway), knee=(0.10, 1, 0.1) if sit is None else (0.16, 1, 1.4))
    M = pose(h, **way)
    chest, skull = M[h.names.index('spine01')], M[h.names.index('head')]
    arm = np.linalg.norm(h.head('lowerarm01.R') - h.head('upperarm01.R')) + np.linalg.norm(h.head('wrist.R') - h.head('lowerarm01.R'))
    mid = (put(chest, h.head('upperarm01.R')) + put(chest, h.head('upperarm01.L'))) / 2
    eyes = put(skull, eye_mid(h))
    # Arms go where the chest is turned to, but hang straight down.
    f = chest[:3, :3] @ (0, 1, 0)
    Z = rot((0, 0, 1), np.degrees(np.arctan2(-f[0], f[1])))
    hands, elbow, curl = {}, {}, {}
    for sd, kind in (('R', R), ('L', L)):
        x = SIDE[sd]
        (out, ahead, high, *base), along, palm, el, fingers = ARMS[kind]
        flip = np.array((x, 1, 1))
        o = eyes if base else mid
        hands[sd] = (o + Z @ (np.array((out, ahead, high)) * flip) * arm, Z @ (np.array(along, float) * flip), Z @ (np.array(palm, float) * flip))
        elbow[sd] = Z @ (np.array(el, float) * flip) * (x, 1, 1)
        curl[sd] = fingers
    M = pose(h, hands=hands, elbow=elbow, curl=curl['R'], **way)
    if curl['L'] != curl['R']:
        N = pose(h, hands=hands, elbow=elbow, curl=curl['L'], **way)
        for i, name in enumerate(h.names):
            if name.endswith('.L'):
                M[i] = N[i]
    return M


def eye_mid(h):
    return (h.v[np.unique(h.groups['helper-l-eye'])].mean(0) + h.v[np.unique(h.groups['helper-r-eye'])].mean(0)) / 2


def creased(p, size, seed):
    """Folds of cloth: rounded ridges with flat cloth between them, 0 to 1."""
    a = noise(p, size, seed) + 0.25 * noise(p, size * 0.5, seed + 5)
    return smoothstep(-0.1, 0.9, a) ** 1.2


# --- what they wear ---------------------------------------------------------------------------------------------------------------

class Wearer(Body):
    """Measures to lay patterns out on. Everything given in metres below is for a grown man and shrinks with the wearer."""

    def __init__(s, h, M, male):
        super().__init__(h, M, male, 1)
        s.k = (s.neck - h.floor) / 1.43
        s.side = s.shoulder - 0.004
        s.hips = h.head('upperleg01.R')[2]
        s.under, s.parts, s.hidden = s.bare, [], []

    def sleeve(s, r):
        """As for the two drivers, but hands and thumbs are beyond the wrist, not beside it."""
        t = super().sleeve(r)
        return np.where((np.abs(r[:, 0]) > np.abs(s.wrist[0]) + 0.004) | (t < 0) & (np.abs(r[:, 0]) > np.abs(s.elbow[0])), 1.1, t)

    def lift(s, v, gap=0.003, share=1.0):
        """Moves cloth out of what is worn under it."""
        tree = cKDTree(s.under.v)
        for _ in range(3):
            d, i = tree.query(v, k=5)
            n = unit(s.under.n[i].mean(1))
            off = ((v - s.under.v[i].mean(1)) * n).sum(1)
            v = v + n * (np.clip(gap - off, 0, 0.04) * (d[:, 0] < 0.08) * share)[:, None]
        return v

    def level(s, c, low, high=0.05):
        """Lets a hem hang level round the body: the ups and downs of its edge are smoothed away, less and less further up."""
        from scipy.ndimage import gaussian_filter1d
        for ring in rings(c.q):
            if len(ring) < 30 or np.abs(c.r[ring, 2] - low).mean() > 0.03 or is_arm(s, c.r[ring]).mean() > 0.3:
                continue
            z = c.v[ring, 2]
            d, i = cKDTree(c.r[ring]).query(c.r)
            c.v[:, 2] += (gaussian_filter1d(z, len(ring) * 0.12, mode='wrap') - z)[i] * np.exp(-(d / (high * s.k)) ** 2) * ~is_arm(s, c.r)

    def wear(s, c, colour, dye=0.0, over=True, folds=None):
        """Takes a piece of cloth on: refined, with small folds where `folds` says how deep they are, coloured by its place on the pattern;
        what comes next lies on it."""
        q, d = finer(c.q, np.c_[c.v, c.r], 1)
        v, r = d[:, :3], d[:, 3:]
        if folds is not None:
            n = Piece(v, tris(q)).n
            v = v + n * (folds(r) * s.k)[:, None]
        tone = colour if callable(colour) else partial(cloth_tone, colour=colour, seed=len(s.parts) + 3)
        tint = dye if callable(dye) else lambda r: np.full(len(r), float(dye))
        s.parts.append(Part(v, tris(q), tone(r), tint(r), c.name, r, tone, tint))
        if over:
            p = Piece(v, tris(q))
            s.under = Piece(np.r_[s.under.v, p.v + p.n * 0.002], np.r_[s.under.f, p.f + len(s.under.v)], np.r_[s.under.n, p.n])
        return c


def fallen(b, c, pin, **k):
    """Cloth that has settled, from the cache if it did so before."""
    key = hashlib.sha1(b''.join(np.round(np.asarray(a, float), 4).tobytes() for a in (c.v, c.q, pin, b.under.v, *(v for v in k.values() if v is not None)))).hexdigest()[:20]
    path = CACHE / f'crowd-{key}.npy'
    if path.exists():
        return np.load(path)
    v = fall(c.v, c.q, b.under, np.clip(pin, 0, 1), **k)
    CACHE.mkdir(exist_ok=True)
    np.save(path, v)
    return v


def shirt(b, colour, low=0.13, sleeve=0.44, loose=0.014, room=0.012, neck=(0.020, 0.052, 0.085), grow=0.11, stiff=0.35, split=0.0, tucked=False, mass=0.22, dye=0.0, open_=0.0, wide=0.0):
    """T-shirt, polo, blouse, jacket. low: how far below the waist it ends; sleeve: 0.44 above the elbow, 0.97 at the wrist; loose: how far off the
    body the trunk hangs, room: the sleeves; neck: how far below the root of the neck it is cut behind and in front, and half as wide; split: how high the
    sides are open; open_: half the width of an open front; wide: how much the sleeves widen."""
    k = b.k
    hem = max(b.waist - low * k, b.fork + 0.030) if not tucked else b.waist - 0.060 * k
    back, front, half = (q * k for q in neck)

    def inside(r):
        x, y, z, t = np.abs(r[:, 0]), r[:, 1], r[:, 2], b.sleeve(r)
        cut_ = back + (front - back) * smoothstep(b.mid - 0.02, b.mid + 0.05, y) * np.sqrt(np.clip(1 - (x / half) ** 2, 0, 1))
        trunk = np.minimum(z - hem, b.neck - cut_ - z)
        if split:
            trunk = np.minimum(trunk, np.where(z < b.hips + 0.02 * k + split * k, np.abs(y - b.mid) - 0.004, 1.0))
        if open_:
            trunk = np.where(y > b.mid, np.minimum(trunk, x - open_), trunk)
        return np.where(is_arm(b, r), (sleeve - t) * 0.45, trunk)

    def off(r):
        t, z = b.sleeve(r), r[:, 2]
        trunk = 0.004 + loose * smoothstep(b.neck - 0.02, b.neck - 0.16 * k, z) * (smoothstep(b.waist - 0.03 * k, b.waist + 0.05 * k, z) if tucked else 1)
        return np.where(t > 0, room * (0.6 + 0.4 * smoothstep(0, 0.3, t)) + wide * smoothstep(0.35, sleeve, t), trunk) * k ** 0.5
    b.hidden.append(lambda r: inside(r) - 0.020 * k)
    c = b.cut(inside, 'shirt', off)
    r, t = c.r, b.sleeve(c.r)
    trunk = ~is_arm(b, r) & (t < 0)
    c.v = b.span(c.v, 0.92 * trunk * smoothstep(b.neck - 0.07 * k, b.neck - 0.15 * k, r[:, 2]), loose * k, 0.10 if loose > 0.012 else 0.35)
    pin = trunk * smoothstep(b.neck - 0.075 * k, b.neck - 0.035 * k, r[:, 2])
    if sleeve > 0.8:
        pin = pin + 0.8 * smoothstep(sleeve - 0.05, sleeve - 0.02, t)
    if tucked:
        pin = pin + trunk * smoothstep(hem + 0.030, hem + 0.008, r[:, 2])
    vary = np.where(t > 0, 0.8, np.interp(r[:, 2] - b.waist, [0.0, 0.12 * k, 0.30 * k], [1.0, 0.8, 0.3]))
    c.v = b.lift(c.v)
    c.v = fallen(b, c, pin, frames=36, grow=grow, vary=vary, stiff=stiff, tight=14, mass=mass, quality=5)
    c.v = even(c.v, c.q, np.full(len(r), 0.4), 1)
    if not tucked:
        b.level(c, hem)

    def folds(r):
        t, z = b.sleeve(r), r[:, 2]
        side = np.clip(np.abs(r[:, 0]) / b.shoulder, 0, 1)
        # Down the trunk, pulled together towards the armpits; round the sleeves.
        way = np.c_[r[:, 0] + 0.35 * (z - b.waist) * np.sign(r[:, 0]) * side, r[:, 1], (z - b.waist) * 0.22]
        hang = creased(way, 0.050 * k, 11) * smoothstep(b.neck - 0.08 * k, b.waist + 0.05 * k, z) * (0.5 + 0.5 * smoothstep(hem, hem + 0.05 * k, z)) * (0.004 + 0.35 * loose)
        round_ = creased(np.c_[r[:, :2] * 0.35, t * 0.5], 0.036 * k, 13) * (0.002 + 0.35 * room) * smoothstep(0.02, 0.12, t) * smoothstep(sleeve, sleeve - 0.05, t) * (0.5 + 0.9 * np.exp(-((t - 0.50) / 0.10) ** 2))
        return np.where(t > 0, round_, np.where(is_arm(b, r), 0, hang))
    return b.wear(c, colour, dye, folds=folds)


def trousers(b, colour, hem=-0.025, slack=0.015, flare=0.010, grow=0.10, stiff=0.7, rise=0.0, dye=0.0, over=True):
    """hem: how far above the ankle they end; slack: how far off the leg they lie, flare: how much more at the bottom; rise: how far above the
    waist they begin."""
    k = b.k
    low, top = b.ankle + hem * k, b.waist + (rise - 0.012) * k

    def inside(r):
        return np.where(is_arm(b, r), -0.01, np.minimum(top - r[:, 2], r[:, 2] - low))

    def off(r):
        down = np.clip((b.fork + 0.02 - r[:, 2]) / (b.fork - low), 0, 1)
        return (0.003 + slack * smoothstep(b.waist, b.fork - 0.04, r[:, 2]) + flare * down ** 1.3) * k ** 0.5
    b.hidden.append(lambda r: inside(r) - 0.020 * k)
    c = b.cut(inside, 'trousers', off)
    z = c.r[:, 2]
    pin = smoothstep(top - 0.05 * k, top - 0.02 * k, z)
    vary = 0.40 + 0.60 * np.exp(-((z - b.knee) / 0.10) ** 2) + 0.6 * smoothstep(low + 0.14 * k, low, z)
    c.v = b.lift(c.v)
    c.v = fallen(b, c, pin, frames=30, grow=grow, vary=np.clip(vary, 0, 1), stiff=stiff, tight=18, mass=0.35, quality=5)
    c.v = b.lift(c.v, 0.002, smoothstep(b.fork, b.waist - 0.05, z))
    # It rests on the shoe instead of going through it.
    c.v = even(c.v, c.q, np.full(len(z), 0.4), 1)

    def folds(r):
        z, a = r[:, 2], b.leg(r)
        # Across the leg behind the knee and over the shoe, fanning out from the fork.
        across = creased(np.c_[np.cos(a) * 0.030, np.sin(a) * 0.030, z + 0.018 * np.sin(a)], 0.030 * k, 17)
        long = creased(np.c_[a * 0.05, 0 * a, z * 0.18 + 0.10 * np.abs(r[:, 0])], 0.034 * k, 19)
        where = 0.8 * np.exp(-((z - b.knee) / (0.07 * k)) ** 2) + 0.9 * smoothstep(low + 0.13 * k, low + 0.04 * k, z) * smoothstep(low, low + 0.03 * k, z) + 0.7 * np.exp(-((z - b.fork + 0.02) / (0.05 * k)) ** 2)
        return (across * where * (hem < 0.05) + 0.7 * long * smoothstep(b.waist, b.fork, z)) * (0.002 + 0.25 * slack)
    return b.wear(c, colour, dye, over, folds=folds)


def skirt(b, colour, low, flare=0.03, grow=0.05, top=0.0, half=None, stiff=0.4, mass=0.18, dye=0.0, frames=36, folds=0.008):
    """From the waist down to `low` (a height in the rest pose). half: only the front (1) or the back (-1), as the panels of an áo dài."""
    h, k = b.h, b.k
    used, inv = np.unique(h.groups['helper-skirt'], return_inverse=True)
    q, d = finer(inv.reshape(-1, 4), np.c_[h.v[used], h.w[used]], 2)
    r, w = d[:, :3], np.clip(d[:, 3:], 0, None)
    # It follows the hips more than the legs.
    p = np.einsum('vb,bij,vj->vi', w / w.sum(1, keepdims=True), b.M, np.c_[r, np.ones(len(r))])[:, :3]
    n = Piece(p, tris(q)).n
    mid = np.c_[np.zeros(len(r)), np.full(len(r), b.mid)]
    if (n[:, :2] * (r[:, :2] - mid)).sum() < 0:
        q, n = q[:, ::-1], -n
    s_r, s_p, s_n, s_q = b.r, b.p, b.n, b.q
    b.r, b.p, b.n, b.q = r, p, n, q
    high = b.waist + top * k

    def inside(r):
        f = np.minimum(high - r[:, 2], r[:, 2] - low)
        if half:
            f = np.minimum(f, half * (r[:, 1] - b.mid) + 0.004)
        return f
    if not half:
        b.hidden.append(lambda r: np.minimum(high - 0.02 - r[:, 2], np.minimum(r[:, 2] - low - 0.05, 0.05 - is_arm(b, r) * 1.0)))
    c = b.cut(inside, 'skirt', lambda r: 0.004 + flare * np.clip((high - r[:, 2]) / 0.5, 0, 1.4))
    b.r, b.p, b.n, b.q = s_r, s_p, s_n, s_q
    # At the waist it lies on what is worn there.
    tree, near = cKDTree(b.under.v), smoothstep(high - 0.10 * k, high - 0.03 * k, c.r[:, 2])
    for _ in range(3):
        d, i = tree.query(c.v, k=5)
        n = unit(b.under.n[i].mean(1))
        off = ((c.v - b.under.v[i].mean(1)) * n).sum(1)
        c.v = c.v + n * ((0.0025 - off) * np.where(off < 0.0025, 1, near) * (d[:, 0] < 0.08))[:, None]
    c.v = even(c.v, c.q, near, 4)
    pin = smoothstep(high - 0.045 * k, high - 0.015 * k, c.r[:, 2])
    c.v = fallen(b, c, pin, frames=frames, grow=grow, stiff=stiff, tight=12, mass=mass, quality=5)
    c.v = even(c.v, c.q, np.full(len(c.v), 0.4), 1)

    def deep(r):
        a = np.arctan2(r[:, 0], r[:, 1] - b.mid)
        return folds * creased(np.c_[a * 0.10, 0 * a, (r[:, 2] - low) * 0.10], 0.040 * k, 23) * smoothstep(high - 0.04 * k, high - 0.30 * k, r[:, 2])
    return b.wear(c, colour, dye, folds=deep)


def collar(b, colour, high=0.012, low=0.034, open_=0.016, stand=False, dye=0.0):
    """A turned-down collar with points in front, or one that stands (áo dài)."""
    k = b.k
    top, bottom = b.neck + (high + (0.022 if stand else 0)) * k, b.neck - (low if not stand else 0.012) * k

    def inside(r):
        x = np.abs(r[:, 0])
        f = np.minimum(top - r[:, 2], r[:, 2] - bottom - 0.10 * np.clip(x - 0.055 * k, 0, 1) * (not stand))
        ahead = np.where(r[:, 1] > b.mid, x - open_ * k * (0.35 + np.clip(top - r[:, 2], 0, 1) / 0.03), 1.0)
        return np.where(is_arm(b, r), -0.01, np.minimum(f, ahead) if not stand else f)
    c = b.cut(inside, 'collar', lambda r: (0.0045 + (0.0 if stand else 0.017 * smoothstep(top, bottom, r[:, 2]))) * k ** 0.5, True)
    c.v = even(c.v, c.q, np.ones(len(c.v)), 5)
    q, v = c.q, c.v
    r = c.r
    col = colour(r) if callable(colour) else cloth_tone(r, colour, 21)
    n = Piece(v, tris(q)).n
    # Thick enough to be seen from inside too.
    f = tris(q)
    b.parts.append(Part(np.r_[v, v - n * 0.0015], np.r_[f, f[:, ::-1] + len(v)], np.r_[col, col * 0.7], dye))


def belt(b, colour=0x1c1a19, high=0.032, buckle=0xb9b3a4):
    k = b.k
    mid = b.waist - 0.030 * k
    c = b.cut(lambda r: np.where(is_arm(b, r), -0.01, high * k / 2 - np.abs(r[:, 2] - mid)), 'belt', lambda r: np.full(len(r), 0.012), True)
    c.v = even(b.lift(c.v, 0.006), c.q, np.ones(len(c.v)), 8)
    c.v = b.lift(c.v, 0.005)
    col = np.where((np.abs(c.r[:, 0]) < 0.022) & (c.r[:, 1] > b.mid), 1.0, 0.0)
    b.parts.append(Part(c.v, tris(c.q), mix(cloth_tone(c.r, colour, 5), np.array(rgb(buckle)), col)))


def shoes(b, kind='sneaker', colour=0xe6e4de, sole=0xf1efe9, stripe=0x5a6472):
    """In the rest frame of each foot, then moved with it."""
    h = b.h
    for sd in 'LR':
        a, t = h.head(f'foot.{sd}'), h.head(f'toe2-1.{sd}')
        body = h.v[np.unique(h.groups['body'])]
        own = body[(body[:, 0] * SIDE[sd] > 0) & (body[:, 2] < h.floor + 0.05)]
        heel, size = own[:, 1].min(), np.ptp(own[:, 1]) / 0.245
        x0, z0 = (a[0] + t[0]) / 2, h.floor
        w = curve((0.0, 0.032), (0.05, 0.036), (0.12, 0.034), (0.18, 0.045), (0.23, 0.040), (0.262, 0.014)) if kind != 'leather' else curve((0.0, 0.030), (0.05, 0.034), (0.12, 0.032), (0.18, 0.041), (0.23, 0.033), (0.262, 0.010))
        M = b.M[h.names.index(f'foot.{sd}')]
        lo, hi = (x0 - 0.075, heel - 0.03, z0 - 0.04), (x0 + 0.075, heel + 0.30, z0 + 0.13)
        put_on = lambda p, c: b.parts.append(made(p, c).moved(M[:3, :3], M[:3, 3]))
        slab = lambda up, down: lambda x, y, z: smax(np.abs(x - x0) / size - w((y - heel) / size + 0.006) - 0.002, smax(z - z0 - up, z0 - down - z, 0.004), 0.006)
        flat = lambda x, y, z: smax(slab(0.004, 0.022)(x, y, z), np.abs(y - heel - 0.128 * size) - 0.136 * size, 0.01)
        if kind == 'sandal':
            put_on(solid(flat, lo, hi, 0.0065, 'x', 0, 500), sole)
            # Two straps over the toes and one behind the heel.
            s = lambda q0, wide, high: lambda x, y, z: np.maximum(np.abs(np.sqrt(((x - x0) / (0.050 * size)) ** 2 + ((z - z0 + 0.004) / high) ** 2) - 1) * 0.04 - 0.0032, np.maximum(np.abs(y - heel - q0 * size) - wide, z0 - 0.012 - z))
            for q0, wide, high in ((0.165, 0.014, 0.044), (0.105, 0.009, 0.074)):
                put_on(solid(s(q0, wide, high), lo, hi, 0.0055, 'x', 0, 260), colour)
            continue
        top = curve((0.0, 0.074), (0.05, 0.080), (0.09, 0.076), (0.14, 0.058), (0.20, 0.044), (0.262, 0.030)) if kind == 'sneaker' else curve((0.0, 0.078), (0.05, 0.080), (0.09, 0.070), (0.14, 0.050), (0.20, 0.038), (0.262, 0.024))
        f = lambda x, y, z: smax(smax(np.abs(x - x0) / size - w((y - heel) / size), z - z0 - top((y - heel) / size) * size, 0.024), smax(z0 - 0.006 - z, np.abs(y - heel - 0.128 * size) - 0.134 * size, 0.012), 0.012)
        b.hidden.append(lambda r, z=h.head(f'foot.{sd}')[2]: z - 0.004 - r[:, 2])
        p = solid(f, lo, hi, 0.0050, 'x', 0, 2600)
        s_, u, up = (p.v[:, 1] - heel) / size, (p.v[:, 0] - x0) / size, (p.v[:, 2] - z0) / size
        c = np.tile(rgb(colour), (len(p.v), 1)) * (1 + 0.04 * noise(p.v, 0.012, 2))[:, None]
        if kind == 'sneaker':
            # Toe cap, laces, a stripe at the side.
            c = c * (1 - 0.22 * np.exp(-((s_ - 0.205 - 2.2 * u ** 2 * 0) / 0.0035) ** 2))[:, None]
            tongue = (np.abs(u) < 0.017) & (s_ > 0.10) & (s_ < 0.185)
            c = np.where(tongue[:, None], c * np.where(np.mod(s_, 0.016) < 0.006, 1.0, 0.62)[:, None], c)
            band_ = (np.abs(s_ - 0.105 + 0.9 * (up - 0.03)) < 0.010) & (np.abs(u) > 0.022) & (up < 0.056)
            c = np.where(band_[:, None], np.array(rgb(stripe)), c)
        b.parts.append(Part(p.v, p.f, c).moved(M[:3, :3], M[:3, 3]))
        put_on(solid(flat, lo, hi, 0.0060, 'x', 0, 500), sole)


# --- patterns -------------------------------------------------------------------------------------------------------------------------

def only(pattern, colour):
    """Where a pattern shows this colour: what of it may be dyed."""
    return lambda r: smoothstep(0.30, 0.12, np.abs(pattern(r) - np.array(rgb(colour))).sum(1))


def seamed(b, colour, seed=1, placket=False, pocket=False, deep=0.16):
    """One colour with what is sewn on it: a strip down the front, a pocket on the chest."""
    def f(r):
        c = cloth_tone(r, colour, seed)
        x, z = r[:, 0], r[:, 2] - b.neck
        front = (r[:, 1] > b.mid) & ~is_arm(b, r)
        dark = np.zeros(len(r))
        if placket:
            dark = np.maximum(dark, np.exp(-((np.abs(x) - 0.017) / 0.0035) ** 2) * (z > -deep if deep else 1))
            dark = np.maximum(dark, (np.hypot(x, (np.mod(z + 0.03, 0.085) - 0.0425)) < 0.0065) * (z > -deep if deep else 1) * 1.5)
        if pocket:
            u, w = np.abs(x + 0.085 * b.k) / (0.052 * b.k), np.abs(z + 0.175 * b.k) / (0.058 * b.k)
            dark = np.maximum(dark, np.exp(-((np.maximum(u, w) - 1) / 0.08) ** 2))
        return c * (1 - 0.28 * np.clip(dark, 0, 1.5) * front)[:, None]
    return f


def printed(b, ground, colours, size=0.045, share=0.55, seed=2):
    """Flowers: five petals each, strewn over the cloth."""
    def f(r):
        # The same flowers every time it is asked about the same cloth.
        c = cloth_tone(r, ground, seed)
        p = r[np.random.default_rng(seed).permutation(len(r))[:4000]]
        keep = [p[0]]
        for q in p[1:]:
            if min(np.linalg.norm(q - o) for o in keep[-400:]) > size * (1.5 - share * 0.8):
                keep.append(q)
        keep = np.array(keep)
        d, i = cKDTree(keep).query(r)
        e = r - keep[i]
        a = np.arctan2(e[:, 2], e[:, 0] + e[:, 1]) + i
        petal = size * 0.5 * (0.72 + 0.28 * np.cos(5 * a))
        on = smoothstep(petal * 1.10, petal * 0.85, d)
        c = mix(c, np.array([rgb(q) for q in colours])[i % len(colours)], on)
        return mix(c, np.array(rgb(0xe9c23c)), smoothstep(size * 0.16, size * 0.10, d))
    return f


def starred(b, ground=0xcf2027, star=0xf5cf2c, size=0.085, drop=0.20):
    """The flag on a T-shirt: a yellow star on the chest."""
    def f(r):
        c = cloth_tone(r, ground, 3)
        front = smoothstep(b.mid + 0.02, b.mid + 0.05, r[:, 1]) * ~is_arm(b, r)
        return mix(c, np.array(rgb(star)), star_at(r[:, 0], r[:, 2] - b.neck + drop * b.k, size * b.k) * front)
    return f


def star_at(x, z, size):
    """1 inside a five-pointed star."""
    a, d = np.arctan2(x, z), np.hypot(x, z)
    a = np.abs(np.mod(a + np.pi / 5, 2 * np.pi / 5) - np.pi / 5)
    # Edge from a point of the star to the notch beside it.
    tip, notch = np.array((0, 1.0)), 0.382 * np.array((np.sin(np.pi / 5), np.cos(np.pi / 5)))
    p = np.c_[d * np.sin(a), d * np.cos(a)] / size
    e = notch - tip
    out = (p - tip) @ np.array((e[1], -e[0])) / np.hypot(*e)
    return smoothstep(-0.05, 0.05, out * np.sign((np.zeros(2) - tip) @ np.array((e[1], -e[0]))))


def banded(b, ground, stripe, rows, wide=0.02):
    """Stripes round the body at heights below the neck, in metres."""
    def f(r):
        c = cloth_tone(r, ground, 6)
        z = (b.neck - r[:, 2]) / b.k
        on = np.max([smoothstep(wide / 2 + 0.003, wide / 2 - 0.003, np.abs(z - q)) for q in rows], 0) * ~is_arm(b, r)
        return mix(c, np.array(rgb(stripe)), on)
    return f


def denim(b, colour, seed=8):
    """Worn lighter on the thighs and the knees, darker along the seams."""
    def f(r):
        c = cloth_tone(r, colour, seed, 1.5)
        a = b.leg(r)
        thigh = np.exp(-((r[:, 2] - b.fork + 0.12) / 0.14) ** 2) + 0.8 * np.exp(-((r[:, 2] - b.knee) / 0.07) ** 2)
        c = mix(c, c * 0.6 + 0.30, 0.42 * thigh * np.clip(np.cos(a), 0, 1) ** 2)
        seam = np.exp(-(np.abs(np.abs(a) - np.pi / 2) / 0.05) ** 2) * (r[:, 2] < b.fork + 0.12)
        return c * (1 - 0.22 * seam)[:, None]
    return f


# --- heads ------------------------------------------------------------------------------------------------------------------------------

def head_size(h):
    """How large a head is, 1 for a man's."""
    return (h.v[h.groups['joint-head-2']][..., 2].mean() - eye_mid(h)[2]) / 0.114


def paint_skin(h, who, r, lips):
    """Colours of skin at places r of the rest pose; lips: how much of a lip each is."""
    e, k = eye_mid(h), head_size(h)
    tone, male, age = np.array(rgb(who['skin'])), who['male'], who['body'].get('age', 0)
    c = tone * (1 + 0.030 * noise(r, 0.03, 1) + 0.015 * noise(r, 0.008, 2))[:, None]
    x, y, z = np.abs(r[:, 0] - e[0]) / k, (r[:, 1] - e[1]) / k, (r[:, 2] - e[2]) / k
    front = smoothstep(-0.03, 0.0, y)
    blush = np.exp(-(((x - 0.045) / 0.020) ** 2 + ((z + 0.035) / 0.018) ** 2)) + 0.7 * np.exp(-((x / 0.014) ** 2 + ((z + 0.038) / 0.012) ** 2)) * (y > 0)
    c = mix(c, c * (1.02, 0.80, 0.76), 0.38 * blush * front)
    if male and age > -0.3:
        beard = smoothstep(-0.050, -0.066, z) * smoothstep(-0.135, -0.115, z) * smoothstep(-0.02, 0.01, y) * smoothstep(0.075, 0.055, x)
        c = mix(c, c * (0.80, 0.80, 0.83), 0.45 * beard)
    c = mix(c, np.array(rgb(who.get('lips', 0xb0675a if male else 0xc05a58))), np.clip(lips * 1.9 - 0.45, 0, 1) * (0.55 if male else 0.85))
    line = 0.0225 + 0.0040 * np.sin(np.clip((x - 0.010) / 0.046, 0, 1) * np.pi * 0.80)
    on = np.exp(-(((z - line) / (0.0036 if male else 0.0022)) ** 2) ** 1.5) * smoothstep(0.009, 0.014, x) * smoothstep(0.056, 0.044, x) * (y > -0.03)
    c = mix(c, np.array(rgb(who.get('brow', 0x17110f if age < 0.6 else 0x8d8a86))), on * (0.90 if male else 0.80))
    for s in 'lr':
        ball = h.v[np.unique(h.groups[f'helper-{s}-eye'])]
        o, big = ball.mean(0), np.ptp(ball[:, 2]) / 2
        d = (r - o) / big
        near = np.linalg.norm(d, axis=1)
        c = mix(c, c * (0.78, 0.68, 0.66), np.exp(-((near - 1.35) / 0.28) ** 2) * (d[:, 1] > 0.1) * 0.35)
        lash = np.exp(-((near - 1.04) / 0.13) ** 2) * smoothstep(0.02, 0.30, d[:, 2]) * (d[:, 1] > 0.2)
        c = mix(c, np.array(rgb(0x1a1210)), lash * (0.80 if male else 0.95))
    return np.clip(c, 0, 1)


def bare_skin(b, who):
    """All skin that no cloth hides: the head refined, the rest as it is."""
    h, M = b.h, b.M
    q = h.groups['body']
    lips = region(len(h.v), 'mouth/mouth-upperlip-volume-incr', 'mouth/mouth-lowerlip-volume-incr')
    covered = np.max([g(h.v) for g in b.hidden], 0) > 0
    q = q[~covered[q].all(1)]
    top = h.v[q][..., 2].mean(1) > b.neck + 0.035
    out = []
    for part, steps, name in ((q[top], 2, 'head'), (q[~top], 1, 'skin')):
        used, inv = np.unique(part, return_inverse=True)
        f, d = finer(inv.reshape(-1, 4), np.c_[skin(h, M, used), h.v[used], lips[used]], steps)
        tone = lambda r: paint_skin(h, who, r[:, :3], r[:, 3])
        out.append(Part(d[:, :3], tris(f), tone(d[:, 3:]), 0.0, name, d[:, 3:], tone))
    return out


def eyeball(h, s, M):
    q = h.groups[f'helper-{s}-eye']
    used, inv = np.unique(q, return_inverse=True)
    r = h.v[used]
    c = r.mean(0)
    d = unit(r - c)

    def tone(d):
        ahead = unit(d)[:, 1]
        col = mix(np.tile(rgb(0xe9e4de), (len(d), 1)), np.array(rgb(0x1d110c)), smoothstep(0.62, 0.72, ahead))
        return mix(col, np.array(rgb(0x4a2c1a)), smoothstep(0.76, 0.84, ahead) * smoothstep(0.965, 0.93, ahead) * 0.8)
    H = M[h.names.index('head')]
    return Part((c + (r - c) * 0.985) @ H[:3, :3].T + H[:3, 3], tris(inv.reshape(-1, 4)), tone(d), 0.0, 'eye', d, tone)


# How thick hair lies in millimetres at the sides, on top and over the forehead.
CUTS = {'short': (7, 20, 20), 'crop': (4, 9, 8), 'thin': (4, 6, 2), 'close': (7, 11, 8), 'full': (15, 20, 12)}


def hair(b, who):
    """Hair of the head as one mass with the grooves of its strands, and what hangs from it."""
    kind, colour = who['hair'], np.array(rgb(who.get('dyed', 0x15100e)))
    h, M = b.h, b.M
    e, k = eye_mid(h), head_size(h)
    H = M[h.names.index('head')]
    quads = h.groups['body']
    mid = h.v[quads].mean(1)
    quads = quads[(mid[:, 2] > e[2] - 0.16 * k) & (np.abs(mid[:, 0]) < 0.11 * k)]
    used, inv = np.unique(quads, return_inverse=True)
    q, r = finer(inv.reshape(-1, 4), h.v[used], 2)
    mm = (r - e) * 1000 / k
    cut_, line = who.get('cut', 'short'), 'nam' if who['male'] else 'nu'
    deep = grown(mm, line)
    if who.get('bald'):
        deep = np.minimum(deep, np.hypot(mm[:, 0] / 1.0, np.minimum(mm[:, 1] + 95, 60)) * 0 + 200 * smoothstep(70, 62, mm[:, 2]) - 100 + 100 * smoothstep(-60, -100, mm[:, 1]))
    keep = largest(q[(deep[q] > 0).any(1)], len(r))
    used, inv = np.unique(keep, return_inverse=True)
    q, r, mm, deep = inv.reshape(-1, 4), r[used], mm[used], deep[used]
    n = Piece(r, tris(q)).n
    if (n * (r - r.mean(0))).sum() < 0:
        q, n = q[:, ::-1], -n
    side, top, brow = CUTS[cut_]
    if who.get('hat') and who['hat'] != 'band':
        side, top, brow = min(side, 9), 2, 2
    up = smoothstep(30, 88, mm[:, 2])
    thick = side + (top - side) * up + (brow - top) * smoothstep(-20, 25, mm[:, 1]) * up
    a = np.arctan2(mm[:, 0], -mm[:, 1])
    # Strands run from the crown outwards: noise that is long that way and narrow across.
    way = np.c_[a * 60, mm[:, 2] * 0.16, np.hypot(mm[:, 0], mm[:, 1] + 90) * 0.10]
    groove = noise(way, 5.0, 3) + 0.6 * noise(way, 2.4, 5)
    out = (thick * smoothstep(-1, 12, deep) + (0.7 + 0.16 * thick) * groove * smoothstep(2, 14, deep)) / 1000 * k
    v = r + unit(n + (0, 0, 0.25)) * out[:, None]
    sheen = 0.5 + 0.5 * groove
    shine = np.exp(-(((mm[:, 2] - 84) / 16) ** 2)) * (0.5 + 0.5 * sheen)
    col = colour * (0.80 + 0.35 * sheen)[:, None] + 0.075 * shine[:, None]
    v = relax(v, tris(q), 1, 0.3)
    parts = [Part(v @ H[:3, :3].T + H[:3, 3], tris(q), col)]
    back = b.under
    to_mm = lambda *p: np.array(p, float) / 1000 * k + e

    def mass(f, lo, hi, step, seed, drop=0):
        """Hair that hangs, as a solid in millimetres from between the eyes. drop: it rests on the back (-1) or in front of the shoulders (1)."""
        g = lambda x, y, z: f((x - e[0]) * 1000 / k, (y - e[1]) * 1000 / k, (z - e[2]) * 1000 / k) / 1000 * k
        p = solid(g, to_mm(*lo), to_mm(*hi), step * k, 'x', 0)
        u = (p.v - e) * 1000 / k
        g2 = noise(np.c_[np.arctan2(u[:, 0], -u[:, 1]) * 70, u[:, 2] * 0.05, 0 * u[:, 0]], 5.0, seed) + 0.6 * noise(np.c_[u[:, 0], u[:, 1], u[:, 2] * 0.05], 4.0, seed + 1)
        v = p.v + p.n * (g2 * 0.0016 * k)[:, None]
        v = v @ H[:3, :3].T + H[:3, 3]
        if drop:
            # Below the head it hangs straight down and rests on the back.
            t = smoothstep(-60, -150, u[:, 2])[:, None]
            straight = p.v - e + H[:3, :3] @ e + H[:3, 3]
            v = v * (1 - t) + (straight * 0.5 + v * 0.5) * t
            tree, out = cKDTree(back.v), H[:3, :3] @ (0, drop, 0)
            for _ in range(5):
                d, i = tree.query(v)
                deep = ((v - back.v[i]) * back.n[i]).sum(1)
                v = v + out * (np.clip(0.008 - deep, 0, 0.03) * (d < 0.09) * t[:, 0])[:, None]
        shine = np.exp(-(((u[:, 2] - 40) / 22) ** 2))
        parts.append(Part(v, p.f, colour * (0.80 + 0.32 * (0.5 + 0.5 * g2))[:, None] + 0.05 * shine[:, None]))
    if kind == 'bob':
        def f(x, y, z):
            t = np.clip((40 - z) / 140, 0, 1)
            w, d = 84 + 5 * np.sin(t * 3.1), 100 + 4 * np.sin(t * 3)
            shell = (np.sqrt((x / w) ** 2 + ((y + 84) / d) ** 2) - 1) * 88
            inner = 20 - np.abs(shell + 14)                                     # a curtain 12 to 20 mm thick
            face = np.where(y > -84, 56 - np.abs(x) - 0.10 * np.clip(-z - 20, 0, 100), -99)      # open in front
            low = -112 - z + 0.10 * np.abs(y + 84)
            return smax(smax(-inner * 0.6 + 6, face, 8), smax(low, z - 62, 6), 6)
        mass(f, (-110, -205, -135), (110, 25, 80), 0.0045, 9)
    elif kind in ('long', 'half'):
        far = 300 if kind == 'long' else 210

        def f(x, y, z):
            t = np.clip((20 - z) / far, 0, 1)
            w, d = 84 - 14 * t - 26 * np.clip(t - 0.75, 0, 1), 44 - 20 * t
            yc = -128 - 16 * np.sin(np.clip(t * 3, 0, np.pi)) * 0.4 + 12 * t
            return smax((np.sqrt((x / w) ** 2 + ((y - yc) / d) ** 2) - 1) * d, smax(z - 40, -far - z + 0.35 * np.abs(x), 10), 14)
        mass(f, (-120, -215, -far - 30), (120, -40, 70), 0.006, 9, -1)

        def g(x, y, z):
            # On either side of the face it comes forward and lies on the shoulder.
            t = np.clip((52 - z) / 190, 0, 1)
            xc, yc = 77 + 5 * np.sin(t * 3), -62 + 26 * t
            return smax((np.sqrt(((np.abs(x) - xc) / (17 - 5 * t)) ** 2 + ((y - yc) / (42 - 16 * t)) ** 2) - 1) * 14, smax(z - 56, -138 - z + 0.5 * (y - yc), 10), 10)
        if not who.get('hat'):
            mass(g, (-120, -120, -175), (120, 40, 70), 0.0045, 12, 1)
    elif kind in ('tail', 'plait', 'high tail'):
        knot = to_mm(0, -172, 14 if kind != 'high tail' else 66)
        far = {'tail': 210, 'plait': 270, 'high tail': 230}[kind]
        t = np.linspace(0, 1, 15)
        pts = knot + np.c_[0 * t, -0.030 * np.sin(t * np.pi) * k, -t ** 1.2 * far / 1000 * k + 0.012 * np.sin(t * np.pi) * k]
        pts = pts @ H[:3, :3].T + H[:3, 3]
        pts[:, 2] = pts[0, 2] - (pts[0, 2] - pts[:, 2])
        rad = np.interp(t, [0, 0.08, 0.3, 0.75, 1], [0.013, 0.013, 0.027, 0.021, 0.005]) * k
        if kind == 'plait':
            rad = np.interp(t, [0, 0.1, 0.9, 1], [0.017, 0.018, 0.012, 0.004]) * k * (1 + 0.16 * np.sin(t * 46))
        tree = cKDTree(back.v)
        for _ in range(4):
            d, i = tree.query(pts)
            deep = ((pts - back.v[i]) * back.n[i]).sum(1)
            pts = pts + unit(back.n[i] * (0.3, 1, 0)) * (np.clip(rad * 0.8 + 0.004 - deep, 0, 0.06) * (d < 0.09) * (t > 0.1))[:, None]
        p = tube(pts, rad, 'x', 0, 14)
        g2 = noise(np.c_[p.v[:, :2], p.v[:, 2] * 0.15], 0.006, 6)
        parts.append(Part(p.v + p.n * (g2 * 0.0025)[:, None], p.f, colour * (0.95 + 0.30 * g2)[:, None] + 0.02))
    elif kind == 'bun':
        c = to_mm(0, -168, 6)
        p = solid(lambda x, y, z: blob(x, y, z, c, np.array((0.036, 0.030, 0.034)) * k), c - 0.06, c + 0.06, 0.004, 'x', 0)
        g2 = noise(p.v * (1, 0.3, 1), 0.007, 6)
        parts.append(made(p, 0, 0).moved(H[:3, :3], H[:3, 3]))
        parts[-1].c = colour * (0.95 + 0.30 * g2)[:, None] + 0.02
    return parts


# --- on the head -----------------------------------------------------------------------------------------------------------------------

def hat(b, who):
    """Hats in the frame of the head; what of the hair is under them is pressed flat by `hair`'s cut."""
    kind, tint = who['hat'], who.get('hat_colour', 0xb03a34)
    h, k = b.h, head_size(b.h)
    e = eye_mid(h)
    H = b.M[h.names.index('head')]
    crown = e + np.array((0, -0.090, 0.112)) * k
    out = []

    def on(p, colour, dye=0.0, tip=0.0):
        """tip: degrees it is pulled down over the forehead."""
        R = rot((1, 0, 0), -tip)
        v = (p.v - crown) @ R.T + crown
        c = colour(p.v) if callable(colour) else np.array(rgb(colour)) * (1 + 0.04 * noise(p.v, 0.02, 3))[:, None]
        out.append(Part(v @ H[:3, :3].T + H[:3, 3], p.f, c, dye))
    x0, y0, z0 = crown
    if kind == 'non':
        rim, tall = 0.208 * k ** 0.5, 0.150 * k ** 0.5
        z = z0 + 0.066 * k
        shade = lambda v: np.array(rgb(0xe6d6a6)) * (1 - 0.10 * (np.abs(np.mod((z - v[:, 2]) / tall * 13, 1) - 0.5) > 0.36) + 0.05 * noise(v * (6, 6, 1), 0.02, 2) + 0.05 * np.sin(np.arctan2(v[:, 0] - x0, v[:, 1] - y0) * 60))[:, None]
        p = lathe([(z, 0.003), (z - tall, rim), (z - tall - 0.004, rim), (z - 0.010, 0.004)], 'x', 0, 48, 'z', (x0, y0, 0))
        q, d = p.f, p.v
        for _ in range(3):
            # Finer, for the rings of palm leaf.
            m = np.concatenate([(d[q[:, i]] + d[q[:, (i + 1) % 3]]) / 2 for i in range(3)])
            a = len(d) + np.arange(len(q))
            q = np.r_[np.c_[q[:, 0], a, a + 2 * len(q)], np.c_[q[:, 1], a + len(q), a], np.c_[q[:, 2], a + 2 * len(q), a + len(q)], np.c_[a, a + len(q), a + 2 * len(q)]]
            d = np.r_[d, m]
        on(Piece(d, q), shade, tip=who.get('tip', -7))
        # The ribbon under the chin.
        t = np.linspace(-1, 1, 21)[:, None]
        jaw = e + np.c_[0.082 * t, -0.045 - 0.0 * t, -0.128 + 0.205 * np.abs(t) ** 2.6] * k
        on(tube(jaw, 0.0032, 'x', 0, 6), who.get('ribbon', 0xc65a7a))
    elif kind in ('cap', 'boonie'):
        def dome(x, y, z):
            X, Y, Z = (x - x0) / (0.090 * k), (y - y0 - 0.004 * k) / (0.110 * k), np.maximum(z - z0 + 0.066 * k, 0) / ((0.104 + 0.10 * np.minimum(y - y0, 0.02) * (kind == 'cap')) * k)
            return np.maximum((((np.hypot(X, Y)) ** 2.7 + Z ** 2.7) ** (1 / 2.7) - 1) * 0.09 * k, z0 - 0.068 * k - z)
        lo, hi = crown - np.array((0.16, 0.16, 0.10)) * k, crown + np.array((0.16, 0.26, 0.08)) * k
        on(solid(dome, lo, hi, 0.006, 'x', 0, 900), tint, who.get('hat_dye', 0.0))
        if kind == 'cap':
            brim = lambda x, y, z: smax(np.maximum(np.abs(z - z0 + 0.060 * k + 2.6 * (x - x0) ** 2 / k + 0.16 * (y - y0 - 0.10 * k)) - 0.0035, (np.hypot((x - x0) / 0.080, (y - y0 - 0.092 * k) / 0.104) - k) * 0.08), y0 + 0.06 * k - y, 0.004)
            on(solid(brim, lo, hi, 0.0055, 'x', 0, 500), who.get('brim', tint), who.get('hat_dye', 0.0))
        else:
            r = 0.175 * k
            on(lathe([(z0 - 0.040 * k, 0.085 * k), (z0 - 0.058 * k, 0.110 * k), (z0 - 0.082 * k, r), (z0 - 0.088 * k, r), (z0 - 0.066 * k, 0.090 * k)], 'x', 0, 40, 'z', (x0, y0, 0)).moved(np.eye(3)), who.get('brim', tint), who.get('hat_dye', 0.0))
    elif kind == 'helmet':
        dome = lambda x, y, z: np.maximum(blob(x, y, z, (x0, y0 - 0.002 * k, z0 - 0.066 * k), np.array((0.113, 0.136, 0.108)) * k), z0 - 0.074 * k - 0.12 * (y - y0) - z)
        lo, hi = crown - np.array((0.18, 0.18, 0.13)) * k, crown + np.array((0.18, 0.24, 0.09)) * k
        stripe = lambda v: mix(np.tile(rgb(tint), (len(v), 1)), np.array(rgb(who.get('stripe', 0xf4f2ec))), smoothstep(0.017, 0.013, np.abs(np.abs(v[:, 0] - x0) - 0.022)))
        on(solid(dome, lo, hi, 0.0055, 'x', 0, 2600), stripe, 0)
        brim = lambda x, y, z: smax(np.maximum(np.abs(z - z0 + 0.070 * k + 1.2 * (x - x0) ** 2 / k + 0.25 * (y - y0 - 0.12 * k)) - 0.004, (np.hypot((x - x0) / 0.095, (y - y0 - 0.115 * k) / 0.060) - k) * 0.07), y0 + 0.09 * k - y, 0.004)
        on(solid(brim, lo, hi, 0.0055, 'x', 0, 400), 0x1a1b1e)
        t = np.linspace(-1, 1, 21)[:, None]
        jaw = e + np.c_[0.086 * t, -0.050 - 0.02 * np.abs(t), -0.126 + 0.200 * np.abs(t) ** 2.6] * k
        on(tube(jaw, 0.0050, 'x', 0, 6), 0x202226)
    elif kind == 'mortar':
        # The cap of a graduate: a skull cap, a square board, a tassel over the right side.
        dome = lambda x, y, z: np.maximum(blob(x, y, z, (x0, y0 - 0.002 * k, z0 - 0.066 * k), np.array((0.092, 0.112, 0.082)) * k), z0 - 0.066 * k - z)
        lo, hi = crown - np.array((0.18, 0.18, 0.13)) * k, crown + np.array((0.18, 0.24, 0.09)) * k
        on(solid(dome, lo, hi, 0.006, 'x', 0, 900), tint)
        top = z0 + 0.020 * k
        R = rot((0, 0, 1), 45)
        flat = solid(lambda x, y, z: box(x, y, z, (0, 0, 0), (0.118 * k, 0.118 * k, 0.004), 0.002), (-0.13 * k, -0.13 * k, -0.01), (0.13 * k, 0.13 * k, 0.01), 0.004, 'x', 0, 1500)
        on(Piece(flat.v @ R.T + (x0, y0, top), flat.f), tint)
        cord = np.array([(x0, y0, top + 0.006), (x0 - 0.09 * k, y0 + 0.05 * k, top + 0.008), (x0 - 0.118 * k, y0 + 0.065 * k, top - 0.01), (x0 - 0.120 * k, y0 + 0.066 * k, top - 0.10 * k)])
        on(tube(cord, 0.0040, 'x', 0, 6), 0xe2b53a)
        on(tube(np.array([cord[-1], cord[-1] - (0, 0, 0.055 * k)]), 0.0095, 'x', 0, 8), 0xe2b53a)
    elif kind == 'band':
        ring = np.linspace(0, 2 * np.pi, 49)[:-1]
        for dz in (-0.010, 0.0, 0.010):
            y = np.cos(ring)
            pts = crown + np.c_[0.083 * np.sin(ring), 0.004 + 0.103 * y, dz - 0.058 + 0.016 * y] * k
            on(tube(pts, 0.0075, 'x', 0, 6, True), lambda v: mix(np.tile(rgb(tint), (len(v), 1)), np.array(rgb(0xf5cf2c)), (np.hypot(v[:, 0] - x0, v[:, 2] - z0 + 0.042 * k) < 0.012) * (v[:, 1] > y0)))
    return out


def mask(b, colour=0xa9c7dc):
    """The cloth mask most people wear on a motorbike."""
    h = b.h
    f = tris(h.groups['body'])
    rest = h.v
    nose = rest[h.groups['helper-upper-teeth']].reshape(-1, 3).mean(0)
    k = head_size(h)
    c = (rest[f].mean(1) - nose) / k
    on = (c[:, 1] > -0.050) & (c[:, 2] < 0.042 - 0.9 * np.clip(np.abs(c[:, 0]) - 0.02, 0, 1)) & (c[:, 2] > -0.064) & (np.abs(c[:, 0]) < 0.09)
    v, g, used = take(skin(h, b.M), f[on])
    p = Piece(v, g)
    v = relax(p.v + p.n * 0.008 * k, g, 8, 0.5)
    return [made(Piece(v, g), colour)]


# --- in their hands -------------------------------------------------------------------------------------------------------------------------

def grip(b, sd):
    """The middle of a hand, and its axes: along the fingers, out of the palm, towards the thumb."""
    h = b.h
    H = b.M[h.names.index(f'wrist.{sd}')]
    f = unit(H[:3, :3] @ (h.head(f'finger3-1.{sd}') - h.head(f'wrist.{sd}')))
    across = unit(H[:3, :3] @ (h.head(f'finger2-1.{sd}') - h.head(f'finger5-1.{sd}')))
    palm = unit(np.cross(f, across)) * -SIDE[sd]
    knuckle = put(H, (h.head(f'finger2-1.{sd}') + h.head(f'finger5-1.{sd}')) / 2)
    return knuckle, f, palm, unit(across - f * (across @ f))


def phone(b, sd='R', wide=False):
    """Held upright in one hand, or lying between two."""
    p, f, palm, thumb = grip(b, sd)
    size = np.array((0.076, 0.009, 0.158)) / 2
    up = np.array((0, 0.10, 1.0))
    # The screen looks back at the face.
    eyes = put(b.M[b.h.names.index('head')], eye_mid(b.h))
    if wide:
        q = grip(b, 'L')[0]
        c = (p + q) / 2 + (0, 0.02, 0.045)
    else:
        c = p + palm * 0.022 + (0, 0, 0.045)
    back = unit(eyes - c)
    z = unit(up - back * (up @ back))
    x = np.cross(back, z)
    if wide:
        x, z = z, -x
    m = solid(lambda a, d, e: box(a, d, e, (0, 0, 0), size, 0.008), -size - 0.01, size + 0.01, 0.0035, 'x', 0)
    on = (m.v[:, 1] > size[1] * 0.6) & (np.abs(m.v[:, 0]) < size[0] - 0.004) & (np.abs(m.v[:, 2]) < size[2] - 0.006)
    lens = (m.v[:, 1] < -size[1] * 0.5) & (np.hypot(m.v[:, 0] - 0.018, m.v[:, 2] - 0.055) < 0.014)
    col = np.where(on[:, None], np.array(rgb(0x9fc0d8)), np.where(lens[:, None], np.array(rgb(0x050506)), np.array(rgb(0x2a2c31))))
    b.parts.append(Part(m.v @ np.array([x, back, z]) + c, m.f, col))


def flag(b, sd='R', high=0.60, size=(0.34, 0.23), sway=1.0, plain=None):
    """A paper flag on a stick: red with the yellow star, or one colour."""
    p, f, palm, thumb = grip(b, sd)
    p = p + palm * 0.028
    way = unit(np.array((0.12 * sway * SIDE[sd], 0.10, 1.0)))
    b.parts.append(made(tube(np.array([p - way * 0.10, p + way * high]), 0.0105, 'x', 0, 8), 0xcdbb95))
    top = p + way * high
    u, w = np.meshgrid(np.linspace(0, 1, 56), np.linspace(0, 1, 38), indexing='ij')
    out = np.array((SIDE[sd] * sway, -0.25, 0.0))
    wave = 0.030 * np.sin(u * 7 + w * 1.5 + sway) * u
    v = top[None, None] + u[..., None] * unit(out) * size[0] - w[..., None] * way * size[1] + wave[..., None] * np.array((0.2, 1, 0)) - (u ** 2 * 0.035)[..., None] * np.array((0, 0, 1.0))
    i = np.arange(55 * 38).reshape(55, 38)[:, :-1].ravel()
    f = np.r_[np.c_[i, i + 38, i + 39], np.c_[i, i + 39, i + 1]]
    if plain is None:
        on = star_at((u.ravel() - 0.5) * size[0], (0.5 - w.ravel()) * size[1], size[1] * 0.31)
        c = mix(np.tile(rgb(0xd4202a), (u.size, 1)), np.array(rgb(0xf7d22e)), on)
    else:
        c = np.tile(rgb(plain), (u.size, 1))
    v = v.reshape(-1, 3)
    b.parts.append(Part(np.r_[v, v + (0, 0.001, 0)], np.r_[f, f[:, ::-1] + len(v)], np.r_[c, c]))


def board(b, text, size=(0.62, 0.40), lift=0.0):
    """Cardboard with words painted on it, between both hands."""
    from PIL import Image, ImageDraw

    from signs import font
    (p, *_), (q, *_) = grip(b, 'R'), grip(b, 'L')
    c = (p + q) / 2 + (0, 0.035, 0.030 + lift)
    nx, nz = 200, 134
    im = Image.new('RGB', (nx * 3, nz * 3), (196, 160, 112))
    d = ImageDraw.Draw(im)
    lines = text.split('\n')
    big = int(nz * 3 * 0.86 / len(lines))
    while True:
        ft = font('brush', big)
        boxes = [d.textbbox((0, 0), t, font=ft) for t in lines]
        if max(x[2] - x[0] for x in boxes) < nx * 3 * 0.90 and sum(x[3] - x[1] for x in boxes) < nz * 3 * 0.84:
            break
        big -= 4
    total = sum(x[3] - x[1] for x in boxes) + (len(lines) - 1) * big * 0.12
    y = (nz * 3 - total) / 2
    for t, x in zip(lines, boxes):
        d.text(((nx * 3 - (x[2] - x[0])) / 2 - x[0], y - x[1]), t, font=ft, fill=(176, 26, 30), stroke_width=2, stroke_fill=(176, 26, 30))
        y += x[3] - x[1] + big * 0.12
    col = np.asarray(im.resize((nx, nz), Image.LANCZOS), float) / 255
    u, w = np.meshgrid(np.linspace(-0.5, 0.5, nx), np.linspace(0.5, -0.5, nz))
    bow = 0.02 * (u * 2) ** 2 + 0.006 * np.sin(w * 9 + u * 4)
    # Seen from in front its left side is the holder's right.
    v = np.stack([-u * size[0], -bow, w * size[1]], -1).reshape(-1, 3) @ rot((1, 0, 0), 8).T + c
    i = np.arange((nz - 1) * nx).reshape(nz - 1, nx)[:, :-1].ravel()
    f = np.r_[np.c_[i, i + nx, i + nx + 1], np.c_[i, i + nx + 1, i + 1]]
    n = Piece(v, f).n
    if n[:, 1].mean() < 0:
        f = f[:, ::-1]
    c = col.reshape(-1, 3)
    b.parts.append(Part(np.r_[v, v - (0, 0.006, 0)], np.r_[f, f[:, ::-1] + len(v)], np.r_[c, np.tile(rgb(0xb08d5e), (len(v), 1))]))


def scarf(b, colour=0xc8202c):
    """The red scarf of the school uniform: round the neck, knotted in front, two ends hanging down."""
    k = b.k
    c = b.cut(lambda r: np.where(is_arm(b, r), -0.01, np.minimum(b.neck + 0.004 - r[:, 2] - 0.5 * np.clip(r[:, 1] - b.mid, 0, 1), r[:, 2] - b.neck + 0.040 * k + 0.5 * np.clip(r[:, 1] - b.mid, 0, 1))), 'scarf',
              lambda r: np.full(len(r), 0.013), True)
    c.v = even(c.v, c.q, np.ones(len(c.v)), 6)
    v = c.v + Piece(c.v, tris(c.q)).n * (0.004 * creased(c.r, 0.02, 3))[:, None]
    b.parts.append(Part(v, tris(c.q), cloth_tone(c.r, colour, 3)))
    cloth = b.under.v
    front = cloth[(np.abs(cloth[:, 0] - c.v[:, 0].mean()) < 0.02) & (np.abs(cloth[:, 2] - c.v[:, 2].min()) < 0.02)]
    at = np.array((front[:, 0].mean(), front[:, 1].max() + 0.012, c.v[:, 2].min() + 0.004))
    b.parts.append(made(solid(lambda x, y, z: blob(x, y, z, at, (0.017, 0.012, 0.014)), at - 0.03, at + 0.03, 0.004, 'x', 0), colour))
    for x in (-1, 1):
        end = at + np.array((x * 0.045, 0.010, -0.150)) * k
        g = at + (end - at) * np.linspace(0, 1, 9)[:, None]
        wide = np.interp(np.linspace(0, 1, 9), [0, 0.7, 1], [0.012, 0.030, 0.004])[:, None] * k
        across = unit(np.array((1, 0.1 * x, 0.3 * x)))
        v = np.r_[g - across * wide, g + across * wide]
        i = np.arange(8)
        f = np.r_[np.c_[i, i + 1, i + 10], np.c_[i, i + 10, i + 9]]
        b.parts.append(Part(np.r_[v, v - (0, 0.002, 0)], np.r_[f, f[:, ::-1] + 18], np.array(rgb(colour)) * (1.0 if x > 0 else 0.92)))


def cup(b, sd='R', colour=0xc98a3a):
    """A glass of iced tea."""
    p, f, palm, thumb = grip(b, sd)
    c = p + palm * 0.036 + (0, 0, 0.01)
    b.parts.append(made(lathe([(0.065, 0.030), (-0.055, 0.024), (-0.057, 0.0)], 'x', 0, 20, 'z', c), colour))
    b.parts.append(made(tube(np.array([c + (0.006, 0, 0.0), c + (0.022, 0.004, 0.125)]), 0.0032, 'x', 0, 6), 0xd84a3a))


def tea(b, sd='R', colour=0xc79a6a):
    """A big plastic cup of milk tea: pearls at the bottom, a domed lid, a fat straw."""
    p, f, palm, thumb = grip(b, sd)
    c = p + palm * 0.040 + (0, 0, 0.015)
    pearls = lambda v: mix(np.tile(rgb(colour), (len(v), 1)), np.array(rgb(0x2a1712)), smoothstep(-0.045, -0.055, v[:, 2] - c[2]))
    m = lathe([(0.075, 0.043), (0.02, 0.040), (-0.04, 0.035), (-0.055, 0.034), (-0.085, 0.031), (-0.087, 0.0)], 'x', 0, 20, 'z', c)
    b.parts.append(Part(m.v, m.f, pearls(m.v)))
    b.parts.append(made(lathe([(0.118, 0.010), (0.108, 0.030), (0.080, 0.046), (0.073, 0.046)], 'x', 0, 20, 'z', c), 0xeef0ee))
    b.parts.append(made(tube(np.array([c + (0.0, 0, 0.09), c + (0.018, -0.006, 0.195)]), 0.0060, 'x', 0, 6), 0xe0607a))


def bouquet(b, sd='R', wrap=0xf3d3da, blooms=(0xd8405a, 0xf6e3e6, 0xf2c230)):
    """Flowers in paper, on the arm."""
    p, f, palm, thumb = grip(b, sd)
    way = unit(np.array((0.55 * SIDE[sd], 0.50, 1.0)))
    side = unit(np.cross(way, (0, 1, 0)))
    fore = np.cross(side, way)
    base = p + palm * 0.02 - way * 0.10
    B = np.stack([side, fore, way], 1)
    cone = lathe([(0.0, 0.012), (0.10, 0.030), (0.17, 0.065), (0.27, 0.105), (0.255, 0.088)], 'x', 0, 24, 'z')
    b.parts.append(made(cone.moved(B, base), wrap))
    rng = np.random.default_rng(3)
    for i in range(16):
        r, a = 0.090 * np.sqrt((i + 0.5) / 16), i * 2.4
        at = base + B @ np.array((r * np.cos(a), r * np.sin(a), 0.275 + 0.030 * (1 - r / 0.078) + rng.uniform(-0.01, 0.01)))
        b.parts.append(made(solid(lambda x, y, z: blob(x, y, z, at, (0.026, 0.026, 0.022)), at - 0.035, at + 0.035, 0.007, 'x', 0), blooms[i % len(blooms)] if i % 5 else 0x5d8a44))


def books(b, colours=(0x2f6f9a, 0xc8472a, 0xe8e0c8)):
    """Three of them, held to the chest."""
    (p, *_), (q, *_) = grip(b, 'R'), grip(b, 'L')
    at = (p + q) / 2 + (0, -0.030, 0.050)
    for i, c in enumerate(colours):
        o = at + (0.006 * i, -0.024 * i, 0.012 * (i % 2))
        b.parts.append(made(solid(lambda x, y, z: box(x, y, z, o, (0.090, 0.011, 0.130), 0.004), o - 0.15, o + 0.15, 0.006, 'x', 0, 500), c))


def skewers(b, sd='R'):
    p, f, palm, thumb = grip(b, sd)
    for i, c in enumerate((0xa85a2a, 0xd98a3a, 0x8f4a24)):
        way = unit(np.array((0.22 * (i - 1) - 0.2 * SIDE[sd], 0.45, 1.0)))
        o = p + palm * 0.025
        b.parts.append(made(tube(np.array([o - way * 0.05, o + way * 0.26]), 0.0030, 'x', 0, 5), 0xd9c08a))
        for j in range(3):
            at = o + way * (0.12 + 0.045 * j)
            b.parts.append(made(solid(lambda x, y, z: blob(x, y, z, at, (0.020, 0.020, 0.022)), at - 0.03, at + 0.03, 0.006, 'x', 0), c))


def apron(b, colour=0x8a2f2a):
    """Over the front from the chest to the knees, tied behind the neck."""
    k = b.k
    skirt(b, colour, b.knee + 0.06 * k, half=1, top=0.02, folds=0.004)
    bright = int(sum(min(255, int(((colour >> n) & 255) / 0.76)) << n for n in (16, 8, 0)))      # a strap is drawn darker
    strap(b, np.array([(0.0, 0.13, -0.54), (0.0, 0.15, -0.44), (0.0, 0.16, -0.30), (0.0, 0.14, -0.15)]) * k + (0, b.mid, b.neck), 0.22 * k, bright, 0.012)
    for x in (-1, 1):
        strap(b, np.array([(0.075 * x, 0.12, -0.15), (0.070 * x, 0.06, -0.03), (0.045 * x, -0.04, 0.015)]) * k + (0, b.mid, b.neck), 0.020 * k, colour)


def guitar(b):
    """Across the lap: the body under the right arm, the neck in the left hand."""
    (p, *_), (q, _, palm, _) = grip(b, 'R'), grip(b, 'L')
    q = q + palm * 0.025
    body_ = p + (0.02, -0.050, -0.015)
    along = unit(q - body_)
    out = unit(np.array((0, 1.0, 0.12)) - along * (along @ np.array((0, 1.0, 0.12))))
    B = np.stack([along, out, np.cross(along, out)], 1)
    f = lambda x, y, z: smax(smin(smin(np.hypot(x + 0.09, z) - 0.185, np.hypot(x - 0.16, z) - 0.135, 0.05), 9 + 0 * x, 0.01), np.abs(y) - 0.045, 0.010)
    m = solid(f, (-0.30, -0.07, -0.22), (0.32, 0.07, 0.22), 0.010, 'x', 0, 2600)
    hole = np.hypot(m.v[:, 0] - 0.07, m.v[:, 2])
    front = m.v[:, 1] > 0.038
    c = np.where((front & (hole < 0.045))[:, None], np.array(rgb(0x1c120c)), np.where(front[:, None], np.array(rgb(0xd29a52)), np.array(rgb(0x7a4420))))
    c = np.where((front & (np.abs(m.v[:, 0] + 0.12) < 0.012) & (np.abs(m.v[:, 2]) < 0.07))[:, None], np.array(rgb(0x2a1a10)), c)
    B = B * 0.78
    b.parts.append(Part(m.v @ B.T + body_, m.f, c))
    neck = solid(lambda x, y, z: box(x, y, z, (0.46, 0.048, 0), (0.33, 0.010, 0.026), 0.006), (0.10, 0.02, -0.05), (0.82, 0.08, 0.05), 0.008, 'x', 0, 500)
    b.parts.append(made(neck.moved(B, body_), 0x3a2418))
    top = solid(lambda x, y, z: box(x, y, z, (0.86, 0.040, 0), (0.075, 0.010, 0.040), 0.006), (0.76, 0.01, -0.06), (0.96, 0.07, 0.06), 0.008, 'x', 0, 300)
    b.parts.append(made(top.moved(B, body_), 0x7a4420))


def strap(b, guide, wide, colour, gap=0.007):
    """A band over what is worn, along places on the resting body."""
    from scipy.ndimage import gaussian_filter1d
    t = np.linspace(0, len(guide) - 1, 48)
    g = np.stack([np.interp(t, np.arange(len(guide)), guide[:, i]) for i in range(3)], 1)
    i = np.unique(b.h.groups['body'])
    i = i[~is_arm(b, b.h.v[i])]
    v, n = skin(b.h, b.M), Piece(skin(b.h, b.M), tris(b.h.groups['body'])).n
    d, j = cKDTree(b.h.v[i]).query(g, k=6)
    p, n = v[i[j]].mean(1), unit(n[i[j]].mean(1))
    for _ in range(2):
        p = gaussian_filter1d(b.lift(p, gap), 1.6, axis=0, mode='nearest')
    across = unit(np.cross(unit(np.gradient(p, axis=0)), unit(gaussian_filter1d(n, 2, axis=0, mode='nearest'))))
    v = b.lift(np.concatenate([p + across * wide * u for u in (-0.5, 0.0, 0.5)]), gap * 0.7)
    i = np.arange(47)
    f = np.concatenate([np.r_[np.c_[i, i + 1, i + 49], np.c_[i, i + 49, i + 48]] + 48 * m for m in (0, 1)])
    c = np.array(rgb(colour)) * 0.72
    b.parts.append(Part(np.r_[v, v], np.r_[f, f[:, ::-1] + len(v)], c))


def backpack(b, colour=0x2c4a6e):
    """On the back, with straps over the shoulders."""
    k = b.k
    S = b.M[b.h.names.index('spine03')]
    at = np.array((0, b.mid - 0.175 * k, b.neck - 0.255 * k))
    f = lambda x, y, z: smin(box(x, y, z, at, (0.150 * k, 0.060 * k, 0.215 * k), 0.055 * k), box(x, y, z, at + (0, -0.070 * k, -0.080 * k), (0.110 * k, 0.030 * k, 0.090 * k), 0.028 * k), 0.012)
    p = solid(f, at - (0.20 * k, 0.15 * k, 0.26 * k), at + (0.20 * k, 0.12 * k, 0.26 * k), 0.010, 'x', 0, 2200)
    zip_ = np.abs(np.abs(p.v[:, 1] - at[1] + 0.020 * k) - 0.0) < 0.004
    c = np.array(rgb(colour)) * (1 + 0.06 * noise(p.v, 0.03, 2))[:, None] * np.where(zip_, 0.6, 1)[:, None]
    b.parts.append(Part(p.v @ S[:3, :3].T + S[:3, 3], p.f, c, 0.0))

    for x in (-1, 1):
        strap(b, np.array([(0.075 * x, -0.17, -0.12), (0.080 * x, -0.12, -0.03), (0.086 * x, -0.02, 0.02), (0.090 * x, 0.08, -0.05), (0.102 * x, 0.12, -0.14), (0.128 * x, 0.10, -0.23), (0.158 * x, 0.05, -0.30), (0.168 * x, -0.03, -0.34)]) * k + (0, b.mid, b.neck), 0.036 * k, colour, 0.005)


def stool(b, high, colour=0xc62a20):
    """A low plastic one."""
    f = lambda x, y, z: smax(smax(np.abs(x) - 0.118 - 0.18 * (high - z), np.abs(y + 0.10) - 0.118 - 0.18 * (high - z), 0.02), smax(z - high, -z, 0.004), 0.01)
    g = lambda x, y, z: np.maximum(f(x, y, z), -smax(smax(np.minimum(np.abs(x), np.abs(y + 0.10)) - 0.070, z - high + 0.06, 0.03), 0 * z - 1, 0.01))
    b.parts.append(made(solid(g, (-0.22, -0.32, -0.01), (0.22, 0.12, high + 0.02), 0.009, 'x', 0, 1500), colour))


def bag(b, colour=0x6b4a33, side=-1):
    """A shoulder bag at the hip, its strap over the other shoulder."""
    k = b.k
    S = b.M[b.h.names.index('spine05')]
    at = np.array((side * (b.shoulder + 0.030 * k), b.mid + 0.03, b.waist - 0.10 * k))
    p = solid(lambda x, y, z: box(x, y, z, at, (0.040 * k, 0.115 * k, 0.085 * k), 0.025), at - 0.17, at + 0.17, 0.008, 'x', 0, 800)
    b.parts.append(made(p, colour).moved(S[:3, :3], S[:3, 3]))

    strap(b, np.array([(side * 0.20, 0.02, -0.52), (side * 0.13, 0.13, -0.36), (side * 0.02, 0.15, -0.20), (-side * 0.075, 0.08, -0.04), (-side * 0.088, -0.02, 0.02), (-side * 0.05, -0.12, -0.06), (side * 0.06, -0.15, -0.28), (side * 0.18, -0.05, -0.50)]) * k + (0, b.mid, b.neck), 0.024 * k, colour)


# --- one of them, dressed ----------------------------------------------------------------------------------------------------------------------

def body(who):
    h = Human(who['male'], **who['body'])
    for name, k in who['face'].items():
        for side in ('lr' if '*' in name else ' '):
            i, d = moves(name.replace('*', side))
            h.v[i] += d * k
    return h


def figure(who, how):
    """All parts of a person in one pose, feet at the origin, facing +y."""
    h = body(who)
    return dressed(who, h, stance(h, who.get('sole', 0.020), **how['stance']), how.get('things', ())).parts


def dressed(who, h, M, things=()):
    """Body h in the pose M with all that this person wears and holds."""
    b = Wearer(h, M, who['male'])
    who['wear'](b)
    b.parts += bare_skin(b, who)
    b.parts += [eyeball(h, s, M) for s in 'lr']
    H = M[h.names.index('head')]
    for g, tone in (('helper-upper-teeth', 0xf0ebe2), ('helper-lower-teeth', 0xe6e0d6)):
        used, inv = np.unique(h.groups[g], return_inverse=True)
        b.parts.append(Part(h.v[used] @ H[:3, :3].T + H[:3, 3], tris(inv.reshape(-1, 4)), rgb(tone), name='teeth'))
    if who.get('mask'):
        b.parts += [p.named('mask') for p in mask(b, who['mask'])]
    if who['hair']:
        b.parts += hair(b, who)
    if who.get('hat'):
        b.parts += hat(b, who)
    for thing, *args in things:
        thing(b, *args)
    return b
