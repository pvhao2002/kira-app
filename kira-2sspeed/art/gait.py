"""How people go about in the street: they walk, run, wave, talk, look at a phone and sit. The movements are written like those of
dancers.py, for anybody whose hips are H and whose ankles are `foot` high, and made into clips for one body by `clips`.
Usage: python gait.py [nam nu khoa akari]     writes src/art/people/<who>.walk.bin for those who drive"""
import pickle
import sys

import numpy as np
from scipy.interpolate import PchipInterpolator

import dancers
from dancers import SIDE, carried, hand, quaternion, scaled
from pack import pack, planes, to_game
from people import pose
from tools import CACHE, OUT

# Frames per second: what goes slowly needs few.
QUICK, SLOW = 20, 8
BALL = 0.13                     # metres from the ankle to the ball of the foot


def cycle(keys):
    """A smooth line through (phase, value ...) keys that begins again at 1."""
    k = np.array(keys, float)
    t = np.r_[k[-3:, 0] - 1, k[:, 0], k[:3, 0] + 1]
    line = PchipInterpolator(t, np.r_[k[-3:, 1:], k[:, 1:], k[:3, 1:]])
    return lambda p: line(p % 1)


def step(k, y, up, turned, foot, wide, toes):
    """A foot of side k: how far in front, how far off the ground and how far the heel is up, in degrees; below 0 the toes are."""
    a = np.radians(turned)
    ahead, high = (BALL * (1 - np.cos(a)), BALL * np.sin(a)) if turned > 0 else (0.0, -0.05 * np.sin(a))
    return (k * wide, y + ahead, foot + up + high), (np.sin(np.radians(k * toes)), np.cos(a), -np.sin(a)), (0, np.sin(a), np.cos(a))


def walking(seconds=1.0, reach=0.31, swing=0.17, wide=0.075, bounce=0.016, hips_=4.0, stand=0.60, arms=0.262):
    """Two steps. reach: how far a foot comes down in front of the hips and leaves the ground behind them, for legs of 90 cm."""
    def make(H, foot):
        k = (H - foot) / 0.90
        a = reach * k
        line = cycle([(0.00, a, 0, -17), (0.10, a - 2 * a * 0.10 / stand, 0, 0), (0.22, a - 2 * a * 0.22 / stand, 0, 0), (0.36, a - 2 * a * 0.36 / stand, 0, 3), (0.48, a - 2 * a * 0.48 / stand, 0, 15),
                      (stand, -a, 0.004, 38), (stand + 0.12, -a * 0.50, 0.050, 40), (stand + 0.25, a * 0.55, 0.050, 6), (0.95, a * 1.03, 0.022, -18)])

        def at(q):
            feet = {}
            for s, x in SIDE.items():
                y, up, turned = line(q + (0 if x > 0 else 0.5))
                feet[s] = step(x, float(y), float(up) * k, float(turned), foot, wide * k, 7)
            c, d = np.cos(2 * np.pi * (q - 0.03)), np.sin(2 * np.pi * (q - 0.03))
            hands, elbow = {}, {}
            for s, x in SIDE.items():
                # An arm goes with the leg of the other side, a little late, and bends when it comes forward.
                f = -np.cos(2 * np.pi * (q - 0.07)) * x
                y = 0.055 + swing * f
                hands[s] = hand(x * (arms - 0.012 * f), y, H - 0.040 + 0.055 * max(f, 0) + 0.015 * f * f, (-x * 0.06, 0.20 + 0.42 * f, -1), (-x, 0.05, 0))
                elbow[s] = (0.42, -1, -0.1)
            return dict(hip=(0.020 * d * k, 0, H - 0.026 - bounce * np.cos(4 * np.pi * (q - 0.06))), lean=(1.5, 0.5, 0), hips=(6 * c, -hips_ * d), twist=(-13 * c, hips_ * 1.25 * d), head=1, look=6.5 * c, tilt=0,
                        hands=hands, elbow=elbow, feet=feet, curl=(30, 40, 28), knee=(0.03, 1, 0.1))
        return seconds, QUICK, at, 2 * a / stand
    return make


def running(seconds=0.70, wide=0.055):
    def make(H, foot):
        k, stand = (H - foot) / 0.90, 0.34
        a, b = 0.30 * k, -0.46 * k
        line = cycle([(0.00, a, 0, -4), (0.08, a + (b - a) * 0.08 / stand, 0, 2), (0.20, a + (b - a) * 0.20 / stand, 0, 12), (stand, b, 0.012, 52), (stand + 0.10, b * 1.10, 0.20, 78),
                      (stand + 0.24, b * 0.35, 0.36, 72), (stand + 0.40, a * 0.95, 0.24, 24), (stand + 0.52, a * 1.45, 0.11, -4), (0.96, a * 1.12, 0.025, -8)])

        def at(q):
            feet = {}
            for s, x in SIDE.items():
                y, up, turned = line(q + (0 if x > 0 else 0.5))
                feet[s] = step(x, float(y), float(up) * k, float(turned), foot, wide * k, 5)
            c = np.cos(2 * np.pi * (q - 0.02))
            hands = {}
            for s, x in SIDE.items():
                f = -np.cos(2 * np.pi * (q - 0.05)) * x
                hands[s] = hand(x * (0.255 - 0.065 * max(f, 0)), 0.085 + 0.235 * f, H + 0.170 + 0.125 * f, (-x * 0.22 * max(f, 0) - x * 0.05, 0.95, 0.35 + 0.35 * f), (-x, 0.0, 0.1))
            return dict(hip=(0.010 * np.sin(2 * np.pi * q) * k, 0, H - 0.050 + 0.030 * np.cos(4 * np.pi * (q - 0.44))), lean=(7, 3, 2), hips=(8 * c, 0), twist=(-19 * c, 0), head=-7, look=9 * c, tilt=0,
                        hands=hands, elbow={s: (0.40, -1, -0.15) for s in SIDE}, feet=feet, curl=(72, 84, 56), knee=(0.03, 1, 0.15))
        return seconds, QUICK, at, (a - b) / stand
    return make


def leaping(H, foot):
    """Off the ground, one knee up."""
    def at(q):
        w = 0.01 * np.sin(2 * np.pi * q)
        return dict(hip=(0, 0, H - 0.02), lean=(5, 1, 0), hips=(6, 0), twist=(-12, 0), head=-2, look=4,
                    hands={'R': hand(0.42, 0.10 + w, H + 0.20, (0.35, 0.65, -0.35), (-0.4, 0, -1)), 'L': hand(-0.40, 0.26 - w, H + 0.28, (-0.25, 0.8, 0.1), (0.4, 0, -1))},
                    elbow={s: (0.8, -1, -0.2) for s in SIDE}, feet={'R': step(1, 0.20, 0.30, 18, foot, 0.08, 5), 'L': step(-1, -0.22, 0.12, 50, foot, 0.08, 5)}, curl=(26, 34, 24), knee=(0.05, 1, 0.3))
    return 0.8, SLOW, at, 0


def upright(H, foot, x=0.0, breath=0.0, nod=4, look=0.0, turned=0.0):
    """Stands at ease, the weight over the right leg where x is positive."""
    return dict(hip=(x, 0, H - 0.013), lean=(0, -1, -2 + 0.7 * breath), hips=(-4 + turned, -45 * x), twist=(6 - 0.5 * turned, 72 * x), head=nod + 0.6 * breath, look=look, tilt=0,
                feet={'L': ((-0.130, 0.050, foot), (-0.30, 1, 0), (0, 0, 1)), 'R': ((0.118, -0.035, foot), (0.34, 1, 0), (0, 0, 1))}, curl=(38, 48, 34), knee=(0.08, 1, 0.1))


def hanging(H, x, k, breath=0.0):
    return hand(k * 0.268 + x * 0.6, 0.050, H - 0.040 + 0.004 * breath, (-k * 0.02, 0.22, -1), (-k, -0.05, 0))


def standing(H, foot):
    def at(q):
        breath, x = np.sin(4 * np.pi * q), 0.022 * np.sin(2 * np.pi * q)
        return dict(upright(H, foot, x, breath, look=14 * np.sin(2 * np.pi * q + 1.2)), hands={s: hanging(H, x, k, breath) for s, k in SIDE.items()}, elbow=(0.46, -0.95, -0.1))
    return 5, SLOW, at, 0


def talking(H, foot):
    """One hand explains, the other hangs."""
    def at(q):
        a, b = np.sin(2 * np.pi * q), np.sin(6 * np.pi * q + 0.6)
        x = 0.018 + 0.006 * a
        out = hand(0.215 + 0.055 * b, 0.285 + 0.030 * a, H + 0.165 + 0.050 * np.sin(4 * np.pi * q), (0.15 + 0.25 * b, 0.90, 0.35), (-0.55, 0.0, 0.80))
        return dict(upright(H, foot, x, a, nod=4 + 3 * b, look=7 * a), hands={'R': out, 'L': hanging(H, x, -1)}, elbow={'R': (0.55, -0.8, -0.6), 'L': (0.46, -0.95, -0.1)}, curl=(20, 26, 18))
    return 4, SLOW, at, 0


def reading(H, foot):
    """Looks at a phone in the right hand."""
    def at(q):
        a = np.sin(2 * np.pi * q)
        x = 0.020 + 0.003 * a
        return dict(upright(H, foot, x, a, nod=20 + a, look=3), hands={'R': hand(0.085, 0.285, H + 0.275 + 0.004 * a, (-0.25, 0.55, 0.78), (-0.35, -0.75, 0.50)), 'L': hanging(H, x, -1)},
                    elbow={'R': (0.6, -0.5, -1), 'L': (0.46, -0.95, -0.1)}, curl=(40, 52, 32))
    return 3, SLOW, at, 0


def waving(H, foot):
    def at(q):
        a = np.sin(4 * np.pi * q)
        x = 0.022
        return dict(upright(H, foot, x, a, nod=0, look=2), tilt=3, hands={'R': hand(0.385 + 0.070 * a, 0.170, H + 0.690, (0.02 + 0.34 * a, 0.06, 1), (0, 1, 0.05)), 'L': hanging(H, x, -1)},
                    elbow={'R': (1, -0.1, -0.6), 'L': (0.46, -0.95, -0.1)}, curl=(6, 8, 6))
    return 1.2, 15, at, 0


def sitting(seat, ahead):
    """On something `seat` high; feet that far in front of the hips."""
    def make(H, foot):
        def at(q):
            a = np.sin(2 * np.pi * q)
            k = (H - foot) / 0.90
            z = seat + 0.090 * k
            return dict(hip=(0, 0, z), lean=(8, 5, 5 + a), hips=(0, 0), twist=(5 * a, 0), head=-3, look=16 * a, tilt=0,
                        hands={s: hand(x * 0.155, 0.300 * k + (0.03 if x > 0 else 0), z + 0.115 + max(0, 0.46 - seat) * 0.25, (-x * 0.35, 0.9, -0.25), (0, 0.1, -1)) for s, x in SIDE.items()}, elbow=(0.9, -0.6, -0.1),
                        feet={s: ((x * 0.125 * k, (ahead + 0.04 * x) * k, foot), (x * 0.30, 1, 0), (0, 0, 1)) for s, x in SIDE.items()}, curl=(24, 34, 24), knee=(0.16, 1, 1.4))
        return 5, 5, at, 0
    return make


STREET = dict(walk=walking(), stand=standing, talk=talking, phone=reading, wave=waving, low=sitting(0.30, 0.30), bench=sitting(0.46, 0.40))
# Women put one foot nearly in front of the other and carry their arms closer.
LADIES = dict(STREET, walk=walking(1.0, 0.29, 0.145, 0.045, 0.014, 6.0, arms=0.236))
DRIVER = dict(nam=dict(walk=walking(0.90, 0.355, 0.20), run=running(), leap=leaping, wave=waving, bench=sitting(0.46, 0.40)))
DRIVER['nu'] = dict(DRIVER['nam'], walk=walking(0.88, 0.335, 0.170, 0.045, 0.016, 6.5, arms=0.245))


def clip(h, M0, make, H, foot, reach):
    """Frames x joints x 7 in the game's axes, see dancers.clip; frames per second, and how many metres one round takes them."""
    game = np.zeros((4, 4))
    game[:3, :3], game[3, 3] = to_game(np.eye(3)).T, 1
    seconds, fps, at, metres = make(H, foot)
    n = int(round(seconds * fps))
    out = np.empty((n, len(dancers.JOINTS), 7))
    for f in range(n):
        p = at(f / n)
        for k, S in enumerate(carried(h, M0, pose(h, **scaled(p, H, reach)))):
            S = game @ S @ game.T
            q = quaternion(S[:3, :3])
            out[f, k] = np.r_[-q if f and q @ out[f - 1, k, :4] < 0 else q, S[:3, 3]]
    return out, n / seconds, metres


def clips(h, M0, moves, H, foot, reach):
    """Tables and their list for the head of a file: name, frames, frames a second, metres a round."""
    tables, head = {}, []
    for k, make in moves.items():
        c, fps, metres = clip(h, M0, make, H, foot, reach)
        head.append([k, len(c), round(float(fps), 3), round(float(metres), 3)])
        q = np.concatenate([np.round(c[..., :4] * 32767), np.round(c[..., 4:] * 8192)], -1).reshape(len(c), -1)
        tables[k] = np.frombuffer(planes(q, 16), np.uint8)
    return tables, head


def driver(who):
    import guests
    h = pickle.loads((CACHE / f'guest-{who}.pkl').read_bytes())['h']
    H, foot, reach = guests.stand(h)
    M0 = pose(h, **scaled(dancers.neutral(H, foot), H, reach))
    tables, head = clips(h, M0, DRIVER[guests.GUESTS[who]['like']], H, foot, reach)
    path = OUT / f'people/{who}.walk.bin'
    path.write_bytes(pack({}, tables=tables, joints=len(dancers.JOINTS), clips=head))
    print(who, f'{path.stat().st_size / 1024:.0f} KB', head, flush=True)


if __name__ == '__main__':
    for q in sys.argv[1:] or ('nam', 'nu', 'khoa', 'akari'):
        driver(q)
