"""Furniture and trunks for somebody who stands next to them. Where the kit has a thing of the same name, this one takes its place for
whoever goes about on foot; nobody else loads it. Writes src/art/streets/kit.near.bin."""
import numpy as np

import props
import trees
from pack import pack
from props import GLOW, IRON, STEEL, STONE, TINT, WOOD, piece_box, turned
from shape import tube
from street import STREETS, prop_mesh, wood_mesh


def leg(a, b, w, mat):
    return tube(np.array([a, b]), w, mat, 0, 5)


def stool(x, y, turn, mat, high=0.28, wide=0.145):
    """Pressed plastic: a square seat with a round hole in it, four legs that spread, a rim between them."""
    c, s = np.cos(turn), np.sin(turn)
    at = lambda u, v, z: (x + u * c - v * s, y + u * s + v * c, z)
    out = [turned([(high - 0.035, wide * 1.16), (high - 0.008, wide * 1.20), (high, wide * 1.12), (high - 0.006, 0.034), (high - 0.03, 0.03)], mat, (x, y, 0), 16)]
    for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        out.append(leg(at(u * wide * 0.78, v * wide * 0.78, high - 0.02), at(u * wide * 0.98, v * wide * 0.98, 0.0), 0.017, mat))
    ring = [at(u * wide * 0.90, v * wide * 0.90, high * 0.42) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return out + [leg(ring[i], ring[(i + 1) % 4], 0.009, mat) for i in range(4)]


def stools():
    out = [piece_box(-0.32, 0.32, -0.24, 0.24, 0.43, 0.455, TINT, 0.012), piece_box(-0.29, 0.29, -0.21, 0.21, 0.36, 0.432, TINT)]
    out += [leg((x * 0.26, y * 0.18, 0.40), (x * 0.30, y * 0.22, 0), 0.019, TINT) for x in (-1, 1) for y in (-1, 1)]
    for i, (x, y) in enumerate(((-0.55, 0.05), (0.55, -0.05), (0.05, 0.48), (-0.05, -0.48))):
        out += stool(x, y, 0.3 * i - 0.4, TINT)
    # Iced coffee, tea, a glass with a straw; chopsticks and a jar of chilli.
    for x, y, drink in ((-0.15, 0.05, 0xc98a3a), (0.12, -0.08, 0x5a2f1a), (0.05, 0.12, 0xb98a4a)):
        out += [turned([(0.456, 0.028), (0.565, 0.036), (0.568, 0.030), (0.560, 0.0)], drink, (x, y, 0), 12), turned([(0.565, 0.037), (0.585, 0.038), (0.585, 0.034)], 0xe8eeee, (x, y, 0), 12)]
    out.append(leg((0.12, -0.08, 0.50), (0.145, -0.06, 0.66), 0.004, 0xd23a3a))
    return out + [turned([(0.456, 0.030), (0.54, 0.030), (0.545, 0.0)], 0xb0301c, (-0.24, -0.14, 0), 10), turned([(0.456, 0.026), (0.56, 0.030)], 0x8a9aa0, (0.24, 0.14, 0), 10),
                  *[leg((0.24 + 0.008 * k, 0.14, 0.48), (0.225 + 0.016 * k, 0.15, 0.70), 0.0035, 0xb08a58) for k in range(4)]]


def lamp_classic():
    out = [turned([(0, 0.20), (0.08, 0.215), (0.12, 0.19), (0.35, 0.18), (0.40, 0.14), (0.45, 0.12), (0.62, 0.10), (0.9, 0.09), (0.95, 0.115), (1.0, 0.12), (1.05, 0.09), (1.1, 0.07), (3.4, 0.05), (3.45, 0.085), (3.5, 0.09), (3.6, 0.05), (4.1, 0.045)], IRON, sides=20)]
    out += [tube(np.array([(0.105 * np.cos(a), 0.105 * np.sin(a), 0.44), (0.055 * np.cos(a), 0.055 * np.sin(a), 2.2)]), 0.012, IRON, 0, 4) for a in np.arange(8) * np.pi / 4]
    out.append(turned([(4.1, 0.05), (4.18, 0.12), (4.32, 0.17), (4.48, 0.17), (4.62, 0.11), (4.68, 0.02)], GLOW | 0xfff0d0, sides=18))
    for s in (1, -1):
        out.append(tube(props.bend((0, 0, 3.45), (0.30 * s, 0, 3.35), (0.48 * s, 0, 3.62), n=12), 0.024, IRON, 0, 8))
        out.append(turned([(3.62, 0.04), (3.70, 0.11), (3.82, 0.15), (3.96, 0.15), (4.08, 0.10), (4.13, 0.02)], GLOW | 0xfff0d0, (0.48 * s, 0, 0), 18))
    return out


def bench():
    out = [piece_box(-0.9, 0.9, -0.20 + 0.105 * i, -0.105 + 0.105 * i, 0.42, 0.455, WOOD, 0.008) for i in range(5)]
    return out + [piece_box(x - 0.05, x + 0.05, -0.2, 0.32, 0, 0.42, STONE, 0.015) for x in (-0.67, 0.67)] + [turned([(0.455, 0.012), (0.459, 0.0)], STEEL, (x, -0.152 + 0.105 * i, 0), 8) for x in (-0.67, 0.67) for i in range(5)]


def planter():
    out = [piece_box(-0.75, 0.75, -0.38, 0.38, 0.04, 0.50, 0xc3bdaf, 0.02), piece_box(-0.79, 0.79, -0.42, 0.42, 0.49, 0.56, 0xcfc9bb, 0.015), piece_box(-0.78, 0.78, -0.41, 0.41, 0, 0.06, 0xaea89a, 0.01), piece_box(-0.68, 0.68, -0.31, 0.31, 0.50, 0.568, 0x4a3a2a)]
    return out + [piece_box(x - 0.20, x + 0.20, s * 0.385 - 0.008, s * 0.385 + 0.008, 0.14, 0.40, 0xb4ae9f) for x in (-0.48, 0, 0.48) for s in (-1, 1)]


CLOSE = {f.__name__: f for f in (stools, lamp_classic, bench, planter)}
for q in ('sen', 'loc', 'ha_long'):
    CLOSE[f'parked_{q}'] = lambda q=q: props.parked(q, 0.45, 2300)


def main():
    meshes = {f'prop:{k}': prop_mesh(props.mesh(f(), 64, 2.5, 0.0)) for k, f in CLOSE.items()}
    for k in trees.SPECIES:
        for v in range(2):
            t = trees.grow(k, 10 + v, True, True)
            if 'wood' in t:
                meshes[f'wood:{k}{v}.near'] = wood_mesh(t['wood'])
    d = pack(meshes)
    (STREETS / 'kit.near.bin').write_bytes(d)
    print({k: len(m['f']) for k, m in meshes.items()}, len(d) // 1024, 'KB')


if __name__ == '__main__':
    main()
