"""Where everything stands along one road: landmarks, rows of houses with side streets between them, trees, lamps, parked cars, furniture, people,
towers, the metro. Places along a road are metres from its first sample, places across are metres to the right of its middle; positions are
Blender's, x and y on the ground, z up. Nothing is drawn here: street.py makes files of it."""
import numpy as np

import crowd
import cutouts
import landmarks
import plans
import trees
from pack import to_game

# The people beside the road, by their number, and how often each of them comes by where a plan says nothing else (1 if it is not said here).
WHO = [p['name'] for p in crowd.PEOPLE]
SEATED = {'sitting', 'sitting lady', 'guitar'}
CROWD = {'ao dai': 0.35, 'office man': 0.7, 'vendor': 0.6, 'fan': 0.8, 'flag girl': 0.8, 'sign': 0.35, 'tourist': 0.5, 'grandfather': 0.5, 'marshal': 0.2, 'office woman': 0.6,
         **dict.fromkeys(('student', 'student girl', 'volunteer', 'graduate', 'guard', 'cook', 'books', 'guitar'), 0.0)}      # only where a plan asks for them
STRIP = {row[0]: (-1 - i, row[3]) for i, row in enumerate(cutouts.STRIPS)}      # number in `cards`, metres long

# What may lie behind the pavement. In a plan, `kinds` changes single entries of this table or adds kinds of its own.
#   fronts  which set of the plan's houses stands there, `back` metres behind the pavement; `below` 1: also beside a flyover, on the land under it
#   edge    what runs along the end of the pavement: a strip of cutouts.py, or `balustrade`
#   verge   1: no pavement, but dust and grass beside the road; `near`: what grows there begins so many metres from the road
#   deep    trees behind it: from and to so many metres, how many on 100 m
#   rows    they were planted: metres between two rows and between two trees of a row
#   shrubs, rocks, thicket      on 100 m: bushes under the trees, rocks, crowns in a row that close the view at the far end of the land
#   street, busy    how many of the usual street trees; how much of the usual furniture and people
# and for the game, how the ground behind the pavement is drawn:
#   land    up to three stretches one behind the other, (metres, what): 2 paved, 3.0 bare to 3.9 grown, 4 asphalt
#   slope   1: where the road climbs, the land stays below and a bank leads down to it (else it climbs, too, as houses need it)
#   wet, shore      water, `land` metres wide, and how many metres of rocky bank lead down to it (0: a quay wall); `cliff`: metres of rock round it, in pieces `block` metres long, `green` share of it overgrown
#   tone            its colour
# and in a plan with `hills` (see hills.py), where the four of the ground above and all water say nothing:
#   rise    how the land goes on behind the pavement: [(metres, metres higher), ...]
#   skin    what it looks like: single entries of hills.SKIN; `even` 1: every slope alike
#   rail    what runs along the road there, instead of what the plan says for `fence`; '' for nothing
PLAIN = dict(fronts=None, back=0.0, edge=None, verge=0, near=0, deep=None, shrubs=0, rocks=0, thicket=0, street=1.0, busy=1.0, land=[(34, 3.0)], slope=0, wet=0, shore=0, cliff=0, block=2.6, green=0, tone=0, below=0, rise=None, skin={}, rail=None, even=0, rows=None)
KINDS = {k: {**PLAIN, **v} for k, v in {
    'houses': dict(fronts='houses'),
    'wall': dict(fronts='wall'),
    'lake': dict(edge='balustrade', wet=1, land=[(420, 3.0)], tone=0x35473f),
    'river': dict(edge='balustrade', wet=1, land=[(420, 3.0)], tone=0x57482f),
    'quarry': dict(verge=1, rocks=30, wet=1, land=[(140, 3.0)], shore=5, cliff=6.5, street=0.3, busy=0.1, tone=0x1f8f8a),
    'park': dict(edge='hedge', thicket=9, deep=(3, 58, 15), land=[(90, 3.9)], slope=1, busy=0.55),
    'campus': dict(fronts='campus', back=17.0, edge='railing', thicket=9, deep=(3, 12, 6), land=[(60, 3.85)], slope=1, busy=0.6),
    'works': dict(fronts='works', back=14.0, edge='railing', deep=(3, 9, 4), land=[(10, 3.8), (50, 2)], slope=1, busy=0.15),
    'forest': dict(verge=1, near=3.0, edge='wild', shrubs=26, rocks=3, thicket=12, deep=(1.0, 60, 42), land=[(90, 3.7)], slope=1, street=0.5, busy=0.12),
    'verge': dict(verge=1, thicket=9, deep=(26, 80, 9), land=[(90, 3.85)], slope=1, street=0.0, busy=0.06),
    'avenue': dict(verge=1, edge='hedge', thicket=9, deep=(27, 80, 10), land=[(5, 3.9), (13, 4), (75, 3.85)], slope=1, street=0.6, busy=0.1),
    'yard': dict(thicket=9, land=[(70, 2)], slope=1, busy=1.2),
}.items()}

CARS = dict(car=(2.35, 0.95), hatch=(2.0, 0.9), suv=(2.4, 1.0), taxi=(2.4, 1.0), van=(2.95, 1.05), truck=(2.8, 1.0), bus=(4.7, 1.35))      # half length and width
PAINTS = [0xe9ebe9, 0xe9ebe9, 0x1c1f23, 0x1c1f23, 0x8d9296, 0x8d9296, 0xb7babb, 0x7f1d22, 0xb3202c, 0x1f3f78, 0x2c5a9a, 0x5f5a4c, 0x4a2f28, 0xc9bfa5]
SCOOTERS = [0xb3202c, 0x20242a, 0xe6e8e6, 0x1f4fa8, 0x7a8086, 0x15181c, 0x6d1a22, 0xd9d4c6]


class Road:
    """The road as art/tracks.ts tells it. `gap` and `wrap` know whether it goes round."""

    def __init__(s, t):
        s.id, s.L, s.pads = t['id'], t['length'], t['pads']
        s.open, s.start, s.crossings, s.legs = t['open'], t['start'], t['crossings'], [*t['legs'], t['length']]
        s.finish = s.start + t['span'] if s.open else s.start
        s.p = np.c_[-np.array(t['x']), np.array(t['z']), np.array(t['y'])]
        s.hw, s.k, s.n = np.array(t['hw']), np.array(t['k']), len(t['x'])
        s.ds = s.L / (s.n - 1 if s.open else s.n)
        d = np.gradient(s.p, axis=0) if s.open else np.roll(s.p, -1, 0) - np.roll(s.p, 1, 0)
        s.t = d[:, :2] / np.linalg.norm(d[:, :2], axis=1, keepdims=True)
        s.corners = s.find_corners()

    def wrap(s, q):
        return np.clip(q, 0, s.L) if s.open else q % s.L

    def gap(s, a, b):
        """Metres along the road between two places."""
        d = np.abs(np.asarray(a) - b)
        return d if s.open else np.minimum(d % s.L, s.L - d % s.L)

    def ahead(s, q, q0):
        """Metres from q0 forwards to q."""
        return q - q0 if s.open else (q - q0) % s.L

    def leg(s, x):
        """Metres at which x lies, counted in pieces of the path: 8.5 is the middle of the ninth."""
        i = min(int(x), len(s.legs) - 2)
        return s.legs[i] + (x - i) * (s.legs[i + 1] - s.legs[i])

    def lerp(s, a, q):
        q = np.asarray(q, float) / s.ds
        if s.open:
            q = np.clip(q, 0, s.n - 1)
            i = np.minimum(np.floor(q).astype(int), s.n - 2)
            j = i + 1
        else:
            q = q % s.n
            i = np.floor(q).astype(int) % s.n
            j = (i + 1) % s.n
        f = q - i
        f = f[..., None] if a.ndim > 1 else f
        return a[i] * (1 - f) + a[j] * f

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

    def high(s, q):
        return s.lerp(s.p, q)[..., 2]

    def find_corners(s):
        """(start, end, radius, turn) of every bend sharper than 90 m."""
        on = np.abs(s.k) > 1 / 90
        i0 = 0 if s.open else int(np.argmin(on))
        at = (lambda i: i) if s.open else (lambda i: i % s.n)
        out, i = [], 0
        while i < s.n:
            j = at(i0 + i)
            if on[j]:
                m = i
                while m < s.n and on[at(i0 + m)] and np.sign(s.k[at(i0 + m)]) == np.sign(s.k[j]):
                    m += 1
                idx = at(i0 + np.arange(i, m))
                turn = s.k[idx].sum() * s.ds
                if abs(turn) > 0.5:
                    out.append((float(s.wrap((i0 + i) * s.ds)), float(s.wrap((i0 + m) * s.ds)), 1 / np.abs(s.k[idx]).max(), turn))
                i = m
            else:
                i += 1
        return sorted(out)

    def near(s, x, y, ignore, span=40):
        """Distance to the edge of any part of the road that is not within `span` metres of `ignore`."""
        d = np.hypot(s.p[:, 0] - x, s.p[:, 1] - y) - s.hw
        far = s.gap(np.arange(s.n) * s.ds, ignore) > span
        return d[far].min() if far.any() else 1e9

    def nearest(s, p):
        """Metres along the road to the place next to p."""
        return float(np.argmin(np.hypot(s.p[:, 0] - p[0], s.p[:, 1] - p[1])) * s.ds)

    def rooms(s, every=10.0):
        """For the left and the right, every so many metres: how far from the middle the land may reach before another part of the road is nearer to it."""
        m = max(2, int(round(s.L / every)))
        q = np.arange(m + 1) * s.L / m
        c, t = s.at(q, 0.0)[:, :2], s.dir(q)
        out = []
        for side in (-1, 1):
            n = side * np.c_[t[:, 1], -t[:, 0]]
            free, still = np.full(m + 1, 10.0), np.ones(m + 1, bool)
            for d in (*np.arange(13.0, 131.0, 3.0), *np.arange(140.0, 421.0, 10.0)):
                p = c + n * d
                close = np.min([np.hypot(p[:, 0, None] - s.p[k::8, 0], p[:, 1, None] - s.p[k::8, 1]).min(1) for k in range(0, 8, 2)], 0)
                still &= close > d - 0.7
                free[still] = d
            out.append(free)
        return out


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
        s.fronts, s.trees, s.props, s.cards, s.marks, s.free, s.towers, s.lanes = [], [], [], [], [], [], [], []
        s.blocked = []      # (centre, axis along the front, half width, metres in front, metres behind)
        s.views = []        # (centre, axis along the front, half width, metres in front, bend from, bend to, its outer side, which mark)
        s.taken = {}        # what stands on the pavements: (side, tenth metre) -> (along, across, half length, half width)
        s.cliffs = {}       # walls of rock, by name: path relative to where they are put, away from the water, height, seed, how green
        s.lines = []        # the metro: (side, from, to, nearest and farthest from the middle)
        # A plan tells places as shares of the road, or in pieces of its path.
        s.place = road.leg if plan.get('legs') else lambda x: x * road.L
        s.sides = {k: [(s.place(a), s.place(b), kind) for a, b, kind in plan[name]] for k, name in ((-1, 'left'), (1, 'right'))}
        s.parts = [(s.place(a), s.place(b), d) for a, b, d in plan.get('parts', [])]
        own = plan.get('kinds', {})
        s.kinds = {k: {**KINDS.get(k, PLAIN), **own.get(k, {})} for k in (*KINDS, *(k for k in own if k not in KINDS))}
        n = range(len(plan['fronts']))
        s.sets = plan.get('sets') or {'houses': [i for i in n if plan['fronts'][i] is not plans.rampart], 'wall': [i for i in n if plan['fronts'][i] is plans.rampart]}
        s.room = road.rooms()
        s.hills = None
        if plan.get('hills'):
            from hills import Hills
            s.hills = Hills(s, plan['hills'], seed)

    def kind(s, side, q):
        q = s.r.wrap(q)
        return next((k for a, b, k in s.sides[side] if a <= q < b), 'houses')

    def ground(s, side, q):
        return s.kinds[s.kind(side, q)]

    def look(s, key, q, other=None):
        """What the plan says about a thing, here: a part of the road may differ from the rest."""
        return next((d[key] for a, b, d in s.parts if a <= q < b and key in d), s.plan.get(key, other))

    def reach(s, side, q):
        """How far from the middle there is room."""
        a = s.room[0 if side < 0 else 1]
        return float(np.interp(q / s.r.L * (len(a) - 1), np.arange(len(a)), a))

    def level(s, side, q, d):
        """Height of the land d metres from the middle, as the game draws it."""
        if s.hills:
            return s.hills.level(side, q, d) - 0.12      # the game adds that much to whatever stands behind a pavement
        y = float(s.r.high(q))
        if not s.ground(side, q)['slope']:
            return y
        return max(min(y, 0.0), y - max(0.0, d - s.r.width(q) - s.pave - 0.5) / 2.2)

    def above(s, q):
        """How far below the road the land lies."""
        return float(s.hills.below(q)) if s.hills else 0.0 if s.plan.get('climbs') else s.r.high(q)

    def land(s, p):
        """Height of the land anywhere."""
        return float(np.nan_to_num(s.hills.on_net(p[0], p[1]))) - 0.12 if s.hills else 0.0

    def free_at(s, p, margin=0.0):
        for c, u, half, front, back in s.blocked:
            d = p[:2] - c
            a, b = d @ u, d @ np.array([-u[1], u[0]])
            if abs(a) < half + margin and -back - margin < b < front + margin:
                return False
        return True

    def in_view(s, p, q, side, share=1.0):
        """Whether something at p, q metres along the road, would hide the landmark at the end of it, or the middle `share` of it."""
        for c, x, half, deep, q0, q1, outer, _ in s.views:
            d = p[:2] - c
            if side == outer and 0 <= s.r.ahead(q, q0) < s.r.ahead(q1, q0) and abs(d @ x) < half * share and 0 < d @ np.array([-x[1], x[0]]) < deep:
                return True
        return False

    # --- two things never stand in the same place
    def cells(s, q, d, along):
        side = 1 if d > 0 else -1
        return {(side, int(s.r.wrap(q + o) // 10)) for o in (*np.arange(-along, along, 10.0), along)}

    def is_free(s, q, d, along=0.35, across=0.35):
        return not any(s.r.gap(q, a) < along + l and abs(d - b) < across + w for c in s.cells(q, d, along) for a, b, l, w in s.taken.get(c, ()))

    def claim(s, q, d, along=0.35, across=0.35, anyway=False):
        """Takes the place if it is free, and says whether it was."""
        if not anyway and not s.is_free(q, d, along, across):
            return False
        for c in s.cells(q, d, along):
            s.taken.setdefault(c, []).append((q, d, along, across))
        return True

    # --- landmarks first: they claim their ground
    def place_marks(s):
        r = s.r
        for name, how, *a in s.plan.get('marks', []):
            f = landmarks.ALL[name]()
            f.skyline = True
            wide = f.w * f.k
            if how == 'corner':
                q0, q1, rad, turn = r.corners[a[0]]
                aim = a[2] if len(a) > 2 else q0
                t = r.dir(aim)
                # Straight on where the road turns away, as seen from `aim`.
                p0 = r.at(aim, 0.0)
                reach = 0
                for q in np.arange(q0, q0 + r.ahead(q1, q0), 2.0):
                    e = r.at(q, np.sign(turn) * (r.width(q) + s.pave))
                    if abs((e[:2] - p0[:2]) @ np.array([t[1], -t[0]])) < wide / 2:
                        reach = max(reach, (e[:2] - p0[:2]) @ t)
                c = p0[:2] + t * (reach + a[1])
                y = -t
                z = p0[2]
                where = r.wrap(q0 + 0.5 * r.ahead(q1, q0))
                plaza = a[1] + 6
                # Whoever comes down the road sees all of it: no house in front.
                s.views.append((c, np.array([y[1], -y[0]]), wide / 2, reach + a[1], q0 - 4, q1, np.sign(turn), len(s.marks)))
            elif how in ('end', 'begin'):      # across the end of an open road
                where = r.L if how == 'end' else 0.0
                t = r.dir(where) * (1 if how == 'end' else -1)
                p0 = r.at(where, 0.0)
                c, y, z, plaza = p0[:2] + t * a[0], -t, p0[2], a[0]
            else:      # beside the road
                side = -1 if how == 'left' else 1
                q = s.place(a[0])
                e = r.at(q, side * (r.width(q) + s.pave + a[1]))
                t = r.dir(q)
                y = side * np.array([-t[1], t[0]])      # it looks at the road
                c, z, where, plaza = e[:2] + t * (a[2] if len(a) > 2 else 0), s.level(side, q, r.width(q) + s.pave + a[1]), q, a[1] + 3
            x = np.array([y[1], -y[0]])
            s.marks.append(dict(name=name, front=f, p=np.array([*(c - x * wide / 2), z]), a=turn_to(y), s=float(where), k=f.k))
            s.blocked.append((c, x, wide / 2 + 3, plaza, 16 * f.k))
        for name, how, *a in s.plan.get('free', []):
            q = s.place(a[0]) if how != 'centre' else r.corners[a[0]][0]
            t = r.dir(q)
            right = np.array([t[1], -t[0]])
            if how == 'on':
                p, ang = r.at(q, 0.0), turn_to(t)
            elif how == 'centre':      # the middle of a bend
                q0, q1, rad, turn = r.corners[a[0]]
                q = r.wrap(q0 + 0.5 * r.ahead(q1, q0))
                p, ang = r.at(q, -np.sign(turn) * rad * 0.97), 0.0
                s.blocked.append((p[:2], np.array([1.0, 0]), 15, 15, 15))
            elif how == 'shore':      # starts at the kerb on the left and runs out over the water
                p, ang = r.at(q, -(r.width(q) + s.pave + 0.2)), turn_to(-right)
            elif how in ('left', 'right'):      # looks at the road from behind the pavement, turned by a[2] degrees; a[3]: metres to keep free around it
                sd = -1 if how == 'left' else 1
                d = r.width(q) + s.pave + a[1]
                p, ang = r.at(q, sd * d), turn_to(-sd * right) + np.radians(a[2] if len(a) > 2 else 0)
                p[2] = s.level(sd, q, d)
                half = a[3] if len(a) > 3 else 6
                if half:
                    s.blocked.append((p[:2], t, half, min(half, a[1] + 1), half))
            else:
                sd = 1 if how == 'off' else -1
                p, ang = r.at(q, sd * (r.width(q) + s.pave + a[1])), turn_to(-sd * right) + np.radians(a[2] if len(a) > 2 else 0) if name in ('tran_quoc',) or len(a) > 2 else s.rng.uniform(0, 6.28) if name == 'swan' else turn_to(t)
                p[2] = -1.0 if name in ('swan', 'river_bus', 'sampan', 'sen') else -0.6 if not s.hills else s.level(sd, q, r.width(q) + s.pave + a[1])
            s.free.append(dict(name=name, p=p, a=ang, s=float(q)))

    def place_lines(s):
        """The metro on its piers: (from, to, side, metres between the pavement and its middle, [(station, where)], metres it goes straight on
        before that and after it). No pier stands on a road: there the deck reaches further."""
        r = s.r
        for a, b, side, off, halts, *more in s.plan.get('metro', []):
            a, b, stops = s.place(a), s.place(b), [(name, s.place(x)) for name, x in halts]
            before, after = more or (0, 0)
            d = lambda q: side * (r.width(q) + s.pave + off)
            s.lines.append((side, a - 6, b + 6, r.width(a) + s.pave + off - 5.5, r.width(a) + s.pave + off + 5.5))
            q = np.arange(a, b + 1, 2.0)
            path = np.array([r.at(x, d(x))[:2] for x in q])
            head, tail = [v / np.hypot(*v) for v in (path[1] - path[0], path[-1] - path[-2])]
            path = np.concatenate([path[:1] - head * np.arange(before, 0, -2.0)[:, None], path, path[-1:] + tail * np.arange(2, after + 1, 2.0)[:, None]])
            q = np.r_[np.full(len(np.arange(before, 0, -2.0)), a), q, np.full(len(np.arange(2, after + 1, 2.0)), b)]      # which part of the road it belongs to
            run = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]
            at = lambda u: np.array([np.interp(u, run, path[:, k]) for k in (0, 1)])
            along = lambda u: float(np.interp(u, run, q))
            clear = lambda u: r.near(*at(u), 0, -1) > s.pave + 2.2
            u = 0.0
            while u < run[-1] - 20:
                for long in (30, 45, 60, 75, 90):
                    e = u + long
                    while np.hypot(*(at(e) - at(u))) < long and e < u + long + 6:
                        e += 0.1
                    if clear(e):
                        break
                m = (u + e) / 2
                if not any(abs(along(m) - x) < 48 for _, x in stops):
                    t = (at(e) - at(u)) / np.hypot(*(at(e) - at(u)))
                    s.props.append(dict(kind='viaduct' if long == 30 else f'viaduct {long}', p=np.array([*at(u), 0.0]), a=float(np.arctan2(t[1], t[0])), k=1.0, tint=0xffffff, s=min(along(m), r.L - 1)))
                    if u < before or e > run[-1] - after:
                        s.blocked.append((at(m), t, long / 2, 7, 7))
                u = e
            for name, x in stops:
                u = r.dir(x)
                # Its front looks at the road; it is drawn from its left end, as seen from there.
                y = -side * np.array([u[1], -u[0]])
                along_ = np.array([y[1], -y[0]])
                c = r.at(x, d(x))[:2]
                s.props.append(dict(kind=name, p=np.array([*(c - along_ * 48), 0.0]), a=turn_to(y), k=1.0, tint=0xffffff, s=float(x)))
                s.blocked.append((c, along_, 50, 12, 12))

    # --- houses
    def place_lanes(s):
        """Side streets: the rows of houses open where people cross the road."""
        r, rng = s.r, s.rng
        lanes = s.plan.get('lanes', 1.0)
        for q in r.crossings:
            if r.gap(q, r.start) < 30 or (r.open and (q < r.start or q > r.finish + 60)) or rng.random() > lanes:
                continue
            curve = [c for c in r.corners if r.gap(q, c[0]) < 45 or r.gap(q, c[1]) < 45]
            pick = [int(np.sign(curve[0][3]))] if curve else [[1], [-1], [1, -1]][int(rng.integers(3))]
            for side in pick:
                w = [8.0, 10.0, 12.0][int(rng.integers(3))]
                for way in (1, -1):
                    # Its edges lie half way between two samples of the road, where the game changes the ground.
                    n = round(w / r.ds)
                    i = round((q + way * (3.6 + w / 2)) / r.ds - n / 2)
                    q0, q1 = (i + 0.5) * r.ds, (i + n + 0.5) * r.ds
                    m = (q0 + q1) / 2
                    if r.open and not 8 < q0 < q1 < r.L - 8:
                        continue
                    ends = [r.at(k, side * (r.width(k) + s.pave)) for k in (q0, m, q1)]
                    if any(s.kind(side, k) != 'houses' for k in np.linspace(q0 - 7, q1 + 7, 5)) or s.reach(side, m) < r.width(m) + s.pave + 34:
                        continue
                    if any(abs(s.above(k)) > 1.2 for k in (q0, q1)) or not all(s.free_at(p, 2) for p in ends) or any(s.in_view(p, m, side) for p in ends):
                        continue
                    if any(l[0] == side and r.gap(m, (l[1] + l[2]) / 2) < 40 for l in s.lanes):
                        continue
                    s.lanes.append((side, float(q0), float(q1)))
                    s.claim(m, side * (r.width(m) + s.pave / 2), (q1 - q0) / 2 + 0.6, s.pave / 2 + 0.6, True)
                    break

    def choose(s, name, tight, last, sizes):
        """A house of that set, not one of the last few; wide ones only where the road is straight."""
        every = s.sets[name]
        fit = [i for i in every if not (tight and sizes[i][0] > 9)] or every
        choices = [i for i in fit if i not in last] or fit
        w8 = np.array([(0.55 if sizes[i][0] > 9 else 1.0) for i in choices])
        i = int(s.rng.choice(choices, p=w8 / w8.sum()))
        # Where that one does not fit, a narrower one may.
        slim = sorted((j for j in fit if sizes[j][0] < sizes[i][0] - 1), key=lambda j: -sizes[j][0])
        return [i] + slim[:1] + slim[-1:]

    def place_houses(s, sizes):
        r = s.r
        for side in (-1, 1):
            q, last = 0.0, []
            lanes = sorted((l[1], l[2]) for l in s.lanes if l[0] == side)
            while q < r.L - 1:
                g = s.ground(side, q)
                name = g['fronts'] and (s.look('houses', q, 'houses') if g['fronts'] == 'houses' else g['fronts'])
                if not name or (s.above(q) > 1.2 and g['slope'] and not g['below']):
                    q += 4
                    continue
                lane = next((l for l in lanes if l[0] - 1.5 <= q < l[1]), None)
                if lane:
                    q = lane[1] + 0.2
                    continue
                stop = next((l[0] for l in lanes if l[0] > q), 1e9)
                tight = r.bend(q + 4) * side > 1 / 120 or r.bend(q + 10) * side > 1 / 120
                for j in s.choose(name, tight, last, sizes):
                    e, house = s.house_at(q, side, sizes[j], g['back'])
                    if not r.open and e > r.L + 0.6 * (e - q) or r.open and e > r.L + 3:
                        q = r.L
                        break
                    if house and g['below']:
                        house['p'][2] = s.level(side, q, r.width(q) + s.pave + g['back'])
                    if house and e <= stop + 0.4:
                        tint = np.clip(s.rng.normal(1.0, 0.045, 3) * s.rng.uniform(0.90, 1.05), 0.75, 1.1)
                        s.fronts.append(dict(i=j, tint=tint, **house))
                        last = (last + [j])[-min(5, max(1, len(s.sets[name]) - 4)):]
                        q = e + (0.05 if g['back'] < 5 or g['below'] else s.rng.uniform(4, 16))
                        break
                else:
                    q += 2.0

    def house_at(s, q, side, size, back=0.0):
        """A house whose front begins q metres along the road: where it ends, and where it stands unless something is in the way."""
        r = s.r
        w, _, deep = size
        a = r.at(q, side * (r.width(q) + s.pave + back))
        e = q
        while e < q + 80:
            e += 0.5
            b = r.at(e, side * (r.width(e) + s.pave + back))
            if np.hypot(*(b[:2] - a[:2])) >= w:
                break
        at = (q + e) / 2
        mid = (a + b) / 2
        u = (b[:2] - a[:2]) / np.hypot(*(b[:2] - a[:2]))      # along the road
        y = -side * np.array([u[1], -u[0]])                   # towards the road
        ok = s.free_at(mid - np.array([*(y * 4), 0]), 1.0) and s.free_at(a, 0.5) and s.free_at(b, 0.5) and not any(s.in_view(p, at, side) for p in (a, mid, b))
        for behind in (deep, deep * 0.5):
            c = mid[:2] - y * behind
            ok = ok and r.near(*c, at, 45) >= 3.0 and r.near(*mid[:2], at, 45) >= s.pave * 0.6
        o = a if side > 0 else b      # local x runs forwards on the right, backwards on the left
        return e, dict(p=np.array([o[0], o[1], min(a[2], b[2])]), a=turn_to(y), s=float(r.wrap(at)), mid=mid[:2] - y * 6) if ok else None

    def narrow(s, sizes, q):
        return [i for i in s.sets[s.look('houses', q, 'houses')] if sizes[i][0] < 9]

    def row(s, c, along, y, long, q, z, sizes, apart=12.0):
        """Narrow houses side by side from c for `long` metres, looking along y. Stops where there is something else."""
        some, out, last = s.narrow(sizes, q), 0.0, []
        lined = np.array([f['mid'] for f in s.fronts])
        while out + 2 < long and some:
            i = int(s.rng.choice([j for j in some if j not in last] or some))
            w, _, deep = sizes[i]
            mid = c + along * (out + w / 2)
            corners = [mid + along * a + y * b for a in (-w / 2, w / 2) for b in (0.5, -deep)]
            if min(s.r.near(*k, 0, -1) for k in corners) < s.pave - 1 or np.hypot(*(lined - mid + y * 6).T).min() < apart:
                break
            x = np.array([y[1], -y[0]])
            s.fronts.append(dict(i=i, p=np.array([*(mid - x * w / 2), z]), a=turn_to(y), s=q, tint=np.clip(s.rng.normal(0.98, 0.04, 3), 0.75, 1.1), mid=mid - y * 6))
            last = (last + [i])[-3:]
            out += w + 0.05
        return out

    def close_squares(s, sizes):
        """Houses in line with a landmark at the end of a road, left and right of it, so that nobody looks past it into nothing."""
        ends = [(s.marks[n]['p'], s.marks[n]['a'], half, s.marks[n]['s']) for _, _, half, *_, n in s.views]
        ends += [(m['p'], m['a'], m['front'].w * m['k'] / 2, m['s']) for m in s.marks if s.r.open and m['s'] in (0.0, s.r.L)]
        for p, a, half, q in ends:
            y = np.array([-np.sin(a), np.cos(a)])
            x = np.array([y[1], -y[0]])
            for way in (-1, 1):
                s.row(p[:2] + x * half + x * way * (half + 2.0), x * way, y, 73, q, p[2], sizes, 6.0)

    def close_lanes(s, sizes):
        """Houses along the side streets and across their ends."""
        r = s.r
        for side, q0, q1 in s.lanes:
            q = (q0 + q1) / 2
            t = r.dir(q)
            away = side * np.array([t[1], -t[0]])
            c = r.at(q, side * (r.width(q) + s.pave))
            half = (q1 - q0) / 2 * (1 - side * r.bend(q) * (r.width(q) + s.pave)) + 0.8
            for way in (1, -1):
                s.row(c[:2] + t * way * half + away * 13.0, away, -way * t, 20, q, c[2], sizes, 7.0)
            # The last ones stand across its end.
            s.row(c[:2] + away * 36 - t * 11, t, -away, 21, q, c[2], sizes, 7.0)

    def place_quays(s, sizes):
        """Where a canal runs in under the road: a street along each bank, a row of houses that looks at the water, trees before it."""
        r, rng = s.r, s.rng
        for side in (-1, 1):
            wet = [(s.place(a), s.place(b)) for a, b in s.plan.get('quays', [])]
            for q0, q1 in wet:
                # The banks: where the water of this side begins and ends.
                q = np.arange(q0, q1, 0.5)
                there = q[[bool(s.ground(side, k)['wet']) for k in q]]
                if not len(there):
                    continue
                for at, way in ((there[0], -1), (there[-1], 1)):
                    if s.ground(side, at + way * 10)['fronts'] != 'houses':
                        continue
                    t = r.dir(at)
                    away = side * np.array([t[1], -t[0]])
                    c = r.at(at, side * (r.width(at) + s.pave))[:2] + t * way * 10.0
                    long = s.row(c + away * 15.0, away, -way * t, 88, at + way * 10, 0.0, sizes, 7.0)
                    # Where the road bends away the row is short: there trees stand close together, or one sees the backs of the houses.
                    for d in [*np.arange(12.0, 15 + long, 13.0), *np.arange(18 + long, 106, 5.0)]:
                        thick = d > 15 + long
                        p = c + away * (d + rng.uniform(-2, 2)) - way * t * (rng.uniform(-2, 6) if thick else 7.4)
                        if s.free_at(p, 1) and r.near(*p, at, 60) > s.pave + 2:
                            s.trees.append(dict(kind=s.species(s.look('trees', at) or [('me', 1.0)]), v=int(rng.integers(2)), p=np.array([*p, 0.0]), a=rng.uniform(0, 6.28),
                                                k=rng.uniform(0.95, 1.3) if thick else rng.uniform(0.7, 0.95), s=float(at), tint=s.autumn(), far=2))

    # --- trees
    def species(s, options):
        names, w = zip(*options)
        return names[int(s.rng.choice(len(names), p=np.array(w) / sum(w)))]

    def autumn(s):
        if not s.plan.get('leaf'):
            return None
        c, w = zip(*s.plan['leaf'])
        return c[int(s.rng.choice(len(c), p=np.array(w) / sum(w)))]

    def place_trees(s):
        r, plan, rng = s.r, s.plan, s.rng
        for side in (-1, 1):
            q = rng.uniform(4, 9)
            while q < r.L - 3:
                gap = s.look('gap', q)
                if not gap:
                    q += 10
                    continue
                g = s.ground(side, q)
                opts = s.look('trees', q)
                if g['wet']:
                    opts = s.look('shore', q, opts)
                for row in range(s.look('rows', q, 1) if not g['wet'] else 1):
                    if not opts or rng.random() > g['street']:
                        continue
                    name = s.species(opts)
                    d = r.width(q) + (s.pave - 1.7 if g['wet'] else 1.75 + row * 4.4)
                    # Between what stands there already.
                    at = next((q + o for o in rng.uniform(-1, 1) + np.array([0, 1.8, -1.8, 3.4]) if s.is_free(q + o, side * d, 0.5, 0.4)), None)
                    if at is None or r.open and at > r.L - 2:
                        continue
                    p = r.at(at, side * d)
                    hidden = any(s_ == side and s.place(a) <= r.wrap(at) < s.place(b) for s_, a, b in plan.get('clear', []))      # a view to keep open
                    hidden = hidden or s.in_view(p, at, side, 0.35)
                    if not hidden and (name == 'cau' or r.gap(at, r.start) >= 14):
                        k = r.bend(at) * side      # inside of a bend: keep the view open
                        if s.free_at(p, 2.0) and not (k > 1 / 60 and row == 0 and rng.random() < 0.6) and s.above(at) < 6:
                            s.claim(at, side * d, 0.5, 0.5, True)
                            s.trees.append(dict(kind=name, v=int(rng.integers(2)), p=p, a=rng.uniform(0, 6.28), k=rng.uniform(0.82, 1.12) * (0.62 if s.pave < 6 else 1), s=float(r.wrap(at)), tint=s.autumn()))
                q += gap * rng.uniform(0.75, 1.3)

    def place_woods(s):
        """Trees behind the pavement: in parks and forests; behind houses a screen of them, unless there are towers."""
        r, rng = s.r, s.rng
        planted = set()
        screen = None if s.plan.get('towers') or s.plan.get('night') else (17, 26, 5.4)
        for side in (-1, 1):
            q = 0.0
            while q < r.L:
                kind = s.kind(side, q)
                deep = s.kinds[kind]['deep'] or (screen if kind in ('houses', 'wall') else None)
                if not deep:
                    q += 6
                    continue
                lo, hi, many = deep
                # The closer the thicker: far ones hide behind them.
                off = lo + (hi - lo) * rng.random() ** 1.6
                d = r.width(q) + (s.ground(side, q)['near'] or s.pave) + off
                if s.kinds[kind].get('rows'):
                    across, along = s.kinds[kind]['rows']
                    d, there = lo + across * round(d / across), float(r.wrap(along * round(q / along)))
                    if (side, there, d) in planted or d < r.width(there) + s.pave + 1:
                        q += 100 / many * rng.uniform(0.5, 1.5)
                        continue
                    planted.add((side, there, d))
                    p = r.at(there, side * d)
                else:
                    p = r.at(q, side * d)
                line = any(sd == side and a <= q < b and d0 - 2 < d < d1 + 2 for sd, a, b, d0, d1 in s.lines)
                if d < s.reach(side, q) - 2 and not line and s.free_at(p, 2) and (d > r.width(q) + s.pave + 1 or s.claim(q, side * d, 0.6, 0.6)) and (screen is None or kind not in ('houses', 'wall') or r.near(*p[:2], q, 60) > 14) \
                        and not any(l[0] == side and l[1] - 4 < q < l[2] + 4 for l in s.lanes):
                    p[2] = s.level(side, q, d)
                    if s.hills:
                        slope = abs(s.hills.steep(side, q, d))
                        if slope > (0.5 if s.look('woods', q)[0][0] == 'tam-giac-mach' else 1.5):      # nothing takes root in a wall
                            q += 1.5
                            continue
                        p[2] -= 0.35 * slope
                    houses = kind in ('houses', 'wall')
                    names = [('xa-cu', 0.5), ('sau', 0.5)] if houses else s.look('woods', q, s.look('trees', q)) or [('xa-cu', 1.0)]
                    s.trees.append(dict(kind=s.species(names), v=int(rng.integers(2)) if not houses else 0, p=p, a=rng.uniform(0, 6.28), k=rng.uniform(1.1, 1.6) if houses else rng.uniform(0.75, 1.25),
                                        s=q, tint=None if houses else s.autumn(), far=1 if houses else 2 if off > 9 else 0))
                q += 100 / many * rng.uniform(0.55, 1.45)
        if r.open:
            # Nobody looks past the ends of the road into nothing.
            for where, t in ((0.0, -r.dir(0.0)), (r.L, r.dir(r.L))):
                c, x = r.at(where, 0.0), np.array([t[1], -t[0]])
                for off in np.arange(-66, 67, 6.0):
                    p = c + np.array([*(t * rng.uniform(16, 40) + x * (off + rng.uniform(-2, 2))), 0])
                    if s.free_at(p, 2) and min(r.near(*p[:2], where, -1), 99) > s.pave + 1:
                        if s.hills:
                            p[2] = s.land(p)
                        s.trees.append(dict(kind=s.species([('xa-cu', 0.5), ('dau', 0.5)]), v=int(rng.integers(2)), p=p, a=rng.uniform(0, 6.28), k=rng.uniform(0.9, 1.3), s=min(where, r.L - 1), tint=None, far=2))

    def bank(s, side, q, d):
        """Height of the ground d metres from the middle; at a quarry that is rock that leads down to the water."""
        g, y = s.ground(side, q), float(s.r.high(q))
        if s.hills or not g['wet']:
            return s.level(side, q, d)
        up = max(0.0, y) if g['verge'] else 0.0
        return y - (1.75 + up) * np.clip((d - s.r.width(q) - s.pave - 0.5) / max(g['shore'] + 1.3 * up, 0.1), 0, 1)

    def place_wild(s):
        """Bushes under the trees, rocks, and crowns that close the view where the land ends."""
        r, rng = s.r, s.rng
        clear = lambda side, q, d, p, m: d < s.reach(side, q) - 1.5 and s.free_at(p, m) and not any(sd == side and a <= q < b and d0 - 2 < d < d1 + 2 for sd, a, b, d0, d1 in s.lines)
        for side in (-1, 1):
            for what in ('shrubs', 'rocks', 'thicket'):
                q = 3.0
                while q < r.L - 3:
                    g = s.ground(side, q)
                    if not g[what]:
                        q += 5
                        continue
                    edge = r.width(q)
                    if what == 'thicket':
                        # At the far end of the land; beyond the end of the water.
                        d = min(s.reach(side, q) - 13 * g['wet'], edge + s.pave + sum(w for w, _ in g['land'])) + (rng.uniform(4, 11) if g['wet'] else -rng.uniform(2, 9))
                        near = edge + s.pave + 16
                    else:
                        near = edge + (s.pave + 0.4 if g['wet'] else g['near'] or s.pave)
                        d = near + (rng.uniform(0, g['shore'] + 1.5) if g['wet'] else 0.5 + 13 * rng.random() ** 1.5)
                    p = r.at(q, side * d)
                    if d >= near and clear(side, q, d, p, 4 if what == 'thicket' else 1) and (d > edge + s.pave + 1.5 or s.claim(q, side * d, 0.9, 0.9)):
                        p[2] = -1.4 if what == 'thicket' and g['wet'] else s.bank(side, q, d)
                        if s.hills:
                            slope = abs(s.hills.steep(side, q, d))
                            if slope > 1.1:
                                q += 1.5
                                continue
                            p[2] -= 1.1 * slope
                        if what == 'rocks':
                            k = float(np.clip(0.3 + rng.gamma(1.7, 0.33), 0.35, 2.4))
                            s.props.append(dict(kind=f'da {int(rng.integers(1, 4))}', p=p + (0, 0, 0.10 * k), a=rng.uniform(0, 6.28), k=k, tint=0xffffff, s=q))
                        else:
                            far = what == 'thicket'
                            s.trees.append(dict(kind='rung' if far else 'bui', v=int(rng.integers(2)), p=p, a=rng.uniform(0, 6.28), k=rng.uniform(0.75, 1.3) if far else rng.uniform(1.1, 2.5), s=q, tint=None, far=2 if far or d > near + 7 else 0))
                    q += 100 / g[what] * rng.uniform(0.55, 1.45)

    def place_cliffs(s):
        """The walls of a quarry: from the road out along the edge of the water, round it and back, with trees on top."""
        r, rng = s.r, s.rng
        for side in (-1, 1):
            for q0, q1, kind in s.sides[side]:
                g = s.kinds[kind]
                if not g['cliff']:
                    continue
                near = lambda q: float(r.width(q)) + s.pave + 0.3
                # As far as the game draws the water.
                inside = lambda q: 0.92 / abs(r.bend(q)) if r.bend(q) * side > 0 else 1e9
                far = lambda q: max(near(q), min(near(q) + g['land'][0][0], s.reach(side, q), inside(q)))
                q0, q1 = q0 + 1, q1 - 1
                line = [r.at(q0, side * d) for d in np.arange(near(q0) + 5, far(q0), 4.0)] + [r.at(q, side * far(q)) for q in np.arange(q0, q1, 4.0)] \
                    + [r.at(q1, side * d) for d in np.arange(near(q1) + 5, far(q1), 4.0)[::-1]]
                line = np.array(line)[:, :2]
                run = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
                u = np.linspace(0, run[-1], max(8, int(run[-1] / g['block'])))
                path = np.c_[np.interp(u, run, line[:, 0]), np.interp(u, run, line[:, 1])]
                for _ in range(3):      # round corners
                    path[1:-1] = (path[:-2] + 2 * path[1:-1] + path[2:]) / 4
                t = np.gradient(path, axis=0)
                t /= np.hypot(*t.T)[:, None] + 1e-9
                away = side * np.c_[t[:, 1], -t[:, 0]]
                waves = sum(np.sin(u / long + rng.uniform(0, 6.28)) for long in (7.0, 13.0, 29.0)) / 3
                high = g['cliff'] * (1 + 0.45 * waves) * np.clip(np.minimum(u, u[-1] - u) / 34, 0.14, 1)
                c = path.mean(0)
                name = f'vach da {len(s.cliffs) + 1}'
                s.cliffs[name] = (path - c, away, high, int(rng.integers(1 << 30)), g['green'])
                s.free.append(dict(name=name, p=np.array([*c, 0.0]), a=0.0, s=(q0 + q1) / 2))
                for i in range(3, len(u) - 3, 2):
                    if high[i] < 2 or rng.random() < 0.25:
                        continue
                    o = rng.uniform(6, 12)
                    p = np.array([*(path[i] + away[i] * o), np.interp(o, [3.6, 9, 17], [high[i], high[i] * 1.03, -0.7]) - 0.4])
                    name = s.species([('rung', 0.55), ('xa-cu', 0.25), ('dau', 0.2)])
                    s.trees.append(dict(kind=name, v=int(rng.integers(2)), p=p, a=rng.uniform(0, 6.28), k=rng.uniform(0.55, 0.85), s=float(np.clip(r.nearest(p[:2]), 1, r.L - 1)), tint=None, far=2))

    # --- furniture
    def add(s, kind, q, d, face=None, k=1.0, tint=None, h=0.0, turn=0.0):
        """Prop at (q, d); its +y looks at the road unless `face` is given."""
        p = s.r.at(q, d, h)
        t = s.r.dir(q)
        y = -np.sign(d) * np.array([t[1], -t[0]]) if face is None else face
        s.props.append(dict(kind=kind, p=p, a=turn_to(y) + turn, k=k, tint=tint if tint is not None else 0xffffff, s=float(s.r.wrap(q))))

    def somebody(s, q, d, turn, size=1.0, seated=False, along=None, who=None):
        """Puts a person there. Everybody comes by about as often as `CROWD` or the plan says."""
        names = [who] if who else [n for n in WHO if (n in SEATED) == seated]
        often = np.array([s.plan.get('crowd', {}).get(n, CROWD.get(n, 1.0)) for n in names]) + bool(who)
        who = WHO.index(names[int(s.rng.choice(len(names), p=often / often.sum()))])
        p = s.r.at(q, d)
        t = s.r.dir(q)
        # They look back along the road: the side drivers see.
        y = -t if along is None else along
        s.cards.append(dict(who=who, p=p, a=turn_to(y) + turn, size=size, s=float(s.r.wrap(q))))

    def step(s, side, off, long, q):
        """From the point `off` metres beside the road at q to the one `long` metres further on: both, and where the second lies."""
        at = lambda e: s.r.at(e, side * (s.r.width(e) + off))
        p, e = at(q), q + long * 0.7
        while np.hypot(*((n := at(e))[:2] - p[:2])) < long and e < q + long * 4:
            e += 0.05
        return p, n, e

    def beside(s, p, n):
        """How something that begins at p and runs to n along its own +x is turned, and how steeply it climbs."""
        u = n - p
        flat = np.hypot(*u[:2])
        return turn_to(np.array([-u[1], u[0]]) / flat), float(np.arcsin(np.clip(u[2] / flat, -1, 1)))

    def place_barriers(s):
        """Along the road's edge: concrete round the bends and on bridges, a guard rail on fast roads, a crowd fence elsewhere."""
        r = s.r
        for side in (-1, 1):
            q = 0.0
            while q < r.L - 1:
                curve = max(abs(r.bend(q + o)) for o in (-24, -12, 0, 12, 24))
                what = 'concrete' if curve > 1 / 130 or s.above(q) > 5 else s.look('fence', q, 'barrier')
                if s.hills:
                    rail = s.ground(side, q)['rail']
                    what = 'parapet' if s.above(q) > 1 else s.look('fence', q, 'guard') if rail is None else rail
                    if not what:
                        q += 4
                        continue
                long = 2.0 if what == 'concrete' else STRIP[what][1]
                p, n, e = s.step(side, 0.18, long, q)
                a, rise = s.beside(p, n)
                if what == 'concrete':
                    s.props.append(dict(kind='barrier', p=p, a=a, k=1.0, tint=0xb3261e, s=q, rise=rise))
                else:
                    s.cards.append(dict(who=STRIP[what][0], p=p, a=a, size=long, s=q, up=n[2] - p[2]))
                q = e
            if r.open:
                # Both ends are closed.
                for where, y in ((1.0, 1), (r.L - 1.0, -1)):
                    t = r.dir(where) * y
                    x = np.array([t[1], -t[0]])
                    for o in np.arange(0, r.width(where) + 0.4, 2.0):
                        s.props.append(dict(kind='barrier', p=r.at(where, 0.0) + np.array([*(x * side * (o + (2.0 if side < 0 else 0))), 0]), a=turn_to(t), k=1.0, tint=0xb3261e, s=float(where)))

    def place_borders(s):
        """What runs along the end of the pavement: a railing at the water and on bridges, a fence round a campus, a hedge, a wild edge."""
        r = s.r
        for side in (-1, 1):
            q = 0.0
            while q < r.L - 2:
                g = s.ground(side, q)
                edge = 'parapet' if g['wet'] and s.above(q) > 1.0 else g['edge']
                long = 2.4 if edge == 'balustrade' or not edge else STRIP[edge][1]
                if edge and (edge == 'parapet' or s.above(q) < 5) and s.kind(side, q) == s.kind(side, q + long):
                    p, n, e = s.step(side, g['near'] or s.pave + 0.1, long, q)
                    if s.free_at(p, 0) and s.free_at(n, 0):
                        a, _ = s.beside(p, n)
                        if edge == 'balustrade':
                            s.props.append(dict(kind='balustrade', p=p, a=a, k=1.0, tint=0xffffff, s=q))
                        else:
                            if s.hills:
                                p[2], n[2] = (s.level(side, x, float(r.width(x)) + (g['near'] or s.pave + 0.1)) for x in (q, e))
                            s.cards.append(dict(who=STRIP[edge][0], p=p, a=a, size=long, s=q, up=n[2] - p[2]))
                    q = e
                else:
                    q += long

    def place_signals(s):
        """What the traffic department puts up: lights and name plates where people cross, warnings before bends, stops for the bus."""
        r, rng = s.r, s.rng
        for q in r.crossings:
            if r.gap(q, r.start) < 30 or s.above(q) > 1.5 or s.plan.get('signals') is False:
                continue
            for side, at in ((1, q - 4.6), (-1, q + 4.6)):
                d = side * (r.width(at) + 0.80)
                if s.claim(at, d, 0.3, 0.3):
                    s.add('traffic_light', at, d)
            name = s.look('name', q)
            if name:
                side = 1 if rng.random() < 0.7 else -1
                at = q - 6.5 * side
                d = side * (r.width(at) + 1.0)
                if s.claim(at, d, 0.4, 0.4):
                    s.add(f'plate {name}', at, d, face=-r.dir(at), turn=rng.uniform(-0.15, 0.15))
        for q0, _, rad, turn in r.corners:
            at = q0 - 32
            if rad < 62 and (not r.open or at > 4):
                d = r.width(at) + 0.75
                if s.claim(at, d, 0.3, 0.3):
                    s.add('warning', at, d, face=-r.dir(at))
        if s.pave < 6:
            return
        q = 150.0
        while q < r.L - 40:
            d = r.width(q) + 2.45
            g = s.ground(1, q)
            if not g['wet'] and g['busy'] > 0.3 and s.above(q) < 0.8 and abs(r.bend(q)) < 1 / 150 and r.gap(q, r.start) > 60 and s.claim(q, d, 2.9, 1.1):
                s.add('bus_stop', q, d)
                for _ in range(int(rng.integers(2, 5))):
                    at, off = q + rng.uniform(-2.4, 2.4), d - rng.uniform(1.2, 1.6)
                    s.somebody(at, off, rng.uniform(-0.9, 0.9), rng.uniform(0.96, 1.04))
                q += 340 * rng.uniform(0.8, 1.25)
            else:
                q += 14
        q = 80.0
        while q < r.L - 20:
            side = 1 if rng.random() < 0.6 else -1
            d = side * (r.width(q) + 0.75)
            if s.ground(side, q)['busy'] > 0.3 and s.claim(q, d, 0.3, 0.3):
                s.add('no_parking', q, d, face=-side * r.dir(q))
            q += rng.uniform(90, 190)

    def place_lamps(s):
        r = s.r
        for side in (-1, 1):
            q = 9.0 if side > 0 else 9.0 + 14
            while q < r.L - 6:
                kind = s.look('lamps', q)
                if kind is None:
                    q += 14
                    continue
                every = 28 if kind != 'pole' else 24
                # A little aside if something stands there.
                at = next((q + o for o in (0, 2, -2, 4) if s.is_free(q + o, side * (r.width(q + o) + 0.85), 0.35, 0.35)), None)
                if at is not None and (kind != 'pole' or s.free_at(r.at(at, side * (r.width(at) + 0.85)), 0)):
                    d = side * (r.width(at) + 0.85)
                    s.claim(at, d, 0.35, 0.35)
                    k = 1.15 if kind == 'lamp_classic' else 1.0
                    s.add(kind, at, d, k=k)
                    near = min(r.gap(at, r.start), r.gap(at, r.finish))
                    if kind != 'pole' and (near < 170 or s.look('banners', at, False)):
                        s.add('banner', at, d, h=-0.75 if kind == 'lamp_classic' else 0.0)
                q += every

    def place_cars(s):
        """Parked on the pavement along the road, and waiting in the side streets."""
        r, rng = s.r, s.rng
        kinds = ['car', 'hatch', 'suv', 'taxi', 'van', 'truck', 'bus']
        some = lambda often: kinds[int(rng.choice(len(kinds), p=np.array(often) / sum(often)))]
        colour = lambda k: 0xf2f2ee if k == 'taxi' else int(rng.choice([0x2f7a4a, 0xd8b63a, 0x2c6aa8])) if k == 'bus' else int(rng.choice([0x2b5c8f, 0xe5e6e4, 0x7a2a24, 0x3f6f52])) if k == 'truck' else int(rng.choice(PAINTS))
        for side, q0, q1 in s.lanes:
            q, at = (q0 + q1) / 2, r.width((q0 + q1) / 2)
            for o in ((-0.24, 0.24) if q1 - q0 > 9 else (rng.choice([-0.2, 0.2]),)):
                k = some([3, 2, 2, 2, 1, 1.4, 0.8])
                long = CARS[k][0]
                s.add(k, q + o * (q1 - q0), side * (at + 1.5 + long + rng.uniform(0, 0.8)), tint=colour(k), turn=rng.normal(0, 0.05))
                if rng.random() < 0.6:
                    k = some([3, 2, 2, 2, 1, 1, 0])
                    s.add(k, q + o * (q1 - q0), side * (at + 1.5 + 2 * long + 1.6 + CARS[k][0] + rng.uniform(0, 0.8)), tint=colour(k), turn=rng.normal(0, 0.05))
            for _ in range(int(rng.integers(2, 6))):
                s.somebody(q + rng.uniform(-0.5, 0.5) * (q1 - q0), side * (at + rng.uniform(0.7, 1.3)), side * rng.uniform(0.35, 0.87), rng.uniform(0.95, 1.05))
        if s.pave < 6.5:
            return
        for side in (-1, 1):
            q = rng.uniform(12, 30)
            while q < r.L - 12:
                g = s.ground(side, q)
                share = s.look('cars', q, 0.30) * min(1.0, g['busy'])
                near = min(r.gap(q, r.start), r.gap(q, r.finish)) < 48
                if near or g['wet'] or s.above(q) > 0.8 or rng.random() > share:
                    q += rng.uniform(5, 12)
                    continue
                for _ in range(1 + int(rng.random() < 0.55) + int(rng.random() < 0.3)):
                    k = some([4, 3, 3, 1.6, 1.0, 0.9, 0.25])
                    long, wide = CARS[k]
                    q += long + 0.5
                    d = side * (r.width(q) + 1.55 + wide)
                    p = r.at(q, d)
                    if q < r.L - 8 and abs(r.bend(q)) < 1 / 70 and s.free_at(p, 1) and s.claim(q, d, long, wide):
                        # Mostly the way the traffic goes.
                        way = 1 if (side > 0) != (rng.random() < 0.15) else -1
                        s.add(k, q, d, face=way * r.dir(q), tint=colour(k), turn=rng.normal(0, 0.02))
                    q += long + 0.5
                q += rng.uniform(6, 16)

    def place_stands(s):
        """Those who sell, one beside the other where the plan says: (place, side, metres from the kerb to their middle, names). Somebody stands behind
        every one of them and a few before it, looking at what there is. What finds no room is told."""
        r, rng, left = s.r, s.rng, []
        for x, side, off, names in s.plan.get('stands', []):
            q = s.place(x)
            for name in names:
                if name is None:      # a gap
                    q += 3.0
                    continue
                long, deep = s.plan['room'][name]
                q += long + 0.25
                d = side * (r.width(q) + off)
                if not s.ground(side, q)['verge'] and s.claim(q, d, long, deep):      # on the pavement, also before a landmark or a lake
                    s.add(name, q, d, tint=int(rng.choice([0xc62a20, 0x2f7a4a, 0x2c5a9a, 0xe08a1e, 0xd0447a])), turn=rng.normal(0, 0.05))
                    away = side * np.array([r.dir(q)[1], -r.dir(q)[0]])      # from the road to the shop
                    sells = s.plan.get('sells', {}).get(name, ('vendor', 'cook', 'sitting lady'))
                    if sells:
                        who = sells[int(rng.integers(len(sells)))]
                        s.somebody(q + rng.uniform(-0.3, 0.3), d + side * (deep + 0.10), rng.normal(0, 0.3), rng.uniform(0.94, 1.02), who in SEATED, -away, who)
                    for _ in range(int(rng.integers(1, 4)) if sells else 0):
                        at, e = q + rng.uniform(-long, long), d - side * (deep + rng.uniform(0.25, 0.7))
                        if side * e > r.width(at) + 0.5 and s.claim(at, e, 0.2, 0.2):
                            s.somebody(at, e, rng.normal(0, 0.9), rng.uniform(0.95, 1.05), along=away if rng.random() < 0.6 else None)
                else:
                    left.append((name, round(x, 4)))
                q += long + 0.25
        if left:
            print('no room for', left, flush=True)

    def place_furniture(s):
        """Along the houses: scooters, stools, carts, planters, benches."""
        r, rng = s.r, s.rng
        for side in (-1, 1):
            q = 6.0
            while q < r.L - 4:
                g = s.ground(side, q)
                d0 = r.width(q)
                if s.above(q) > 5 or s.above(q) > 1.5 and g['slope']:
                    q += 6
                    continue
                dens = s.look('props', q)
                if g['wet']:
                    if rng.random() < dens.get('bench', 0) * 0.35 * min(1, g['busy'] * 2) and s.claim(q, side * (d0 + s.pave - 2.9), 0.9, 0.4):
                        s.add('bench', q, side * (d0 + s.pave - 2.9), face=side * np.array([r.dir(q)[1], -r.dir(q)[0]]))
                    q += rng.uniform(3, 6)
                    continue
                roll = rng.random() * 6
                if g['fronts'] == 'houses':
                    dens = {'banh_mi': 0.16, 'coconuts': 0.12, **dens}
                else:
                    dens = {k: v * g['busy'] for k, v in dens.items() if k in ('bench', 'planter', 'bin', 'coconuts', 'banh_mi') or g['busy'] > 0.9}
                back = side * (d0 + s.pave - 1.35)
                for name, w in dens.items():
                    roll -= w
                    if roll < 0:
                        break
                else:
                    name = None
                if name is None or not s.free_at(r.at(q, back), 1):
                    q += rng.uniform(2.0, 4.0)
                    continue
                if name == 'parked':
                    m = int(rng.integers(4, 11))
                    for j in range(m):
                        if s.claim(q + 0.72 * j, back, 0.34, 0.95):
                            s.add(['parked_sen', 'parked_loc', 'parked_ha_long'][int(rng.integers(3))], q + 0.72 * j, back, turn=rng.normal(np.pi, 0.08) + 0.35 * side, tint=int(rng.choice(SCOOTERS)))
                    q += 0.72 * m + 1
                elif name == 'stools':
                    for j in range(int(rng.integers(2, 5))):
                        d = side * (d0 + s.pave - rng.uniform(1.4, 2.9))
                        if not s.claim(q + 1.7 * j, d, 0.8, 0.7):
                            continue
                        s.add('stools', q + 1.7 * j, d, tint=int(rng.choice([0xc62a20, 0x1f5fb0, 0xc62a20])), turn=rng.uniform(-0.5, 0.5))
                        for _ in range(2):
                            s.somebody(q + 1.7 * j + rng.uniform(-0.7, 0.7), side * (d0 + s.pave - rng.uniform(1.2, 3.0)), rng.uniform(-0.6, 0.6), rng.uniform(0.96, 1.04), True)
                    q += 7
                else:
                    d = back if name != 'planter' else side * (d0 + 3.0)
                    if s.claim(q, d, 0.9, 0.6):
                        s.add(name, q, d, tint=int(rng.choice([0xb03024, 0x2f6b46, 0x2c5a9a, 0xe0a51e])), turn=rng.normal(0, 0.1) if name != 'planter' else 0)
                        if name == 'planter':
                            s.trees.append(dict(kind='bui', v=int(rng.integers(2)), p=r.at(q, d, 0.45), a=0, k=1.0, s=q, tint=None))
                        if name in ('banh_mi', 'coconuts', 'cart'):
                            s.somebody(q + rng.uniform(-0.4, 0.4), back + side * 0.75, side * rng.uniform(0.9, 1.6), rng.uniform(0.94, 1.0))
                    q += rng.uniform(2.5, 5)

    def place_flags(s, sizes):
        """The flag at every so many a house."""
        share = s.plan.get('flags', 0.13)
        for f in s.fronts:
            if s.rng.random() < share and sizes[f['i']][0] < 9:
                x = np.array([np.cos(f['a']), np.sin(f['a'])])
                p = f['p'] + np.array([*(x * 0.28), 2.75])
                # The light is taken in front of the house, not in its wall.
                s.props.append(dict(kind='flag', p=p, a=f['a'], k=1.0, tint=0xffffff, s=f['s'], lit=p + np.array([-x[1] * 1.6, x[0] * 1.6, 0])))

    def place_people(s):
        """Thick near the start, the finish and the bends, thin elsewhere."""
        r, rng = s.r, s.rng
        for side in (-1, 1):
            q = 0.0
            while q < r.L:
                near = np.exp(-min(r.gap(q, r.start), r.gap(q, r.finish)) / 55)
                curve = np.clip(abs(r.bend(q)) * 60, 0, 1)
                rate = s.look('people', q) * (0.10 + 1.0 * near + 0.45 * curve) * max(near, s.ground(side, q)['busy'])
                if rng.random() < rate and s.above(q) < 5:
                    for _ in range(1 + int(rng.random() < near) + int(rng.random() < 0.3)):
                        for lo, hi in ((0.75, 2.6), (0.7, 1.35), (0.7, 1.2)):
                            at, d = q + rng.uniform(-0.8, 0.8), side * (r.width(q) + rng.uniform(lo, hi))
                            if s.claim(at, d, 0.22, 0.22):
                                s.somebody(at, d, side * rng.uniform(0.35, 0.87), rng.uniform(0.95, 1.05))
                                break
                q += 1.5

    def place_gates(s):
        """An arch over the start and one over the finish."""
        r = s.r
        for name, q in {'start': r.start, 'finish': r.finish}.items() if r.open else (('start', r.start),):
            s.props.append(dict(kind=f'gate {name}', p=r.at(q, 0.0), a=turn_to(-r.dir(q)), k=1.0, tint=0xffffff, s=float(q)))
            for side in (-1, 1):
                s.claim(q, side * (r.width(q) + 0.55), 0.5, 0.5, True)
        # Whatever spans the road elsewhere: (what, where, metres to either side in which no house may stand[, the same along the road]).
        for name, x, *keep in s.plan.get('gantries', []):
            q = s.place(x)
            if keep:
                t = r.dir(q)
                deep = keep[1] if len(keep) > 1 else 9
                s.blocked.append((r.at(q, 0.0)[:2], np.array([t[1], -t[0]]), keep[0], deep, deep))
            s.props.append(dict(kind=name, p=r.at(q, 0.0), a=turn_to(-r.dir(q)), k=1.0, tint=0xffffff, s=float(q)))
            for side in (-1, 1):
                s.claim(q, side * (r.width(q) + 1.2), 0.5, 0.5, True)

    # --- far away
    def place_towers(s):
        """At random all round: (centre, turn, width, depth, height, which of the tower pictures)."""
        r, rng = s.r, s.rng
        c = r.p[:, :2].mean(0)
        size = np.ptp(r.p[:, :2], axis=0).max() / 2
        for _ in range(4000):
            if len(s.towers) >= s.plan.get('towers', 0):
                break
            a, d = rng.uniform(0, 2 * np.pi), size * rng.uniform(0.2, 1.7) + 30
            p = c + d * np.array([np.cos(a), np.sin(a)])
            s.tower(p, rng.uniform(16, 30), rng.uniform(15, 26), float(rng.choice([38, 52, 66, 80, 105, 130], p=[.25, .25, .2, .15, .1, .05])), rng.uniform(0, 1.57), 45)
        # Where the real ones stand: from, to, side, how many, heights, metres behind the pavement, which picture.
        for a, b, side, many, (h0, h1), (d0, d1), *look in s.plan.get('skyline', []):
            a, b = s.place(a), s.place(b)
            for i in range(many):
                for _ in range(12):
                    q = a + (b - a) * (i + rng.random()) / many
                    w = rng.uniform(18, 28)
                    p = r.at(q, side * (r.width(q) + s.pave + rng.uniform(d0, d1) + w / 2))[:2]
                    if s.tower(p, w, rng.uniform(16, 24), float(rng.uniform(h0, h1)), turn_to(r.dir(q)) + rng.choice([0, 0.3, -0.2]), 34, look[0] if look else 0, True):
                        break
        for name, side, x, d, *a in s.plan.get('giants', []):
            q = s.place(x)
            p = r.at(q, side * (r.width(q) + s.pave + d))[:2]
            for dx, dy, w, deep, z0, z1, look in landmarks.GIANTS[name]:
                turn = turn_to(r.dir(q)) + np.radians(a[0] if a else 0)
                o = np.array([np.cos(turn), np.sin(turn)]) * dx + np.array([-np.sin(turn), np.cos(turn)]) * dy
                s.towers.append(dict(p=np.array([*(p + o), z0 + s.land(p)]), a=turn, w=w, d=deep, h=z1 - z0, s=float(q), tint=np.array([1.0, 1, 1]), look=look))
            s.blocked.append((p, np.array([1.0, 0]), 26, 26, 26))

    def tower(s, p, w, deep, h, turn, apart, look=0, sure=False):
        r = s.r
        away = np.hypot(*(r.p[:, :2] - p).T) - r.hw
        i = int(np.argmin(away))
        if away[i] < s.pave + (24 if not sure else 14) + w * 0.8 or any(np.hypot(*(t['p'][:2] - p)) < apart for t in s.towers) or not s.free_at(p, 34 if not sure else 14):
            return False
        side = 1 if np.cross([*r.t[i], 0], [*(p - r.p[i, :2]), 0])[2] < 0 else -1
        if s.ground(side, i * r.ds)['wet']:
            return False
        s.towers.append(dict(p=np.array([*p, s.land(p) - 3 * bool(s.hills)]), a=turn, w=w, d=deep, h=h, s=i * r.ds, tint=np.clip(s.rng.normal(1, 0.08, 3), 0.8, 1.15), look=look))
        return True

    def strings(s):
        """Lanterns or bulbs hung across the road. Returns the wires that carry them, as `cables` does."""
        r, wires = s.r, []
        q = 16.0
        while q < r.L - 8:
            kind = s.look('strings', q)
            if not kind:
                q += 10
                continue
            w = r.width(q) + s.pave - 0.4
            a, b = r.at(q, -w, 6.4), r.at(q + s.rng.uniform(-2, 2), w, 6.4)
            for near, points, thick in ((True, 13, 0.012), (False, 5, 0.025)):
                t = np.linspace(0, 1, points)[:, None]
                wires.append((near, q, a + (b - a) * t - np.array([0, 0, 1.0]) * 4 * t * (1 - t) * 1.1, thick))
            m = 0 if kind == 'bulbs' else 6
            for j in range(m):
                u = (j + 0.5) / m
                c = a + (b - a) * u - np.array([0, 0, 1.0]) * 4 * u * (1 - u) * 1.1
                k = float(s.rng.uniform(0.9, 1.35))
                if kind == 'chochin':      # red ones of paper, all alike
                    s.props.append(dict(kind=kind, p=c - np.array([0, 0, 0.52]), a=0.0, k=1.0, tint=0xffffff, s=q))
                else:
                    s.props.append(dict(kind='lantern', p=c, a=0.0, k=k, tint=int(s.rng.choice([0xd8261c, 0xe8a21c, 0xd8261c, 0xe0562a, 0xc93a6a, 0x3f8f6a])), s=q))
            q += 10 if kind == 'bulbs' else 13
        for side, q0, q1 in s.lanes:
            q = (q0 + q1) / 2
            if s.look('strings', q) == 'chochin':      # an alley full of them
                t, c = r.dir(q), r.at(q, side * (r.width(q) + s.pave))
                away, half = side * np.array([t[1], -t[0], 0]), np.array([*t, 0]) * ((q1 - q0) / 2 - 0.3)
                for d in (3.5, 10, 16.5, 23, 29.5):
                    m = c + away * d + np.array([0, 0, 4.7])
                    ends = np.linspace(0, 1, 5)[:, None]
                    wires += [(near, q, m - half + 2 * half * ends - np.array([0, 0, 0.8]) * 4 * ends * (1 - ends), thick) for near, thick in ((True, 0.012), (False, 0.025))]
                    for u in (0.15, 0.38, 0.62, 0.85):
                        s.props.append(dict(kind='chochin', p=m - half + 2 * half * u - np.array([0, 0, 0.8 * 4 * u * (1 - u) + 0.52]), a=0.0, k=1.0, tint=0xffffff, s=q))
        return wires

    def fill(s, sizes):
        """Everything, in the order in which one makes room for the next. Returns the wires over the street."""
        s.place_marks()
        s.place_lines()
        s.place_gates()
        s.place_lanes()
        s.place_houses(sizes)
        s.close_squares(sizes)
        s.close_lanes(sizes)
        s.place_quays(sizes)
        s.place_signals()
        s.place_lamps()
        s.place_stands()
        s.place_cars()
        s.place_trees()
        s.place_woods()
        s.place_cliffs()
        s.place_wild()
        s.place_barriers()
        s.place_furniture()
        s.place_borders()
        s.place_flags(sizes)
        s.place_people()
        s.place_towers()
        return s.strings() + cables(s)


def cables(street):
    """Bundles of wires from pole to pole: (near, metres along the road, path, radius). Seen from afar, two stand for seven."""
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
