"""The people in the waiting room and on the loading screen: the figures of figures.py with a skeleton, and what they do.
Writes src/art/people/<nam|nu>.bin, .webp (colours) and .relief.webp (folds and shade).
Usage: python dancers.py [nam|nu] [--again]     (--again lets the clothes fall anew, five minutes each)
What it made of them also rides the vehicles: after a change to clothes, hair or a body run build_vehicles.py too."""
import pickle
import sys
from functools import partial

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d, maximum_filter1d
from scipy.spatial import cKDTree

from face import body
from figures import KIND, LID, SIZE, figure
from pack import pack, planes, to_game
from people import pose, put, skin
from tools import CACHE, OUT

FPS, BPM = 20, 120
JOINTS = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck02', 'head'] + [f'{b}.{s}' for b in ('upperarm01', 'lowerarm01', 'wrist', 'upperleg01', 'lowerleg01', 'foot') for s in 'LR']
SIDE = {'L': -1, 'R': 1}


def track(loop, *keys, rest=0.0):
    """Value over time (in beats) through (beat, value) keys. It eases into every key and stays there for `rest` of the way."""
    t = np.array([k[0] for k in keys], float)
    v = np.array([k[1] for k in keys], float)
    t, v = np.r_[t, t[0] + loop], np.concatenate([v, v[:1]])

    def at(b):
        b = (b - t[0]) % loop + t[0]
        i = min(len(t) - 2, int(np.searchsorted(t, b, 'right')) - 1)
        q = np.clip((b - t[i]) / max(1e-9, (t[i + 1] - t[i]) * (1 - rest)), 0, 1)
        q = q * q * (3 - 2 * q)
        return v[i] + (v[i + 1] - v[i]) * q
    return at


def steps(loop, *keys, ankle, lift=0.055):
    """A foot over time through (beat, x, y, heel) keys; it is lifted on the way and slides nowhere."""
    x, y, heel = (track(loop, *[(k[0], k[i]) for k in keys], rest=0.15) for i in (1, 2, 3))
    t = np.array([k[0] for k in keys] + [keys[0][0] + loop], float)
    p = np.array([k[1:3] for k in keys] + [keys[0][1:3]], float)

    def at(b, turn=0.0):
        c = (b - t[0]) % loop + t[0]
        i = min(len(t) - 2, int(np.searchsorted(t, c, 'right')) - 1)
        q = np.clip((c - t[i]) / ((t[i + 1] - t[i]) * 0.85), 0, 1)
        up = lift * np.sin(np.pi * q) if np.hypot(*(p[i + 1] - p[i])) > 0.02 else 0.0
        h = heel(b)
        a = np.radians(h)
        # The heel comes up over the ball of the foot, 13 cm in front of the ankle.
        return (x(b), y(b) + 0.13 * (1 - np.cos(a)), ankle + up + 0.13 * np.sin(a)), (np.sin(np.radians(turn)), np.cos(a), -np.sin(a)), (0, np.sin(a), np.cos(a))
    return at


def hand(x, y, z, along, palm):
    return (x, y, z), along, palm


def blend(a, b, q):
    return tuple(np.array(u, float) + (np.array(v, float) - np.array(u, float)) * q for u, v in zip(a, b))


def hands_track(loop, *keys, rest=0.12):
    """(beat, (position, direction, palm)) keys for one hand."""
    t = [k[0] for k in keys] + [keys[0][0] + loop]
    v = [k[1] for k in keys] + [keys[0][1]]

    def at(b):
        b = (b - t[0]) % loop + t[0]
        i = min(len(t) - 2, int(np.searchsorted(t, b, 'right')) - 1)
        q = np.clip((b - t[i]) / ((t[i + 1] - t[i]) * (1 - rest)), 0, 1)
        return blend(v[i], v[i + 1], q * q * (3 - 2 * q))
    return at


def beat_dip(b, deep):
    """Knees give on every beat."""
    return -deep * (0.5 + 0.5 * np.cos(2 * np.pi * b)) ** 1.5


# How high their hips and ankles are when they stand, and how far their arms reach in what is written below.
STAND = {'nam': (1.020, 0.097, 0.95), 'nu': (0.961, 0.091, 0.90)}
# A hand on the hip, where the belt is free: how far out, forward and above the middle of the hips, where fingers and palm point.
AKIMBO = {'nam': (-0.232, 0.045, 0.085, (0.66, 0.52, -0.52), (0.55, -0.82, 0.05)), 'nu': (-0.205, 0.030, 0.105, (0.62, 0.60, -0.50), (0.55, -0.80, 0.1))}


def idle(H, foot, hip=None):
    """His: feet apart, chest out, arms free of the vest and hands half closed. The weight goes slowly from one leg to the other, and he looks
    around. Eight beats. hip: a hand rests on it."""
    n = 8
    sway, look = track(n, (0, -0.020), (4, 0.016)), track(n, (0, -16), (2.5, 12), (5.5, 0))
    def at(b):
        breath = np.sin(2 * np.pi * b / 4)
        x = sway(b)
        rest = {s: hand(k * 0.292 + x * 0.6, 0.060, H - 0.050 + 0.005 * breath, (-k * 0.02, 0.24, -1), (-k, -0.10, 0)) for s, k in SIDE.items()}
        elbow = {s: (0.50, -0.90, -0.1) for s in SIDE}
        if hip:
            out, ahead, above, *turn = hip
            rest['L'], elbow['L'] = hand(x * 0.8 + out, ahead, H + above + 0.003 * breath, *turn), (1.0, -0.50, 0.0)
        return dict(hip=(x, 0, H - 0.014 - 0.004 * abs(x) / 0.02), lean=(0, -2, -3 + 0.8 * breath), hips=(-5, -50 * x), twist=(9, 80 * x), head=4 + breath, look=look(b) - 4, tilt=0, hands=rest, elbow=elbow,
                    feet={'L': ((-0.165, 0.055, foot), (-0.34, 1, 0), (0, 0, 1)), 'R': ((0.170, -0.045, foot), (0.46, 1, 0), (0, 0, 1))}, curl=(46, 58, 40), knee=(0.14, 1, 0.1))
    return n, at


def poised(H, foot, hip=None):
    """Hers: the weight on one leg and that hip out, the other knee forward, shoulders back; she sways a little and looks around. Eight beats."""
    n = 8
    sway, look = track(n, (0, 0.030), (4, 0.042)), track(n, (0, -9), (2.5, 14), (5.5, 4))
    def at(b):
        breath = np.sin(2 * np.pi * b / 4)
        x = sway(b)
        out_ = (x - 0.030) / 0.012
        rest = {s: hand(k * 0.246 + x * 0.7, 0.045, H - 0.026 + 0.004 * breath, (k * 0.01, 0.18, -1), (-k, 0.0, 0)) for s, k in SIDE.items()}
        elbow = {s: (0.42, -0.92, -0.1) for s in SIDE}
        if hip:
            out, ahead, above, *turn = hip
            rest['R'], elbow['R'] = hand(x - out, ahead, H + above + 0.003 * breath, *(np.array(q) * (-1, 1, 1) for q in turn)), (1.0, -0.60, 0.0)
        return dict(hip=(x, 0, H - 0.012), lean=(-1, -2, -2.5 + 0.6 * breath), hips=(-10, -6 - 1.5 * out_), twist=(6, 9.5 + 2 * out_), head=2 + breath, look=look(b) + 5, tilt=-3, hands=rest, elbow=elbow,
                    feet={'L': ((-0.135, 0.090, foot), (-0.36, 1, 0), (0, 0, 1)), 'R': ((0.080, -0.035, foot), (0.24, 1, 0), (0, 0, 1))}, curl=(34, 44, 32), knee=(-0.04, 1, 0.1))
    return n, at


def ready(H, foot, hip):
    """An arm goes up: I am in. Two beats."""
    n = 2
    def at(b):
        up = 0.5 - 0.5 * np.cos(2 * np.pi * b)
        dip = beat_dip(b, 0.022)
        return dict(hip=(0.012, 0, H - 0.012 + dip), lean=(-2, -1, -1), hips=(-4, 2), twist=(8, -5), head=-5, look=6, tilt=3,
                    hands={'R': hand(0.285, 0.060, H + 0.94 + 0.060 * up, (-0.10, 0.02, 1), (0.1, 1, 0)), 'L': hand(*hip[:2], H + hip[2] + dip, *hip[3:])},
                    feet={'L': ((-0.135, -0.03, foot), (-0.25, 1, 0), (0, 0, 1)), 'R': ((0.130, 0.05, foot), (0.25, 1, 0), (0, 0, 1))}, elbow={'L': (1.0, -0.55, 0.0), 'R': (1, 0.2, -0.3)}, curl=(82, 88, 60))
    return n, at


def dance(H, foot, hip):
    """Sixteen beats: side steps with swinging arms, side steps with claps, rolling hands, pointing up and down."""
    n = 16
    x = track(n, (0, -0.15), (1, 0.0), (2, 0.16), (3, 0.0), (4, -0.15), (5, 0.0), (6, 0.16), (7, 0.0), (8, -0.06), (9, 0.07), (10, -0.07), (11, 0.07), (12, 0.0), (13, 0.07), (14, -0.05), (15, 0.07))
    left = steps(n, (0, -0.26, 0, 0), (1, -0.26, 0, 0), (2, 0.06, -0.02, 26), (3, -0.26, 0, 0), (4, -0.26, 0, 0), (5, -0.26, 0, 0), (6, 0.06, -0.02, 26), (7, -0.24, 0, 0), (8, -0.24, 0, 0), (12, -0.24, 0, 0), (13, -0.24, 0, 24), (14, -0.24, 0, 0), (15, -0.24, 0, 24), ankle=foot)
    right = steps(n, (0, -0.06, -0.02, 26), (1, 0.26, 0, 0), (2, 0.26, 0, 0), (3, 0.26, 0, 0), (4, -0.06, -0.02, 26), (5, 0.26, 0, 0), (6, 0.26, 0, 0), (7, 0.26, 0, 0), (8, 0.24, 0, 0), (12, 0.24, 0, 0), (13, 0.24, 0, 0), (14, 0.24, 0, 20), (15, 0.24, 0, 0), ankle=foot)
    deep = track(n, (0, 0.040), (7, 0.045), (8, 0.095), (11.5, 0.095), (13, 0.045))
    yaw = track(n, (0, 14), (2, -14), (4, 12), (6, -12), (8, 10), (9, -10), (10, 10), (11, -10), (12, 0), (13, -16), (14, 18), (15, -16))
    roll = track(n, (0, -5), (2, 5), (4, -5), (6, 5), (8, -6), (9, 6), (10, -6), (11, 6), (12, 0), (13, 5), (14, -4), (15, 5))
    stoop = track(n, (0, 2), (7, 2), (8.5, 13), (11.5, 13), (13, -3), (14, 5), (15, -3))
    low = lambda s, k, at_x, y, z: hand(at_x, y, H + z, (k * 0.1, 0.75, -0.45), (-k, 0.1, -0.2))
    clap = {s: hand(k * 0.040, 0.330, H + 0.47, (-k * 0.10, 0.55, 0.85), (-k, 0.05, 0)) for s, k in SIDE.items()}
    wide = {s: hand(k * 0.40, 0.200, H + 0.42, (k * 0.30, 0.65, 0.65), (-k, 0.4, 0)) for s, k in SIDE.items()}
    waist = {'L': hand(*hip[:2], H + hip[2], *hip[3:])}
    # On the way there the hand goes round the body, not through it.
    aside = hand(-0.36, 0.24, H + 0.20, (0.35, 0.80, -0.30), (0.75, -0.45, -0.25))
    up = hand(0.43, 0.120, H + 0.90, (0.42, 0.10, 1), (0.2, 1, -0.2))
    down = hand(-0.16, 0.300, H + 0.03, (-0.55, 0.45, -0.75), (-0.5, -0.6, 0.2))
    ring = {'L': hand(-0.07, 0.30, H + 0.32, (0.9, 0.35, 0), (0, -0.2, -1)), 'R': hand(0.07, 0.30, H + 0.32, (-0.9, 0.35, 0), (0, -0.2, -1))}
    arm = {
        'R': hands_track(n, (0, low('R', 1, 0.02, 0.32, 0.20)), (2, low('R', 1, 0.44, 0.06, 0.13)), (4, low('R', 1, 0.05, 0.32, 0.22)), (5, wide['R']), (6, clap['R']), (7, wide['R']), (7.75, clap['R']), (8.5, ring['R']), (11.5, ring['R']), (13, up), (14, down), (15, up)),
        'L': hands_track(n, (0, low('L', -1, -0.44, 0.06, 0.13)), (2, low('L', -1, -0.02, 0.32, 0.20)), (4, low('L', -1, -0.40, 0.08, 0.15)), (5, wide['L']), (6, clap['L']), (7, wide['L']), (7.75, clap['L']), (8.5, ring['L']), (11.5, ring['L']), (12.1, aside), (12.75, waist['L']), (15, waist['L'])),
    }

    def at(b):
        b = b % n
        hx = x(b)
        dz = -deep(b) * 0.45 + beat_dip(b, deep(b) * 0.55)
        hands = {}
        for s, k in SIDE.items():
            (px, py, pz), al, pa = arm[s](b)
            # Hands go with the body; while they roll they circle each other, one turn a beat.
            roll_on = np.clip(min(b - 7.9, 12.1 - b) * 2.0, 0, 1)
            a = 2 * np.pi * b + (0 if k > 0 else np.pi)
            hands[s] = ((px + hx * 0.8, py + roll_on * 0.095 * np.cos(a), pz + dz * 0.8 + roll_on * 0.095 * np.sin(a)), al, pa)
        raised = np.clip(min(b - 12.0, 16.2 - b) * 1.5, 0, 1)
        return dict(hip=(hx, -0.02 * raised, H - 0.010 + dz), lean=(stoop(b) * 0.55, stoop(b) * 0.5, 0), hips=(yaw(b) * 0.35, roll(b)), twist=(yaw(b), -roll(b) * 1.5), head=-stoop(b) * 0.7 + 4 * np.cos(2 * np.pi * b),
                    look=-yaw(b) * 0.75, tilt=roll(b) * 0.6, hands=hands, feet={'L': left(b, -12), 'R': right(b, 12)}, elbow={'L': (1.0, -0.6, -0.25), 'R': (1.0, -0.6 + 0.6 * raised, -0.25)}, curl=(40, 48, 34), knee=(0.18, 1, 0.1))
    return n, at


CLIPS = {
    'nam': dict(idle=idle, cool=partial(idle, hip=AKIMBO['nam']), ready=partial(ready, hip=AKIMBO['nam']), dance=partial(dance, hip=AKIMBO['nam'])),
    'nu': dict(idle=poised, cool=partial(poised, hip=AKIMBO['nu']), ready=partial(ready, hip=AKIMBO['nu']), dance=partial(dance, hip=AKIMBO['nu'])),
}


def neutral(H, foot):
    """Arms a little away from the body, so that sleeves and jacket stay apart when the skeleton takes over."""
    return dict(hip=(0, 0, H - 0.004), lean=(0, 0, 0), chest=0, head=0,
                hands={s: hand(k * 0.43, 0.02, H + 0.06, (k * 0.45, 0.10, -1), (-k, 0.3, -0.4)) for s, k in SIDE.items()},
                feet={s: ((k * 0.135, 0, foot), (k * 0.18, 1, 0), (0, 0, 1)) for s, k in SIDE.items()}, elbow=(0.4, -1, -0.2), curl=(30, 36, 26), thumb=24, knee=(0.1, 1, 0))


def to_line(p, a, b):
    """Distance of points to a segment."""
    t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * (b - a), axis=1)


def weights(h, M, pieces):
    """Three joints and their shares for every corner of the light pieces, from the nearest skin."""
    group = np.zeros(len(h.names), int)
    for i, b in enumerate(h.names):
        q = b
        while q not in JOINTS:
            q = {'neck01': 'neck02', 'neck03': 'neck02'}.get(q) or h.bones[q][2] or 'root'
        group[i] = JOINTS.index(q)
    W = np.zeros((len(h.v), len(JOINTS)), np.float32)
    np.add.at(W.T, group, h.w.T)
    body = np.unique(h.groups['body'])
    tree = cKDTree(skin(h, M, body))
    at = lambda k: put(M[h.names.index(k)], h.head(k))
    arms = {s: [at(f'{b}.{s}') for b in ('upperarm01', 'lowerarm01', 'wrist')] for s in 'LR'}
    limbs = lambda *names: [JOINTS.index(f'{b}.{s}') for b in names for s in 'LR']
    arm, leg = limbs('upperarm01', 'lowerarm01', 'wrist'), limbs('upperleg01', 'lowerleg01', 'foot')
    out = []
    for p in pieces:
        # A surface that was cut open for its picture has corners that lie on top of each other: they have to move as one.
        _, first, same = np.unique(np.round(p.v / 1e-5), axis=0, return_index=True, return_inverse=True)
        v, same = p.v[first], same.ravel()
        if p.part == 6 and p.mat != 'skin':
            w = np.zeros((len(v), len(JOINTS)), np.float32)
            w[:, JOINTS.index('head')] = 1
            if p.mat == 'hair':
                # The end of a ponytail rests on the back.
                neck = at('neck03')
                q = np.clip((neck[2] + 0.10 - v[:, 2]) / 0.20, 0, 1) * 0.70 * (v[:, 1] < neck[1] - 0.03)
                w[:, JOINTS.index('head')] = 1 - q
                w[:, JOINTS.index('spine01')] = q
        else:
            # Cloth takes the mean of the skin around, not of its own corners: those are far apart, and layers have to move alike.
            cloth = p.mat != 'skin'
            d, i = tree.query(v, k=64 if cloth else 8)
            k = np.exp(-(d ** 2 - d[:, :1] ** 2) / (2 * 0.024 ** 2)) if cloth else 1 / (d + 0.004) ** 2
            w = (W[body[i]] * (k / k.sum(1, keepdims=True))[..., None]).sum(1)
            if p.mat in ('jacket', 'jeans'):
                # A hem next to a hand still belongs to the body.
                for s, (a, b, c) in arms.items():
                    near = np.clip((0.125 - np.minimum(to_line(v, a, b), to_line(v, b, c))) / 0.045, 0, 1)
                    for q in ('upperarm01', 'lowerarm01', 'wrist'):
                        w[:, JOINTS.index(f'{q}.{s}')] *= near * near * (3 - 2 * near)
            if p.mat in ('gear', 'stiff'):
                w[:, arm] = 0
            if p.mat == 'stiff':
                # Every corner of what does not bend moves alike, and what hangs on the belt does not go with a leg.
                w[:] = w.mean(0)
                if v[:, 2].mean() > at('upperleg01.R')[2] - 0.05:
                    w[:, leg] = 0
            bare = w.sum(1) < 1e-4
            w[bare, JOINTS.index('spine04')] = 1
            w /= w.sum(1, keepdims=True)
        out.append(w[same])
    w = np.concatenate(out)
    top = np.argsort(-w, axis=1)[:, :3]
    s = np.take_along_axis(w, top, 1)
    s = s / s.sum(1, keepdims=True)
    b = np.floor(s * 255).astype(int)
    b[:, 0] += 255 - b.sum(1)
    return top, b


def quaternion(R):
    """(x, y, z, w) of a rotation matrix."""
    K = np.array([[R[0, 0] - R[1, 1] - R[2, 2], 0, 0, 0], [R[0, 1] + R[1, 0], R[1, 1] - R[0, 0] - R[2, 2], 0, 0],
                  [R[0, 2] + R[2, 0], R[1, 2] + R[2, 1], R[2, 2] - R[0, 0] - R[1, 1], 0], [R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1], R[0, 0] + R[1, 1] + R[2, 2]]]) / 3
    v, e = np.linalg.eigh(K)
    q = e[:, -1]
    return q if q[3] >= 0 else -q


def scaled(p, H, k):
    """A pose for arms that reach k times as far."""
    return dict(p, hands={s: ((x * k, y * k, H + (z - H) * k), *turn) for s, ((x, y, z), *turn) in p['hands'].items()})


def carried(h, M0, M):
    """What each joint does in a pose to what was modelled in the neutral one."""
    return np.array([M[h.names.index(k)] @ np.linalg.inv(M0[h.names.index(k)]) for k in JOINTS])


def in_front(h, M0, low, joints, shares, poses, room=0.010):
    """How much further forward the hands have to be, per frame and side, for them and the forearms to pass in front of all that is worn on
    the chest, with this much room between."""
    v, n = (np.concatenate([getattr(L, k) for L in low]) for k in 'vn')
    f = np.concatenate([L.f + k for L, k in zip(low, np.cumsum([0] + [len(L.v) for L in low]))])
    of = np.array(JOINTS)[joints[:, 0]]
    # Not the hips: a hand may rest on them.
    chest = np.isin(of, ('spine04', 'spine03', 'spine02', 'spine01')) & (np.abs(v[:, 0]) < 0.17) & (n[:, 1] > 0.3) & (v[:, 2] > put(M0[h.names.index('upperleg01.R')], h.head('upperleg01.R'))[2] + 0.18)
    front = f[chest[f].all(1)]
    arms = [np.flatnonzero(np.isin(of, (f'lowerarm01.{s}', f'wrist.{s}'))) for s in 'LR']
    used, at = np.unique(np.concatenate([front.ravel(), *arms]), return_inverse=True)
    front, *arms = np.split(at, np.cumsum([front.size, len(arms[0])]))
    # Spots on every triangle, a centimetre or two from each other.
    a, b = np.array([(1, 0), (0, 1), (0, 0), (.5, .5), (.5, 0), (0, .5), (.34, .33), (.66, .17), (.17, .66), (.17, .17)]).T
    out = np.zeros((len(poses), 2))
    for i, p in enumerate(poses):
        S = carried(h, M0, pose(h, **p))[joints[used]][..., :3, :]
        q = np.einsum('nkij,nj,nk->ni', S, np.c_[v[used], np.ones(len(used))], shares[used] / 255)
        spots = np.einsum('sk,tkc->tsc', np.c_[a, b, 1 - a - b], q[front].reshape(-1, 3, 3)).reshape(-1, 3)
        tree = cKDTree(spots[:, [0, 2]])
        for k, arm in enumerate(arms):
            d, near = tree.query(q[arm][:, [0, 2]], k=4)
            deep = spots[near, 1].max(1) + room - q[arm, 1]
            out[i, k] = np.where((d[:, 0] < 0.010) & (deep < 0.30), deep, 0).max(initial=0)
    return out


def forward(p, by):
    return dict(p, hands={s: ((x, y + by[j], z), *turn) for j, (s, ((x, y, z), *turn)) in enumerate(sorted(p['hands'].items()))})


def clip(h, M0, make, H, foot, reach, game, short=None):
    """Frames x joints x 7: how each joint moves what was modelled in the neutral pose, in the game's axes. short: tells how much further
    forward the hands have to be, see in_front."""
    beats, at = make(H, foot)
    n = int(round(beats * 60 / BPM * FPS))
    poses = [scaled(at(f * beats / n), H, reach) for f in range(n)]
    if short:
        # They give way a little before and after they have to.
        for _ in range(3):
            by = gaussian_filter1d(maximum_filter1d(short(poses), 7, axis=0, mode='wrap'), 2.0, axis=0, mode='wrap')
            poses = [forward(p, q) for p, q in zip(poses, by)]
        print('hands still in the way, mm:', np.round(short(poses, room=0).max(0) * 1000))
    out = np.empty((n, len(JOINTS), 7))
    for f in range(n):
        for k, S in enumerate(carried(h, M0, pose(h, **poses[f]))):
            S = game @ S @ game.T
            q = quaternion(S[:3, :3])
            if f and q @ out[f - 1, k, :4] < 0:
                q = -q
            out[f, k] = np.r_[q, S[:3, 3]]
    return out


def worn(name, **how):
    """The figure of the last build in another pose, as its skeleton carries it: the bare body, its matrices, and
    {piece: corners, triangles, corners as they were built, and for her suit how far inside a panel each of them is and how to cut it out:
    see figures.panelled}."""
    kept = pickle.loads((CACHE / f'light-{name}.pkl').read_bytes())
    h = body(name)
    M = pose(h, **how)
    S = carried(h, kept['M0'], M)
    out, at = {}, 0
    for k, v, f, *cut in kept['pieces']:
        j, w = (kept[q][at:at + len(v)] for q in ('joints', 'shares'))
        p = np.einsum('nkij,nj->nki', S[j], np.c_[v, np.ones(len(v))])[..., :3]
        out[k] = (p * (w / 255)[..., None]).sum(1), f, v, *cut
        at += len(v)
    return h, M, out


def build(male, again=False):
    name = 'nam' if male else 'nu'
    H, foot, reach = STAND[name]
    h, M0, low, colour, relief, light = figure(male, scaled(neutral(H, foot), H, reach), again)
    j, w = weights(h, M0, low)
    (CACHE / f'light-{name}.pkl').write_bytes(pickle.dumps(dict(M0=M0, joints=j, shares=w, pieces=[(L.name, L.v, L.f, getattr(L, 'deep', None), getattr(L, 'panels', None)) for L in low], paint=[(L.uv, L.kind) for L in low])))
    at = np.cumsum([0] + [len(L.v) for L in low])
    each = lambda make: np.concatenate([np.asarray(make(L)) for L in low])
    # Kind; how open to light it is (hair; the rest has a picture of that) or how far it turns when the eye closes (skin, lashes); three
    # joints, three shares.
    still = lambda L: np.zeros(len(L.v)) if L.kind in (KIND['skin'], KIND['lash']) else np.ones(len(L.v))
    m = dict(v=to_game(each(lambda L: L.v)), n=to_game(each(lambda L: L.n)), f=np.concatenate([L.f + k for L, k in zip(low, at)]),
             uv=each(lambda L: L.uv) / SIZE * (1, -1) + (0, 1),
             data=np.c_[each(lambda L: np.full(len(L.v), L.kind)), each(lambda L: np.round(getattr(L, 'open', still(L)) * 255)), j, w].astype(np.uint8))
    game = np.zeros((4, 4))
    game[:3, :3], game[3, 3] = to_game(np.eye(3)).T, 1
    clips, head = {}, []
    for k, make in CLIPS[name].items():
        c = clip(h, M0, make, H, foot, reach, game, k == 'dance' and partial(in_front, h, M0, low, j, w))
        head.append([k, len(c)])
        q = np.concatenate([np.round(c[..., :4] * 32767), np.round(c[..., 4:] * 8192)], -1).reshape(len(c), -1)
        clips[k] = np.frombuffer(planes(q, 16), np.uint8)
    ball = h.v[np.unique(h.groups['helper-r-eye'])]
    eye = np.abs(to_game(put(M0[h.names.index('head')], (ball.max(0) + ball.min(0)) / 2)[None])[0])
    data = pack({'body': m}, tables=clips, joints=len(JOINTS), fps=FPS, bpm=BPM, clips=head, eye=[round(float(q), 5) for q in eye], lid=LID)
    (OUT / 'people').mkdir(parents=True, exist_ok=True)
    (OUT / f'people/{name}.bin').write_bytes(data)
    byte = lambda q: np.clip(q * 255 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(byte(colour), 'RGBA').save(OUT / f'people/{name}.webp', quality=82, method=6, alpha_quality=50, exact=True)
    # Across, up (pictures are read from the bottom), openness.
    Image.fromarray(byte(np.dstack([relief[..., 0] * 0.5 + 0.5, 0.5 - relief[..., 1] * 0.5, light])), 'RGB').save(OUT / f'people/{name}.relief.webp', quality=78, method=6)
    print(name, *(f'{p.name} {p.stat().st_size / 1024:.0f} KB' for p in sorted((OUT / 'people').glob(f'{name}.*'))), len(m['v']), 'vertices', len(m['f']), 'triangles', head, flush=True)


if __name__ == '__main__':
    for q in ('nam', 'nu'):
        if not {'nam', 'nu'} & set(sys.argv) or q in sys.argv:
            build(q == 'nam', '--again' in sys.argv)
