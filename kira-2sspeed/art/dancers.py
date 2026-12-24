"""The people in the waiting room and on the loading screen: the figures of figures.py with a skeleton, and what they do.
Writes src/art/people/<nam|nu>.bin, .webp (colours) and .relief.webp (folds and shade).
Usage: python dancers.py [nam|nu] [--again]     (--again lets the clothes fall anew, three minutes each)
What it made of her also rides the vehicles: after a change to `nu` run build_vehicles.py too."""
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
from people import pose, put, skin, tris
from shape import Piece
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
STAND = {'nam': (0.955, 0.080, 1.0), 'nu': (0.982, 0.114, 0.885)}
# Her left hand on her hip: how far out, forward and above the middle of the hips, where fingers and palm point.
AKIMBO = -0.196, 0.028, 0.118, (0.62, 0.62, -0.50), (0.55, -0.80, 0.1)


def idle(H, foot):
    """Weight from one leg to the other, a look around. Eight beats."""
    n = 8
    sway, look = track(n, (0, -0.018), (4, 0.022)), track(n, (0, -12), (2.5, 10), (5.5, 2))
    def at(b):
        breath = np.sin(2 * np.pi * b / 4)
        x = sway(b)
        return dict(hip=(x, 0, H - 0.012 - 0.004 * abs(x) / 0.02), lean=(1, 1, 0.6 * breath), hips=(0, -60 * x), twist=(0, 90 * x), head=2 + breath, look=look(b), tilt=0,
                    hands={s: hand(k * 0.242 + x * 0.6, 0.045, H - 0.072 + 0.004 * breath, (k * 0.05, 0.14, -1), (-k, 0.1, 0)) for s, k in SIDE.items()},
                    feet={'L': ((-0.118, -0.02, foot), (-0.22, 1, 0), (0, 0, 1)), 'R': ((0.122, 0.03, foot), (0.28, 1, 0), (0, 0, 1))}, elbow=(0.3, -1, -0.2), curl=(24, 30, 22))
    return n, at


def cool(H, foot):
    """One hand on the hip."""
    n, base = idle(H, foot)
    def at(b):
        p = base(b)
        x = p['hip'][0]
        p['hands'] = {'L': hand(-0.192 + x, 0.055, H + 0.045, (0.80, 0.35, -0.45), (0.45, -1, 0.1)), 'R': p['hands']['R']}
        p['elbow'] = {'L': (1.0, -0.55, 0.0), 'R': (0.3, -1, -0.2)}
        p['twist'] = (4, p['twist'][1])
        return p
    return n, at


def poised(H, foot, hip=0.0):
    """Her weight on one leg and that hip out, the other knee forward, shoulders back; she sways a little and looks around. Eight beats.
    hip: 1 puts a hand on it."""
    n = 8
    sway, look = track(n, (0, 0.034), (4, 0.046)), track(n, (0, -9), (2.5, 14), (5.5, 4))
    def at(b):
        breath = np.sin(2 * np.pi * b / 4)
        x = sway(b)
        out = (x - 0.034) / 0.012
        rest = {s: hand(k * 0.238 + x * 0.7, 0.020, H - 0.020 + 0.004 * breath, (k * 0.04, 0.10, -1), (-k, 0.25, 0)) for s, k in SIDE.items()}
        out_, ahead, above, *turn = AKIMBO
        akimbo = hand(x - out_, ahead, H + above + 0.003 * breath, *(np.array(q) * (-1, 1, 1) for q in turn))
        return dict(hip=(x, 0, H - 0.010), lean=(-1, -2, -1.5 + 0.6 * breath), hips=(-10, -6.5 - 1.5 * out), twist=(6, 10 + 2 * out), head=1 + breath, look=look(b) + 5, tilt=-4,
                    hands={'L': rest['L'], 'R': akimbo if hip else rest['R']}, elbow={'L': (0.35, -1, -0.2), 'R': (1.0, -0.65, 0.0) if hip else (0.35, -1, -0.2)},
                    feet={'L': ((-0.112, 0.085, foot), (-0.34, 1, 0), (0, 0, 1)), 'R': ((0.070, -0.035, foot), (0.20, 1, 0), (0, 0, 1))}, curl=(20, 26, 20), knee=(-0.12, 1, 0.1))
    return n, at


def ready(H, foot, hip=(-0.192, 0.055, 0.045, (0.80, 0.35, -0.45), (0.45, -1, 0.1))):
    """An arm goes up: I am in. Two beats."""
    n = 2
    def at(b):
        up = 0.5 - 0.5 * np.cos(2 * np.pi * b)
        dip = beat_dip(b, 0.022)
        return dict(hip=(0.012, 0, H - 0.012 + dip), lean=(-2, -1, -1), hips=(-4, 2), twist=(8, -5), head=-5, look=6, tilt=3,
                    hands={'R': hand(0.285, 0.060, H + 0.94 + 0.060 * up, (-0.10, 0.02, 1), (0.1, 1, 0)), 'L': hand(*hip[:2], H + hip[2] + dip, *hip[3:])},
                    feet={'L': ((-0.135, -0.03, foot), (-0.25, 1, 0), (0, 0, 1)), 'R': ((0.130, 0.05, foot), (0.25, 1, 0), (0, 0, 1))}, elbow={'L': (1.0, -0.55, 0.0), 'R': (1, 0.2, -0.3)}, curl=(82, 88, 60))
    return n, at


def dance(H, foot, hip=(-0.205, 0.060, 0.050, (0.80, 0.35, -0.45), (0.45, -1, 0.1))):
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
    up = hand(0.43, 0.120, H + 0.90, (0.42, 0.10, 1), (0.2, 1, -0.2))
    down = hand(-0.16, 0.300, H + 0.03, (-0.55, 0.45, -0.75), (-0.5, -0.6, 0.2))
    ring = {'L': hand(-0.07, 0.30, H + 0.32, (0.9, 0.35, 0), (0, -0.2, -1)), 'R': hand(0.07, 0.30, H + 0.32, (-0.9, 0.35, 0), (0, -0.2, -1))}
    arm = {
        'R': hands_track(n, (0, low('R', 1, 0.02, 0.32, 0.20)), (2, low('R', 1, 0.44, 0.06, 0.13)), (4, low('R', 1, 0.05, 0.32, 0.22)), (5, wide['R']), (6, clap['R']), (7, wide['R']), (7.75, clap['R']), (8.5, ring['R']), (11.5, ring['R']), (13, up), (14, down), (15, up)),
        'L': hands_track(n, (0, low('L', -1, -0.44, 0.06, 0.13)), (2, low('L', -1, -0.02, 0.32, 0.20)), (4, low('L', -1, -0.40, 0.08, 0.15)), (5, wide['L']), (6, clap['L']), (7, wide['L']), (7.75, clap['L']), (8.5, ring['L']), (11.5, ring['L']), (12.75, waist['L']), (15, waist['L'])),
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
    'nam': dict(idle=idle, cool=cool, ready=ready, dance=dance),
    'nu': dict(idle=poised, cool=partial(poised, hip=1), ready=partial(ready, hip=AKIMBO), dance=partial(dance, hip=AKIMBO)),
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
    """Three joints and their shares for every corner of the clothes, from the nearest skin."""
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
    arms = {s: [put(M[h.names.index(f'{b}.{s}')], h.head(f'{b}.{s}')) for b in ('upperarm01', 'lowerarm01', 'wrist')] for s in 'LR'}
    out = []
    for p in pieces:
        # A surface that was cut open for its picture has corners that lie on top of each other: they have to move as one.
        _, first, same = np.unique(np.round(p.v / 1e-5), axis=0, return_index=True, return_inverse=True)
        same = same.ravel()
        p = Piece(p.v[first], same[p.f], p.n[first], p.mat, p.part)
        if p.part == 6 and p.mat != 'skin':
            w = np.zeros((len(p.v), len(JOINTS)), np.float32)
            w[:, JOINTS.index('head')] = 1
            if p.mat == 'hair':
                # Long hair rests on the back.
                q = np.clip((p.v[:, 2].max() - 0.12 - p.v[:, 2]) / 0.16, 0, 1) * 0.75
                w[:, JOINTS.index('head')] = 1 - q
                w[:, JOINTS.index('spine01')] = q
        else:
            # Cloth takes the mean of the skin around, not of its own corners: those are far apart, and layers have to move alike.
            cloth = p.mat != 'skin'
            d, i = tree.query(p.v, k=64 if cloth else 8)
            k = np.exp(-(d ** 2 - d[:, :1] ** 2) / (2 * 0.024 ** 2)) if cloth else 1 / (d + 0.004) ** 2
            w = (W[body[i]] * (k / k.sum(1, keepdims=True))[..., None]).sum(1)
            if p.mat in ('jacket', 'jeans', 'zip', 'alloy'):
                # A hem next to a hand still belongs to the body.
                for s, (a, b, c) in arms.items():
                    near = np.clip((0.125 - np.minimum(to_line(p.v, a, b), to_line(p.v, b, c))) / 0.045, 0, 1)
                    for q in ('upperarm01', 'lowerarm01', 'wrist'):
                        w[:, JOINTS.index(f'{q}.{s}')] *= near * near * (3 - 2 * near)
                    # Sleeves and cuffs end before the wrist and do not follow the hand.
                    w[:, JOINTS.index(f'lowerarm01.{s}')] += w[:, JOINTS.index(f'wrist.{s}')]
                    w[:, JOINTS.index(f'wrist.{s}')] = 0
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


def in_front(h, poses, room=0.050):
    """How much further forward the hands have to be, per frame and side, for them and the forearms to pass in front of the chest.
    room: what the clothes on both take up."""
    x, y, z = h.v[(body := np.unique(h.groups['body']))].T
    # Not the hips: a hand may rest on them.
    ahead = Piece(h.v, tris(h.groups['body'])).n[body, 1] > 0.5
    chest = body[(np.abs(x) < 0.17) & ahead & (z > h.head('spine04')[2]) & (z < h.head('neck01')[2] - 0.03)]
    arm = {s: body[x * k > abs(h.head('lowerarm01.R')[0]) + 0.05] for s, k in SIDE.items()}
    out = np.zeros((len(poses), 2))
    for i, p in enumerate(poses):
        M = pose(h, **p)
        front = skin(h, M, chest)
        for j, s in enumerate('LR'):
            q = skin(h, M, arm[s])
            d, near = cKDTree(front[:, [0, 2]]).query(q[:, [0, 2]], k=3)
            deep = front[near, 1].max(1) + room - q[:, 1]
            out[i, j] = np.where((d[:, 0] < 0.02) & (deep < 0.25), deep, 0).max(initial=0)
    return out


def forward(p, by):
    return dict(p, hands={s: ((x, y + by[j], z), *turn) for j, (s, ((x, y, z), *turn)) in enumerate(sorted(p['hands'].items()))})


def clip(h, M0, make, H, foot, reach, game, chest=False):
    """Frames x joints x 7: how each joint moves what was modelled in the neutral pose, in the game's axes. chest: hands must not pass
    through it."""
    beats, at = make(H, foot)
    n = int(round(beats * 60 / BPM * FPS))
    poses = [scaled(at(f * beats / n), H, reach) for f in range(n)]
    if chest:
        # They give way a little before and after they have to.
        for _ in range(3):
            by = in_front(h, poses)
            by = gaussian_filter1d(maximum_filter1d(by, 7, axis=0, mode='wrap'), 2.0, axis=0, mode='wrap')
            poses = [forward(p, q) for p, q in zip(poses, by)]
        print('hands still in the way, mm:', np.round(in_front(h, poses, 0.030).max(0) * 1000))
    inv = {j: np.linalg.inv(M0[h.names.index(j)]) for j in JOINTS}
    out = np.empty((n, len(JOINTS), 7))
    for f in range(n):
        M = pose(h, **poses[f])
        for k, j in enumerate(JOINTS):
            S = game @ M[h.names.index(j)] @ inv[j] @ game.T
            q = quaternion(S[:3, :3])
            if f and q @ out[f - 1, k, :4] < 0:
                q = -q
            out[f, k] = np.r_[q, S[:3, 3]]
    return out


def worn(name, **how):
    """The figure of the last build in another pose, as its skeleton carries it: the bare body, its matrices, and
    {piece: corners, triangles, corners as they were built}."""
    kept = pickle.loads((CACHE / f'light-{name}.pkl').read_bytes())
    h = body(name)
    M = pose(h, **how)
    S = np.array([M[h.names.index(j)] @ np.linalg.inv(kept['M0'][h.names.index(j)]) for j in JOINTS])
    out, at = {}, 0
    for k, v, f in kept['pieces']:
        j, w = (kept[q][at:at + len(v)] for q in ('joints', 'shares'))
        p = np.einsum('nkij,nj->nki', S[j], np.c_[v, np.ones(len(v))])[..., :3]
        out[k] = (p * (w / 255)[..., None]).sum(1), f, v
        at += len(v)
    return h, M, out


def build(male, again=False):
    name = 'nam' if male else 'nu'
    H, foot, reach = STAND[name]
    h, M0, low, colour, relief, light = figure(male, scaled(neutral(H, foot), H, reach), again)
    j, w = weights(h, M0, [Piece(L.v, L.f, L.n, L.mat, L.part) for L in low])
    (CACHE / f'light-{name}.pkl').write_bytes(pickle.dumps(dict(M0=M0, joints=j, shares=w, pieces=[(L.name, L.v, L.f) for L in low])))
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
        c = clip(h, M0, make, H, foot, reach, game, not male and k == 'dance')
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
