"""The ground floors of a street's houses as somebody on the pavement sees them: the same fronts as in street.py, photographed again from the
ground up to where signs end, about three times as sharp. Only who goes about on foot loads this.
Writes src/art/streets/<map>.near.webp and <map>.near.bin (which part of the large picture is where in this one).
Usage: python near.py <map> [...] [--quick]"""
import copy
import sys
import time

import cv2
import numpy as np
from PIL import Image

import atlas
import inside
import plans
from facades import Front
from pack import pack
from street import PLANS, STREETS, fitting
from tools import CACHE

SIZE = 4096
# Metres from the ground up that are taken; signs that begin below this are taken whole.
HIGH = 3.6


PLAIN = Front.goods


def emptied(s, x0, x1, z0, z1, y):
    """Front.goods, with everything but the walls taken out again: the room is furnished later. Chance goes on as if nothing had happened."""
    had = {k: len(q) for k, q in s.q.items()}
    PLAIN(s, x0, x1, z0, z1, y)
    walls, lamps = s.q['plaster'][had.get('plaster', 0):], s.q['tube'][had.get('tube', 0):]
    for k in s.q:
        del s.q[k][had.get(k, 0):]
    s.q['plaster'] += walls
    s.q['tube'] += lamps
    s.rooms = getattr(s, 'rooms', []) + [(x0, x1, z0, z1, y)]


class Sheet:
    """Many pictures in one square one."""

    def __init__(s, size=4096):
        s.a, s.x, s.y, s.row = np.zeros((size, size, 4), np.uint8), 0, 0, 0

    def add(s, im):
        a = np.asarray(im)
        n = len(s.a)
        if a.shape[1] > n:
            a = a[:, (np.arange(n) + 0.5).astype(int) * a.shape[1] // n]      # a very wide shop
        h, w = a.shape[:2]
        if s.x + w > n:
            s.x, s.y, s.row = 0, s.y + s.row + 2, 0
        if s.y + h > n:
            raise ValueError('too many shops')
        s.a[s.y:s.y + h, s.x:s.x + w] = a
        u0, v1, u1, v0 = s.x / n, 1 - s.y / n, (s.x + w) / n, 1 - (s.y + h) / n
        s.x, s.row = s.x + w + 2, max(s.row, h)
        return u0, v0, u1, v1


def furnish(f, n, sheet, night):
    """Puts into the rooms of front n what is sold there."""
    r = np.random.default_rng(n * 7 + 5)
    for x0, x1, z0, z1, y in getattr(f, 'rooms', ()):
        if z0 > 1:
            continue
        high, d = min(z1 - z0, 3.4), 2.6
        words = [b[5] for b in f.boards if b[0] < (x0 + x1) / 2 < b[2]]
        trade = inside.trade_of(' '.join(words[0][:2])) if words else ('goods', 'food', 'drink')[n % 3]

        def stand(im, a, b, c, e, at):
            u0, v0, u1, v1 = sheet.add(im)
            f.quad((a, at, c), (b, at, c), (b, at, e), (a, at, e), 'photo', 0xffffff, ((u1, v0), (u0, v0), (u0, v1), (u1, v1)))
        stand(inside.room(trade, x1 - x0, high, n * 13 + 1, night), x0, x1, z0, z0 + high, y - d + 0.02)
        w = min(x1 - x0 - 0.3, r.uniform(1.4, 2.2))
        if w > 0.9:
            a = r.uniform(x0 + 0.1, x1 - w - 0.1)
            stand(inside.counter(trade, w, n * 13 + 2), a, a + w, z0, z0 + 1.55, y - 1.3)
            if r.random() < 0.75:      # whoever keeps the shop
                who = str(r.choice(['uncle', 'office woman', 'student', 'student girl', 'phone', 'denim skirt', 'dress']))
                q = a + r.uniform(0.2, 0.8) * w
                stand(inside.somebody(who, str(r.choice(['stand', 'talk', 'phone'])), r.random(), r.uniform(-0.5, 0.5)), q - 0.5, q + 0.5, z0, z0 + 1.85, y - 1.7)
        if x1 - x0 > 3.2 and r.random() < 0.6:      # and who buys something
            q = r.uniform(x0 + 0.5, x1 - 0.5)
            stand(inside.somebody(str(r.choice(['tourist', 'office man', 'boy', 'phone', 'sun jacket', 'rider'])), 'stand', r.random(), r.uniform(2.2, 4.0)), q - 0.5, q + 0.5, z0, z0 + 1.85, y - 0.7)


def lower(f):
    """A front without its upper floors."""
    g = copy.copy(f)
    signs = [b for b in f.boards if b[1] < HIGH]
    g.h = min(f.h, max([HIGH] + [b[3] + 0.08 for b in signs if b[3] < HIGH + 2.5]))
    g.boards = [b for b in signs if b[3] <= g.h]
    g.q = {}
    for mat, quads in f.q.items():
        kept = []
        for corners, *rest in quads:
            p = np.array(corners, float)
            if mat == 'paint' and p[:, 1].min() > 0.1 and p[:, 1].max() < 0.7 and p[:, 2].max() < 0.3:
                continue      # stools in front of the house: from close by they would lie on it like paint
            if rest[0] in (0xc3c8ca, 0xa9c0c4) and p[:, 1].max() > 0.2 or mat == 'paint' and p[:, 1].min() > -0.01 and p[:, 1].max() < 0.21 and 0.89 < p[:, 2].min() and p[:, 2].max() < 1.2:
                continue      # the bare cabinet beside them
            if p[:, 2].min() >= g.h:
                continue
            p[:, 2] = np.minimum(p[:, 2], g.h)
            kept.append((tuple(map(tuple, p)), *rest))
        if kept:
            g.q[mat] = kept
    return g


def like(sharp, soft):
    """sharp, with the light and the colours at large of soft, so that nobody sees where one takes over from the other."""
    h, w = sharp.shape[:2]
    broad = lambda im: cv2.GaussianBlur(cv2.resize(im[..., :3], (max(4, w // 16), max(4, h // 16)), interpolation=cv2.INTER_AREA), (0, 0), 170 / 16)
    k = cv2.resize(np.clip((broad(soft) + 8) / (broad(sharp) + 8), 0.7, 1.45), (w, h), interpolation=cv2.INTER_LINEAR)
    return np.dstack([np.clip(sharp[..., :3] * k, 0, 255), sharp[..., 3:]])


def build(name, quick=False):
    t0 = time.time()
    plan = PLANS[name]
    night = bool(plan.get('night'))
    faces = plan.get('faces', [plans.tower]) if plan.get('towers') or plan.get('skyline') or plan.get('giants') else []
    Front.goods = emptied
    fronts = [f() for f in plan['fronts']] + [plans.side()] + [f() for f in faces]
    ppm = fitting(fronts, 2048, 40.0)
    was, _ = atlas.layout(fronts, 2048, ppm)
    ns = len(plan['fronts']) + 1
    sheet = Sheet(4096 if sum(x1 - x0 for f in fronts[:ns] for x0, x1, *_ in getattr(f, 'rooms', ())) < 100 else 8192)
    for n, f in enumerate(fronts[:ns]):
        furnish(f, n, sheet, night)
    low = [lower(f) for f in fronts[:ns]]
    # A sheet is as wide as the widest front.
    dense = min(fitting(low, SIZE, 170.0), (SIZE - 24) / max(f.w for f in low))
    now, used = atlas.layout(low, SIZE, dense)
    path = CACHE / f'near-{name}-{HIGH}{"-quick" if quick else ""}.npy'
    if path.exists():
        im = np.load(path)
    else:
        im = atlas.bake(low, name + '-near', SIZE, dense, night, 2 if quick else 4, photos=sheet.a)
        np.save(path, im)
    soft = np.asarray(Image.open(STREETS / f'{name}.fronts.webp').convert('RGBA')).astype(np.float32)
    out = im.astype(np.float32)
    boxes = []
    for f, (x, y, w, h), (X, Y, W, H) in zip(low, was, now):
        tall = min(h, int(round(f.h * ppm)))
        out[Y:Y + H, X:X + W] = like(out[Y:Y + H, X:X + W], soft[y + h - tall:y + h, x:x + w])
        # In shares of either picture, from the lower left corner: where it was, how large, where it is now, how large, and metres high.
        boxes.append((x / 2048, 1 - (y + h) / 2048, w / 2048, h / 2048, X / SIZE, 1 - (Y + H) / SIZE, w / ppm * dense / SIZE, h / ppm * dense / SIZE, f.h, fronts[len(boxes)].h))
    Image.fromarray(np.round(out).astype(np.uint8), 'RGBA').save(STREETS / f'{name}.near.webp', quality=66, method=6, alpha_quality=50, exact=True)
    (STREETS / f'{name}.near.bin').write_bytes(pack({}, boxes=np.round(boxes, 6).tolist()))
    print(f'{name}: {len(low)} ground floors at {dense:.0f} px/m (was {ppm:.0f}), {used / SIZE:.0%} full, {(STREETS / f"{name}.near.webp").stat().st_size / 1024:.0f} KB, {time.time() - t0:.0f}s', flush=True)


if __name__ == '__main__':
    for one in [a for a in sys.argv[1:] if not a.startswith('--')] or list(PLANS):
        build(one, '--quick' in sys.argv)
