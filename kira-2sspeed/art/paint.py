"""What clothes and hands look like: his gear for the street, her racing suit.
Each paint takes places on the pattern, in metres (outfit.py lays it out), and gives colours and small heights. On clothes of the kind
`jacket` a fourth column of the colour says how much of a spot takes the dye of the shop; without it all of it does."""
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

import outfit
import signs
from face import mix, noise, paint_skin, rgb, smoothstep
from people import unit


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


NYLON = 0x2b2c30                                   # vest, straps and pouches: black, as cloth is that light falls on
LEATHER = 0x2c2420


def cloth_of(r, colour, seed, much=1.0):
    """A plain colour that is a little uneven, as cloth is, and the small bumps of it."""
    c = np.tile(rgb(colour), (len(r), 1)) * (1 + much * (0.05 * noise(r, 0.055, seed) + 0.045 * noise(r, 0.014, seed + 1) + 0.045 * noise(r, 0.005, seed + 2)))[:, None]
    return c, 0.00035 * noise(r, 0.009, seed + 3) + 0.00018 * noise(r, 0.004, seed + 4)


def webbing(c, high, d, half, stitch=0x55565b, tone=1.22, thick=0.0014):
    """A sewn-on strap, `half` metres to each side of d = 0: lighter than what is under it, a shadow beside it, stitches along its edges."""
    on = 1 - smoothstep(half - 0.0010, half + 0.0010, np.abs(d))
    c = c * (1 + (tone - 1) * on)[:, None] * (1 - 0.45 * line(np.abs(d) - half - 0.0014, 0.0018))[:, None]
    c = mix(c, rgb(stitch), 0.35 * line(np.abs(d) - half + 0.0035, 0.0012))
    return c, high + thick * on


def paint_top(b):
    """His shirt, in light greys for the dye."""
    def paint(r):
        x, y, z = np.abs(r[:, 0]), r[:, 1], r[:, 2]
        t, arm, front = b.sleeve(r), outfit.is_arm(b, r), y > b.mid
        c, high = cloth_of(r, 0xcccccc, 1, 0.8)
        # Armhole, yoke, the seam under the sleeve.
        c, high = seams(c, high, np.where(z > b.arm[2] - 0.13, np.abs(x - b.side), 1), 0.0016, 0.42)
        c, high = seams(c, high, np.where(arm | front, 1, np.abs(z - b.neck + 0.115 - 0.20 * x)), 0.0010, 0.30)
        c, high = seams(c, high, np.where(arm & (y < b.mid), np.abs(z - (b.arm[2] + (b.elbow - b.arm)[2] * np.clip(t * 2, 0, 1)) + 0.02), 1), 0.0009, 0.25)
        # A zip down the front.
        e = np.where(front & ~arm, x, 1)
        c = mix(c, np.full((len(r), 3), 0.10), 1 - smoothstep(0.0060, 0.0075, e))
        c = mix(c, np.full((len(r), 3), 0.55), (1 - smoothstep(0.0022, 0.0034, e)) * (0.6 + 0.4 * np.sign(np.sin(z * 2 * np.pi / 0.0060))))
        c, high = seams(c, high, np.abs(e - 0.0130), 0.0010, 0.25)
        return np.clip(c, 0, 1), high
    return paint


def paint_collar(r):
    """r: metres along, share across (0: where it is sewn on)."""
    c, high = cloth_of(r, 0xc4c4c4, 5, 0.8)
    c, high = seams(c, high, np.abs(r[:, 1] - 0.88) * 0.045, 0.0008, 0.25)
    return c, high


def paint_cuff(r):
    """The rolled sleeve shows its inner side."""
    c, high = cloth_of(r * (1, 0.05, 1), 0xb2b2b2, 7, 1.0)
    d = r[:, 1] * 0.050
    c, high = seams(c, high, np.minimum(np.abs(d - 0.019), np.abs(d - 0.034)), 0.0014, 0.30)
    return c, high + 0.0008 * np.sin(r[:, 0] * 2 * np.pi / 0.058 + 2 * noise(r, 0.03, 9))


def paint_shirt(r):
    return cloth_of(r, 0xf1efe9, 10, 0.3)


def paint_trousers(b):
    """Cargo trousers with what is strapped round them."""
    hip = b.h.head('upperleg01.R')

    def paint(r):
        x, y, z, turn = np.abs(r[:, 0]), r[:, 1], r[:, 2], b.leg(r)
        front, leg = y > b.mid, z < hip[2] - 0.02
        c, high = cloth_of(r, 0x5a594f, 12)
        # Paler where it rubs, darker towards the fork.
        k = np.exp(-(turn / 0.8) ** 2) * (np.exp(-((z - b.knee - 0.14) / 0.10) ** 2) * 0.13 + np.exp(-((z - b.boot - 0.09) / 0.05) ** 2) * 0.10)
        c = c * (1 + k + 0.10 * np.exp(-((np.abs(turn) - np.pi) / 0.6) ** 2) * np.exp(-((z - b.fork - 0.04) / 0.06) ** 2) - 0.12 * np.exp(-((z - b.fork) / 0.06) ** 2) * (turn < 0))[:, None]
        # Sides, inside, middle, fly, slanting pockets, patches behind.
        c, high = seams(c, high, np.where(turn > 0, np.abs(turn - np.pi / 2) * 0.080, 1), 0.0014, 0.40)
        c, high = seams(c, high, np.where(leg & (turn < 0), np.abs(turn + np.pi / 2) * 0.070, 1), 0.0014, 0.38)
        c, high = seams(c, high, np.where(~leg, x, 1), 0.0014, 0.45)
        q = np.c_[r[:, 0], z]
        d = np.minimum(segment(q, (0.030, b.belt - 0.040), (0.028, b.belt - 0.120))[0], segment(q, (0.028, b.belt - 0.120), (0.004, b.belt - 0.145))[0])
        c, high = seams(c, high, np.where(front, d, 1), 0.0010, 0.28)
        c, high = seams(c, high, np.where(front, segment(np.c_[x, z], (0.092, b.belt - 0.040), (0.140, b.belt - 0.150))[0], 1), 0.0016, 0.45)
        px, pz = np.abs(x - 0.078) - 0.050, b.belt - 0.085 - z
        d = np.maximum(px, np.maximum(-pz, pz - 0.100 + 0.25 * np.abs(x - 0.078)))
        c, high = seams(c, high, np.where(front, 1, np.minimum(np.abs(d), np.where(d < 0, np.abs(pz - 0.034), 1))), 0.0014, 0.38)
        # Darts and a double layer at the knee.
        c, high = seams(c, high, np.where(np.abs(turn) < 1.35, np.minimum(np.abs(z - b.knee - 0.125), np.abs(z - b.knee + 0.120)), 1), 0.0012, 0.32)
        # The pocket on the thigh, its flap with a strap.
        d, px, pz = outfit.pocket(b, r)
        c, high = seams(c, high, np.abs(d), 0.0016, 0.45)
        inside = d > 0
        c, high = seams(c, high, np.where(inside, np.abs(pz - 0.034 - 0.10 * np.abs(px)), 1), 0.0022, 0.50)
        high = high + 0.0014 * (inside & (pz > 0.034 + 0.10 * np.abs(px)))
        c, high = seams(c, high, np.where(inside & (pz < 0.034), np.minimum(np.abs(px - 0.018), np.abs(px + 0.018)), 1), 0.0010, 0.25)
        c = mix(c, rgb(NYLON), 0.9 * (inside & (np.abs(px) < 0.009) & (pz > 0.006)))
        # Straps round the thigh, with a slider in front of the pocket.
        s = outfit.strap_at(b, r)
        on = s < 0.0150
        n, h2 = cloth_of(r, NYLON, 16)
        n, h2 = webbing(n, h2, s, 0.0150, tone=1.0, thick=0.0026)
        slide = on & (np.abs(turn - 0.55) < 0.17)
        n = np.where(slide[:, None], rgb(0x77787d) * np.where((np.abs(turn - 0.55) < 0.10) & (s < 0.0085), 0.35, 1.0)[:, None], n)
        c, high = np.where((s < 0.0168)[:, None], n, c), np.where(s < 0.0168, h2 + 0.0018 * slide, high)
        # A little dust above the boots.
        return np.clip(c * (1 + 0.10 * smoothstep(b.boot + 0.10, b.boot, z) * (0.5 + 0.5 * noise(r, 0.03, 17)))[:, None], 0, 1), high
    return paint


def paint_vest(b):
    """Black cloth with rows of webbing for pouches, bound edges, buckles on the shoulders."""
    def paint(r):
        x, y, z = r[:, 0], r[:, 1], r[:, 2] - b.neck
        front = y > b.mid
        c, high = cloth_of(r, NYLON, 20)
        d = outfit.vest_at(b, r)
        plate = outfit.pad(r, x, z - outfit.PLATE[0] + 0.01 * ~front, outfit.PLATE[1], outfit.PLATE[2], 7)
        side = np.abs(y - b.mid) < 0.055
        # Rows 38 mm apart, sewn down every 38 mm.
        for row in range(-6, 5):
            at = outfit.PLATE[0] + row * 0.038
            here = (np.abs(z - at) < 0.019) & (d > 0.020) & ((plate > 0.012) | side | (row < -3))
            q, h2 = webbing(c, high, z - at, 0.0125)
            along = np.abs((np.where(side, y, x) + 0.019) % 0.038 - 0.019)
            q = q * (1 - 0.35 * line(along, 0.0020) * (np.abs(z - at) < 0.0125))[:, None]
            h2 = h2 - 0.0012 * line(along, 0.0022) * (np.abs(z - at) < 0.0125)
            c, high = np.where(here[:, None], q, c), np.where(here, h2, high)
        c, high = seams(c, high, np.abs(plate), 0.0016, 0.40)
        # Bound edges, paler where they rub.
        c, high = webbing(c, high, d - 0.004, 0.0060, tone=1.30, thick=0.0010)
        # Straps over the shoulders, with a buckle in front.
        over = (z > -0.150) & (np.abs(x) > 0.075)
        q, h2 = webbing(c, high, np.abs(x) - 0.103, 0.0170, tone=1.15)
        c, high = np.where(over[:, None], q, c), np.where(over, h2, high)
        clasp = front & (np.abs(np.abs(x) - 0.103) < 0.021) & (np.abs(z + 0.115) < 0.016)
        c = np.where(clasp[:, None], rgb(0x4b4c51) * np.where(np.abs(z + 0.115) < 0.004, 0.4, 1.0)[:, None], c)
        return np.clip(c, 0, 1), high + 0.0030 * clasp
    return paint


def paint_box(size):
    """A pouch: piping round it, a flap with a strap over it; on a large one rows of webbing and a zip."""
    wide, tall, deep = size
    big = wide > 0.13

    def paint(r):
        x, y, z = r[:, 0], r[:, 1], r[:, 2]
        c, high = cloth_of(r + wide, NYLON, 24)
        edge = np.minimum(wide / 2 - np.abs(x), tall / 2 - np.abs(y))
        face = z > deep - 0.006
        c = c * (1 + 0.30 * np.exp(-((edge - 0.003) / 0.004) ** 2) * face)[:, None]
        if big:
            for at in np.arange(-tall / 2 + 0.030, tall / 2 - 0.025, 0.038):
                q, h2 = webbing(c, high, y - at, 0.0125)
                on = face & (edge > 0.022) & (np.abs(y - at) < 0.019)
                c, high = np.where(on[:, None], q, c), np.where(on, h2, high)
            c, high = seams(c, high, np.where(face, np.abs(edge - 0.014), np.abs(z - deep * 0.55)), 0.0016, 0.55, 0x66676c)
            return np.clip(c, 0, 1), high
        flap = tall / 2 - tall * 0.42
        c, high = seams(c, high + 0.0018 * (y > flap), np.abs(y - flap + 0.002), 0.0022, 0.55)
        c = c * (1 + 0.10 * (y > flap))[:, None]
        q, h2 = webbing(c, high, x, 0.0105, tone=1.25)
        on = y > flap - 0.022
        c, high = np.where(on[:, None], q, c), np.where(on, h2, high)
        snap = np.hypot(x, y - flap + 0.010)
        return np.clip(mix(c, rgb(0x6d6e73), 1 - smoothstep(0.0035, 0.0050, snap)), 0, 1), high + 0.0015 * (1 - smoothstep(0.0040, 0.0055, snap))
    return paint


def paint_belt(r):
    c, high = cloth_of(r * (1, 0.044, 1), NYLON, 30)
    d = np.minimum(r[:, 1], 1 - r[:, 1]) * 0.044
    c = mix(c, rgb(0x606166), 0.45 * (line(d - 0.0045, 0.0014) + line(d - 0.0160, 0.0014)))
    loop = np.abs((r[:, 0] + 0.045) % 0.115 - 0.0575) < 0.011
    return c * (1 + 0.28 * loop)[:, None], high + 0.0018 * loop


def paint_wrist(r):
    """The end of a glove with its strap."""
    c, high = cloth_of(r * (1, 0.034, 1), NYLON, 32)
    return webbing(c, high, (r[:, 1] - 0.45) * 0.034, 0.0085, tone=1.35)


def paint_metal(size, name=None):
    """A plate with a rim and a bar, or with letters."""
    def paint(r):
        x, y = np.abs(r[:, 0]) / (size[0] / 2), np.abs(r[:, 1]) / (size[1] / 2)
        if name:
            s = Suit(r, 88)
            s.lay(0x54565c, np.ones(len(r)))
            s.lay(0x9a9ca2, np.maximum(x, y) > 0.88)
            s.badge(name, r[:, 0], -r[:, 1], np.ones(len(r), bool))
            return s.c, s.high
        rim = np.maximum(x, y) > 0.70
        bar = y < 0.16
        c = np.full((len(r), 3), 0.20) + np.where(rim | bar, 0.32, 0.0)[:, None]
        return c, 0.0022 * (rim | bar)
    return paint


def paint_pad(b):
    """Cloth round the knee, a cap of hard rubber with grooves."""
    def paint(r):
        d, x, z = outfit.knee_pad(b, r)
        c, high = cloth_of(r, NYLON, 34)
        cap = outfit.pad(r, x, z + 0.004, 0.044, 0.060, 3)
        on = smoothstep(-0.001, 0.001, cap)
        c = mix(c, np.tile(rgb(0x3a3b40), (len(r), 1)) * (1 + 0.10 * noise(r, 0.006, 35) + 0.08 * noise(r, 0.02, 36))[:, None], on)
        c = c * (1 + 0.25 * np.exp(-((cap - 0.004) / 0.004) ** 2))[:, None]
        c, high = seams(c, high, np.minimum(np.abs(cap), np.where(d > 0, np.abs(d - 0.005), 1)), 0.0016, 0.45)
        groove = np.where((cap > 0.008) & (z < 0.034), np.abs((z + 0.5 * np.abs(x) + 0.012) % 0.024 - 0.012), 1)
        return seams(c, high, groove, 0.0022, 0.45)
    return paint


def laces(c, high, x, along, wide, step=0.0165):
    """Crossed laces over a tongue, `wide` metres to each side; along: up the boot."""
    on = np.abs(x) < wide
    w = 0.5 + 0.5 * np.cos((along - 0.45 * np.abs(x)) * 2 * np.pi / step)
    k = smoothstep(0.55, 0.80, w) * on
    c = np.where(on[:, None], c * 0.62, c)
    c = mix(c, np.tile(rgb(0x443e39), (len(c), 1)), k)
    c, high = seams(c, high + 0.0022 * k, np.abs(np.abs(x) - wide - 0.0035), 0.0016, 0.40)
    eye = np.hypot(np.abs(x) - wide - 0.0085, (along + step / 2) % step - step / 2)
    return mix(c, rgb(0x7a7672), 0.7 * (1 - smoothstep(0.0022, 0.0034, eye))), high


def leather(r):
    c = np.tile(rgb(LEATHER), (len(r), 1)) * (1 + 0.12 * noise(r, 0.018, 40) + 0.08 * noise(r, 0.005, 41))[:, None]
    return c, 0.00030 * noise(r, 0.0065, 42)


def paint_boots(b):
    """The shaft: laced in front, padded at the top."""
    def paint(r):
        z, turn = r[:, 2], b.leg(r)
        c, high = leather(r)
        c, high = seams(c, high, np.abs(np.abs(turn) - np.pi) * 0.050, 0.0012, 0.40)
        c, high = laces(c, high, turn * 0.048, z - b.h.floor, 0.0145)
        up = b.boot - z
        c, high = seams(c, high, np.minimum(np.abs(up - 0.024), np.where(np.abs(turn) > 0.5, np.abs(up - 0.090 - 0.02 * np.cos(turn)), 1)), 0.0016, 0.42)
        return np.clip(c * (1 + 0.16 * np.exp(-((up - 0.012) / 0.008) ** 2))[:, None], 0, 1), high
    return paint


def paint_foot(h):
    """The foot of a boot: a cap over the toes, laces, a sole with a rim."""
    v = h.v[np.unique(h.groups['body'])]
    v = v[(v[:, 0] > 0) & (v[:, 2] < h.head('foot.R')[2])]
    x0, heel, long, z0 = h.head('foot.R')[0] + 0.005, v[:, 1].min(), np.ptp(v[:, 1]), h.floor

    def paint(r):
        # y: how far along the foot, 0 at the heel and 1 at the toes.
        x, y, z = r[:, 0] - x0, (r[:, 1] - heel) / long, r[:, 2] - z0
        c, high = leather(r)
        sole = z < 0.005
        q, h2 = laces(c, high, x, y * long - z, 0.0135)
        on = (y > 0.28) & (y < 0.66) & (z > 0.036)
        c, high = np.where(on[:, None], q, c), np.where(on, h2, high)
        c, high = seams(c, high, np.where(sole, 1, np.abs(y - 0.735 + 32 * x * x) * long), 0.0014, 0.42)
        c, high = seams(c, high, np.where(sole, 1, np.abs(y - 0.20 + 0.9 * (z - 0.05)) * long), 0.0012, 0.38)
        c = c * (1 + 0.18 * smoothstep(0.72, 0.95, y) * ~sole)[:, None]
        c[sole] = rgb(0x1c1b1c) * (1 + 0.12 * noise(r[sole], 0.008, 44))[:, None]
        c = c * (1 + 0.7 * line(z - 0.0015, 0.0028) - 0.45 * line(z - 0.0055, 0.0016))[:, None]
        rib = smoothstep(0.35, 0.65, 0.5 + 0.5 * np.cos((r[:, 1] + 0.3 * np.abs(x)) * 2 * np.pi / 0.017)) * (z < -0.007)
        return np.clip(c * (1 - 0.30 * rib)[:, None], 0, 1), high - 0.0010 * rib
    return paint


def fingers_of(h):
    """The joints of the right hand: for the thumb and every finger its three, and its tip."""
    return [[h.head(f'finger{q}-{j}.R') for j in (1, 2, 3)] + [h.tail(f'finger{q}-3.R')] for q in range(1, 6)]


def bare(h, r):
    """How far spots of the right hand are beyond the glove, which ends before the second joint of the finger they are on, in metres."""
    far, beyond = np.full(len(r), np.inf), np.zeros(len(r))
    for a, b, _, e in fingers_of(h):
        away = segment(r, a, e)[0]
        out = (r - (a + (b - a) * 0.86)) @ unit(b - a)
        beyond, far = np.where(away < far, out, beyond), np.minimum(far, away)
    return beyond


def paint_hand(m, h):
    """Skin, and a glove that leaves the fingers free from the second joint on."""
    fingers = fingers_of(h)
    joints = np.array([p for f in fingers for p in f])
    wrist, down = h.head('wrist.R'), unit(h.head('wrist.R') - h.head('lowerarm01.R'))
    up = unit(np.cross(fingers[2][0] - h.head('wrist.R'), fingers[1][0] - fingers[4][0]))

    def paint(d):
        r = d[:, :3]
        c, _ = paint_skin(m, r, d[:, 3:] * 0)
        near = cKDTree(joints).query(r)[0]
        c = mix(c, c * 0.4 + rgb(0xc4705a if m.who == 'nam' else 0xe08470) * 0.6, 0.38 * np.exp(-(near / 0.010) ** 2))
        beyond = bare(h, r)
        g, high = cloth_of(r, 0x2a2b2f, 50)
        # Guards over the knuckles, a seam round every finger, a softer palm.
        off = np.stack([r - f[0] for f in fingers[1:]])
        knuckle = np.linalg.norm(off, axis=-1).min(0)
        back = smoothstep(0.0, 0.004, (off @ up).max(0))
        g = g * (1 + 0.45 * smoothstep(0.013, 0.009, knuckle) * back)[:, None]
        g, high = seams(g, high + 0.0016 * smoothstep(0.013, 0.010, knuckle) * back, np.abs(knuckle - 0.0125), 0.0010, 0.30)
        g = g * (1 + 0.40 * line(beyond + 0.0030, 0.0022) - 0.35 * line(beyond, 0.0012))[:, None]
        on = (1 - smoothstep(-0.0006, 0.0006, beyond)) * ((r - wrist) @ down > -0.030)
        return mix(c, g, on), high * on + 0.0012 * on
    return paint


# --- her racing suit: black cloth, panels that take the dye, white cord, badges of sponsors who do not exist ----------------------------

SUIT, CORD, INK = 0x232428, 0xe9e7e2, 0x17181b
SHARP = 1600                                       # pixels per metre of a badge
# Letters, face (signs.py), their colour, the ground they stand on, a line round it; millimetres across and down.
BADGES = {
    'kira': ('KIRA', 'sans', INK, 0xf1efe9, None, 62, 21), 'speed': ('2S SPEED', 'cond', 0xf1efe9, INK, 0xf1efe9, 66, 23), 'bao': ('BÃO 12', 'cond', INK, 0xf2b10c, None, 52, 22),
    'sen': ('SEN', 'fun', 0xc8161d, 0xf1efe9, None, 50, 20), 'loc': ('LỐC', 'sans', 0xf1efe9, 0x1f4fa8, None, 42, 21), 'long': ('CỬU LONG', 'cond', INK, 0xf1efe9, None, 46, 20),
    'round': ('2S', 'fun', 0xf1efe9, INK, 0xf1efe9, 40, 40), 'back': ('KIRA', 'block', 0xf1efe9, None, None, 176, 58), 'team': ('RACING', 'cond', 0xf1efe9, None, None, 112, 24),
    'buckle': ('2S', 'fun', 0xd9dade, None, None, 44, 26),
}


@lru_cache
def badge(name):
    """Its picture, 0 to 1, with how much it covers in alpha."""
    text, face, ink, ground, rim, w, h = BADGES[name]
    k = 8
    W, H = w * k, h * k
    im = Image.new('RGBA', (W, H), (*signs.rgb(ink), 0))
    d = ImageDraw.Draw(im)
    if ground is not None:
        shape = dict(fill=(*signs.rgb(ground), 255), outline=None if rim is None else (*signs.rgb(rim), 255), width=int(1.6 * k))
        d.ellipse((0, 0, W - 1, H - 1), **shape) if w == h else d.rounded_rectangle((0, 0, W - 1, H - 1), 3 * k, **shape)
    f, b = signs.fit(text, face, W * (0.62 if w == h else 0.84 if ground is not None else 1), H * (0.42 if w == h else 0.66 if ground is not None else 0.98))
    d.text((W / 2 - (b[0] + b[2]) / 2, H / 2 - (b[1] + b[3]) / 2), text, font=f, fill=(*signs.rgb(ink), 255))
    q = im.resize((w * SHARP // 1000, h * SHARP // 1000), Image.Resampling.BOX)
    return np.asarray(q, float) / 255


class Suit:
    """One piece of it, painted. r: places on the pattern. `deep`: how far inside the next panel that takes the dye each of them is, in
    metres, negative outside: the riders on the vehicles have no picture, their cloth is cut along these lines."""

    def __init__(s, r, seed):
        s.c, s.high = cloth_of(r, SUIT, seed)
        s.light = cloth_of(r, 0xcccccc, seed + 4, 0.8)[0]
        s.dye, s.deep = np.zeros(len(r)), np.full(len(r), -1.0)

    def seam(s, d, deep=0.0014, dark=0.42):
        s.c, s.high = seams(s.c, s.high, d, deep, dark)

    def panel(s, deep):
        """Cloth that takes the dye wherever `deep`, metres inside its edge, is positive."""
        on = smoothstep(-0.0008, 0.0008, deep)
        s.c, s.dye, s.deep = mix(s.c, s.light, on), np.maximum(s.dye, on), np.maximum(s.deep, deep)
        s.seam(np.abs(deep))

    def lay(s, colour, on, high=0.0):
        """Something no dye changes."""
        s.c, s.dye, s.high = mix(s.c, colour if np.ndim(colour) else rgb(colour), on), s.dye * (1 - on), s.high + high * on

    def cord(s, d, half=0.0026):
        s.lay(CORD, 1 - smoothstep(half - 0.0008, half + 0.0008, d), 0.0010)

    def badge(s, name, u, v, on):
        """u, v: metres from its middle to the right and down, as somebody sees it who stands in front of it."""
        im = badge(name)
        x, y = u * SHARP + im.shape[1] / 2 - 0.5, v * SHARP + im.shape[0] / 2 - 0.5
        i = np.flatnonzero(on & (x > 0) & (x < im.shape[1] - 1) & (y > 0) & (y < im.shape[0] - 1))
        if not len(i):
            return
        x, y = x[i], y[i]
        a, b = x.astype(int), y.astype(int)
        p, q = (x - a)[:, None], (y - b)[:, None]
        c = (im[b, a] * (1 - p) + im[b, a + 1] * p) * (1 - q) + (im[b + 1, a] * (1 - p) + im[b + 1, a + 1] * p) * q
        colour, cover = np.zeros((len(u), 3)), np.zeros(len(u))
        colour[i], cover[i] = c[:, :3], c[:, 3]
        s.lay(colour, cover, 0.0009)

    def paint(s):
        return np.c_[np.clip(s.c, 0, 1), s.dye], s.high


def round_arm(b, r):
    """For spots of a sleeve: how far they are from the shoulder joint, in metres down the arm; which way they lie round it, from 0
    (outside) over pi / 2 (front) and pi (at the body) to 2 pi; and how thick the arm is there."""
    t, long = b.sleeve(r), [np.linalg.norm(b.elbow - b.arm), np.linalg.norm(b.wrist - b.elbow)]
    q, down = np.abs(r[:, :1]) * (1, 0, 0) + r * (0, 1, 1), t * sum(long)
    turn = np.zeros(len(r))
    for a, e, on in ((b.arm, b.elbow, down <= long[0]), (b.elbow, b.wrist, down > long[0])):
        d = unit(e - a)
        out = unit(np.cross(d, (0, 1.0, 0)))
        p = q - a
        turn = np.where(on, np.arctan2(p @ np.cross(out, d), p @ out), turn)
    return down, turn % (2 * np.pi), np.interp(down, [0, long[0], sum(long)], [0.052, 0.040, 0.029])


def suit_top(b):
    """The upper half: a band across the chest and the sides in colour, a cap on every shoulder, the inner side of the sleeves."""
    side = lambda z, front: np.interp(z, [-0.46, -0.40, -0.33, -0.25, -0.17], [0.104, 0.084, 0.082, 0.102, 0.132]) + 0.006 * ~front

    def paint(r):
        x, y, z = np.abs(r[:, 0]), r[:, 1], r[:, 2] - b.neck
        arm, front = outfit.on_arm(b, r), y > b.mid
        s = Suit(r, 60)
        down, turn, thick = round_arm(b, r)
        # Elastic across the small of the back.
        rib = ~arm & ~front & (z < -0.31) & (x < 0.075)
        s.high = s.high + 0.0009 * rib * np.cos(z * 2 * np.pi / 0.0085)
        s.seam(np.where(~arm & ~front & (z < -0.29), np.minimum(np.abs(x - 0.075), np.where(x < 0.075, np.abs(z + 0.31), 1)), 1), 0.0012, 0.30)
        # Band and sides.
        band = np.where(front, np.minimum(z + 0.190, -0.136 - z), np.minimum(z + 0.152, -0.098 - z))
        flank = np.where(z < -0.150, x - side(z, front), -1)
        s.panel(np.where(arm, -1, np.maximum(band, flank)))
        # The inner side of the sleeve, to a point on the forearm.
        first = np.interp(down, [0, 0.26, 0.36], [0.95, 1.25, 2.6])
        sleeve = np.where(arm, np.minimum(np.minimum(turn - first, 4.0 - turn) * thick, 0.36 - down), -1)
        s.panel(sleeve)
        # A cap on the shoulder, pointed towards the elbow.
        out, wide = np.where(arm, down, x - b.arm[0]), np.where(arm, ((turn + np.pi) % (2 * np.pi) - np.pi) * thick, y - b.arm[1])
        cap = np.where(arm | (r[:, 2] > b.arm[2] + 0.010), np.minimum(np.minimum(0.041 - np.abs(wide), out + 0.060), 0.092 - out - 0.55 * np.abs(wide)), -1)
        s.panel(cap)
        # Armhole and the seam under the sleeve.
        s.seam(np.where((r[:, 2] > b.arm[2] - 0.13) & (cap < 0), np.abs(x - b.side), 1), 0.0016, 0.45)
        s.seam(np.where(arm, np.abs(turn - 3.6) * thick, 1), 0.0009, 0.25)
        s.cord(np.abs(cap))
        s.cord(np.where(arm & (turn < 3), np.abs(turn - first) * thick, 1))
        s.cord(np.where(~arm & (z < -0.186), np.abs(flank), 1))
        # The zip, open down to the band, and its pull.
        e = np.where(front & ~arm, x - outfit.opening(b, r[:, 2]), 1)
        s.seam(np.abs(e - 0.0125), 0.0010, 0.30)
        teeth = 0.42 + 0.14 * np.sign(np.sin(z * 2 * np.pi / 0.0060))
        s.lay(INK, 1 - smoothstep(0.0058, 0.0072, np.abs(e)))
        s.lay(np.repeat(teeth[:, None], 3, 1), 1 - smoothstep(0.0022, 0.0034, np.abs(e)), 0.0006)
        s.lay(0xc9cace, front & ~arm & (x < 0.0042) & (np.abs(z + 0.186) < 0.0105), 0.0016)
        # Badges: his right is x > 0, and to the left of somebody who looks at her.
        for name, at, high in (('speed', 0.090, -0.108), ('kira', 0.090, -0.163), ('bao', -0.088, -0.108), ('sen', -0.088, -0.163)):
            s.badge(name, at - r[:, 0], high - z, front & ~arm)
        s.badge('back', r[:, 0], -0.210 - z, ~front & ~arm)
        s.badge('team', r[:, 0], -0.258 - z, ~front & ~arm)
        # Down the outer side of both sleeves, read from outside: what is in front lies to the right on her right arm.
        across = ((turn + np.pi) % (2 * np.pi) - np.pi) * thick * np.sign(r[:, 0])
        for name, at in (('round', 0.128), ('kira', 0.168), ('loc', 0.193), ('long', 0.218)):
            s.badge(name, across, down - at, arm)
        return s
    return paint


def suit_legs(b):
    """The lower half: a stripe in colour down the outer side, a white cord before it, seams for the knee."""
    def paint(r):
        x, z, turn = np.abs(r[:, 0]), r[:, 2], b.leg(r)
        s = Suit(r, 70)
        high = [b.hem, b.knee, b.fork, b.belt]
        thick = np.interp(z, high, [0.046, 0.060, 0.090, 0.110])
        off = (turn - np.pi / 2) * thick
        off = np.where(turn < -np.pi / 2, off + 2 * np.pi * thick, off)      # behind: positive
        wide = np.interp(z, high, [0.018, 0.023, 0.030, 0.034])
        # Seams: inside, middle, knee, hip.
        s.seam(np.where(z < b.fork, np.abs(turn + np.pi / 2) * thick, 1), 0.0014, 0.38)
        s.seam(np.where(z > b.fork, x, 1), 0.0010, 0.25)
        knee = np.minimum(np.minimum(np.abs(z - b.knee - 0.085 + 0.02 * turn ** 2), np.abs(z - b.knee - 0.030)), np.abs(z - b.knee + 0.075 - 0.02 * turn ** 2))
        s.seam(np.where(np.abs(turn) < 1.35, knee, 1), 0.0016, 0.40)
        s.seam(np.where(np.abs(turn) < 1.2, np.abs(z - b.belt + 0.045), 1), 0.0010, 0.25)
        s.panel(wide - np.abs(off))
        s.cord(np.where(off > 0, np.abs(off - wide), 1), 0.0020)
        # The cord in front follows the stripe up to the knee, there it leaves it and runs on to the hip.
        gap = np.interp(z, [b.knee - 0.10, b.knee, b.fork - 0.05, b.belt], [0.0, 0.012, 0.026, 0.040])
        s.cord(np.where(off < 0, np.abs(-off - wide - gap), 1), 0.0030)
        # A hem with a band.
        s.seam(np.abs(z - b.hem - 0.022), 0.0014, 0.40)
        return s
    return paint


def suit_collar(r):
    """r: metres along, share across (0: where it is sewn on)."""
    s = Suit(r * (1, 0.045, 1), 80)
    s.seam(np.abs(r[:, 1] - 0.55) * 0.045, 0.0008, 0.25)
    s.cord(np.abs(r[:, 1] - 0.93) * 0.045, 0.0020)
    return s


def suit_cuff(r):
    """The end of a glove: a strap in colour between two white cords."""
    s = Suit(r * (1, 0.044, 1), 82)
    d = r[:, 1] * 0.044
    s.panel(0.0085 - np.abs(d - 0.020))
    s.cord(np.abs(d - 0.0040), 0.0016)
    s.seam(np.abs(d - 0.036), 0.0010, 0.35)
    return s


def suit_shaft(b):
    """What little of a racing boot shows under the suit."""
    def paint(r):
        s = Suit(r, 84)
        s.seam(np.abs(np.abs(b.leg(r)) - np.pi) * 0.050, 0.0012, 0.40)
        s.panel(np.where(np.abs(b.leg(r)) > 2.4, 0.0075 - np.abs(np.abs(b.leg(r)) - np.pi) * 0.045, -1))
        # A strap round the ankle, a white cord over it.
        up = r[:, 2] - b.ankle
        s.lay(0x2f3035, smoothstep(0.0006, -0.0006, np.abs(up - 0.040) - 0.011), 0.0022)
        s.cord(np.abs(up - 0.0575), 0.0015)
        return s
    return paint


def suit_shoe(h):
    """A racing boot: black, a narrow flash in colour on either side and up the heel, a strap over the instep, a thin sole with a light line."""
    v = h.v[np.unique(h.groups['body'])]
    v = v[(v[:, 0] > 0) & (v[:, 2] < h.head('foot.R')[2])]
    x0, heel, long, z0 = h.head('foot.R')[0] + 0.005, v[:, 1].min(), np.ptp(v[:, 1]), h.floor

    def paint(r):
        # y: how far along the foot, 0 at the heel and 1 at the toes.
        x, y, z = r[:, 0] - x0, (r[:, 1] - heel) / long, r[:, 2] - z0
        s = Suit(r, 86)
        # Laces, under the strap.
        c, high = laces(s.c, s.high, x, y * long - z, 0.0110)
        on = (y > 0.34) & (y < 0.68) & (z > 0.034)
        s.c, s.high = np.where(on[:, None], c, s.c), np.where(on, high, s.high)
        s.seam(np.abs(y - 0.76 + 26 * x * x) * long, 0.0014, 0.42)
        lean = y * long - 0.55 * z
        out = np.abs(x) - 0.021
        s.panel(np.minimum(np.minimum(0.0085 - np.abs(lean - 0.36 * long), 0.050 - z), out))
        s.cord(np.where((out > 0) & (z < 0.050), np.abs(lean - 0.36 * long - 0.0118), 1), 0.0014)
        s.panel(np.where(y < 0.16, np.minimum(0.0075 - np.abs(x), 0.070 - z), -1))
        strap = 0.0125 - np.abs(lean - 0.36 * long + 0.0040)
        k = smoothstep(-0.0006, 0.0006, np.where(z > 0.046, strap, -1))
        s.lay(0x2f3035, k, 0.0022)
        s.seam(np.where(z > 0.046, np.minimum(np.abs(strap), np.abs(strap - 0.0035)), 1), 0.0010, 0.35)
        # The sole: dark rubber with a white line round it.
        s.lay(INK, smoothstep(0.0110, 0.0098, z), 0.0008)
        s.seam(np.abs(z - 0.0112), 0.0012, 0.45)
        s.lay(0xa9abb0, smoothstep(0.0020, 0.0012, np.abs(z - 0.0064)))
        return s
    return paint
