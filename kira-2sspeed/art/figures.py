"""The two people of the waiting room. Bodies, hair and clothes are made in full detail (face.py, hair.py, outfit.py); then bake.py takes
pictures of them for light models of about ten thousand triangles each. dancers.py gives them a skeleton and writes the files."""
import pickle

import cv2
import numpy as np
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

import hair
import outfit
from bake import Light, Surface, charts, picture, place, unroll
from face import Marks, body, finer, mix, moves, noise, paint_eye, paint_skin, rgb, smoothstep
from people import pose, shoe, skin, take, tris, unit
from shape import Piece, merge
from tools import BODY, CACHE

SIZE = 1024
SOLE = 0.036                                       # what her boots have more underneath than his shoes
# Where things are in her picture: half her face (the other half mirrors it), an eye (middle, radius), lashes, a beauty spot; left, top, width, height.
FACE, EYE, LASH, SPOT = (6, 6, 456, 924), (866, 342, 88), (772, 440, 244, 64), (962, 250, 16, 16)
LID = 1.3                                          # the turn of an eyelid that 255 stands for, in radians
# What the shader does with a corner; src/view/person.ts has the same list.
KINDS = ['skin', 'cloth', 'jacket', 'hair', 'eye', 'leather', 'metal', 'trousers', 'lash']
KIND = {k: i for i, k in enumerate(KINDS)}


# --- how things are painted ------------------------------------------------------------------------------------------------
# Each takes places on the pattern, in metres, and gives colours and small heights.

def line(d, wide):
    """1 on a line, 0 a little beside it."""
    return np.exp(-(d / wide) ** 2)


def segment(p, a, b):
    a, b = np.array(a, float), np.array(b, float)
    t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * (b - a), axis=1), t


def seams(c, high, d, deep=0.0011, dark=0.34, stitch=None):
    """A seam at distance d, the cloth drawn in beside it, and stitches along it."""
    c = c * (1 - dark * line(d, 0.0019))[:, None] * (1 - 0.10 * line(d, 0.009))[:, None]
    high = high - deep * line(d, 0.0022) + deep * 0.4 * line(d - 0.005, 0.003)
    if stitch is not None:
        c = mix(c, rgb(stitch), 0.75 * line(d - 0.0050, 0.0011))
    return c, high


def paint_jacket(b):
    male = b.male

    def paint(r):
        x, y, z = np.abs(r[:, 0]), r[:, 1], r[:, 2]
        t = b.sleeve(r)
        arm = outfit.is_arm(b, r)
        c = np.full((len(r), 3), 0.80) * (1 + 0.035 * noise(r, 0.05, 1) + 0.025 * noise(r, 0.012, 2))[:, None]
        high = 0.00035 * noise(r, 0.011, 3)
        front = y > b.mid
        # Armhole, side, shoulder, down the back of the sleeve.
        c, high = seams(c, high, np.where(z > b.arm[2] - 0.13, np.abs(x - b.side), 1), 0.0016, 0.40)
        c, high = seams(c, high, np.where(arm, 1, np.abs(y - b.mid + 0.004)))
        c, high = seams(c, high, np.where(arm & (y < b.mid), np.abs(z - (b.arm[2] + (b.wrist - b.arm)[2] * np.clip(t, 0, 1))), 1), 0.0009, 0.25)
        # A yoke across the back.
        c, high = seams(c, high, np.where(arm | front, 1, np.abs(z - b.neck + 0.130 - 0.25 * x)), 0.0010, 0.28)
        # The zip along the open front, and its flap.
        gap = outfit.opening(b, z)
        e = np.where(front & ~arm, x - gap, 1)
        c = mix(c, np.tile((0.15, 0.15, 0.16), (len(r), 1)), 1 - smoothstep(0.0085, 0.0100, e))
        c = mix(c, np.tile((0.62, 0.62, 0.63), (len(r), 1)), (1 - smoothstep(0.0030, 0.0042, e)) * (0.55 + 0.45 * np.sign(np.sin(z * 2 * np.pi / 0.0052))))
        c, high = seams(c, high, np.abs(e - 0.024), 0.0008, 0.22)
        # Slanted pockets with a welt; hers is too short for them.
        d, k = segment(np.c_[x, z], (gap.mean() + 0.072, b.hem + 0.168), (gap.mean() + 0.112, b.hem + 0.040))
        d = np.where(front & ~arm & male, d, 1)
        welt = 1 - smoothstep(0.0070, 0.0085, d)
        c = c * (1 - 0.16 * welt)[:, None]
        high = high + 0.0016 * welt
        c, high = seams(c, high, np.abs(d - 0.0078), 0.0008, 0.35)
        c = c * (1 - 0.60 * line(d, 0.0016))[:, None]
        return np.clip(c, 0, 1), high
    return paint


def paint_ribs(r):
    """r: metres along the band, share across."""
    w = 0.5 + 0.5 * np.cos(r[:, 0] * 2 * np.pi / 0.0078)
    c = np.full((len(r), 3), 0.60) * (0.70 + 0.30 * w)[:, None] * (1 + 0.03 * noise(r * (1, 0.04, 1), 0.01, 4))[:, None]
    return np.clip(c, 0, 1), 0.0011 * w


def paint_shirt(b):
    def paint(r):
        y, z = r[:, 1], r[:, 2]
        c = np.tile(rgb(0xf1efe9 if b.male else 0xf5ece4), (len(r), 1)) * (1 + 0.012 * noise(r, 0.02, 5) + 0.010 * noise(r, 0.004, 6))[:, None]
        d = np.where(outfit.is_arm(b, r), 1, outfit.neckline(b, r))
        if not b.male:
            d = np.minimum(d, z - b.low)
        rib = d < 0.019
        w = np.cos(np.arctan2(r[:, 0], y - b.mid) * 90)
        high = 0.0003 * noise(r, 0.007, 7) + rib * (0.0007 + 0.00025 * w)
        return seams(c * np.where(rib, 0.97 + 0.02 * w, 1)[:, None], high, np.abs(d - 0.019), 0.0006, 0.22)
    return paint


def paint_jeans(b):
    hip, knee = (b.h.head(f'{k}.R') for k in ('upperleg01', 'lowerleg01'))
    dark, pale = rgb(0x2c3a52), rgb(0x6c82a2)

    def paint(r):
        x, y, z = np.abs(r[:, 0]), r[:, 1], r[:, 2]
        cy, turn = np.interp(z, [b.ankle, knee[2], hip[2]], [b.h.head('foot.R')[1], knee[1], hip[1]]), b.leg(r)
        k = np.sin(np.clip((z - knee[2] + 0.08) / (hip[2] - knee[2] + 0.10), 0, 1) * np.pi) ** 0.8
        fade = 0.62 * k * np.exp(-((turn - 0.05) / 0.62) ** 2) + 0.35 * np.exp(-((z - knee[2]) / 0.05) ** 2 - (turn / 0.7) ** 2)
        fade = fade + 0.30 * np.exp(-((np.abs(turn) - np.pi) / 0.6) ** 2) * k + 0.10 * noise(r, 0.05, 8)
        # Whiskers run from the crotch outwards.
        a = (z - hip[2] + 0.015) + 0.35 * (x - 0.02)
        fade = fade + 0.20 * np.exp(-((z - hip[2] + 0.02) / 0.05) ** 2) * (y > cy) * np.clip(np.cos(a * 2 * np.pi / 0.026), -0.4, 1)
        weave = 0.09 * noise(r * (1, 1, 0.10), 0.0016, 9) + 0.06 * noise(r * (1, 1, 0.3), 0.005, 10)
        c = mix(np.tile(dark, (len(r), 1)), np.tile(pale, (len(r), 1)), np.clip(fade, 0, 1) * 0.75 + 0.05) * (1 + weave)[:, None]
        high = 0.0004 * noise(r, 0.008, 11)
        rust = 0xa9824f
        leg = z < hip[2] + 0.06
        c, high = seams(c, high, np.where(turn > 0, np.abs(turn - np.pi / 2) * 0.075, 1), 0.0014, 0.40, None)
        c, high = seams(c, high, np.where(leg & (turn < 0), np.abs(turn + np.pi / 2) * 0.070, 1), 0.0014, 0.40, rust)
        c, high = seams(c, high, np.where(~leg, x, 1), 0.0014, 0.45, rust)
        # Fly, front pockets, back pockets.
        d = np.where((y > b.mid) & (z > hip[2] + 0.010), np.abs(r[:, 0] - 0.028 + 0.030 * np.clip((hip[2] + 0.045 - z) / 0.035, 0, 1) ** 2), 1)
        c, high = seams(c, high, d, 0.0005, 0.12, rust)
        d = np.abs(np.hypot((x - 0.158) / 1.0, (z - b.waist + 0.004) / 1.15) - 0.070)
        d = np.where((y > b.mid) & (z < b.waist - 0.006) & (x > 0.07), d, 1)
        c, high = seams(c, high, d, 0.0015, 0.42, rust)
        qx, qz = np.abs(x - 0.083), z - (b.waist - 0.118)
        box = np.maximum(qx - 0.053, np.maximum(qz - 0.052, -0.058 - qz + 0.25 * qx))
        d = np.where(y < b.mid - 0.02, np.abs(box), 1)
        c, high = seams(c, high + 0.0012 * (box < 0) * (y < b.mid - 0.02), d, 0.0008, 0.30, rust)
        # Turned up at the ankle.
        d = np.abs(z - b.ankle - 0.028)
        c, high = seams(c, high, d, 0.0008, 0.22, rust)
        return np.clip(c, 0, 1), high
    return paint


def paint_shorts(b):
    fork, hip = b.fork, b.h.head('upperleg01.R')

    def paint(r):
        x, y, z, turn = np.abs(r[:, 0]), r[:, 1], r[:, 2], b.leg(r)
        weave = 0.07 * noise(r, 0.030, 8) + 0.07 * noise(r * (1, 1, 0.2), 0.0020, 9) + 0.05 * noise(r * (0.2, 1, 1), 0.0020, 10)
        # Worn pale on the thighs, with whiskers from the fork outwards.
        pale = 0.55 * np.exp(-((turn / 0.9) ** 2 + ((z - fork - 0.010) / 0.050) ** 2)) * (y > b.mid)
        pale += 0.20 * np.exp(-((z - fork - 0.030 - 0.35 * x) / 0.004) ** 2) * (y > b.mid) + 0.16 * np.exp(-((z - fork - 0.048 - 0.40 * x) / 0.0035) ** 2) * (y > b.mid)
        c = mix(np.tile(rgb(0x3d4d66), (len(r), 1)), rgb(0x8195b2), pale) * (1 + weave)[:, None]
        high, front, below = 0.0003 * noise(r, 0.008, 11), y > b.mid, z < hip[2] - 0.02
        thread = 0xb98a4a
        c, high = seams(c, high, np.where(turn > 0, np.abs(turn - np.pi / 2) * 0.095, 1), 0.0014, 0.40, thread)
        c, high = seams(c, high, np.where(below & (turn < 0), np.abs(turn + np.pi / 2) * 0.070, 1), 0.0012, 0.35)
        c, high = seams(c, high, np.where(~below, x, 1), 0.0014, 0.45)
        c, high = seams(c, high, np.abs(z - b.belt + 0.040), 0.0010, 0.30, thread)
        # The curved front pockets, the fly, the patches behind.
        d = np.abs(np.hypot((x - 0.150) / 0.062, (z - b.belt + 0.040) / 0.066) - 1) * 0.062
        c, high = seams(c, high, np.where(front & (x < 0.145), d, 1), 0.0014, 0.42, thread)
        d = np.minimum(segment(np.c_[r[:, 0], z], (0.027, b.belt - 0.040), (0.025, b.belt - 0.105))[0], segment(np.c_[r[:, 0], z], (0.025, b.belt - 0.105), (0.002, b.belt - 0.130))[0])
        c, high = seams(c, high, np.where(front, d, 1), 0.0010, 0.28, thread)
        px, pz = np.abs(x - 0.066) - 0.038, b.belt - 0.075 - z
        d = np.maximum(px, np.maximum(-pz, pz - 0.078 + 0.35 * np.abs(x - 0.066)))
        c, high = seams(c, high, np.where(front, 1, np.abs(d)), 0.0014, 0.40)
        c, high = seams(c, high + 0.0009 * (1 - smoothstep(-0.002, 0.001, d)) * ~front, np.where(front, 1, np.abs(d + 0.005)), 0.0006, 0.10, thread)
        # Loops for the belt, a turned-up end.
        loop = (np.minimum(np.abs(x - 0.058), np.abs(x - 0.118)) < 0.0055) & (z > b.belt - 0.048)
        c, high = c * (1 - 0.10 * loop)[:, None], high + 0.0016 * loop
        e = z - outfit.shorts_end(b, r)
        c, high = seams(c * (1 + 0.10 * (e < 0.022))[:, None], high + 0.0010 * (e < 0.022), np.abs(e - 0.022), 0.0012, 0.38)
        return np.clip(c, 0, 1), high
    return paint


def paint_boots(b):
    """Black leather: a seam behind, a zip inside."""
    def paint(r):
        z, turn = r[:, 2], b.leg(r)
        c = np.tile(rgb(0x1d1b1e), (len(r), 1)) * (1 + 0.10 * noise(r, 0.018, 30) + 0.06 * noise(r, 0.0035, 31))[:, None]
        high = 0.00022 * noise(r, 0.0045, 32) + 0.00010 * noise(r, 0.0016, 33)
        c, high = seams(c, high, np.abs(np.abs(turn) - np.pi) * 0.050, 0.0010, 0.40)
        inner = np.abs(turn + np.pi / 2) * 0.050
        c = mix(c, np.tile((0.50, 0.50, 0.52), (len(r), 1)), (1 - smoothstep(0.0018, 0.0026, inner)) * (0.5 + 0.5 * np.sign(np.sin(z * 2 * np.pi / 0.0050))))
        c, high = seams(c, high, np.abs(inner - 0.0060), 0.0008, 0.35)
        c, high = seams(c, high, np.abs(outfit.boots_end(b, r) - z - 0.010), 0.0008, 0.35)
        return np.clip(c, 0, 1), high
    return paint


def paint_belt(male):
    def paint(r):
        c = np.tile(rgb(0x2b1d15 if male else 0x1b1a1d), (len(r), 1)) * (1 + 0.10 * noise(r * (1, 0.04, 1), 0.012, 12))[:, None]
        d = np.minimum(r[:, 1], 1 - r[:, 1]) * 0.036
        return seams(c * 1.1, 0 * d, np.where(r[:, 1] < 1, np.abs(d - 0.004), 1), 0.0005, 0.3)
    return paint


def paint_choker(r):
    return np.tile(rgb(0x141416), (len(r), 1)), None


def lashes(m):
    """Lashes on the upper lid of the right eye, longest outside: corners in three rows from the lid to the tips, faces, and how far along
    the lid and along the lash each corner is."""
    e = m.eye[1]
    p = outfit.resample(e['upper'], 12, False)
    t = np.linspace(0, 1, len(p))
    long = np.interp(t, [0, 0.3, 0.8, 1], [0.0048, 0.0066, 0.0104, 0.0100])[:, None] * m.scale
    out = unit((p - e['c']) * (1, 1, 0.3) + np.outer(t - 0.35, (0.010, 0, 0)))
    v = np.stack([p + out * long * a + (0, 0, 1) * long * b for a, b in ((0, 0), (0.55, 0.10), (0.85, 0.55))], 1).reshape(-1, 3)
    a = np.array([i * 3 + k for i in range(len(p) - 1) for k in (0, 1)])
    return v, np.r_[np.c_[a, a + 1, a + 4], np.c_[a, a + 4, a + 3]], np.repeat(out, 3, 0), np.c_[np.repeat(t, 3), np.tile((0, 0.5, 1), len(p))]


def lash_picture(w, h, edge=4):
    """Dark hairs side by side in little bunches, roots at the top; nothing within `edge` pixels of the other sides. Alpha is what counts."""
    r, k, many = np.random.default_rng(4), 8, 66
    a = np.zeros((h * k, w * k), np.float32)
    for i in range(many):
        t = np.linspace(0, r.uniform(0.70, 1), 12)
        x = (i + 0.5 + r.uniform(-0.3, 0.3)) / many
        # The tips of four or five lean together.
        x = x + ((np.floor(x * 15) + 0.5) / 15 - x) * 0.70 * t ** 1.5
        q = np.round(np.c_[(edge + x * (w - 2 * edge)) * k, t * (h - edge) * k] * 16).astype(np.int32)
        for j in range(11):
            cv2.line(a, q[j].tolist(), q[j + 1].tolist(), 1.0, max(2, round(11 - 0.9 * j)), cv2.LINE_AA, 4)
    # At the roots they stand so close that they make a line.
    a[:round(h * k * 0.15), edge * k:-edge * k] = 1
    a = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
    return np.dstack([0 * a, 0 * a, 0 * a, a])


def paint_shoe(h):
    """A plain trainer: our own lines, nobody's logo."""
    a, t = h.head('foot.R'), h.head('toe2-1.R')
    x0, y0, z0 = (a[0] + t[0]) / 2, a[1] - 0.062, h.floor
    white, second = rgb(0xeeece6), rgb(0x2f3742)

    def paint(r):
        x, y, z = r[:, 0] - x0, r[:, 1] - y0, r[:, 2] - z0
        c = np.tile(white, (len(r), 1)) * (1 + 0.02 * noise(r, 0.01, 13))[:, None]
        high = 0 * x
        sole = z < 0.021
        c[sole] = c[sole] * (0.93, 0.92, 0.88)
        c = c * (1 - 0.45 * line(z - 0.021, 0.0016) - 0.18 * line(z - 0.010, 0.0014) - 0.55 * (z < 0.004))[:, None]
        # Tongue and laces.
        w = np.interp(y, [0.085, 0.175], [0.020, 0.014])
        on = (np.abs(x) < w) & (y > 0.080) & (y < 0.180) & ~sole & (z > 0.040)
        lace = 0.5 + 0.5 * np.cos((y - 0.35 * np.abs(x)) * 2 * np.pi / 0.0135)
        c = np.where(on[:, None], mix(np.tile(white * 0.55, (len(r), 1)), np.tile(white, (len(r), 1)), smoothstep(0.35, 0.6, lace)), c)
        high = high + on * 0.0016 * smoothstep(0.35, 0.6, lace)
        c, high = seams(c, high, np.where((z > 0.030) & ~sole, np.abs(np.abs(x) - w - 0.003) + 1 * ((y < 0.075) | (y > 0.185)), 1), 0.0010, 0.35)
        # Toe cap, heel, two slanting stripes.
        c, high = seams(c, high, np.where(sole, 1, np.abs(y - 0.196 + 9 * x * x)), 0.0009, 0.30)
        heel = (y < 0.036 - 0.25 * (z - 0.05)) & ~sole
        c[heel] = second
        s = y + 0.55 * z
        stripe = (np.abs(s - 0.118) < 0.0055) | (np.abs(s - 0.138) < 0.0055)
        c[stripe & ~sole & ~on & (np.abs(x) > w + 0.006)] = second
        return np.clip(c, 0, 1), high
    return paint


def paint_foot(h):
    """The foot of her boots: the same leather, a seam across the toes, a thick ribbed sole with a pale welt."""
    a, t = h.head('foot.R'), h.head('toe2-1.R')
    x0, y0, z0 = (a[0] + t[0]) / 2, a[1] - 0.062, h.floor

    def paint(r):
        x, y, z = r[:, 0] - x0, r[:, 1] - y0, r[:, 2] - z0
        c = np.tile(rgb(0x1d1b1e), (len(r), 1)) * (1 + 0.10 * noise(r, 0.018, 30) + 0.06 * noise(r, 0.0035, 31))[:, None]
        high, sole = 0.00020 * noise(r, 0.0045, 32), z < 0.021
        c, high = seams(c, high, np.where(sole, 1, np.abs(y - 0.190 + 9 * x * x)), 0.0009, 0.35)
        c, high = seams(c, high, np.where(sole, 1, np.abs(y - 0.050 + 0.25 * (z - 0.05))), 0.0009, 0.35)
        c[sole] = rgb(0x2b2a2e)
        rib = 0.5 + 0.5 * np.cos(z * 2 * np.pi / 0.0095)
        c, high = c * (1 - 0.35 * sole * (1 - rib))[:, None], high + sole * 0.0010 * rib
        welt = line(z - 0.0205, 0.0022)
        c = mix(c, np.full((len(r), 3), 0.62), welt * (0.45 + 0.55 * (np.sin((x + y) * 2 * np.pi / 0.0060) > -0.2)))
        return np.clip(c, 0, 1), high
    return paint


# --- light models -------------------------------------------------------------------------------------------------------------

def thinner(v, f, n, want, uv=None, keep=None, weight=0.02):
    """Fewer triangles; corners stay where some of the old ones were. Returns which, and the triangles."""
    from shape import _simplify
    if len(f) <= want:
        used, g = np.unique(f, return_inverse=True)
        return used, g.reshape(-1, 3)
    a = np.c_[unit(n), uv] if uv is not None else unit(n)
    a = np.ascontiguousarray(a, np.float32)
    w = np.array([weight] * 3 + ([weight * 4] * 2 if uv is not None else []), np.float32)
    v32, f32, out = np.ascontiguousarray(v, np.float32), np.ascontiguousarray(f, np.uint32), np.empty(f.size, np.uint32)
    lock = None if keep is None else np.ascontiguousarray(keep, np.uint8)
    k = _simplify(out.ctypes.data, f32.ctypes.data, f32.size, v32.ctypes.data, len(v32), 12, a.ctypes.data, a.shape[1] * 4, w.ctypes.data, len(w), None if lock is None else lock.ctypes.data, int(want) * 3, 1.0, 0, None)
    used, g = np.unique(out[:k], return_inverse=True)
    return used, g.reshape(-1, 3)


def shut(v, f, r, m, H):
    """Brings the inner edges of the lips together where they touch: nothing is behind them. r: corners in the rest pose; H: the head's matrix."""
    key, count = np.unique(np.sort(np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]], 1), axis=0, return_counts=True)
    # The middle of the face is an edge too where only half of it is modelled.
    i = np.unique(key[(count == 1) & (np.abs(r[key][..., 0]).max(1) > 1e-4)])
    back, high = m.crease(r[i, 0])
    near = (np.abs(r[i, 0]) < 0.029) & (np.abs(r[i, 2] - high) < 0.010) & (np.abs(r[i, 1] - back) < 0.014)
    i, back, high = i[near], back[near], high[near]
    # Each goes a hair further than the middle; an edge belongs to the lip its triangles are on.
    z = np.zeros(len(v))
    np.add.at(z, f, np.repeat(r[f][..., 2].mean(1)[:, None], 3, 1))
    above = z[i] / np.bincount(f.ravel(), minlength=len(v))[i] > r[i, 2]
    p = np.c_[r[i, 0], back - 0.0004, high + np.where(above, -0.0003, 0.0003)]
    v = v.copy()
    v[i] = p @ H[:3, :3].T + H[:3, 3]
    return v


def lids(m, at, r, n):
    """How far corners turn about the eye when it closes, in radians; 0 for most. at: which of the body's n corners they are, r: where they rest."""
    out = np.zeros(len(at))
    for side in ('left', 'right'):
        i, d = moves(f'expression/units/asian/eye-{side}-closure')
        e = m.eye[1 if r[np.isin(at, i), 0].mean() > 0 else -1] if np.isin(at, i).any() else None
        if e is None:
            continue
        whole = np.zeros((n, 3))
        whole[i] = d * m.scale * (1 - m.closed)
        p = r - e['c']
        q = p + whole[at]
        turn = np.arctan2(p[:, 2], p[:, 1]) - np.arctan2(q[:, 2], q[:, 1])
        out = np.maximum(out, np.where((np.linalg.norm(p, axis=1) < 0.026 * m.scale) & (p[:, 1] > 0), turn, 0))
    return np.clip(out / LID, 0, 1)


def calm(s, k, times=160):
    """Turns the corners' normals of a surface by k (0 to 1) towards those of a smoother one: light then draws the large shapes of a face,
    not every little fold."""
    e = np.r_[s.f[:, [0, 1]], s.f[:, [1, 2]], s.f[:, [2, 0]]]
    a = coo_matrix((np.ones(len(e) * 2), (e.ravel(), e[:, ::-1].ravel())), (len(s.v), len(s.v))).tocsr()
    a.data[:] = 1
    a = diags(1 / np.maximum(np.asarray(a.sum(1)).ravel(), 1)) @ a
    n = s.n
    for _ in range(times):
        n = 0.5 * n + 0.5 * (a @ n)
    s.n = unit(s.n * (1 - k)[:, None] + unit(n) * k[:, None])


def unfold(v, f, n, times=8):
    """Irons out triangles that lie on their face: what is left of a deep crease would show its dark inside."""
    e = np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]
    key, count = np.unique(np.sort(e, axis=1), axis=0, return_counts=True)
    rim = np.zeros(len(v), bool)
    rim[key[count == 1]] = True
    e = np.r_[e, e[:, ::-1]]
    near = np.maximum(np.bincount(e[:, 0], minlength=len(v)), 1)[:, None]
    v, n = v.copy(), n.copy()
    for _ in range(times):
        g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        bad = ((unit(g)[:, None] * n[f]).sum(-1) < 0.30).any(1)
        i = np.zeros(len(v), bool)
        i[f[bad]] = True
        if not i.any():
            break
        s, own = np.zeros_like(v), np.zeros_like(v)
        np.add.at(s, e[:, 0], v[e[:, 1]])
        m = i & ~rim
        v[m] += (s / near - v)[m] * 0.6
        g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        np.add.at(own, f.ravel(), np.repeat(g, 3, 0))
        n[i] = unit(own)[i]
    return v, n


def rounder(v, f, n, times=8):
    """Swaps the side two triangles share where that makes them less pointed: long thin ones turn over when a sleeve bends."""
    def shape(a, b, c):
        # 1: all sides the same; 0: a line.
        q = np.cross(b - a, c - a)
        return 2 * 3 ** 0.5 * np.linalg.norm(q) / ((b - a) @ (b - a) + (c - b) @ (c - b) + (a - c) @ (a - c) + 1e-15), q / (np.linalg.norm(q) + 1e-15)
    f = f.copy()
    for _ in range(times):
        side = {(int(t[i]), int(t[(i + 1) % 3])): k for k, t in enumerate(f) for i in range(3)}
        done, swapped = set(), 0
        good = [shape(*v[t])[0] for t in f]
        for (a, b), k in sorted(side.items(), key=lambda e: good[e[1]]):
            m = side.get((b, a))
            if m is None or k in done or m in done:
                continue
            c, d = (int(next(q for q in f[t] if q not in (a, b))) for t in (k, m))
            if (c, d) in side or (d, c) in side:
                continue
            (q1, n1), (q2, n2) = shape(v[a], v[b], v[c]), shape(v[b], v[a], v[d])
            (q3, n3), (q4, n4) = shape(v[c], v[a], v[d]), shape(v[d], v[b], v[c])
            if min(q3, q4) > min(q1, q2) * 1.15 and (n1 @ n2 > 0.80 or min(q1, q2) < 0.2) and min(n3 @ n[[c, a, d]].mean(0), n4 @ n[[d, b, c]].mean(0)) > 0.6:
                f[k], f[m] = (c, a, d), (d, b, c)
                done |= {k, m}
                swapped += 1
        if not swapped:
            break
    return f


def clip(f, value, *lists):
    """The part of a mesh where value is positive, cut cleanly through its triangles: the lists for its corners, and the triangles."""
    on = value > 0
    count = on[f].sum(1)

    def first(t, m):
        i = m[t].argmax(1)
        return np.stack([t[np.arange(len(t)), (i + k) % 3] for k in range(3)], 1)
    one, two = first(f[count == 1], on), first(f[count == 2], ~on)
    edge, at = np.unique(np.r_[one[:, [0, 1]], one[:, [0, 2]], two[:, [1, 0]], two[:, [2, 0]]], axis=0, return_inverse=True)
    a, b, c, d = np.split(at.ravel() + len(value), np.cumsum([len(one), len(one), len(two)]))
    g = np.r_[f[count == 3], np.c_[one[:, 0], a, b], np.c_[c, two[:, 1], two[:, 2]], np.c_[c, two[:, 2], d]]
    k = (value[edge[:, 0]] / (value[edge[:, 0]] - value[edge[:, 1]]))[:, None]
    used, g = np.unique(g, return_inverse=True)
    return [np.r_[q, q[edge[:, 0]] * (1 - k) + q[edge[:, 1]] * k][used] for q in lists] + [g.reshape(-1, 3)]


def base_uv(name):
    """Quads of a group of the body, as corners of the body and as corners of its flat layout, and that layout."""
    on, vt, vtq, vq = None, [], [], []
    for row in open(BODY / '3dobjs/base.obj'):
        if row.startswith('vt '):
            vt.append([float(q) for q in row.split()[1:3]])
        elif row.startswith('g '):
            on = row.split()[1] == name
        elif row.startswith('f ') and on:
            p = [q.split('/') for q in row.split()[1:]]
            vq.append([int(q[0]) - 1 for q in p])
            vtq.append([int(q[1]) - 1 for q in p])
    return np.array(vq), np.array(vtq), np.array(vt)


def hidden(v, f, blockers, rays=160):
    """How far each corner is from the nearest triangle that can be seen from outside past the other surfaces."""
    p = v[f].mean(1)
    n = Piece(v, f).n[f].mean(1)
    i = np.arange(rays) + 0.5
    z, a = 1 - 2 * i / rays, i * np.pi * (3 - 5 ** 0.5)
    ways = np.c_[np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z]
    open_ = np.zeros(len(f), int)
    for d in ways:
        m = (n @ d > 0.05) & (abs(d[2]) < 0.75)
        free = m.copy()
        for s in blockers:
            h = s.scene.run((p + n * 0.002).astype(np.float32), np.tile(d, (len(p), 1)).astype(np.float32), query='OCCLUDED')
            free &= h != 0
        open_ += free
    return cKDTree(p[open_ > 0]).query(v)[0]


def mirror(L, name):
    """The same on the other side of the body."""
    m = Light(name, L.v * (-1, 1, 1), L.f[:, ::-1], L.kind, L.of, L.reach, L.uv, L.n * (-1, 1, 1), like=L.name, mat=L.mat, part=L.part)
    if hasattr(L, 'open'):
        m.open = L.open
    return m


def surface(name, cloth, paint):
    return Surface(name, cloth.v, tris(cloth.q), cloth.r, paint)


def figure(male, neutral, again=False):
    """Everything about one of them: the light mesh with uv, its pieces for the skeleton, and the pictures."""
    who = 'nam' if male else 'nu'
    h = body(who)
    M = pose(h, **neutral)
    b = outfit.Body(h, M, male)
    CACHE.mkdir(parents=True, exist_ok=True)
    kept = CACHE / f'outfit-{who}.pkl'
    if again or not kept.exists():
        kept.write_bytes(pickle.dumps({k: (c.v, c.q, c.r, c.name) for k, c in outfit.dress(b).items()}))
    worn = {k: outfit.Cloth(*c) for k, c in pickle.loads(kept.read_bytes()).items()}
    for k in ('trousers', 'boots'):
        if k in worn:
            worn[k].v = b.clear(worn[k].v)
    extra, buckle = outfit.trim(b, worn)
    m = Marks(h, who)
    posed = skin(h, M)

    # --- in full detail
    quads, flat, vt = base_uv('body')
    rest = h.v[quads].mean(1)
    data = np.c_[h.v, m.area]
    eyes = (m.eye[1]['c'] + m.eye[-1]['c']) / 2 + (0, 0.012, 0)
    ear = (m.ear[0][1] - eyes[1]) * 1000, (m.ear[1][1] - eyes[1]) * 1000, (m.ear[1][2] - eyes[2]) * 1000
    joints = np.array([h.head(f'finger{q}-{j}.R') for q in range(1, 6) for j in (1, 2, 3)] + [h.tail(f'finger{q}-3.R') for q in range(1, 6)])

    def paint_head(d):
        c, _ = paint_skin(m, d[:, :3], d[:, 3:])
        q = (d[:, :3] - eyes) * 1000
        inside = hair.grown(q, ear) + 2.0 * noise(d[:, :3], 0.004, 21) + 1.2 * noise(d[:, :3], 0.0012, 22)
        if not male:
            inside += 13 * np.exp(-((np.abs(q[:, 0]) - 24) / 11) ** 2) * (q[:, 1] > -40)       # where the parting begins
        k = smoothstep(-1, 26, inside) * 0.45 + smoothstep(-2, 5, inside) * 0.50 if male else smoothstep(-2, 4, inside) * 0.95
        k = np.clip(k * (1 + (0.35 if male else 0.1) * noise(d[:, :3], 0.0011, 23)), 0, 0.97) * (1 - smoothstep(0.02, 0.10, d[:, 7]))
        # How much of it is skin goes into alpha: the shader knows the colour of the hair.
        return np.c_[c, 1 - k], None

    def paint_hand(d):
        c, _ = paint_skin(m, d[:, :3], d[:, 3:] * 0)
        near = cKDTree(joints).query(d[:, :3] * (1, 1, 1))[0]
        red = rgb(0xc4705a if male else 0xe08470)
        return mix(c, c * 0.4 + red * 0.6, 0.38 * np.exp(-(near / 0.010) ** 2)), None
    top = b.neck - (0.052 if male else 0.034 + outfit.SCOOP[1])
    face = (rest[:, 2] > top - 0.040) & (np.abs(rest[:, 0]) < 0.15)
    main = (vt[flat].mean(1)[:, 0] > 0.63) & (vt[flat].mean(1)[:, 1] > 0.135)
    used, q = np.unique(quads[face], return_inverse=True)
    q, d = finer(q.reshape(-1, 4), np.c_[posed[used], data[used]], 3)
    high = [Surface('head', d[:, :3], tris(q), d[:, 3:], paint_head)]
    if not male:
        # Hers is drawn softly: only lids and lips keep more of their relief.
        r = d[:, 3:6]
        lid = np.exp(-(np.min([np.linalg.norm(r - e['c'], axis=1) for e in m.eye.values()], axis=0) / (0.021 * m.scale)) ** 4)
        lip = smoothstep(0.1, 0.5, d[:, 6:8].max(1))
        calm(high[0], smoothstep(0.0, 0.06, r[:, 1]) * (r[:, 2] > b.neck) * (0.85 - 0.35 * lid - 0.45 * lip))
        # The light reaches under her nose.
        high[0].n = unit(high[0].n + 1.6 * np.exp(-(np.linalg.norm((r - m.tip + (0, 0.008, 0.0085)) / (1.4, 1, 0.8), axis=1) / 0.0075) ** 2)[:, None] * (0, 0.8, 0.6))
    limit = posed.copy()
    limit[used] = d[:len(used), :3]
    # The hand is a piece of its own in the flat layout; it goes on up the sleeve.
    a, c = flat[:, [0, 1, 2]].ravel(), flat[:, [1, 2, 3]].ravel()
    isle = connected_components(coo_matrix((np.ones(len(a)), (a, c)), (len(vt), len(vt))), False)[1][flat[:, 0]]
    hand = isle == isle[np.argmax(rest[:, 0])]
    wrist = (b.sleeve(rest) > 0.84) & (rest[:, 0] > 0) & ~hand
    used, q = np.unique(quads[hand | wrist], return_inverse=True)
    q, d = finer(q.reshape(-1, 4), np.c_[posed[used], data[used]], 2)
    high.append(Surface('hand', d[:, :3], tris(q), d[:, 3:], paint_hand))
    limit[used] = d[:len(used), :3]
    # Between a short shirt and the belt, and between shorts and boots.
    trunk = ~outfit.is_arm(b, rest)
    bare = {} if male else {
        'belly': (rest[:, 2] > b.belt - 0.045) & (rest[:, 2] < b.low + 0.050) & trunk,
        'thigh.R': (rest[:, 2] > b.knee + 0.070) & (rest[:, 2] < b.fork + 0.035) & (rest[:, 0] > 0) & trunk,
    }
    for k, on in bare.items():
        used, q = np.unique(quads[on], return_inverse=True)
        q, d = finer(q.reshape(-1, 4), np.c_[posed[used], data[used]], 2)
        high.append(Surface(k, d[:, :3], tris(q), d[:, 3:], paint_head))
        limit[used] = d[:len(used), :3]
    paints = dict(jacket=paint_jacket, shirt=paint_shirt, trousers=paint_jeans if male else paint_shorts, boots=paint_boots)
    for k, c in worn.items():
        high.append(surface(k, c, paints[k](b)))
    for k, c in extra.items():
        high.append(surface(k, c, {'belt': paint_belt(male), 'choker': paint_choker}.get(k, paint_ribs)))
    K = M[h.names.index('foot.R')]
    foot = shoe([np.eye(4)] * len(h.names), h, 'R', sole=0.0 if male else SOLE)
    fv, ff, fn, *_ = merge(foot)
    turn = lambda v: v @ K[:3, :3].T + K[:3, 3]
    high.append(Surface('shoe', turn(fv), ff, fv, (paint_shoe if male else paint_foot)(h), fn @ K[:3, :3].T))
    metal = lambda r: (np.full((len(r), 3), 0.78), None)
    bv, bf, bn, *_ = merge(buckle)
    high.append(Surface('buckle', bv, bf, bv, metal, bn))

    # --- the eyes
    ball = h.groups['helper-r-eye']
    used, q = np.unique(ball, return_inverse=True)
    H = M[h.names.index('head')]
    q, r = finer(q.reshape(-1, 4), h.v[used], 2)
    high.append(Surface('eye', r @ H[:3, :3].T + H[:3, 3], tris(q), r, lambda d: (paint_eye(m, 1, d)[0], None)))

    # --- light
    low = []
    f0 = tris(np.arange(len(quads) * 4).reshape(-1, 4)).reshape(-1, 3)
    corner, corner_uv = quads.ravel(), flat.ravel()
    side = np.r_[np.arange(len(quads)), np.arange(len(quads))]

    def from_base(which, want, layout, keep=None, weight=0.02):
        """A piece of the body's own mesh, with its own layout."""
        t = f0[which[side]]
        pair, g = np.unique(corner[t] * (len(vt) + 1) + corner_uv[t], return_inverse=True)
        at, uv = pair // (len(vt) + 1), layout(vt[pair % (len(vt) + 1)])
        v = limit[at]
        # Shaded as the detailed surface is.
        s = high[0] if want > 600 and keep is not None else high[1]
        n = s.n[cKDTree(s.v).query(v)[1]]
        used, g = thinner(v, g.reshape(-1, 3), n, want, uv, None if keep is None else keep(h.v[at]), weight)
        return v[used], g, n[used], uv[used], at[used]

    def face_layout(uv):
        """The head, with more room for the face than for the back of it."""
        d = (uv - (0.862, 0.485)) / (0.50, 0.50)
        r = np.linalg.norm(d, axis=1, keepdims=True)
        return d / ((0.30 if male else 0.24) + r)
    rims = np.concatenate([e[k] for e in m.eye.values() for k in ('upper', 'lower')])
    lip = np.array([(x, m.lips(x), m.seam) if male else (x, *m.crease(x)) for x in np.linspace(-0.026, 0.026, 25)])

    def fine_spots(p):
        near = cKDTree(lip).query(p)[0]
        fine = (cKDTree(rims).query(p)[0] < 0.0042 * m.scale) | ((near < 0.0045) & (np.abs(p[:, 2] - m.seam) < 0.005) if male else near < 0.0052)
        # The tip of her nose is small and has to stay round.
        return fine if male else fine | (np.linalg.norm(p - m.tip, axis=1) < 0.0085)
    v, f, n, uv, at = from_base(face & main & (male | (rest[:, 0] > 0)), 2350 if male else 1210, face_layout, fine_spots)
    lo = uv.min(0)
    if male:
        uv = (uv - lo) / np.ptp(uv, axis=0).max() * 500 + 6
    else:
        v = shut(v, f, h.v[at], m, H)
        # Upright, as large as fits; the two halves meet in the middle without a seam.
        uv = (uv - lo)[:, ::-1]
        uv = uv * min(np.array(FACE[2:]) / np.ptp(uv, axis=0)) + FACE[:2]
        n = unit(np.c_[np.where(np.abs(h.v[at][:, 0]) > 1e-4, n[:, 0], 0), n[:, 1:]])
    low.append(Light('head', v, f, KIND['skin'], ('head',), 0.0035, uv, n, mat='skin', part=6))
    low[-1].open = lids(m, at, h.v[at], len(h.v))
    if not male:
        low.append(mirror(low[-1], 'head.L'))
    v, f, n, uv, _ = from_base(hand, 620 if male else 560, lambda uv: uv)
    uv = (uv - uv.min(0)) / np.ptp(uv, axis=0).max() * 236 + (774, 6)
    low.append(Light('hand.R', v, f, KIND['skin'], ('hand',), 0.004, uv, n, mat='skin'))
    low.append(mirror(low[-1], 'hand.L'))
    # Front half of an eyeball.
    round_ = (0.0, 0.40, 0.75, 1.15) if male else (0.0, 0.40, 0.75, 1.10, 1.50)
    a, k = np.meshgrid(np.linspace(0, 2 * np.pi, 13)[:-1], round_)
    e = m.eye[1]
    d = np.stack([np.sin(k) * np.cos(a), np.cos(k), np.sin(k) * np.sin(a)], -1)[:, :, :]
    d = np.r_[d[:1, 0], d[1:].reshape(-1, 3)]
    f = [(0, 1 + (i + 1) % 12, 1 + i) for i in range(12)]
    for j in range(len(round_) - 2):
        f += [t for i in range(12) for t in ((1 + j * 12 + i, 1 + j * 12 + (i + 1) % 12, 13 + j * 12 + (i + 1) % 12), (1 + j * 12 + i, 13 + j * 12 + (i + 1) % 12, 13 + j * 12 + i))]
    f = np.array(f)
    v, n = e['c'] + d * e['r'], d.copy()
    if not male:
        # Pink, from the ball to the inner corner of the lids, which it does not reach by itself.
        ring = 1 + 12 * 2
        for i, w in ((5, 0.45), (6, 1.0), (7, 0.45)):
            for j, to in ((ring + i, (-0.0130, 0.0122, -0.0027)), (ring + 12 + i, (-0.0152, 0.0100, -0.0027))):
                v[j] += (e['c'] + np.array(to) * m.scale - v[j]) * w
                n[j] = unit(n[j] + np.array((0.3, 1.2, 0)) * w)
    if (np.cross(v[f[0, 1]] - v[f[0, 0]], v[f[0, 2]] - v[f[0, 0]]) @ d[0]) < 0:
        f = f[:, ::-1]
    uv = ((818, 344) if male else EYE[:2]) + d[:, [0, 2]] * (1, -1) / np.sin(round_[-1]) * (40 if male else EYE[2] - 4)
    low.append(Light('eye.R', v @ H[:3, :3].T + H[:3, 3], f, KIND['eye'], ('eye',), 0.002, uv, n @ H[:3, :3].T, mat='eye', part=6))
    low.append(mirror(low[-1], 'eye.L'))
    if not male:
        v, f, n, uv = lashes(m)
        low.append(Light('lash.R', v @ H[:3, :3].T + H[:3, 3], f, KIND['lash'], (), 0, uv * (LASH[2] - 8, LASH[3] - 6) + (LASH[0] + 4, LASH[1] + 3), n @ H[:3, :3].T, mat='hair', part=6))
        # They go down with the edge of the lid.
        low[-1].open = np.repeat(np.array([low[0].open[cKDTree(low[0].v).query(q, k=6)[1]].max() for q in low[-1].v[::3]]), 3)
        low.append(mirror(low[-1], 'lash.L'))
        # A beauty spot under her left eye.
        s = high[0]
        q = s.v[cKDTree(s.v).query((m.eye[-1]['c'] + np.array((-0.0125, 0.012, -0.0165)) * m.scale) @ H[:3, :3].T + H[:3, 3])[1]]
        o = s.n[cKDTree(s.v).query(q)[1]]
        e1 = unit(np.cross((0, 0, 1.0), o))
        c = np.array([(-1, -1), (1, -1), (1, 1), (-1, 1)])
        v = q + o * 0.0004 + (c[:, :1] * e1 + c[:, 1:] * np.cross(o, e1)) * 0.0013
        low.append(Light('spot', v, np.array([(0, 1, 2), (0, 2, 3)]), KIND['lash'], (), 0, (c * 0.44 + 0.5) * SPOT[2:] + SPOT[:2], np.tile(o, (4, 1)), mat='hair', part=6))
        low[-1].open = np.zeros(4)

    # Clothes, shoes and the chest: cut open anew.
    by = {s.name: s for s in high}
    pieces = []

    def add(name, v, f, n, kind, want, of, reach=0.012, weight=1.0, mat='jacket', rel=0.02, keep=None):
        used, g = thinner(v, f, n, want, None, keep, rel)
        lv, ln = unfold(v[used], g, n[used]) if name in ('jacket', 'trousers', 'shirt') else (v[used], n[used])
        if name == 'trousers':
            lv = b.clear(lv)
        if not male and name in ('jacket', 'trousers', 'shirt', 'boot.R'):
            g = rounder(lv, g, ln)
        assert np.isfinite(lv).all() and np.isfinite(ln).all(), name
        pieces.append((name, lv, g, ln, kind, of, reach, weight, mat))

    def add_skin(name, s, own, beside, want, weight):
        """More of the body, next to a piece that has a layout already. It goes on a little way under that one: once both are simplified,
        their edges are no longer the same line."""
        more = beside[cKDTree(limit[np.intersect1d(own, beside)]).query(limit[beside].mean(1))[0] < 0.016]
        cv, cf, ci = take(limit, np.r_[own, more])
        cn = s.n[cKDTree(s.v).query(cv)[1]]
        add(name, cv - cn * (0.0014 * np.isin(ci, more))[:, None], cf, cn, KIND['skin'], want, (s.name,), 0.005, weight, 'skin')
    s = by['jacket']
    add('jacket', s.v, s.f, s.n, KIND['jacket'], 1900 if male else 1560, ('jacket',), 0.016, 1.0, 'jacket', 0.012)
    s = by['trousers']
    ring = outfit.Ring(by['belt'].v, not male)
    cv, cn, cf = clip(s.f, -0.016 - ring.above(s.v), s.v, s.n)
    add('trousers', cv, cf, unit(cn), KIND['trousers'], 1300 if male else 620, ('trousers',), 0.014, 0.82 if male else 1.0, 'jeans', 0.012)
    s = by['shirt']
    deep = hidden(s.v, s.f, [by[k] for k in ('jacket', 'collar', 'trousers', 'belt', 'head')])
    x, y, z = np.abs(s.data[:, 0]), s.data[:, 1], s.data[:, 2]
    # Only the front, as wide as the jacket can swing open: more of it would come through the jacket when an arm goes up.
    wide = outfit.opening(b, z) + np.interp(b.neck - z, *(([0.04, 0.12, 0.20, 0.36], [0.022, 0.034, 0.080, 0.200]) if male else ([0.04, 0.22, 0.30, 0.38], [0.022, 0.040, 0.075, 0.130])))
    tuck = 0.012 * smoothstep(0.003, 0.022, deep)
    if not male:
        # Hers hangs loose only between the edges of the jacket.
        tuck = np.maximum(tuck, 0.018 * smoothstep(0.012, 0.045, x - outfit.opening(b, z)))
    cv, cn, d, cf = clip(s.f, np.minimum.reduce([wide - x, y - b.mid + 0.004, 0.050 - deep, ring.above(s.v) + 0.018]), s.v - s.n * tuck[:, None], s.n, s.data)
    # Its neckline stays round.
    add('shirt', cv, cf, unit(cn), KIND['cloth'], 480 if male else 400, ('shirt',), 0.022, 0.95, 'jacket', 0.02, (outfit.neckline(b, d) < 0.0015) & (d[:, 1] > b.mid))
    if not male:
        s = by['boots']
        add('boot.R', s.v, s.f, s.n, KIND['leather'], 380, ('boots',), 0.010, 0.85, 'jeans', 0.012)
        # What lies under the edge of a cloth keeps clear of it.
        for k, lo_, hi_, want in (('belly', lambda r: b.belt - 0.016, lambda r: b.low, 230), ('thigh.R', lambda r: outfit.boots_end(b, r), lambda r: outfit.shorts_end(b, r), 190)):
            s = by[k]
            cv, cf, ci = take(limit, corner[f0[bare[k][side]]])
            cn, r = s.n[cKDTree(s.v).query(cv)[1]], h.v[ci]
            deep = np.maximum(r[:, 2] - hi_(r), lo_(r) - r[:, 2])
            add(k, cv - cn * (0.0045 * smoothstep(-0.003, 0.012, deep))[:, None], cf, cn, KIND['skin'], want, (k,), 0.005, 0.9, 'skin')
    for k, want, w in (('collar', 230, 1.0), ('hem', 190, 0.8), ('cuff.R', 130 if male else 110, 0.8), ('belt', 170 if male else 200, 0.7), ('choker', 180, 0.6)):
        if k in by:
            s = by[k]
            add(k, s.v, s.f, s.n, KIND['leather' if k in ('belt', 'choker') else 'jacket'], want, (k,), 0.006, w)
    s = by['shoe']
    add('shoe.R', s.v, s.f, s.n, KIND['leather'], 330 if male else 250, ('shoe',), 0.008, 1.0, 'shoe')
    s = by['buckle']
    add('buckle', s.v, s.f, s.n, KIND['metal'], 60, ('buckle',), 0.004, 0.8)
    add_skin('wrist.R', by['hand'], corner[f0[wrist[side]]], corner[f0[hand[side]]], 70, 0.6)
    t = f0[(face & ~main)[side]]
    high_up = vt[corner_uv[t]].mean(1)[:, 1]
    add_skin('chest', by['head'], corner[t[(high_up > (0.82 if male else 0.77)) & (high_up < 0.98)]], corner[f0[(face & main)[side]]], 290 if male else 330, 0.9)
    flats, where = [], []
    done = []
    for name, v, f, n, kind, of, reach, weight, mat in pieces:
        keep, g, uv, part = (unroll if name in ('belly', 'thigh.R', 'boot.R') else charts)(v, f, n)
        assert np.isfinite(uv).all(), name
        L = Light(name, v[keep], g, kind, of, reach, np.zeros((len(keep), 2)), n[keep], mat=mat)
        done.append(L)
        for c in range(part.max() + 1):
            i = np.flatnonzero(part == c)
            new = np.full(len(keep), -1)
            new[i] = np.arange(len(i))
            flats.append((uv[i], new[g[part[g[:, 0]] == c]], weight))
            where.append((L, i))
    free = np.ones((SIZE // 4, SIZE // 4), bool)
    free[:129, :193] = False                       # the head, and the strands of hair beside it
    free[:98, 192:] = False                        # hand, eye
    if not male:
        free[:127, 192:] = False                   # her larger eye, lashes
        free[:(FACE[1] + FACE[3]) // 4 + 2, :(FACE[0] + FACE[2]) // 4 + 2] = False
    placed, scale = place(flats, free)
    for (L, i), uv in zip(where, placed):
        L.uv[i] = uv
    low += done + [mirror(L, L.name.replace('.R', '.L')) for L in done if L.name in ('cuff.R', 'shoe.R', 'wrist.R', 'boot.R', 'thigh.R')]

    # --- hair, combed over the head and what is worn on the shoulders
    sk = hair.Skull(posed, quads[rest[:, 2] > b.neck], m.area[:, 4],
                    Piece(np.concatenate([by[k].v for k in ('jacket', 'collar', 'shirt')]), np.concatenate([by['jacket'].f, by['collar'].f + len(by['jacket'].v), by['shirt'].f + len(by['jacket'].v) + len(by['collar'].v)])))
    g = (hair.short_cut if male else hair.long_cut)(sk, H[:3, :3] @ eyes + H[:3, 3], ear)
    uv = np.c_[516 + g['uv'][:, 0] * 248, 4 + (1 - g['uv'][:, 1]) * 504]
    low.append(Light('hair', g['v'], g['f'], KIND['hair'], (), 0, uv, g['n'], mat='hair', part=6))

    # --- the pictures
    strips = Surface('hair', g['v'], g['f'], g['v'], None, g['n'])
    strips.thin = 0.45                              # light finds its way through hair
    rgba, relief, ao, use = picture(low, high, [strips], SIZE)
    s = cv2.resize(hair.strands().astype(np.float32), (256, 512), interpolation=cv2.INTER_AREA)
    rgba[0:512, 512:768] = s
    relief[0:512, 512:768] = 0
    ao[0:512, 512:768] = 1
    if not male:
        dot = np.hypot(*np.mgrid[-7.5:8, -7.5:8]) / 5.5
        for (x, y, w, t), q in ((LASH, lash_picture(LASH[2], LASH[3])), (SPOT, np.dstack([0 * dot + c for c in rgb(0x5a3226)] + [0.85 * (1 - smoothstep(0.5, 1.1, dot))]))):
            rgba[y:y + t, x:x + w], relief[y:y + t, x:x + w], ao[y:y + t, x:x + w] = q, 0, 1
        # Softer shadows on her face and in her eyes.
        *mid, r = EYE
        for x, y, w, t in (FACE, (mid[0] - r, mid[1] - r, 2 * r, 2 * r)):
            ao[y:y + t, x:x + w] = 1 - (1 - ao[y:y + t, x:x + w]) * 0.62
    # How open every strand is: its own picture has no room for that, so corners keep it.
    r = np.random.default_rng(5)
    openness = np.zeros(len(g['v']))
    for _ in range(80):
        d = unit(r.normal(size=(len(g['v']), 3)) + g['n'] * 1.2)
        free_ = np.ones(len(d))
        for q in [*high, strips]:
            hit = q.scene.run((g['v'] + g['n'] * 0.004).astype(np.float32), d.astype(np.float32), dists=np.full(len(d), 0.4, np.float32), query='OCCLUDED')
            free_ = np.where(hit == 0, free_ * (0.55 if q is strips else 0.0), free_)
        openness += free_
    low[-1].open = np.clip(openness / 80 * 1.25, 0, 1)
    if not male:
        low[-1].open *= np.interp(g['deep'], [0, 0.03, 0.09], [0.30, 0.55, 1])      # no light on the ends that stick in the scalp
    print(who, {L.name: len(L.f) for L in low}, 'total', sum(len(L.f) for L in low), f'{scale:.0f} pixels per metre of cloth, {use.mean():.0%} of the picture used', flush=True)
    return h, M, low, rgba, relief, ao
