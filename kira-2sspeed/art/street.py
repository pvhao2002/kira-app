"""Builds one street: photographs its houses, sets everything out along the road, works out the light and writes the files
the game loads. Usage: python street.py <map id> [quick]"""
import hashlib
import json
import pickle
import sys
import time

import bpy  # before the ray tracer: both bring their own copy of Embree
import cv2
import numpy as np
from PIL import Image

import atlas
import landmarks
import plans
import props
import relief
import sky
import trees
from denoise import denoise
from facades import rgb
from pack import pack, to_game
from shape import coarse
from tools import CACHE, HERE, OUT, TRACKS

STREETS = OUT / 'streets'
FREE = {f.__name__: f for f in (props.turtle_tower, props.the_huc, props.tran_quoc, props.water_tower, props.pylon, props.but_tower)}
# Seen from far away and at 150 km/h.
LARGER = {'turtle_tower': 1.6, 'tran_quoc': 1.45}
CELLS = 8      # the cut-out picture is 2 x 1 squares; trees use the left one


class Road:
    def __init__(s, t):
        s.id, s.L, s.pads = t['id'], t['length'], t['pads']
        s.p = np.c_[-np.array(t['x']), np.array(t['z']), np.array(t['y'])]
        s.hw, s.k, s.n = np.array(t['hw']), np.array(t['k']), len(t['x'])
        s.ds = s.L / s.n
        d = np.roll(s.p, -1, 0) - np.roll(s.p, 1, 0)
        s.t = d[:, :2] / np.linalg.norm(d[:, :2], axis=1, keepdims=True)
        s.corners = s.find_corners()

    def lerp(s, a, q):
        q = np.asarray(q, float) / s.ds % s.n
        i = np.floor(q).astype(int) % s.n
        f = (q - np.floor(q))
        f = f[..., None] if a.ndim > 1 else f
        return a[i] * (1 - f) + a[(i + 1) % s.n] * f

    def dir(s, q):
        t = s.lerp(s.t, q)
        return t / np.linalg.norm(t, axis=-1, keepdims=True)

    def at(s, q, d, h=0.0):
        """Point at q metres, d metres to the right."""
        t, p = s.dir(q), s.lerp(s.p, q).copy()
        p[..., 0] += t[..., 1] * d
        p[..., 1] -= t[..., 0] * d
        p[..., 2] += h
        return p

    def width(s, q):
        return s.lerp(s.hw, q)

    def bend(s, q):
        return s.lerp(s.k, q)

    def find_corners(s):
        """(start, end, radius, turn) of every bend sharper than 90 m."""
        on = np.abs(s.k) > 1 / 90
        i0 = int(np.argmin(on))
        out, i = [], 0
        while i < s.n:
            j = (i0 + i) % s.n
            if on[j]:
                m = i
                while on[(i0 + m) % s.n] and np.sign(s.k[(i0 + m) % s.n]) == np.sign(s.k[j]):
                    m += 1
                idx = (i0 + np.arange(i, m)) % s.n
                turn = s.k[idx].sum() * s.ds
                if abs(turn) > 0.5:
                    out.append(((i0 + i) * s.ds % s.L, (i0 + m) * s.ds % s.L, 1 / np.abs(s.k[idx]).max(), turn))
                i = m
            else:
                i += 1
        return sorted(out)

    def near(s, x, y, ignore, span=40):
        """Distance to the edge of any part of the road that is not within `span` metres of `ignore`."""
        q = np.arange(s.n) * s.ds
        gap = np.abs((q - ignore + s.L / 2) % s.L - s.L / 2)
        d = np.hypot(s.p[:, 0] - x, s.p[:, 1] - y) - s.hw
        return d[gap > span].min() if (gap > span).any() else 1e9


def turn_to(v):
    """Angle that turns local +y into direction v."""
    return float(np.arctan2(-v[0], v[1]))


def spin(v, a):
    c, s = np.cos(a), np.sin(a)
    return np.c_[v[:, 0] * c - v[:, 1] * s, v[:, 0] * s + v[:, 1] * c, v[:, 2]]


class Street:
    def __init__(s, road, plan, seed):
        s.r, s.plan, s.rng = road, plan, np.random.default_rng(seed)
        s.pave = plan['pave']
        s.fronts, s.trees, s.props, s.cards, s.marks, s.free, s.towers = [], [], [], [], [], [], []
        s.blocked = []      # (centre, axis along the front, half width, metres in front, metres behind)
        s.views = []        # (centre, axis along the front, half width, metres in front, bend from, bend to, its outer side, which mark)

    def kind(s, side, q):
        f = (q % s.r.L) / s.r.L
        for a, b, k in s.plan['left' if side < 0 else 'right']:
            if a <= f < b:
                return k
        return 'houses'

    def free_at(s, p, margin=0.0):
        for c, u, half, front, back in s.blocked:
            d = p[:2] - c
            a, b = d @ u, d @ np.array([-u[1], u[0]])
            if abs(a) < half + margin and -back - margin < b < front + margin:
                return False
        return True

    def in_view(s, p, q, side, share=1.0):
        """Whether something at p, q metres along the lap, would hide the landmark at the end of the road, or the middle `share` of it."""
        for c, x, half, deep, q0, q1, outer, _ in s.views:
            d = p[:2] - c
            if side == outer and (q - q0) % s.r.L < (q1 - q0) % s.r.L and abs(d @ x) < half * share and 0 < d @ np.array([-x[1], x[0]]) < deep:
                return True
        return False

    # --- landmarks first: they claim their ground
    def place_marks(s):
        r = s.r
        for name, how, *a in s.plan['marks']:
            f = landmarks.ALL[name]()
            f.skyline = True
            if how == 'corner':
                q0, q1, rad, turn = r.corners[a[0]]
                aim = a[2] if len(a) > 2 else q0
                t = r.dir(aim)
                # Straight on where the road turns away, as seen from `aim`.
                p0 = r.at(aim, 0.0)
                reach = 0
                for q in np.arange(q0, q1 if q1 > q0 else q1 + r.L, 2.0):
                    e = r.at(q, np.sign(turn) * (r.width(q) + s.pave))
                    if abs((e[:2] - p0[:2]) @ np.array([t[1], -t[0]])) < f.w / 2:
                        reach = max(reach, (e[:2] - p0[:2]) @ t)
                c = p0[:2] + t * (reach + a[1])
                y = -t
                z = p0[2]
                where = (q0 + 0.5 * ((q1 - q0) % r.L)) % r.L
                plaza = a[1] + 6
                # Whoever comes down the road sees all of it: no house in front.
                s.views.append((c, np.array([y[1], -y[0]]), f.w / 2, reach + a[1], q0 - 4, q1, np.sign(turn), len(s.marks)))
            else:      # beside the road, at a share of the lap
                q = a[0] * r.L
                e = r.at(q, r.width(q) + s.pave + a[1])
                t = r.dir(q)
                y = np.array([-t[1], t[0]])      # it stands on the right and looks left
                c, z, where, plaza = e[:2], e[2], q, a[1] + 3
            x = np.array([y[1], -y[0]])
            s.marks.append(dict(front=f, p=np.array([*(c - x * f.w / 2), z]), a=turn_to(y), s=where))
            s.blocked.append((c, x, f.w / 2 + 3, plaza, 16))
        for name, how, *a in s.plan.get('free', []):
            q = a[0] * r.L if how != 'centre' else r.corners[a[0]][0]
            t = r.dir(q)
            right = np.array([t[1], -t[0]])
            if how == 'on':
                p, ang = r.at(q, 0.0), turn_to(t)
            elif how == 'centre':      # the middle of a bend
                q0, q1, rad, turn = r.corners[a[0]]
                q = (q0 + 0.5 * ((q1 - q0) % r.L)) % r.L
                p, ang = r.at(q, -np.sign(turn) * rad * 0.97), 0.0
                s.blocked.append((p[:2], np.array([1.0, 0]), 15, 15, 15))
            elif how == 'shore':      # starts at the kerb on the left and runs out over the water
                p, ang = r.at(q, -(r.width(q) + s.pave + 0.2)), turn_to(-right)
            else:
                sd = 1 if how == 'off' else -1
                p, ang = r.at(q, sd * (r.width(q) + s.pave + a[1])), turn_to(-sd * right) if name in ('tran_quoc',) else s.rng.uniform(0, 6.28) if name == 'swan' else turn_to(t)
                p[2] = -1.0 if name in ('swan', 'river_bus', 'sampan') else -0.6
            s.free.append(dict(name=name, p=p, a=ang, s=q))

    def place_houses(s, sizes):
        r, plan = s.r, s.plan
        n = len(plan['fronts'])
        wide_any = {i for i in range(n) if sizes[i][0] > 9 and plan['fronts'][i] is not plans.rampart}
        for side in (-1, 1):
            q, last = 0.0, []
            while q < r.L - 1:
                kind = s.kind(side, q)
                if kind not in ('houses', 'wall'):
                    q += 4
                    continue
                tight = r.bend(q + 4) * side > 1 / 120 or r.bend(q + 10) * side > 1 / 120
                fit = [i for i in range(n) if plan['fronts'][i] is not plans.rampart and not (tight and i in wide_any)]
                choices = [i for i in fit if i not in last] or fit
                w8 = np.array([(0.55 if i in wide_any else 1.0) for i in choices])
                i = int(s.rng.choice(choices, p=w8 / w8.sum())) if kind == 'houses' else [j for j in range(n) if plan['fronts'][j] is plans.rampart][0]
                # Where that one does not fit, a narrower one may.
                slim = sorted((j for j in fit if sizes[j][0] < sizes[i][0] - 1), key=lambda j: -sizes[j][0])
                for j in [i] + (slim[:1] + slim[-1:] if kind == 'houses' else []):
                    e, house = s.house_at(q, side, sizes[j])
                    if e > r.L + 0.6 * (e - q):
                        q = r.L
                        break
                    if house:
                        tint = np.clip(s.rng.normal(1.0, 0.045, 3) * s.rng.uniform(0.90, 1.05), 0.75, 1.1)
                        s.fronts.append(dict(i=j, tint=tint, **house))
                        last = (last + [j])[-min(5, n - 4):]
                        q = e + 0.05
                        break
                else:
                    q += 2.0

    def house_at(s, q, side, size):
        """A house whose front begins q metres along the lap: where it ends, and where it stands unless something is in the way."""
        r = s.r
        w, _, deep = size
        a = r.at(q, side * (r.width(q) + s.pave))
        e = q
        while e < q + 80:
            e += 0.5
            b = r.at(e, side * (r.width(e) + s.pave))
            if np.hypot(*(b[:2] - a[:2])) >= w:
                break
        at = (q + e) / 2
        mid = (a + b) / 2
        u = (b[:2] - a[:2]) / np.hypot(*(b[:2] - a[:2]))      # along the road
        y = -side * np.array([u[1], -u[0]])                   # towards the road
        ok = s.free_at(mid - np.array([*(y * 4), 0]), 1.0) and s.free_at(a, 0.5) and s.free_at(b, 0.5) and not any(s.in_view(p, at, side) for p in (a, mid, b))
        for back in (deep, deep * 0.5):
            c = mid[:2] - y * back
            ok = ok and r.near(*c, at, 45) >= 3.0 and r.near(*mid[:2], at, 45) >= s.pave * 0.6
        o = a if side > 0 else b      # local x runs forwards on the right, backwards on the left
        return e, dict(p=np.array([o[0], o[1], min(a[2], b[2])]), a=turn_to(y), s=at % r.L, mid=mid[:2] - y * 6) if ok else None

    def close_squares(s, sizes):
        """Houses in line with a landmark at the end of a road, left and right of it, so that nobody looks past it into nothing."""
        lined = np.array([f['mid'] for f in s.fronts])
        narrow = [i for i in range(len(s.plan['fronts'])) if sizes[i][0] < 9 and s.plan['fronts'][i] is not plans.rampart]
        for c, x, half, *_, n in s.views:
            m = s.marks[n]
            y = np.array([-x[1], x[0]])
            for way in (-1, 1):
                out, last = half + 2.0, []
                while out < half + 75:
                    i = int(s.rng.choice([j for j in narrow if j not in last] or narrow))
                    w, h, deep = sizes[i]
                    mid = c + x * way * (out + w / 2)
                    corners = [mid + x * a + y * b for a in (-w / 2, w / 2) for b in (0.5, -deep)]
                    if min(s.r.near(*q, 0, -1) for q in corners) < s.pave - 1 or np.hypot(*(lined - mid + y * 6).T).min() < 12:
                        break
                    s.fronts.append(dict(i=i, p=np.array([*(mid - x * w / 2), m['p'][2]]), a=turn_to(y), s=m['s'], tint=np.clip(s.rng.normal(0.98, 0.04, 3), 0.75, 1.1), mid=mid))
                    last = (last + [i])[-3:]
                    out += w + 0.05

    def place_trees(s):
        r, plan = s.r, s.plan
        def species(options):
            names, w = zip(*options)
            return names[int(s.rng.choice(len(names), p=np.array(w) / sum(w)))]
        for side in (-1, 1):
            q = s.rng.uniform(4, 9)
            while q < r.L - 3 and plan['gap']:
                kind = s.kind(side, q)
                shore = kind in ('lake', 'river')
                opts = plan.get('shore', plan['trees']) if shore else plan['trees']
                for row in range(plan.get('rows', 1) if not shore else 1):
                    name = species(opts)
                    d = r.width(q) + (s.pave - 1.7 if shore else 1.75 + row * 4.4)
                    p = r.at(q + s.rng.uniform(-1, 1), side * d)
                    hidden = any(s_ == side and a <= (q % r.L) / r.L < b for s_, a, b in plan.get('clear', []))      # a view to keep open
                    hidden = hidden or s.in_view(p, q, side, 0.35)
                    if not hidden and (name == 'cau' or not (min(q, r.L - q) < 14)):
                        k = r.bend(q) * side      # inside of a bend: keep the view open
                        if s.free_at(p, 2.0) and not (k > 1 / 60 and row == 0 and s.rng.random() < 0.6) and p[2] < 6:
                            col = None
                            if plan.get('leaf'):
                                c, w = zip(*plan['leaf'])
                                col = c[int(s.rng.choice(len(c), p=np.array(w) / sum(w)))]
                            s.trees.append(dict(kind=name, v=int(s.rng.integers(2)), p=p, a=s.rng.uniform(0, 6.28), k=s.rng.uniform(0.82, 1.12) * (0.62 if plan['pave'] < 6 else 1), s=q % r.L, tint=col))
                q += plan['gap'] * s.rng.uniform(0.75, 1.3)
        # A screen of trees behind the houses, where there are no towers.
        if not plan['towers'] and not plan.get('night'):
            for side in (-1, 1):
                q = 0.0
                while q < r.L:
                    if s.kind(side, q) in ('houses', 'wall'):
                        d = r.width(q) + s.pave + s.rng.uniform(17, 26)
                        if d < 0.85 / max(1e-6, r.bend(q) * side) or r.bend(q) * side <= 0:
                            p = r.at(q, side * d)
                            if r.near(*p[:2], q, 60) > 14 and s.free_at(p, 2):
                                s.trees.append(dict(kind=s.rng.choice(['xa-cu', 'sau']), v=0, p=p, a=s.rng.uniform(0, 6.28), k=s.rng.uniform(1.1, 1.6), s=q, tint=None, far=True))
                    q += s.rng.uniform(13, 24)

    def add(s, kind, q, d, face=None, k=1.0, tint=None, h=0.0, turn=0.0):
        """Prop at (q, d); its +y looks at the road unless `face` is given."""
        p = s.r.at(q, d, h)
        t = s.r.dir(q)
        y = -np.sign(d) * np.array([t[1], -t[0]]) if face is None else face
        s.props.append(dict(kind=kind, p=p, a=turn_to(y) + turn, k=k, tint=tint if tint is not None else 0xffffff, s=q % s.r.L))

    def card(s, cell, q, d, w, h, turn, along=None):
        p = s.r.at(q, d)
        t = s.r.dir(q)
        # They look back along the road: the side drivers see.
        y = -t if along is None else along
        s.cards.append(dict(cell=cell, p=p, a=turn_to(y) + turn, w=w, h=h, s=q % s.r.L))

    def place_props(s):
        r, plan, rng = s.r, s.plan, s.rng
        dens = plan['props']
        red = [0xb3261e, 0xc62f24, 0x1f58a8]
        for side in (-1, 1):
            # Barrier: concrete round the bends and on the bridge, crowd fence along the straights.
            q = 0.0
            while q < r.L - 1:
                curve = max(abs(r.bend(q + o)) for o in (-24, -12, 0, 12, 24))
                hard = curve > 1 / 130 or r.lerp(r.p, q)[2] > 5
                w = 2.0 if hard else 2.2
                d = side * (r.width(q) + 0.18)
                a = r.at(q, d)
                e = q + w * 0.9
                while np.hypot(*(r.at(e, side * (r.width(e) + 0.18))[:2] - a[:2])) < w:
                    e += 0.05
                b = r.at(e, side * (r.width(e) + 0.18))
                u = (b[:2] - a[:2]) / np.hypot(*(b[:2] - a[:2]))
                if hard:
                    s.props.append(dict(kind='barrier', p=a, a=turn_to(np.array([-u[1], u[0]])), k=1.0, tint=red[0], s=q, rise=float(np.arcsin(np.clip((b[2] - a[2]) / w, -1, 1)))))
                else:
                    s.cards.append(dict(cell=-1, p=a, a=turn_to(np.array([-u[1], u[0]])), w=w, h=1.12, s=q))
                q = e
            # Lamps.
            for q in np.arange(9 if side > 0 else 9 + 14, r.L - 6, 28 if plan['lamps'] != 'pole' else 24):
                p = r.at(q, side * (r.width(q) + 0.85))
                if s.free_at(p, 0) or plan['lamps'] != 'pole':
                    s.add(plan['lamps'], q, side * (r.width(q) + 0.85), k=1.0 if plan['lamps'] != 'lamp_classic' else 1.15)
            # Pavement.
            q = 6.0
            while q < r.L - 4:
                kind = s.kind(side, q)
                d0 = r.width(q)
                if r.lerp(r.p, q)[2] > 5:
                    q += 6
                    continue
                if kind in ('lake', 'river'):
                    if rng.random() < dens.get('bench', 0) * 0.35:
                        s.add('bench', q, side * (d0 + s.pave - 2.9), face=side * np.array([r.dir(q)[1], -r.dir(q)[0]]))
                    q += rng.uniform(3, 6)
                    continue
                roll = rng.random() * 6
                back = side * (d0 + s.pave - 1.35)
                for name, w in dens.items():
                    roll -= w
                    if roll < 0:
                        break
                else:
                    name = None
                p = r.at(q, back)
                if name is None or not s.free_at(p, 1):
                    q += rng.uniform(2.0, 4.0)
                    continue
                if name == 'parked':
                    m = int(rng.integers(4, 11))
                    for j in range(m):
                        s.add(['parked_sen', 'parked_loc', 'parked_ha_long'][int(rng.integers(3))], q + 0.72 * j, back, k=1.0, turn=rng.normal(np.pi, 0.08) + 0.35 * side,
                              tint=int(rng.choice([0xb3202c, 0x20242a, 0xe6e8e6, 0x1f4fa8, 0x7a8086, 0x15181c, 0x6d1a22, 0xd9d4c6])))
                    q += 0.72 * m + 1
                elif name == 'stools':
                    for j in range(int(rng.integers(2, 5))):
                        s.add('stools', q + 1.7 * j, side * (d0 + s.pave - rng.uniform(1.4, 2.9)), tint=int(rng.choice([0xc62a20, 0x1f5fb0, 0xc62a20])), turn=rng.uniform(-0.5, 0.5))
                        for _ in range(2):
                            s.card(int(rng.integers(16)), q + 1.7 * j + rng.uniform(-0.7, 0.7), side * (d0 + s.pave - rng.uniform(1.2, 3.0)), 1.0, 2.0 * rng.uniform(0.62, 0.70), rng.uniform(-0.6, 0.6))
                    q += 7
                else:
                    s.add(name, q, back if name != 'planter' else side * (d0 + 3.0), tint=int(rng.choice([0xb03024, 0x2f6b46, 0x2c5a9a, 0xe0a51e])), turn=rng.normal(0, 0.1) if name != 'planter' else 0)
                    if name == 'planter':
                        s.trees.append(dict(kind='bui', v=int(rng.integers(2)), p=r.at(q, side * (d0 + 3.0), 0.45), a=0, k=1.0, s=q, tint=None))
                    q += rng.uniform(2.5, 5)
            # Railing where the pavement ends at the water.
            q = 0.0
            while q < r.L - 1:
                if s.kind(side, q) in ('lake', 'river') and r.lerp(r.p, q)[2] < 5:
                    d = side * (r.width(q) + s.pave + 0.1)
                    a = r.at(q, d)
                    e = q + 1.4
                    while np.hypot(*(r.at(e, side * (r.width(e) + s.pave + 0.1))[:2] - a[:2])) < 2.4 and e < q + 6:
                        e += 0.05
                    b = r.at(e, side * (r.width(e) + s.pave + 0.1))
                    u = (b[:2] - a[:2]) / np.hypot(*(b[:2] - a[:2]))
                    if s.free_at(a, 0):
                        s.props.append(dict(kind='balustrade', p=a, a=turn_to(np.array([-u[1], u[0]])), k=1.0, tint=0xffffff, s=q))
                    q = e
                else:
                    q += 2.4
            # People: thick near the start and at the bends, thin elsewhere.
            q = 0.0
            while q < r.L:
                near = np.exp(-min(q, r.L - q) / 55)
                curve = np.clip(abs(r.bend(q)) * 60, 0, 1)
                rate = plan['people'] * (0.10 + 1.0 * near + 0.45 * curve)
                if rng.random() < rate and r.lerp(r.p, q)[2] < 5:
                    for _ in range(1 + int(rng.random() < near) + int(rng.random() < 0.3)):
                        c = int(rng.integers(16))
                        s.card(c, q + rng.uniform(-0.8, 0.8), side * (r.width(q) + rng.uniform(0.75, 2.6)), 1.0, 2.0 * rng.uniform(0.93, 1.05), side * rng.uniform(0.1, 0.9))
                q += 1.5

    def place_towers(s):
        r, rng = s.r, s.rng
        c = r.p[:, :2].mean(0)
        size = np.ptp(r.p[:, :2], axis=0).max() / 2
        for _ in range(4000):
            if len(s.towers) >= s.plan['towers']:
                break
            a, d = rng.uniform(0, 2 * np.pi), size * rng.uniform(0.2, 1.7) + 30
            p = c + d * np.array([np.cos(a), np.sin(a)])
            w = rng.uniform(16, 30)
            if (np.hypot(*(r.p[:, :2] - p).T) - r.hw).min() < s.pave + 24 + w * 0.8 or any(np.hypot(*(t['p'][:2] - p)) < 45 for t in s.towers) or not s.free_at(p, 34):
                continue
            i = int(np.argmin(np.hypot(*(r.p[:, :2] - p).T)))
            if s.kind(1 if np.cross([*r.t[i], 0], [*(p - r.p[i, :2]), 0])[2] < 0 else -1, i * r.ds) not in ('houses',):
                if s.id_water(p):
                    continue
            s.towers.append(dict(p=np.array([*p, 0.0]), a=rng.uniform(0, 1.57), w=w, d=rng.uniform(15, 26), h=float(rng.choice([38, 52, 66, 80, 105, 130], p=[.25, .25, .2, .15, .1, .05])), s=i * r.ds, tint=np.clip(rng.normal(1, 0.08, 3), 0.8, 1.15)))

    def id_water(s, p):
        """True when p lies over a river or lake."""
        r = s.r
        i = int(np.argmin(np.hypot(*(r.p[:, :2] - p).T)))
        side = 1 if np.cross([*r.t[i], 0], [*(p - r.p[i, :2]), 0])[2] < 0 else -1
        return s.kind(side, i * r.ds) in ('lake', 'river')

    def strings(s):
        """Lanterns or bulbs hung across the road. Returns the wires that carry them, as `cables` does."""
        kind = s.plan.get('strings')
        r, wires = s.r, []
        if not kind:
            return wires
        for q in np.arange(16, r.L - 8, 13 if kind == 'lanterns' else 10):
            w = r.width(q) + s.pave - 0.4
            a, b = r.at(q, -w, 6.4), r.at(q + s.rng.uniform(-2, 2), w, 6.4)
            for near, points, thick in ((True, 13, 0.012), (False, 5, 0.025)):
                t = np.linspace(0, 1, points)[:, None]
                wires.append((near, q, a + (b - a) * t - np.array([0, 0, 1.0]) * 4 * t * (1 - t) * 1.1, thick))
            m = 6 if kind == 'lanterns' else 0
            for j in range(m):
                u = (j + 0.5) / m
                c = a + (b - a) * u - np.array([0, 0, 1.0]) * 4 * u * (1 - u) * 1.1
                s.props.append(dict(kind='lantern', p=c, a=0.0, k=float(s.rng.uniform(0.9, 1.35)), tint=int(s.rng.choice([0xd8261c, 0xe8a21c, 0xd8261c, 0xe0562a, 0xc93a6a, 0x3f8f6a])), s=q))
        return wires


def cables(street):
    """Bundles of wires from pole to pole: (near, metres along the lap, path, radius). Seen from afar, two stand for seven."""
    r = street.r
    out = []
    ps = {}
    for p in street.props:
        if p['kind'] == 'pole':
            side = np.sign(np.cross([*r.dir(p['s']), 0], [*(p['p'] - r.at(p['s'], 0))[:2], 0])[2])
            ps.setdefault(side, []).append(p)
    for side, lst in ps.items():
        lst.sort(key=lambda p: p['s'])
        for a, b in zip(lst, lst[1:]):
            if b['s'] - a['s'] > 32:
                continue
            for k in range(7):
                z = 5.7 + 0.42 * k + street.rng.uniform(-0.05, 0.05)
                sag = street.rng.uniform(0.35, 0.95)
                t = np.linspace(0, 1, 9)[:, None]
                off = np.array([0, 0, z])
                out.append((True, a['s'], a['p'] + (b['p'] - a['p']) * t + off - np.array([0, 0, 1.0]) * sag * 4 * t * (1 - t), 0.030 if k < 4 else 0.018))
            for z in (6.0, 7.6):
                t = np.linspace(0, 1, 5)[:, None]
                out.append((False, a['s'], a['p'] + (b['p'] - a['p']) * t + np.array([0, 0, 1.0]) * (z - 0.65 * 4 * t * (1 - t)), 0.06))
    return out


def bundled(wires, metres=30.0):
    """The wires as meshes `wires:<s>` for close by and `cables:<s>` for afar, one for each stretch of road."""
    groups = {}
    for near, s, path, thick in wires:
        groups.setdefault(('wires' if near else 'cables', int(s // metres)), []).append(trees.tube_(path, np.full(len(path), thick), 3))
    out = {}
    for (kind, at), tubes in groups.items():
        v, n, f = (np.concatenate(q) for q in zip(*tubes))
        f = f + np.repeat(np.cumsum([0] + [len(t[0]) for t in tubes[:-1]]), [len(t[2]) for t in tubes])[:, None]
        out[f'{kind}:{(at + 0.5) * metres:.0f}'] = dict(v=to_game(v), f=f, n=to_game(n), data=np.tile([18, 18, 20, 0, 255], (len(v), 1)))
    return out


# --- light

ROWS, REACH, MARGIN = 6, 22.0, 4      # the light picture: rows of road, metres to either side, doubled pixels at row ends


def material(name, picture=None, colour=None, glow=0.0, attr=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t, l = m.node_tree.nodes, m.node_tree.links
    t.clear()
    out, d = t.new('ShaderNodeOutputMaterial'), t.new('ShaderNodeBsdfDiffuse')
    src = None
    if picture is not None:
        im = t.new('ShaderNodeTexImage')
        im.image = picture
        src = im.outputs['Color']
    elif attr:
        a = t.new('ShaderNodeVertexColor')
        a.layer_name = attr
        src = a.outputs['Color']
    if src is not None:
        l.new(src, d.inputs['Color'])
    else:
        d.inputs['Color'].default_value = (*colour, 1)
    if glow and picture is not None:
        e, add, mul = t.new('ShaderNodeEmission'), t.new('ShaderNodeAddShader'), t.new('ShaderNodeMath')
        mul.operation = 'MULTIPLY_ADD'
        mul.inputs[1].default_value, mul.inputs[2].default_value = 4 * glow, glow
        l.new(im.outputs['Alpha'], mul.inputs[0])
        l.new(src, e.inputs['Color'])
        l.new(mul.outputs[0], e.inputs['Strength'])
        l.new(d.outputs[0], add.inputs[0]); l.new(e.outputs[0], add.inputs[1]); l.new(add.outputs[0], out.inputs['Surface'])
    else:
        l.new(d.outputs[0], out.inputs['Surface'])
    return m


def to_blender(name, v, f, mat, uv=None):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(v)); me.vertices.foreach_set('co', np.asarray(v, np.float32).ravel())
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', np.asarray(f, np.int32).ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(len(f)) * f.shape[1])
    if uv is not None:
        u = me.uv_layers.new(name='uv')
        u.data.foreach_set('uv', np.asarray(uv, np.float32)[f.ravel()].ravel())
    me.update(calc_edges=True)
    me.materials.append(mat)
    return me


def ground(road, pave):
    """Strip mesh of road and pavements cut into the rows of the light picture: vertices, quads, uv."""
    V, F, U = [], [], []
    for row in range(ROWS):
        a, b = road.L * row / ROWS, road.L * (row + 1) / ROWS
        q = np.linspace(a, b, int((b - a) / 2) + 1)
        hw = road.width(q)
        cols = [(-REACH * np.ones_like(q), 0.15), (-(hw + pave), 0.15), (-(hw + 0.42), 0.15), (-(hw + 0.40), 0.0), (0 * q, 0.0), (hw + 0.40, 0.0), (hw + 0.42, 0.15), (hw + pave, 0.15), (REACH * np.ones_like(q), 0.15)]
        base = len(V) * 0 + sum(len(x) for x in V)
        n, m = len(q), len(cols)
        for d, h in cols:
            V.append(road.at(q, d, h))
            u = (MARGIN + (q - a) / (b - a) * (2048 - 2 * MARGIN)) / 2048
            v = 1 - (row + 0.5 + d / REACH * 0.5) / ROWS
            U.append(np.c_[u, v])
        i, j = np.meshgrid(np.arange(m - 1), np.arange(n - 1), indexing='ij')
        k = base + i * n + j
        F.append(np.stack([k, k + 1, k + n + 1, k + n], -1).reshape(-1, 4))
    return np.concatenate(V), np.concatenate(F)[:, ::-1], np.concatenate(U)


def leafy(kind, v):
    """The crown as loose leaves for the light: small tilted squares that let dapples through."""
    t = trees.grow(kind, 10 + v)
    lv = t['leaves']['v'].reshape(-1, 4, 3) if kind != 'cau' else t['leaves']['v'].reshape(-1, 6, 3)[:, [0, 1, 5, 4]]
    rng = np.random.default_rng(v)
    out = []
    for c in lv:
        m, u, w = c.mean(0), (c[1] - c[0]), (c[3] - c[0])
        for _ in range(9 if kind != 'cau' else 6):
            a, b = rng.uniform(-0.45, 0.45, 2)
            p = m + u * a + w * b
            n = rng.normal(0, 1, (2, 3))
            n /= np.linalg.norm(n, axis=1, keepdims=True)
            r = rng.uniform(0.10, 0.24)
            out.append([p + n[0] * r, p + n[1] * r, p - n[0] * r, p - n[1] * r])
    q = np.array(out).reshape(-1, 3)
    return q, np.arange(len(q)).reshape(-1, 4), t.get('wood')


def picture_of(name, rgba):
    im = bpy.data.images.new(name, rgba.shape[1], rgba.shape[0], alpha=True)
    im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set((rgba[::-1] / 255).astype(np.float32).ravel())
    return im


def bake_ground(st, lows, atlas_rgba, mark_lows, mark_rgba, side_uv, samples, size=2048):
    """Light that falls on road and pavements, linear, `size` x `size`."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    night = st.plan.get('night')
    L = st.plan['light']
    fm = material('fronts', picture_of('fronts', atlas_rgba), glow=2.2 if night else 0)
    mm = material('marks', picture_of('marks', mark_rgba)) if mark_rgba is not None else None
    col = sc.collection

    def put(me, p, a=0.0, k=1.0):
        o = bpy.data.objects.new(me.name, me)
        o.location, o.rotation_euler, o.scale = p, (0, 0, a), (k, k, k)
        col.objects.link(o)
    ms = [to_blender(f'f{i}', m['v'], m['f'], fm, side_uv(m)) for i, m in enumerate(lows)]
    for f in st.fronts:
        put(ms[f['i']], f['p'], f['a'])
    for m, low in zip(st.marks, mark_lows):
        put(to_blender('mark', low['v'], low['f'], mm, np.clip(low['uv'], 0, 1)), m['p'], m['a'])
    green, bark = material('leaf', colour=(0.10, 0.16, 0.05)), material('bark', colour=(0.16, 0.13, 0.10))
    if st.plan.get('leaf'):
        green = material('leaf', colour=(0.40, 0.25, 0.06))
    made = {}
    for t in st.trees:
        key = (t['kind'], t['v'])
        if key not in made:
            v, f, wood = leafy(*key)
            made[key] = [to_blender('leaf', v, f, green)] + ([to_blender('wood', wood['v'], wood['f'], bark)] if wood else [])
        for me in made[key]:
            put(me, t['p'], t['a'], t['k'])
    grey = material('grey', colour=(0.35, 0.34, 0.32))
    kit = {}
    for p in st.props:
        if p['kind'] in ('lantern',):
            continue
        if p['kind'] not in kit:
            m = st.kit[p['kind']]
            kit[p['kind']] = to_blender(p['kind'], m['v'], m['f'], grey)
        put(kit[p['kind']], p['p'], p['a'], p['k'])
    for fr in st.free:
        m = st.kit[fr['name']]
        put(to_blender(fr['name'], m['v'], m['f'], grey), fr['p'], fr['a'])
    for t in st.towers:
        v, f, *_ = tower_box(t)
        put(to_blender('tower', v, f, grey), (0, 0, 0))
    v, f, uv = ground(st.r, st.pave)
    gm = material('ground', colour=(0.16, 0.155, 0.15))
    im = bpy.data.images.new('light', size, size, float_buffer=True)
    nt = gm.node_tree.nodes.new('ShaderNodeTexImage')
    nt.image = im
    gm.node_tree.nodes.active = nt
    go = bpy.data.objects.new('ground', to_blender('ground', v, f, gm, uv))
    col.objects.link(go)
    far = to_blender('far', np.array([[-900, -900, -0.06], [900, -900, -0.06], [900, 900, -0.06], [-900, 900, -0.06]], float) + [*st.r.p[:, :2].mean(0), 0], np.array([[0, 1, 2, 3]]), material('far', colour=(0.14, 0.14, 0.13)))
    put(far, (0, 0, 0))
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value, bg.inputs['Strength'].default_value = (*L['sky'], 1), 1.0
    if max(L['sunCol']) > 0:
        d = bpy.data.lights.new('sun', 'SUN')
        top = max(L['sunCol'])
        d.color, d.energy, d.angle = [c / top for c in L['sunCol']], top * np.pi, np.radians(1.6)
        o = bpy.data.objects.new('sun', d)
        from mathutils import Vector
        o.rotation_euler = Vector(L['sun']).to_track_quat('Z', 'Y').to_euler()
        col.objects.link(o)
    if night:
        for p in st.props:
            if p['kind'] == st.plan['lamps']:
                d = bpy.data.lights.new('lamp', 'POINT')
                d.color, d.energy, d.shadow_soft_size = (1.0, 0.72, 0.42), 520, 0.25
                o = bpy.data.objects.new('lamp', d)
                y = np.array([-np.sin(p['a']), np.cos(p['a']), 0])
                o.location = p['p'] + y * 1.6 + np.array([0, 0, 6.8])
                col.objects.link(o)
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.max_bounces = sc.cycles.diffuse_bounces = 3
    sc.cycles.sample_clamp_indirect = 3
    sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = True
    sc.render.bake.use_pass_color = False
    sc.render.bake.margin = 2
    go.select_set(True)
    bpy.context.view_layer.objects.active = go
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'})
    px = np.empty(size * size * 4, np.float32)
    im.pixels.foreach_get(px)
    px = np.ascontiguousarray(px.reshape(size, size, 4)[::-1, :, :3])
    return clean(px, size)


def clean(px, size, more=96):
    """Takes the grain out, one row at a time. Each row sees how the lap goes on at both of its ends, so they join."""
    at = [int(round(r * size / ROWS)) for r in range(ROWS)]
    high = size - at[-1]
    rows = [px[a:a + high] for a in at]
    out = px.copy()
    for r, a in enumerate(at):
        before, after = rows[r - 1], rows[(r + 1) % ROWS]
        strip = np.hstack([before[:, size - MARGIN - more:size - MARGIN], rows[r][:, MARGIN:size - MARGIN], after[:, MARGIN:MARGIN + more]])
        out[a:a + high] = denoise(strip)[:, more - MARGIN:more - MARGIN + size]
    return out


def tower_box(t):
    """A tower's four faces as quads of one storey group each; uv in repeats of the tower picture."""
    w, d, h = t['w'] / 2, t['d'] / 2, t['h']
    c = np.array([(-w, -d), (w, -d), (w, d), (-w, d)])
    v, f, uv, n = [], [], [], []
    for i in range(4):
        a, b = c[i], c[(i + 1) % 4]
        k = np.hypot(*(b - a))
        rows = max(1, int(round(h / 21)))
        for r in range(rows):
            z0, z1 = h * r / rows, h * (r + 1) / rows
            base = len(v)
            v += [(*a, z0), (*b, z0), (*b, z1), (*a, z1)]
            f.append([base, base + 1, base + 2, base + 3])
            uv += [(0, 0), (1, 0), (1, 1), (0, 1)]
            e = (b - a) / k
            n += [(e[1], -e[0], 0)] * 4
    base = len(v)
    v += [(*q, h) for q in c]
    f.append([base, base + 1, base + 2, base + 3])
    uv += [(0.5, 0.02)] * 4
    n += [(0, 0, 1)] * 4
    return spin(np.array(v, float), t['a']) + t['p'], np.array(f), np.array(uv), spin(np.array(n, float), t['a'])


class Rays:
    """Everything solid, for light on houses, trees and furniture and for the picture of the street walls."""

    def __init__(s, st, lows, side_uv, mark_lows):
        from embreex import rtcore_scene as rts
        from embreex.mesh_construction import TriangleMesh
        tri, uv, kind = [], [], []

        def add(v, f, u, k):
            tri.append(v[f]); kind.append(np.full(len(f), k))
            uv.append(u[f] if u is not None else np.zeros((len(f), 3, 2)))
        for f in st.fronts:
            m = lows[f['i']]
            add(spin(m['v'], f['a']) + f['p'], m['f'], side_uv(m), 0)
        for m, low in zip(st.marks, mark_lows):
            add(spin(low['v'], m['a']) + m['p'], low['f'], np.clip(low['uv'], 0, 1), 1)
        for fr in st.free:
            m = st.kit[fr['name']]
            add(spin(m['v'], fr['a']) + fr['p'], m['f'], None, 2)
        for t in st.towers:
            v, f, *_ = tower_box(t)
            add(v, np.r_[f[:, :3], f[:, [0, 2, 3]]], None, 3)
        s.uv, s.kind = np.concatenate(uv), np.concatenate(kind)
        s.scene = rts.EmbreeScene()
        TriangleMesh(s.scene, np.concatenate(tri).astype(np.float32))
        import trimesh
        ball = trimesh.creation.icosphere(1)
        c = []
        for t in st.trees:
            if t['kind'] == 'bui':
                continue
            q = trees.SPECIES[t['kind']]
            c.append((ball.vertices * np.array([q['wide'], q['wide'], q['high']]) * 0.92 * t['k'] + t['p'] + (0, 0, q['mid'] * t['k']))[ball.faces])
        s.crowns = None
        if c:
            s.crowns = rts.EmbreeScene()
            TriangleMesh(s.crowns, np.concatenate(c).astype(np.float32))

    def open(s, p, d, reach=300.0):
        """1 where the way is free, about a third where only leaves are in it."""
        p, d = np.asarray(p, np.float32), np.asarray(d, np.float32)
        far = np.full(len(p), reach, np.float32)
        free = (s.scene.run(p, d, dists=far) < 0).astype(np.float32)
        if s.crowns is not None:
            free *= np.where(s.crowns.run(p, d, dists=far) >= 0, 0.34, 1.0)
        return free

    def light(s, p, n, sun, rng, sky=24, rays=6):
        """(sunlight, skylight) reaching points p with the open side n, 0..1."""
        m = len(p)
        a = np.zeros(m)
        for _ in range(rays):
            a += s.open(p, unit(np.asarray(sun) + rng.normal(0, 0.03, (m, 3))))
        b = np.zeros(m)
        for _ in range(sky):
            d = rng.normal(0, 1, (m, 3))
            d = unit(unit(d) + n * 1.001)
            b += s.open(p, d, 60)
        return a / rays, b / sky


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


def walls(st, rays, atlas_rgb, mark_rgb, w=2048, h=64, high=32.0):
    """What a driver would see reflected: both sides of the street, w columns along the lap, h rows up to `high` metres.
    Returns linear colour and cover; left side in the lower half."""
    r, L = st.r, st.plan['light']
    small = cv2.resize(atlas_rgb, None, fx=0.125, fy=0.125, interpolation=cv2.INTER_AREA)
    msmall = cv2.resize(mark_rgb, None, fx=0.125, fy=0.125, interpolation=cv2.INTER_AREA) if mark_rgb is not None else None
    out = np.zeros((2, h, w, 4), np.float32)
    q = (np.arange(w) + 0.5) / w * r.L
    t = r.dir(q)
    c = r.at(q, 0.0)
    amb, sun = np.array(L['sky']), np.array(L['sunCol'])
    night = st.plan.get('night')
    for i, side in enumerate((-1, 1)):
        d = np.c_[side * t[:, 1], -side * t[:, 0], np.zeros(w)].astype(np.float32)
        facing = np.clip(-(d @ np.array(L['sun'])), 0, 1)
        for j in range(h):
            z = (j + 0.5) / h * high
            o = (c + [0, 0, z]).astype(np.float32)
            hit = rays.scene.run(o, d, output=1)
            ok = hit['primID'] >= 0
            ok &= hit['tfar'] < 70
            pid = np.maximum(hit['primID'], 0)
            uv = rays.uv[pid]
            b = np.c_[1 - hit['u'] - hit['v'], hit['u'], hit['v']][..., None]
            u = (uv * b).sum(1)
            col = np.zeros((w, 3), np.float32)
            for k, tex in ((0, small), (1, msmall)):
                if tex is None:
                    continue
                m = ok & (rays.kind[pid] == k)
                x = np.clip((u[m, 0] * tex.shape[1]).astype(int), 0, tex.shape[1] - 1)
                y = np.clip(((1 - u[m, 1]) * tex.shape[0]).astype(int), 0, tex.shape[0] - 1)
                g = tex[y, x]
                col[m] = g[:, :3] * ((1 + 4 * g[:, 3:]) if night else (amb * 0.75 + sun * (facing[m] * 0.55)[:, None]))
            m = ok & (rays.kind[pid] >= 2)
            col[m] = 0.35 * (amb + sun * 0.3)
            a = ok.astype(np.float32)
            if rays.crowns is not None:
                e = rays.crowns.run(o, d, dists=np.full(w, 60, np.float32)) >= 0
                leaf = np.array(rgb(st.plan['leaf'][0][0] if st.plan.get('leaf') else 0x3c5a24)) / 255
                g = (leaf ** 2.2) * (amb * 0.8 + sun * 0.35)
                keep = st.rng.random(w) < 0.72
                col[e & keep], a[e & keep] = g, 1
            out[i, j] = np.c_[col, a]
    out = np.concatenate([out[0], out[1]])
    return out


def encode(c, top):
    return np.round(np.sqrt(np.clip(c / top, 0, 1)) * 255).astype(np.uint8)


def save(im, path, q=82, aq=85):
    Image.fromarray(im).save(path, quality=q, alpha_quality=aq, method=6, exact=True)
    return path.stat().st_size


def linear(srgb8):
    v = srgb8.astype(np.float32) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def r3(v):
    return [round(float(q), 3) for q in v]


def photographed(fs, name, size, ppm, night, samples):
    """atlas.bake, remembered between runs: moving things about needs no new pictures."""
    code = b''.join((HERE / f).read_bytes() for f in ('atlas.py', 'signs.py'))
    key = hashlib.md5(pickle.dumps([(f.w, f.h, f.night, f.q, f.low, f.boards) for f in fs]) + code + repr((size, round(ppm, 4), night, samples)).encode()).hexdigest()
    path = CACHE / f'{name}-{key[:12]}.npy'
    place, used = atlas.layout(fs, size, ppm)
    lows = [relief.low(f, place[i], size, ppm) for i, f in enumerate(fs)]
    if path.exists():
        return np.load(path), lows, used
    picture = atlas.bake(fs, name, size, ppm, night, samples)
    CACHE.mkdir(parents=True, exist_ok=True)
    np.save(path, picture)
    return picture, lows, used


def heaven(plan):
    return sky.image(dict(sun=plan['light']['sun'], **plan['dome']))


def build(name, quick=False):
    t0 = time.time()
    say = lambda *a: print(f'[{name} {time.time() - t0:5.0f}s]', *a, flush=True)
    road = Road({t['id']: t for t in json.loads(TRACKS.read_text())}[name])
    plan = plans.PLANS[name]
    night = bool(plan.get('night'))
    st = Street(road, plan, 100 + list(plans.PLANS).index(name))
    fronts = [f() for f in plan['fronts']] + [plans.side()] + ([plans.tower()] if plan['towers'] else [])
    size, ppm = 2048, 40.0
    while True:
        try:
            atlas.layout(fronts, size, ppm)
            break
        except ValueError:
            ppm *= 0.97
    say(f'{len(fronts)} fronts at {ppm:.0f} px/m')
    im, lows, _ = photographed(fronts, name, size, ppm, night, 8 if quick else 14)
    ns = len(plan['fronts'])
    flank, high = lows[ns], (lows[ns + 1] if plan['towers'] else None)
    say('fronts photographed')
    st.kit = {}
    for p in set(props.KIT) | {f['name'] for f in []}:
        st.kit[p] = None
    st.place_marks()
    sizes = [(f.w, f.h, 12.0) for f in fronts[:ns]]
    st.place_houses(sizes)
    st.close_squares(sizes)
    st.place_trees()
    st.place_props()
    st.place_towers()
    wires = st.strings() + cables(st)
    used = {p['kind'] for p in st.props}
    st.kit = {k: props.mesh(props.KIT[k](), 32) for k in used}
    for f in st.free:
        if f['name'] not in st.kit:
            m = props.mesh(FREE[f['name']]() if f['name'] in FREE else props.KIT[f['name']](), 32, 4.0, -1.0)
            st.kit[f['name']] = {**m, 'v': m['v'] * LARGER.get(f['name'], 1.0)}
    say(len(st.fronts), 'houses', len(st.trees), 'trees', len(st.props), 'props', len(st.cards), 'cards', len(st.towers), 'towers')

    # Flanks and roofs borrow from the picture of a bare wall.
    base = flank['uv'][flank['kind'] == 0]
    lo, hi = base.min(0), base.max(0)
    span = np.array([flank['w'], flank['h']])

    def side_uv(m):
        u = m['uv'].copy()
        k = m['kind'] == 1
        u[k] = lo + (hi - lo) * np.clip(np.abs(u[k]) % np.array([span[0], 1e9]) / span, 0.01, 0.99)
        k = m['kind'] == 2
        u[k] = lo + (hi - lo) * (0.1 + 0.25 * u[k])
        return u

    mark_im = None
    mark_lows = []
    if st.marks:
        fs = [m['front'] for m in st.marks]
        p2 = 30.0
        while True:
            try:
                atlas.layout(fs, 2048, p2)
                break
            except ValueError:
                p2 *= 0.97
        mark_im, mark_lows, used_px = photographed(fs, name + '-marks', 2048, p2, night, 8 if quick else 14)
        say(f'landmarks at {p2:.0f} px/m')

    px = bake_ground(st, lows, im, mark_lows, mark_im, side_uv, 4 if quick else 16 if night else 12)
    say('ground lit')
    rays = Rays(st, lows, side_uv, mark_lows)
    rng = np.random.default_rng(1)
    sun = plan['light']['sun']

    # Light on the houses: 3 x 4 points on each front.
    gx, gz = np.meshgrid([0.08, 0.5, 0.92], [0.06, 0.35, 0.68, 0.97])
    P, N = [], []
    for f in st.fronts:
        m = lows[f['i']]
        q = np.c_[gx.ravel() * m['w'], np.full(12, 1.6 + m['front']), gz.ravel() * m['h']]
        P.append(spin(q, f['a']) + f['p']); N.append(np.tile(spin(np.array([[0, 1.0, 0]]), f['a']), (12, 1)))
    a, b = rays.light(np.concatenate(P), np.concatenate(N), sun, rng)
    front_light = np.c_[a, b]
    # Trees and furniture: one value each.
    T = np.array([t['p'] + (0, 0, trees.SPECIES[t['kind']]['mid'] * t['k'] * 1.35 + 0.5) for t in st.trees])
    crowns, rays.crowns = rays.crowns, None
    ta, tb = rays.light(T, np.tile([0, 0, 1.0], (len(T), 1)), sun, rng) if len(T) else (np.zeros(0), np.zeros(0))
    rays.crowns = crowns
    Q = np.array([p['p'] + (0, 0, 0.9) for p in st.props] + [c['p'] + (0, 0, 1.1) for c in st.cards])
    pa, pb = rays.light(Q, np.tile([0, 0, 1.0], (len(Q), 1)), sun, rng)
    say('rays done')

    STREETS.mkdir(parents=True, exist_ok=True)
    top = float(np.percentile(px, 99.7) * 1.15)
    sizes_kb = {}
    sizes_kb['light'] = save(encode(px, top), STREETS / f'{name}.light.webp', 84)
    sizes_kb['fronts'] = save(im, STREETS / f'{name}.fronts.webp', 80, 70)
    if mark_im is not None:
        h = int(np.ceil(used_px / 256) * 256)
        for m in mark_lows:
            m['uv'][:, 1] = 1 - (1 - m['uv'][:, 1]) * 2048 / h
        sizes_kb['marks'] = save(mark_im[:h], STREETS / f'{name}.marks.webp', 82, 70)
    dome = heaven(plan)
    # What tall things far away fade into: the sky some way above the houses.
    rows = dome.shape[0]
    above = dome[int(rows * (1 - 0.40)):int(rows * (1 - 0.27))].mean((0, 1))
    sizes_kb['sky'] = save(encode(dome, 2.5), STREETS / f'{name}.sky.webp', 80)
    wl = walls(st, rays, np.dstack([linear(im[..., :3]), im[..., 3] / 255.0]).astype(np.float32),
               None if mark_im is None else np.dstack([linear(mark_im[..., :3]), mark_im[..., 3] / 255.0]).astype(np.float32))
    sizes_kb['walls'] = save(np.dstack([encode(wl[::-1, :, :3], 2.5), np.round(wl[::-1, :, 3] * 255).astype(np.uint8)]), STREETS / f'{name}.walls.webp', 78, 60)

    meshes = {}
    for i, m in enumerate(lows[:ns]):
        meshes[f'front{i}'] = dict(v=to_game(m['v']), f=m['f'], n=to_game(m['n']), uv=side_uv(m))
    for i, m in enumerate(mark_lows):
        q = st.marks[i]
        meshes[f'mark{i}'] = dict(v=to_game(spin(m['v'], q['a']) + q['p']), f=m['f'], n=to_game(spin(m['n'], q['a'])), uv=np.clip(m['uv'], 0, 1))
    for f in {f['name'] for f in st.free}:
        meshes[f'prop:{f}'] = prop_mesh(st.kit[f])
    meshes |= bundled(wires)
    tv, tf, tu, tn, tt, b0 = [], [], [], [], [], 0
    if st.towers:
        hb = high['uv'][high['kind'] == 0]
        h0, h1 = hb.min(0), hb.max(0)
        for t in st.towers:
            v, f, uv, n = tower_box(t)
            tv.append(v); tf.append(np.r_[f[:, :3], f[:, [0, 2, 3]]] + b0); tu.append(h0 + (h1 - h0) * np.clip(uv, 0.02, 0.98)); tn.append(n)
            tt.append(np.tile(np.clip(np.array(t['tint']) * 170, 0, 255), (len(v), 1))); b0 += len(v)
        meshes['towers'] = dict(v=to_game(np.concatenate(tv)), f=np.concatenate(tf), n=to_game(np.concatenate(tn)), uv=np.concatenate(tu), data=np.round(np.concatenate(tt)))

    def place(p):
        g = to_game(np.asarray(p)[None])[0]
        return [round(float(q), 2) for q in g]
    kinds = sorted(used)
    data = pack(
        meshes, tables=dict(frontLight=np.round(front_light * 255).ravel(), treeLight=np.round(np.c_[ta, tb] * 255).ravel(), propLight=np.round(np.c_[pa, pb] * 255).ravel()),
        id=name, night=night, rows=ROWS, reach=REACH, margin=MARGIN, lightTop=round(top, 3), pave=st.pave, wallHigh=32.0,
        light={**plan['light'], 'sun': r3(to_game(np.array([sun]))[0]), 'sunCol': r3(plan['light']['sunCol']), 'sky': r3(plan['light']['sky']), 'high': r3(above)}, tint=plan['tint'], litter=bool(plan.get('litter')), bank='bank' in plan['dome'],
        sides=dict(left=plan['left'], right=plan['right']), kinds=kinds, species=sorted({t['kind'] for t in st.trees}),
        # Turning by `a` about our z is turning by -a ... about three's y; the sign is settled in to_game's mirror.
        fronts=[[f['i'], *place(f['p']), round(f['a'], 4), *[int(q * 200) for q in f['tint']], round(f['s'], 1)] for f in st.fronts],
        trees=[[t['kind'], t['v'], *place(t['p']), round(t['a'], 2), round(t['k'], 2), t['tint'] or 0, round(t['s'], 1), 1 if t.get('far') else 0] for t in st.trees],
        props=[[kinds.index(p['kind']), *place(p['p']), round(p['a'], 3), round(p['k'], 2), p['tint'], round(p['s'], 1), round(p.get('rise', 0), 3)] for p in st.props],
        cards=[[c['cell'], *place(c['p']), round(c['a'], 3), round(c['w'], 2), round(c['h'], 2), round(c['s'], 1)] for c in st.cards],
        free=[[f['name'], *place(f['p']), round(f['a'], 3), round(f['s'], 1)] for f in st.free], marks=[round(m['s'], 1) for m in st.marks],
    )
    (STREETS / f'{name}.bin').write_bytes(data)
    sizes_kb['bin'] = len(data)
    say({k: f'{v / 1024:.0f}' for k, v in sizes_kb.items()}, f'= {sum(sizes_kb.values()) / 1e6:.2f} MB')


def prop_mesh(m):
    c = m['colour']
    return dict(v=to_game(m['v']), f=m['f'], n=to_game(m['n']), data=np.c_[c, np.round(m['ao'] * 255)])


def ground_tile(size=1024):
    """Repeating picture of 4.8 x 4.8 m: asphalt in red, paving slabs of 40 cm in green, broad blotches in blue."""
    rng = np.random.default_rng(9)
    f = np.fft.fftfreq(size) * size
    r = np.hypot(*np.meshgrid(f, f)) + 1e-6

    def field(low, high, power=1.0):
        a = np.fft.fft2(rng.normal(0, 1, (size, size))) * np.exp(-(r / high) ** 2) * (1 - np.exp(-(r / low) ** 2)) / r ** power
        a = np.real(np.fft.ifft2(a))
        return (a - a.mean()) / a.std()
    grit, fine, blot, broad = field(90, 260, 0.0), field(30, 400, 0.6), field(2, 14, 0.8), field(1, 5, 0.6)
    crack = np.abs(field(3, 22, 1.0) + 0.15 * fine)
    crack = np.clip(1 - crack / 0.020, 0, 1) * (blot > 0.5)
    asphalt = 0.50 + 0.085 * grit + 0.035 * fine + 0.030 * blot + 0.16 * (grit > 1.9) - 0.30 * crack
    n = 12
    u = (np.arange(size) + 0.5) / size * n
    X, Y = np.meshgrid(u, u)
    gx, gy = np.abs(X - np.round(X)), np.abs(Y - np.round(Y))
    groove = np.clip(1 - np.minimum(gx, gy) / 0.022, 0, 1)
    cell = rng.normal(0, 1, (n, n))[(Y.astype(int) % n), (X.astype(int) % n)]
    # Each slab carries four raised bars, the way city paving often does.
    fx, fy = X % 1, Y % 1
    bars = np.where((X.astype(int) + Y.astype(int)) % 2 == 0, fx, fy)
    rib = 0.5 + 0.5 * np.cos(bars * 2 * np.pi * 4)
    slab = 0.58 + 0.055 * cell + 0.030 * fine + 0.045 * blot + 0.035 * (rib - 0.5) + 0.04 * grit * 0.5 - 0.30 * groove
    im = np.stack([asphalt, slab, 0.5 + 0.17 * broad + 0.06 * blot], -1)
    return np.round(np.clip(im, 0, 1) * 255).astype(np.uint8)


def build_kit():
    """Furniture and trees that every street shares."""
    meshes = {}
    for k, f in props.KIT.items():
        meshes[f'prop:{k}'] = prop_mesh(props.mesh(f(), 64, 2.5, 0.0 if k != 'lantern' else None))
        if k in props.FAR:
            meshes[f'far:{k}'] = prop_mesh(props.mesh(coarse(f(), props.FAR[k]), 64, 2.5))
    for k in trees.SPECIES:
        for v in range(2):
            for near in (True, False):
                t = trees.grow(k, 10 + v, near)
                tag = f'{k}{v}.{"near" if near else "far"}'
                m = t['leaves']
                uv = m['uv'] * (0.5, 1.0)
                meshes[f'leaf:{tag}'] = dict(v=to_game(m['v']), f=m['f'], n=to_game(m['n']), uv=uv, data=np.round(m['shade'] * 255)[:, None])
                if 'wood' in t:
                    w = t['wood']
                    low_ = np.clip(w['v'][:, 2] / 0.8, 0, 1) * 0.45 + 0.55
                    meshes[f'wood:{tag}'] = dict(v=to_game(w['v']), f=w['f'], n=to_game(w['n']), data=np.c_[np.round(w['colour']), np.zeros(len(w['v'])), np.round(low_ * 235)])
    d = pack(meshes)
    STREETS.mkdir(parents=True, exist_ok=True)
    (STREETS / 'kit.bin').write_bytes(d)
    size = save(ground_tile(), STREETS / 'ground.webp', 82)
    print('kit', len(d) // 1024, 'KB, ground', size // 1024, 'KB')


if __name__ == '__main__':
    if sys.argv[1] == 'kit':
        build_kit()
    elif 'sky' in sys.argv:
        save(encode(heaven(plans.PLANS[sys.argv[1]]), 2.5), STREETS / f'{sys.argv[1]}.sky.webp', 80)
    else:
        build(sys.argv[1], 'quick' in sys.argv)
